// IMPORTA DA FOTO: dal testo di un contratto del mobiGlas (letto da uno screenshot con l'OCR locale,
// oppure gia' strutturato dalla lettura AI) ai contratti del PIANO DI VOLO.
// Tutto puro: nessun accesso al DOM, ai file o alla rete. I nomi letti male dall'OCR vengono
// abbinati ai luoghi dei file di gioco con una somiglianza tollerante; quello che non e' sicuro
// resta segnato da controllare, mai inventato.

/** Merci comuni nei contratti di trasporto (nomi inglesi, come nel gioco anche in italiano). */
export const COMMODITIES = [
  'Agricium', 'Agricultural Supplies', 'Altruciatoxin', 'Aluminum', 'Ammonia', 'Argon', 'Astatine', 'Beryl', 'Bexalite', 'Borase',
  'Carbon', 'Chlorine', 'Cobalt', 'Compboard', 'Copper', 'Corundum', 'Diamond', 'Distilled Spirits', 'Fluorine', 'Gold', 'Hadanite',
  'Helium', 'Hephaestanite', 'Hydrogen', 'Hydrogen Fuel', 'Iodine', 'Iron', 'Laranite', 'Medical Supplies', 'Methane', 'Nitrogen',
  'Processed Food', 'Potassium', 'Quantum Fuel', 'Quantainium', 'Quartz', 'Recycled Material Composite', 'Scrap', 'Silicon',
  'Stims', 'Taranite', 'Tin', 'Titanium', 'Tungsten', 'Waste', 'Construction Materials', 'Ship Ammunition', 'Pressurized Ice',
  'Steel', 'Polymer', 'Fresh Food', 'Atlasium', 'Ouratite', 'Aslarite', 'Savrilium', 'Lindinium', 'Jaclium', 'Riccite', 'Stileron',
];
const SYSTEMS = { stanton: 'stanton', pyro: 'pyro', nyx: 'nyx', castra: 'castra', terra: 'terra' };

