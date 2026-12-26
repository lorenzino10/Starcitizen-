// PIANO DI VOLO MULTI-PUNTO: logica pura (nessun DOM).
// Dai contratti accettati (merce, SCU totali, luogo di consegna, luoghi di ritiro) calcola l'ordine
// delle tappe che fa meno strada rispettando la stiva: a ogni fermata dice cosa caricare e cosa scaricare.
//
// Regole:
//  - Ogni luogo si visita una volta sola per caricare tutto quello che c'e' per TUTTI i contratti,
//    salvo quando la stiva non basta: allora si va prima a consegnare e poi si torna.
//  - Le consegne parziali sono permesse (il gioco conta "Consegna x/N SCU").
//  - Scarico automatico (4.4.0): con `full` (SCU, sotto la stiva) appena il carico arriva a quella soglia
//    si va a scaricare prima del ritiro successivo, anche se ci starebbe ancora qualcosa. Le tappe di scarico
//    a meta' giro hanno reason = 'full' (soglia raggiunta) o 'room' (il prossimo ritiro non entra).
//  - SCU per singolo ritiro: il contratto in gioco mostra solo il totale. Se non lo scrivi tu,
//    il totale non assegnato si divide in parti uguali fra i ritiri e la quantita' e' marcata "stima".
//  - Distanze in linea retta fra le posizioni statiche dei file di gioco (metri, frame del sistema).
//    Cambio di sistema: si passa dalla stazione gateway (stazione "<Sistema> Gateway") e si conta il salto.
//    Ostacoli (pianeti sulla traiettoria) NON verificati: il PIANIFICATORE resta lo strumento per la tratta singola.

export const JUMP_COST_M = 30e9; // penalita' di un salto, in metri equivalenti (solo per l'ordinamento)
const SYS_LABEL = { stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };

const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Gateway in `from` che porta a `to` (stazione chiamata "<To> Gateway"). */
export function gatewayIn(places, from, to) {
  const want = `${SYS_LABEL[to]} gateway`.toLowerCase();
  return places.find((p) => p.system === from && p.pos && p.name.trim().toLowerCase() === want) ?? null;
}

/**
 * Costo di una tratta fra due luoghi {id, system, pos}. Stesso sistema: distanza. Sistemi diversi:
 * fino a due salti passando dai gateway. Restituisce {m, jumps, via:[gateway...]} o null se impossibile.
 */
export function legCost(a, b, places) {
  if (!a?.pos || !b?.pos) return null;
  if (a.id === b.id) return { m: 0, jumps: 0, via: [] };
  if (a.system === b.system) return { m: d3(a.pos, b.pos), jumps: 0, via: [] };
  let best = null;
  const tryPath = (systems) => {
    let m = 0; let cur = a; const via = [];
    for (let i = 0; i < systems.length - 1; i++) {
      const out = gatewayIn(places, systems[i], systems[i + 1]);
      const inn = gatewayIn(places, systems[i + 1], systems[i]);
      if (!out || !inn) return;
      m += d3(cur.pos, out.pos) + JUMP_COST_M; via.push(out, inn); cur = inn;
    }
    m += d3(cur.pos, b.pos);
    const jumps = systems.length - 1;
    if (!best || m < best.m) best = { m: m - jumps * JUMP_COST_M, cost: m, jumps, via };
  };
  tryPath([a.system, b.system]);
  for (const mid of Object.keys(SYS_LABEL)) if (mid !== a.system && mid !== b.system) tryPath([a.system, mid, b.system]);
  return best;
}
const costOf = (l) => (l ? (l.cost ?? l.m) : Infinity);

/**
 * Compiti di ritiro dai contratti. contract = {id, label, commodity, totalScu, dest:{id}, pickups:[{id, scu?, loaded?}], delivered?}
 * Ritiri gia' caricati (loaded = SCU reali) non sono piu' compiti: la merce e' in stiva finche' non consegnata.
 */
export function buildTasks(contracts) {
  const tasks = []; const onboard = [];
  for (const c of contracts) {
    if (c.done) continue;
    const pk = c.pickups ?? [];
    const known = pk.reduce((n, p) => n + (num(p.loaded) ?? num(p.scu) ?? 0), 0);
    const unknown = pk.filter((p) => num(p.loaded) == null && num(p.scu) == null);
    // il totale non assegnato si divide in interi: i primi ritiri prendono l'eventuale resto
    const rem = Math.max(0, Math.round((num(c.totalScu) ?? 0) - known));
    const base = unknown.length ? Math.floor(rem / unknown.length) : 0;
    let extra = unknown.length ? rem - base * unknown.length : 0;
    pk.forEach((p, i) => {
      const loaded = num(p.loaded);
      if (loaded != null) {
        if (!p.delivered && loaded > 0) onboard.push({ contract: c.id, pickupIdx: i, place: p.id, dest: c.dest.id, commodity: c.commodity, scu: loaded, estimated: false });
        return;
      }
      const s = num(p.scu);
      tasks.push({ contract: c.id, pickupIdx: i, place: p.id, dest: c.dest.id, commodity: c.commodity, scu: s ?? (base + (extra-- > 0 ? 1 : 0)), estimated: s == null });
    });
  }
  return { tasks, onboard };
}
function num(x) { return x === '' || x == null || !Number.isFinite(+x) ? null : +x; }

