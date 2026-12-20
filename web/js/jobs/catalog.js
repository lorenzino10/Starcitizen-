// MISSIONI PER MESTIERE: una pagina per ogni categoria, con ricerca e raggruppamento per raggio
// (interstellare, stellare, planetaria, locale). Logica pura sul catalogo missioni 2.0 (cat.missions).
// Il catalogo elenca i MODELLI di missione nei file di gioco, non le offerte vive del mobiGlas.

export const JOBS = [
  { id: 'trasporto', icon: '📦', label: 'Trasporto merci', test: (m) => m.category === 'hauling' },
  { id: 'consegne', icon: '✉', label: 'Consegne e corriere', test: (m) => m.category === 'delivery' },
  { id: 'taglie', icon: '🎯', label: 'Cacciatore di taglie', test: (m) => m.type === 'Bounty Hunter' },
  { id: 'mercenario', icon: '⚔', label: 'Mercenario e combattimento', test: (m) => m.category === 'combat' && m.type !== 'Bounty Hunter' },
  { id: 'mining', icon: '⛏', label: 'Mining', test: (m) => m.category === 'mining' },
  { id: 'recupero', icon: '🛠', label: 'Recupero (salvage)', test: (m) => m.category === 'salvage' },
  { id: 'indagini', icon: '🔎', label: 'Indagini e ricerca', test: (m) => m.category === 'investigation' },
  { id: 'servizi', icon: '⛽', label: 'Servizi, rifornimento, manutenzione', test: (m) => m.category === 'service' },
  { id: 'priorita', icon: '⚡', label: 'Missioni prioritarie', test: (m) => m.category === 'priority' },
  { id: 'raccolta', icon: '🧺', label: 'Raccolta', test: (m) => m.category === 'collection' },
  { id: 'corse', icon: '🏁', label: 'Corse', test: (m) => m.category === 'racing' },
  { id: 'wikelo', icon: '🦎', label: 'Wikelo (scambi)', test: (m) => m.category === 'wikelo' },
  { id: 'altro', icon: '•', label: 'Altro', test: (m) => !['hauling', 'delivery', 'combat', 'mining', 'salvage', 'investigation', 'service', 'priority', 'collection', 'racing', 'wikelo'].includes(m.category) },
];
export const jobOf = (m) => JOBS.find((j) => j.test(m))?.id ?? 'altro';

export const SCOPES = [
  { id: 'interstellare', label: 'Interstellare', hint: 'fra sistemi diversi (passa da un jump point)' },
  { id: 'stellare', label: 'Stellare', hint: 'fra pianeti dello stesso sistema' },
  { id: 'planetaria', label: 'Planetaria', hint: 'attorno a un solo pianeta e alle sue lune' },
  { id: 'locale', label: 'Locale', hint: 'nella stessa città o stazione' },
  { id: 'nd', label: 'Raggio non indicato', hint: 'i file non lo dicono e i luoghi non bastano a dedurlo' },
];
const ROUTE = { Interstellar: 'interstellare', Stellar: 'stellare', Planetary: 'planetaria', Local: 'locale' };

/**
 * Raggio di una missione: prima il dato dei file (route / tipo "Hauling - X" / interstellar),
 * poi dedotto dai luoghi fissi (tutti attorno allo stesso pianeta -> planetaria; pianeti diversi -> stellare).
 * @param planetOf funzione (indice luogo del catalogo) -> id del pianeta, o null
 * @returns {{scope, how:'file'|'luoghi'|null}}
 */
export function scopeOf(m, planetOf = null) {
  if (ROUTE[m.route]) return { scope: ROUTE[m.route], how: 'file' };
  const t = String(m.type ?? '').match(/-\s*(Interstellar|Stellar|Planetary|Local)$/);
  if (t) return { scope: ROUTE[t[1]], how: 'file' };
  if (m.interstellar) return { scope: 'interstellare', how: 'file' };
  if (planetOf) {
    const ids = new Set();
    for (const o of [...(m.objectives ?? []), ...(m.pools ?? [])]) if ((o.ids?.length ?? 0) > 0 && o.ids.length <= 3) o.ids.forEach((i) => ids.add(i));
    const planets = new Set([...ids].map(planetOf));
    if (ids.size >= 2 && !planets.has(null)) return { scope: planets.size === 1 ? 'planetaria' : 'stellare', how: 'luoghi' };
  }
  return { scope: 'nd', how: null };
}