// ---------------------------------------------------------------- testo
/** Minuscole, senza accenti e punteggiatura, "&" -> "and". */
export function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function lev(a, b) {
  if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** Somiglianza 0..1 fra due nomi (1 = uguali dopo la normalizzazione). */
export function similarity(a, b) {
  const x = norm(a), y = norm(b); if (!x || !y) return 0;
  if (x === y) return 1;
  const cx = x.replace(/ /g, ''), cy = y.replace(/ /g, '');
  if (cx === cy) return 0.99;
  return 1 - lev(cx, cy) / Math.max(cx.length, cy.length);
}

/** Numero scritto dal gioco: "958,250" / "958.250" / "958 250" -> 958250. */
export function parseAmount(s) {
  const t = String(s ?? '').replace(/[oO](?=\d)|(?<=\d)[oO]/g, '0').replace(/[^\d.,\s]/g, '').trim();
  if (!t) return null;
  const digits = t.replace(/[.,\s]/g, '');
  const v = Number(digits);
  return Number.isFinite(v) && digits.length ? v : null;
}

const KW_DELIVER = '(?:consegna|consegnare|deliver)';
const KW_PICK = '(?:r?accogli(?:ere)?|ritira|c?ollect|pick\\s*up)';
const STOP = `(?=\\s*(?:[◇◆♦•●○◊*]|${KW_DELIVER}\\b|${KW_PICK}\\b|$))`;

/** Pulizia degli errori tipici dell'OCR su questi testi. */
function cleanOcr(text) {
  return String(text ?? '')
    .replace(/\r/g, '')
    .replace(/\bS\s?C\s?[UVY]\b/gi, 'SCU').replace(/\b5CU\b/g, 'SCU')
    .replace(/(\d)\s*[|lI]\s*(\d)/g, '$1/$2')
    .replace(/\b[oO]\s*\/\s*(\d)/g, '0/$1')
    .replace(/\s*[→>»]+\s*|\s+[-–—]+\s+(?=(?:stanton|pyro|nyx|castra|terra)\b)/gi, '→');
}
/** Sistema indicato fra parentesi dal gioco: "(Pyro→Nyx)" = il gateway che sta in Pyro. */
function hintSystem(h) {
  const w = norm(String(h ?? '').split(/→/)[0]).split(' ')[0];
  return SYSTEMS[w] ?? null;
}
const trimPlace = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/^[\s,.:;"'-]+|[\s,.:;"'-]+$/g, '').trim();

/**
 * Testo di UN contratto (OCR di uno screenshot) -> dati grezzi.
 * @returns {{title, company, reward, deliveries:[{commodity, scu, done, dest, destDetail}], pickups:[{commodity, place, system, from}], wallet}}
 */
export function parseMissionText(text) {
  const raw = cleanOcr(text);
  const flat = raw.replace(/\s+/g, ' ');
  const out = { title: null, company: null, reward: null, deliveries: [], pickups: [], wallet: null };

  // obiettivi: "Consegna 0/223 SCU di Potassium a Ruin Station sopra Pyro VI."
  const reD = new RegExp(`${KW_DELIVER}\\s+(\\d[\\d.,]*)\\s*\\/\\s*(\\d[\\d.,]*)\\s*SCU\\s+(?:di|of)\\s+(.+?)\\s+(?:a|al|alla|to)\\s+(.+?)(?:\\.(?!\\d)|${STOP})`, 'gi');
  for (const m of flat.matchAll(reD)) {
    let dest = trimPlace(m[4]); let destDetail = null;
    const q = dest.match(/^(.+?)\s+(sopra|above|su|on|presso|at|al|nel|in|orbiting|in orbita)\s+(.+)$/i);
    if (q) { dest = trimPlace(q[1]); destDetail = trimPlace(q[3]); }
    const paren = dest.match(/^(.+?)\s*\(([^)]*)\)?$/); let system = null;
    if (paren) { dest = trimPlace(paren[1]); system = hintSystem(paren[2]); }
    out.deliveries.push({ commodity: trimPlace(m[3]), scu: parseAmount(m[2]), done: parseAmount(m[1]) ?? 0, dest, destDetail, system });
  }
  // "Raccogli Carbon da Nyx Gateway (Pyro→Nyx)."
  const reP = new RegExp(`${KW_PICK}\\s+(?:(\\d[\\d.,]*)\\s*SCU\\s+(?:di|of)\\s+)?(.+?)\\s+(?:da|dal|dalla|from|at|presso)\\s+(.+?)(?:\\.(?!\\d)|${STOP})`, 'gi');
  for (const m of flat.matchAll(reP)) {
    let place = trimPlace(m[3]); let system = null;
    const paren = place.match(/^(.+?)\s*\(([^)]*)\)?/);
    if (paren) { place = trimPlace(paren[1]); system = hintSystem(paren[2]); }
    out.pickups.push({ commodity: trimPlace(m[2]), place, system, scu: parseAmount(m[1]), from: 'obiettivi' });
  }
  // DETTAGLI: "- Montacarichi presso Checkmate al Lagrange L4 di Pyro II" (una riga per luogo)
  for (const line of raw.split('\n')) {
    const m = line.match(/(?:montacarichi|ascensore merci|freight elevator)\s+(?:presso|at)\s+(.+)$/i);
    if (!m) continue;
    let place = m[1].split(new RegExp(`[◇◆♦•●○◊]|\\b(?:${KW_DELIVER}|${KW_PICK})\\b`, 'i'))[0]; let system = null;
    const paren = place.match(/^(.+?)\s*\(([^)]*)\)?/);
    if (paren) { place = paren[1]; system = hintSystem(paren[2]); }
    place = trimPlace(place.split(/\s+(?:al|alla|at the|at|sopra|above|su|on|di|in orbita)\s+(?=lagrange|l\d|pyro|stanton|nyx|[A-Z])/i)[0]);
    if (place && !/^ruin station$/i.test(place) && !out.pickups.some((p) => norm(p.place) === norm(place))) out.pickups.push({ commodity: null, place, system, scu: null, from: 'dettagli' });
  }
  // paga: "Pagamento ¤ 958,250" (l'OCR legge il simbolo come N, H, ¥, #...)
  const pay = flat.match(/(?:pagamento|ricompensa|reward|payment)\D{0,40}?(\d{1,3}(?:[.,\s]\d{3})+|\d{4,})/i);
  if (pay) out.reward = parseAmount(pay[1]);
  const comp = flat.match(/(?:proposto da|offerto da|contractor|offered by)\s+(.+?)(?=\s+(?:dettagli|details|obiettivi|primary|scadenza|contratto|$))/i);
  if (comp) out.company = trimPlace(comp[1]);
  const title = raw.split('\n').map((l) => l.trim()).find((l) => /trasportat|spedizion|hauler|cargo|consegna urgente|haul/i.test(l) && l.length < 90 && !/consegna\s+\d/i.test(l));
  if (title) out.title = trimPlace(title.replace(/\s+(Pagamento|Scadenza|Proposto).*$/i, ''));
  const wal = flat.match(/(?:saldo|balance|portafoglio|wallet)\D{0,30}?(\d{1,3}(?:[.,\s]\d{3})+|\d{4,})\s*(?:aUEC|UEC|¤)?/i);
  if (wal && !out.deliveries.length) out.wallet = parseAmount(wal[1]);
  return out;
}

