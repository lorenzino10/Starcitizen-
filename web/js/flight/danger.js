// ⚠ ZONE PERICOLOSE: posti e rotte dove ti hanno già fermato (interdizione, pirati, attacco).
// Logica pura (nessun DOM). Le zone le segni solo tu: nessun server, niente condivisione.
// Copia in localStorage navcom.danger.v1; col ponte acceso passano anche nel registro del PC
// (/api/pericoli), cosi' PC, tablet e telefono vedono le stesse.
//
// Tre tipi di zona:
//  - rotta  A ↔ B: avviso se una tratta del piano fa la stessa rotta (anche al contrario) o ne percorre
//    un bel pezzo (corridoio attorno alla linea A-B). Le interdizioni capitano in quantum, a meta' strada.
//  - posto  X:     avviso se il piano si ferma a X o riparte da X.
//  - punto  XYZ:   coordinate di /showlocation; avviso se una tratta ci passa entro il raggio scelto.
// Distanze in linea retta fra le posizioni statiche dei file di gioco (come il piano di volo).

export const DANGER_KEY = 'navcom.danger.v1';
export const WHATS = [
  { id: 'interdizione', icon: '🧲', label: 'Interdizione', long: 'mi hanno tirato fuori dal quantum' },
  { id: 'pirati', icon: '🏴‍☠️', label: 'Pirati', long: 'pirati, mi hanno attaccato o abbordato' },
  { id: 'campeggiatori', icon: '🎯', label: 'Agguato al posto', long: 'mi aspettavano all\'arrivo o alla partenza' },
  { id: 'altro', icon: '⚠', label: 'Altro', long: 'altro pericolo' },
];
export const RADII_KM = [10_000, 100_000, 1_000_000];
export const DEFAULT_RADIUS_KM = 100_000;

const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

/** Distanza di un punto p dal segmento a-b (metri). */
export function distToSegment(p, a, b) {
  const ab = sub(b, a); const L2 = dot(ab, ab);
  if (!L2) return d3(p, a);
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2));
  return d3(p, lerp(a, b, t));
}