const RANK = { Trainee: 0, Rookie: 1, Junior: 2, Member: 3, Experienced: 4, Senior: 5, Master: 6 };

/**
 * Righe per la pagina: una per gruppo di varianti (stesso modello con piccole differenze),
 * con ricompensa minima-massima, sistemi, grado minimo, merce.
 */
export function jobRows(missions, { job = null, planetOf = null } = {}) {
  const groups = new Map();
  for (const m of missions) {
    const j = jobOf(m); if (job && j !== job) continue;
    const k = m.group ?? m.id;
    let g = groups.get(k);
    if (!g) { g = { id: k, job: j, first: m, list: [], systems: new Set(), rewards: [], cargo: new Set(), companies: new Set() }; groups.set(k, g); }
    g.list.push(m);
    for (const s of m.systems ?? (m.system ? [m.system] : [])) g.systems.add(s);
    const r = m.rewardInfo; if (r?.min != null) g.rewards.push(r.min); if (r?.max != null) g.rewards.push(r.max); if (m.reward != null) g.rewards.push(m.reward);
    for (const o of m.orders ?? []) if (o.cargo) g.cargo.add(o.cargo);
    if (m.company) g.companies.add(m.company);
  }
  return [...groups.values()].map((g) => {
    const m = g.first; const sc = scopeOf(m, planetOf);
    const minRank = g.list.reduce((best, x) => (x.rankIndex != null && (best == null || x.rankIndex < best.rankIndex) ? x : best), null);
    return {
      id: g.id, job: g.job, title: m.title ?? '(senza titolo)', titleStatus: m.titleStatus ?? null, type: m.type ?? null,
      company: m.company ?? null, faction: m.faction ?? null, variants: g.list.length,
      systems: [...g.systems].sort(), scope: sc.scope, scopeHow: sc.how,
      rewardMin: g.rewards.length ? Math.min(...g.rewards) : null, rewardMax: g.rewards.length ? Math.max(...g.rewards) : null,
      rewardKind: m.rewardInfo?.kind ?? null,
      rank: minRank?.rank ?? null, rankIndex: minRank?.rankIndex ?? null,
      cargo: [...g.cargo].sort(), maxBox: m.maxBox ?? null, illegal: g.list.some((x) => x.illegal), shareable: !!m.shareable,
      risk: m.risk?.level ?? null, timeLimit: m.timeLimit ?? null, prereq: m.prereq ?? 0,
      text: [m.title, m.type, m.company, m.faction, ...g.cargo, ...g.systems].filter(Boolean).join(' ').toLowerCase(),
      missions: g.list,
    };
  });
}

/** Ricerca: tutte le parole devono comparire (titolo, tipo, compagnia, merce, sistema). */
export function searchRows(rows, q) {
  const w = String(q ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
  if (!w.length) return rows;
  return rows.filter((r) => w.every((x) => r.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(x)));
}

/** Filtri e ordinamento: per raggio, poi paga massima decrescente. */
export function filterRows(rows, { system = null, scope = null, legal = null } = {}) {
  return rows.filter((r) => (!system || r.systems.includes(system)) && (!scope || r.scope === scope) && (legal == null || (legal ? !r.illegal : r.illegal)));
}
export function groupByScope(rows) {
  const out = SCOPES.map((s) => ({ ...s, rows: [] }));
  const by = new Map(out.map((s) => [s.id, s]));
  for (const r of rows) by.get(r.scope)?.rows.push(r);
  for (const s of out) s.rows.sort((a, b) => (b.rewardMax ?? -1) - (a.rewardMax ?? -1) || a.title.localeCompare(b.title));
  return out.filter((s) => s.rows.length);
}
export function countByJob(missions) {
  const c = Object.fromEntries(JOBS.map((j) => [j.id, 0]));
  const seen = new Set();
  for (const m of missions) { const k = m.group ?? m.id; if (seen.has(k)) continue; seen.add(k); c[jobOf(m)]++; }
  return c;
}
export { RANK };