/** Risposta della lettura AI (schema di vision.js) -> stessi dati grezzi del testo OCR. */
export function fromVision(v) {
  const contracts = (v?.contracts ?? []).map((c) => ({
    title: c.title ?? null, company: c.company ?? null, reward: Number.isFinite(c.reward_auec) ? c.reward_auec : null,
    deliveries: (c.deliveries ?? []).map((d) => ({ commodity: d.commodity ?? '', scu: d.scu_total ?? null, done: d.scu_delivered ?? 0, dest: trimPlace(d.destination), destDetail: d.destination_detail ?? null, system: hintSystem(d.destination_system ?? '') })),
    pickups: (c.pickups ?? []).map((p) => ({ commodity: p.commodity ?? null, place: trimPlace(p.location), system: hintSystem(p.location_system ?? ''), scu: Number.isFinite(p.scu) ? p.scu : null, from: 'ai' })),
    wallet: null,
  }));
  return { contracts, wallet: Number.isFinite(v?.wallet_auec) ? v.wallet_auec : null, screen: v?.screen ?? null };
}

// ---------------------------------------------------------------- abbinamento ai dati di gioco
/**
 * Nome letto -> luogo dei file di gioco.
 * @param places [{id, name, system, kind}] (solo luoghi con posizione)
 * @returns {{place, score, sure:boolean, alternatives:[place]}|null}
 */
export function matchPlace(name, places, { system = null, prefer = null } = {}) {
  const q = norm(name); if (!q || q.length < 3) return null;
  const scored = [];
  for (const p of places) {
    let s = similarity(q, p.name);
    // "Ruin Station" letto come "Ruin" o con una parola di troppo: il nome contiene l'altro
    const n = norm(p.name);
    if (s < 0.9 && (n.startsWith(`${q} `) || q.startsWith(`${n} `)) && Math.min(n.length, q.length) >= 6) s = Math.max(s, 0.86);
    if (s < 0.6) continue;
    if (system && p.system === system) s += 0.03; else if (!system && prefer && p.system === prefer) s += 0.02;
    scored.push([s, p]);
  }
  if (!scored.length) return null;
  scored.sort((a, b) => b[0] - a[0]);
  const [best, place] = scored[0];
  const rivals = scored.filter(([s, p]) => p.id !== place.id && best - s < 0.03 && norm(p.name) !== norm(place.name));
  return { place, score: Math.min(1, best), sure: best >= 0.82 && !rivals.length, alternatives: scored.slice(1, 4).map(([, p]) => p) };
}
/** Merce letta -> nome canonico (o il testo pulito se non si riconosce). */
export function matchCommodity(name, list = COMMODITIES) {
  const t = trimPlace(name); if (!t) return { name: '', sure: false };
  let best = null, bs = 0;
  for (const c of list) { const s = similarity(t, c); if (s > bs) { bs = s; best = c; } }
  if (best && bs >= 0.75) return { name: best, sure: bs >= 0.85 };
  return { name: t.charAt(0).toUpperCase() + t.slice(1), sure: false };
}

/**
 * Dati grezzi di un contratto -> proposte per il PIANO DI VOLO (una per ogni consegna).
 * Ogni proposta ha `issues`: cosa controllare prima di aggiungerla. Niente viene scartato in silenzio.
 * @param raw  {title, company, reward, deliveries, pickups}
 * @param ctx  {places, commodities}
 */