/**
 * Simula un ordine di visita dei luoghi di ritiro e restituisce le tappe.
 * @param order array di id luogo (ritiri), ciascuno una volta
 */
export function simulate(order, { start, cap, full = cap, tasks, onboard = [], placeById, places, tm = null, t0 = 0 }) {
  const steps = []; let cur = start ?? null; let total = 0; let jumps = 0; let cost = 0;
  let clock = t0; // ms: con il modello dei tempi (tm) il costo e' in secondi, altrimenti in metri
  let hold = onboard.map((x) => ({ ...x }));
  const left = new Map();
  for (const t of tasks) { if (!left.has(t.place)) left.set(t.place, []); left.get(t.place).push({ ...t }); }
  const load = () => hold.reduce((n, x) => n + x.scu, 0);
  const travel = (to) => {
    const p = placeById(to);
    const last = steps[steps.length - 1];
    if (last && last.place === to) return last; // gia' qui
    if (cur && cur.id === to && !last) { // parto proprio da qui
      const st = { place: to, leg: null, from: null, load: [], unload: [], holdAfter: 0, arrive: clock, depart: clock + (tm ? tm.stopS(p) * 1000 : 0) };
      if (tm) { cost += tm.stopS(p); clock = st.depart; }
      steps.push(st); return st;
    }
    const leg = cur ? (tm ? tm.leg(cur, p, clock) : legCost(cur, p, places)) : { m: 0, s: 0, jumps: 0, via: [] };
    if (!leg) return null;
    total += leg.m; jumps += leg.jumps;
    const st = { place: to, leg: cur ? leg : null, from: cur?.id ?? null, load: [], unload: [], holdAfter: 0 };
    if (tm) { const stop = tm.stopS(p); st.arrive = clock + (leg.s ?? 0) * 1000; st.depart = st.arrive + stop * 1000; clock = st.depart; cost += (leg.s ?? 0) + stop; }
    else cost += costOf(leg);
    steps.push(st); cur = p; return st;
  };
  const unloadHere = (st) => {
    const out = hold.filter((x) => x.dest === st.place);
    if (out.length) { st.unload.push(...out); hold = hold.filter((x) => x.dest !== st.place); }
  };
  const deliverRun = (reason = null) => {
    // consegna tutto quello che e' in stiva, destinazione piu' vicina per prima
    let firstStop = true;
    while (hold.length) {
      const dests = [...new Set(hold.map((x) => x.dest))];
      const lc = (id) => (tm ? (tm.leg(cur, placeById(id), clock)?.s ?? Infinity) : costOf(legCost(cur, placeById(id), places)));
      dests.sort((a, b) => lc(a) - lc(b));
      const before = load();
      const st = travel(dests[0]); if (!st) return false;
      unloadHere(st); st.holdAfter = load();
      if (reason && firstStop) { st.reason = reason; st.holdBefore = before; }
      firstStop = false;
    }
    return true;
  };
  // se parto gia' dove devo consegnare
  if (cur && hold.some((x) => x.dest === cur.id)) { const st = travel(cur.id); unloadHere(st); st.holdAfter = load(); }
  for (const pid of order) {
    let rest = left.get(pid) ?? [];
    let guard = 0;
    // soglia di scarico raggiunta: prima si svuota, poi si torna a caricare
    if (rest.length && load() > 0 && load() >= full - 1e-9 && !deliverRun('full')) return null;
    while (rest.length && guard++ < 50) {
      const need = rest.reduce((n, x) => n + x.scu, 0);
      const free = cap - load();
      if (need <= free + 1e-9) {
        const st = travel(pid); if (!st) return null;
        unloadHere(st);
        st.load.push(...rest); hold.push(...rest); rest = []; st.holdAfter = load();
      } else if (load() > 0) {
        if (!deliverRun('room')) return null;
      } else {
        // stiva vuota e roba piu' grande della stiva: carico fino al pieno, consegno, torno
        const st = travel(pid); if (!st) return null;
        let room = cap; const take = []; const keep = [];
        for (const x of rest) {
          if (room <= 0) { keep.push(x); continue; }
          if (x.scu <= room) { take.push(x); room -= x.scu; } else { take.push({ ...x, scu: room, partial: true }); keep.push({ ...x, scu: x.scu - room }); room = 0; }
        }
        st.load.push(...take); hold.push(...take); st.holdAfter = load(); rest = keep;
        if (!deliverRun('room')) return null;
      }
    }
    if (rest.length) return null;
  }
  if (!deliverRun()) return null;
  return { steps, meters: total, jumps, cost, seconds: tm ? (clock - t0) / 1000 : null, end: tm ? clock : null, maxHold: Math.max(0, ...steps.map((s) => Math.max(s.holdAfter, s.holdAfter + s.unload.reduce((n, x) => n + x.scu, 0) - s.load.reduce((n, x) => n + x.scu, 0)))) };
}