export const whatInfo = (id) => WHATS.find((w) => w.id === id) ?? WHATS[WHATS.length - 1];
export const newDangerId = () => `z-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

// ---------------------------------------------------------------- archivio
export const emptyDanger = () => ({ zones: [], pending: [] });

export function loadDanger(st = globalThis.localStorage) {
  try {
    const d = JSON.parse(st?.getItem(DANGER_KEY) ?? 'null');
    if (d && Array.isArray(d.zones)) return { zones: d.zones.filter(validZone), pending: Array.isArray(d.pending) ? d.pending : [] };
  } catch { /* archivio rotto: si riparte vuoti */ }
  return emptyDanger();
}
export function saveDanger(d, st = globalThis.localStorage) { st?.setItem(DANGER_KEY, JSON.stringify(d)); }

export function validZone(z) {
  if (!z || typeof z.id !== 'string' || !z.id) return false;
  if (z.kind === 'rotta') return !!(z.a?.id && z.b?.id && z.a.id !== z.b.id);
  if (z.kind === 'posto') return !!z.place?.id;
  if (z.kind === 'punto') return !!(z.pos && [z.pos.x, z.pos.y, z.pos.z].every(Number.isFinite) && z.system);
  return false;
}

/** Aggiunge o cambia una zona (vince la piu' recente) e la mette in coda per il ponte. */
export function putZone(d, z, now = Date.now()) {
  const zone = { ...z, t_ms: now };
  if (!validZone(zone)) return null;
  d.zones = [...d.zones.filter((x) => x.id !== zone.id), zone];
  d.pending = [...new Set([...d.pending, zone.id])];
  return zone;
}
/** Toglie una zona: resta come "tolta" (cosi' il ponte e gli altri schermi la tolgono anche loro). */
export function removeZone(d, id, now = Date.now()) {
  const z = d.zones.find((x) => x.id === id); if (!z) return false;
  return !!putZone(d, { ...z, tolta: true }, now);
}
export const liveZones = (d) => d.zones.filter((z) => !z.tolta).sort((a, b) => (b.when ?? b.t_ms) - (a.when ?? a.t_ms));

/** Unisce le zone del ponte con quelle di qui: per ogni id vince la modifica piu' recente. */
export function mergeZones(d, remote = []) {
  const by = new Map(d.zones.map((z) => [z.id, z]));
  for (const r of remote) {
    if (!validZone(r)) continue;
    const l = by.get(r.id);
    if (!l || (r.t_ms ?? 0) > (l.t_ms ?? 0)) by.set(r.id, r);
  }
  d.zones = [...by.values()];
  return d;
}

// ---------------------------------------------------------------- testo
export function zoneTitle(z) {
  if (z.kind === 'rotta') return `${z.a.name} ↔ ${z.b.name}`;
  if (z.kind === 'posto') return z.place.name;
  return `punto nello spazio${z.near ? ` vicino a ${z.near}` : ''}`;
}
export function zoneLine(z, fmtDate = (t) => new Date(t).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' })) {
  const w = whatInfo(z.what);
  const bits = [`${w.icon} ${w.label}`, fmtDate(z.when ?? z.t_ms)];
  if (z.lost > 0) bits.push(`persi ${Math.round(z.lost).toLocaleString('it-IT')} SCU`);
  if (z.times > 1) bits.push(`${z.times} volte`);
  return bits.join(' · ');
}

// ---------------------------------------------------------------- controllo del piano
/**
 * Tratti in linea retta di una tappa: dal posto di prima a quello della tappa, passando dai gateway.
 * via = [uscita, entrata, uscita, entrata...] (legCost): fra uscita ed entrata c'e' il salto, nessun tratto.
 */
export function legSegments(from, to, via = []) {
  if (!from?.pos || !to?.pos) return [];
  const pts = [from, ...via, to];
  const out = [];
  for (let k = 0; k + 1 < pts.length; k += 2) if (pts[k].pos && pts[k + 1].pos && pts[k].id !== pts[k + 1].id) out.push([pts[k], pts[k + 1]]);
  return out;
}

const sameRoute = (z, p, q) => (z.a.id === p.id && z.b.id === q.id) || (z.a.id === q.id && z.b.id === p.id);

/**
 * Quanta strada del tratto p-q corre dentro il corridoio della rotta a-b (metri).
 * Corridoio: 3% della rotta segnata, fra 20.000 km e 1 Gm. Le punte del tratto non contano
 * (partire dallo stesso posto e andare altrove non e' "la stessa rotta").
 */
export function corridorOverlap(a, b, p, q, n = 24) {
  const L = d3(a, b); const lpq = d3(p, q);
  if (!L || !lpq) return 0;
  const w = Math.min(1e9, Math.max(2e7, 0.03 * L));
  let inside = 0;
  for (let i = 0; i < n; i++) {
    const t = 0.1 + (0.8 * (i + 0.5)) / n;
    if (distToSegment(lerp(p, q, t), a, b) <= w) inside++;
  }
  return (inside / n) * 0.8 * lpq;
}

/**
 * Avvisi per una tappa. from/to = luoghi {id, name, system, pos}; via = gateway della tappa.
 * byId(id) -> luogo (serve per le rotte). Restituisce [{zone, why}] (why: testo breve).
 */
export function hitsForLeg(zones, { from = null, to, via = [], byId }) {
  const hits = [];
  const segs = legSegments(from, to, via);
  for (const z of zones) {
    if (z.tolta) continue;
    if (z.kind === 'posto') {
      if (z.place.id === to?.id) hits.push({ zone: z, why: 'ti fermi qui' });
      else if (from && z.place.id === from.id) hits.push({ zone: z, why: 'riparti da qui' });
      continue;
    }
    if (z.kind === 'rotta') {
      const A = byId?.(z.a.id); const B = byId?.(z.b.id);
      let why = null;
      for (const [p, q] of segs) {
        if (sameRoute(z, p, q)) { why = 'stessa rotta'; break; }
        if (!A?.pos || !B?.pos || A.system !== p.system) continue;
        const ov = corridorOverlap(A.pos, B.pos, p.pos, q.pos);
        if (ov > 0 && ov >= 0.3 * Math.min(d3(A.pos, B.pos), d3(p.pos, q.pos))) { why = 'passi sulla stessa rotta per un bel pezzo'; break; }
      }
      if (why) hits.push({ zone: z, why });
      continue;
    }
    if (z.kind === 'punto') {
      const r = (z.radiusKm ?? DEFAULT_RADIUS_KM) * 1000;
      if (to?.pos && to.system === z.system && d3(to.pos, z.pos) <= r) { hits.push({ zone: z, why: 'ti fermi vicino al punto' }); continue; }
      const s = segs.find(([p, q]) => p.system === z.system && distToSegment(z.pos, p.pos, q.pos) <= r);
      if (s) hits.push({ zone: z, why: `passi a ${fmtKm(distToSegment(z.pos, s[0].pos, s[1].pos))} dal punto` });
    }
  }
  return hits;
}

/** Avvisi su tutto il piano: una lista per tappa (stesso indice di plan.steps). */
export function checkPlan(steps, zones, { startId = null, byId }) {
  const live = zones.filter((z) => !z.tolta);
  if (!live.length) return steps.map(() => []);
  return steps.map((s, i) => {
    const fromId = i === 0 ? startId : steps[i - 1].place;
    const from = fromId ? byId(fromId) : null;
    return hitsForLeg(live, { from: from?.id === s.place ? null : from, to: byId(s.place), via: s.leg?.via ?? [], byId });
  });
}

export function fmtKm(m) {
  if (m >= 1e9) return `${(m / 1e9).toFixed(1).replace('.', ',')} Gm`;
  return `${Math.round(m / 1000).toLocaleString('it-IT')} km`;
}

/** Luogo piu' vicino a un punto (per dare un nome alle coordinate). */
export function nearestPlace(places, pos, system = null) {
  let best = null; let bd = Infinity;
  for (const p of places) {
    if (!p.pos || (system && p.system !== system)) continue;
    const d = d3(p.pos, pos); if (d < bd) { bd = d; best = p; }
  }
  return best ? { place: best, m: bd } : null;
}