export function buildProposals(raw, { places = [], commodities = COMMODITIES } = {}) {
  const out = [];
  const dels = raw.deliveries ?? [];
  const resolveP = (name, system, prefer) => {
    const m = matchPlace(name, places, { system, prefer });
    return m ? { id: m.place.id, name: m.place.name, system: m.place.system, read: name, sure: m.sure, alternatives: m.alternatives.map((p) => p.name) } : { id: null, name, system: null, read: name, sure: false, alternatives: [] };
  };
  const pickAll = raw.pickups ?? [];
  dels.forEach((d, i) => {
    const issues = [];
    const com = matchCommodity(d.commodity, commodities);
    if (!com.sure) issues.push(`merce "${d.commodity}" da controllare`);
    const dest = resolveP(d.dest, d.system, null);
    if (!dest.id) issues.push(`consegna "${d.dest}" non trovata nei luoghi`); else if (!dest.sure) issues.push(`consegna letta "${d.dest}": controlla che sia ${dest.name}`);
    const total = Number(d.scu) || 0; const done = Number(d.done) || 0;
    if (!(total > 0)) issues.push('SCU totali non letti');
    if (done > 0 && done < total) issues.push(`già consegnati ${done} SCU: nel piano restano ${total - done}`);
    // ritiri: quelli della stessa merce; se il contratto ha una sola consegna anche quelli dei DETTAGLI
    let picks = pickAll.filter((p) => p.from !== 'dettagli' && (!p.commodity || similarity(p.commodity, d.commodity) >= 0.75));
    if (dels.length === 1) for (const p of pickAll.filter((x) => x.from === 'dettagli')) if (!picks.some((x) => norm(x.place) === norm(p.place))) picks.push(p);
    const shared = dels.length > 1 && dels.filter((x) => similarity(x.commodity, d.commodity) >= 0.75).length > 1;
    const pickups = []; const seen = new Set();
    for (const p of picks) {
      const r = resolveP(p.place, p.system, dest.system);
      if (p.from === 'dettagli' && !r.id) { issues.push(`nei dettagli c'era anche "${p.place}": non riconosciuto, ignorato`); continue; }
      const key = r.id ?? norm(p.place); if (seen.has(key)) continue; seen.add(key);
      if (!r.id) issues.push(`ritiro "${p.place}" non trovato nei luoghi`); else if (!r.sure) issues.push(`ritiro letto "${p.place}": controlla che sia ${r.name}`);
      pickups.push({ ...r, scu: shared && picks.length === 1 ? total - done : (Number(p.scu) > 0 ? +p.scu : null) });
    }
    if (!pickups.length) issues.push('nessun luogo di ritiro letto: aggiungilo a mano');
    if (shared && picks.length > 1) issues.push('più consegne della stessa merce con più ritiri: controlla chi va dove');
    out.push({
      commodity: com.name, totalScu: Math.max(0, total - done), readTotal: total, done, reward: i === 0 ? (raw.reward ?? null) : null,
      rewardNote: i === 0 && dels.length > 1 ? `paga dell'intero contratto (${dels.length} consegne)` : null,
      dest, pickups, company: raw.company ?? null, title: raw.title ?? null, issues,
    });
  });
  return out;
}

/** Firma per riconoscere un contratto gia' nel piano (stessa merce, SCU, consegna e ritiri). */
export function signature(c) {
  const picks = (c.pickups ?? []).map((p) => p.id ?? norm(p.name)).sort().join(',');
  return [norm(c.commodity), c.totalScu, c.dest?.id ?? norm(c.dest?.name), picks].join('|');
}
/** Proposta pronta (consegna e ritiri trovati, SCU > 0) -> contratto del PIANO DI VOLO. */
export function proposalToContract(p, id) {
  if (!p.dest?.id || !(p.totalScu > 0) || !p.pickups.length || p.pickups.some((x) => !x.id)) return null;
  return { id, label: `${p.commodity} ${p.totalScu}`, commodity: p.commodity, totalScu: p.totalScu, reward: p.reward ?? null, dest: { id: p.dest.id, name: p.dest.name }, pickups: p.pickups.map((x) => ({ id: x.id, name: x.name, scu: x.scu ?? null })), source: 'foto' };
}