/** Soglia di scarico in SCU: pct (1-100) della stiva, arrotondata per difetto. */
export function fullAt(cap, pct = 100) {
  if (!(cap > 0) || !Number.isFinite(cap)) return cap;
  const p = Math.min(100, Math.max(1, +pct || 100));
  return Math.floor((cap * p) / 100);
}

/**
 * Ottimizza l'ordine dei ritiri: vicino piu' vicino da piu' partenze + 2-opt + spostamento singolo.
 * Deterministico (nessun numero casuale). Restituisce il miglior risultato di simulate() o un errore.
 */
export function planFlight({ start = null, cap, full = cap, contracts, places, tm = null, t0 = Date.now() }) {
  const byId = new Map(places.map((p) => [p.id, p]));
  const placeById = (id) => byId.get(id) ?? null;
  const problems = [];
  if (!(cap > 0)) return { error: 'Scrivi la stiva della nave (SCU).' };
  for (const c of contracts) {
    if (c.done) continue;
    if (!placeById(c.dest?.id)?.pos) problems.push(`${c.label}: luogo di consegna senza posizione nei dati.`);
    for (const p of c.pickups ?? []) if (!placeById(p.id)?.pos) problems.push(`${c.label}: ritiro "${p.name ?? p.id}" senza posizione nei dati.`);
  }
  if (problems.length) return { error: problems.join(' ') };
  const { tasks, onboard } = buildTasks(contracts);
  const startPlace = start ? placeById(start) : null;
  const ids = [...new Set(tasks.map((t) => t.place))];
  const ctx = { start: startPlace, cap, full: Math.min(full ?? cap, cap), tasks, onboard, placeById, places, tm, t0 };
  if (!ids.length && !onboard.length) return { error: 'Niente da caricare: aggiungi un contratto.' };
  const run = (o) => simulate(o, ctx);
  const better = (a, b) => a && (!b || a.cost < b.cost - (tm ? 0.5 : 1));

  const nn = (first) => {
    const left = new Set(ids); const out = [];
    let cur = first != null ? placeById(first) : startPlace;
    if (first != null) { out.push(first); left.delete(first); }
    while (left.size) {
      let bestId = null, bestC = Infinity;
      for (const id of left) { const c = cur ? (tm ? (tm.leg(cur, placeById(id), t0)?.s ?? Infinity) : costOf(legCost(cur, placeById(id), places))) : 0; if (c < bestC) { bestC = c; bestId = id; } }
      out.push(bestId); left.delete(bestId); cur = placeById(bestId);
    }
    return out;
  };
  const seeds = [nn(null), ...ids.map((id) => nn(id))];
  let best = null, bestOrder = null;
  for (const s of seeds) {
    let order = s; let r = run(order); if (!r) continue;
    let improved = true; let it = 0;
    while (improved && it++ < 60) {
      improved = false;
      for (let i = 0; i < order.length - 1; i++) {
        for (let j = i + 1; j < order.length; j++) {
          const o2 = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
          const r2 = run(o2); if (better(r2, r)) { order = o2; r = r2; improved = true; }
        }
      }
      for (let i = 0; i < order.length; i++) {
        for (let j = 0; j < order.length; j++) {
          if (i === j) continue;
          const o2 = order.slice(); const [x] = o2.splice(i, 1); o2.splice(j, 0, x);
          const r2 = run(o2); if (better(r2, r)) { order = o2; r = r2; improved = true; }
        }
      }
    }
    if (better(r, best)) { best = r; bestOrder = order; }
  }
  if (!best) return { error: 'Nessun percorso possibile con questi dati (manca un gateway fra i sistemi?).' };
  const totalScu = tasks.reduce((n, t) => n + t.scu, 0) + onboard.reduce((n, t) => n + t.scu, 0);
  const deliveries = best.steps.filter((s) => s.unload.length).length;
  return { ...best, order: bestOrder, totalScu, deliveries, estimated: tasks.some((t) => t.estimated), cap, full: ctx.full, unloadStops: best.steps.filter((s) => s.reason).length, start: startPlace?.id ?? null, byTime: !!tm, t0, tm };
}

/** Distanza leggibile: Gm sopra il milione di km, altrimenti km (stesso stile dell'HUD). */
export function fmtDist(m) {
  if (m == null) return '—';
  if (m >= 1e9) return `${(m / 1e9).toLocaleString('it-IT', { maximumFractionDigits: 1 })} Gm`;
  if (m >= 1e6) return `${(m / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} Mm`;
  return `${Math.round(m / 1000).toLocaleString('it-IT')} km`;
}

/** Raggruppa merce per contratto/merce in una riga corta: "Carbon 58 SCU (C1)". */
export function cargoLines(items, labelOf = (id) => id) {
  const m = new Map();
  for (const x of items) {
    const k = `${x.contract}|${x.commodity}`;
    const e = m.get(k) ?? { contract: x.contract, commodity: x.commodity, scu: 0, estimated: false, partial: false };
    e.scu += x.scu; e.estimated ||= x.estimated; e.partial ||= !!x.partial; m.set(k, e);
  }
  return [...m.values()].map((e) => ({ ...e, label: labelOf(e.contract) }));
}
