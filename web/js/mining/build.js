// MINING: dati dai file di gioco (scunpacked-data resources/locations.json + resources/resources.json).
// locations.json: per ogni "provider" (pianeta, luna, punto di Lagrange, fascia, grotta) i gruppi di
// depositi con la probabilita' del gruppo e quella relativa di ogni tipo di roccia, con la composizione
// (elemento, % minima e massima nella roccia) valida in quel luogo.
// Qui si tiene solo il mining (nave, veicolo ROC, a mano). Nessun valore inventato: probabilita' e
// percentuali sono quelle dei file; il prezzo di vendita non c'e' (nessuna fonte collegata).

export const METHODS = {
  nave: { label: 'Nave (Prospector, MOLE, Golem…)', short: 'NAVE', match: /^spaceship[_ ]?mineables$/i },
  roc: { label: 'Veicolo (ROC, ROC-DS)', short: 'ROC', match: /^groundvehicle[_ ]?mineables$/i },
  mano: { label: 'A mano (multitool, Pyro RYT)', short: 'A MANO', match: /^fps[_ ]?mineables$/i },
};
export const methodOf = (groupName) => Object.entries(METHODS).find(([, m]) => m.match.test(String(groupName).trim()))?.[0] ?? null;

const TYPE_LABEL = { planet: 'pianeta', moon: 'luna', lagrange: 'punto di Lagrange', belt: 'fascia di asteroidi', cluster: 'ammasso di asteroidi', cave: 'grotta', special: 'luogo speciale', star: 'stella', unknown: 'luogo' };
export const typeLabel = (t) => TYPE_LABEL[t] ?? t ?? 'luogo';

/** Nome leggibile di un elemento dalla chiave dei file ("Raw_Quantanium" -> "Quantanium"). */
export function cleanElement(name, key) {
  let n = String(name ?? '').trim();
  if (!n || /placeholder/i.test(n)) n = String(key ?? '').replace(/^raw_?/i, '').replace(/_/g, ' ');
  return n.replace(/\s*\((raw|r|ore)\)\s*$/i, '').replace(/\s+Ore$/i, '').replace(/^Raw\s+/i, '').trim();
}

/**
 * @param locations contenuto di resources/locations.json
 * @param resources contenuto di resources/resources.json
 * @returns {{meta, elements:{key:{name}}, places:[{name,type,system,parent,objects:[uuid], groups:[{method,prob,deposits:[{rock,rel,elements:[{key,min,max}]}]}]}]}}
 */
export function buildMining(locations, resources, { patch = null, fetchedAt = null } = {}) {
  const res = new Map((resources ?? []).map((r) => [r.UUID, r]));
  const elements = {};
  for (const r of resources ?? []) for (const p of r.Composition?.Parts ?? []) if (p.Key) elements[p.Key] ??= { name: cleanElement(p.Name, p.Key) };
  const places = [];
  for (const prov of locations ?? []) {
    const groups = [];
    for (const g of prov.Groups ?? []) {
      const method = methodOf(g.GroupName); if (!method) continue;
      const deps = (g.Deposits ?? []).filter((d) => d.RelativeProbability > 0);
      const sum = deps.reduce((n, d) => n + d.RelativeProbability, 0) || 1;
      const deposits = deps.map((d) => {
        const r = res.get(d.ResourceUUID);
        const parts = d.ResourceQualities?.length ? d.ResourceQualities.map((q) => ({ key: q.ResourceKey, min: q.MinPercentage, max: q.MaxPercentage }))
          : (r?.Composition?.Parts ?? []).map((q) => ({ key: q.Key, min: q.MinPercentage, max: q.MaxPercentage }));
        // lo stesso elemento puo' comparire due volte (due fasce di qualita'): si uniscono le percentuali
        const byKey = new Map();
        for (const q of parts) {
          if (!q.key) continue;
          const e = byKey.get(q.key); if (!e) byKey.set(q.key, { key: q.key, min: q.min ?? null, max: q.max ?? null });
          else { e.min = Math.min(e.min ?? Infinity, q.min ?? Infinity); e.max = Math.max(e.max ?? 0, q.max ?? 0); }
        }
        const rockName = r?.Composition?.DepositName && !/placeholder/i.test(r.Composition.DepositName) ? cleanElement(r.Composition.DepositName) : cleanElement(null, r?.Key ?? 'roccia');
        return { rock: rockName, key: r?.Key ?? null, rel: +(d.RelativeProbability / sum).toFixed(4), elements: [...byKey.values()] };
      }).sort((a, b) => b.rel - a.rel);
      if (deposits.length) groups.push({ method, prob: g.GroupProbability ?? null, deposits });
    }
    if (!groups.length) continue;
    const locs = prov.Locations ?? [];
    // un provider puo' valere per molti luoghi (es. 52 basi minerarie nei Lagrange): si tiene un'unica voce
    const first = locs[0] ?? {};
    places.push({
      id: prov.Provider?.UUID ?? first.Key, provider: prov.Provider?.Name ?? null,
      name: locs.length > 1 ? groupName(locs, prov.Provider?.Name) : (first.Name ?? first.Key ?? '?'),
      type: first.Type ?? 'unknown', system: String(first.System ?? '').toLowerCase() || null,
      parent: first.Location ?? null,
      spots: locs.map((l) => ({ name: l.Name ?? l.Key, object: l.Object ?? null, type: l.Type ?? null })),
      groups,
    });
  }
  places.sort((a, b) => (a.system ?? '').localeCompare(b.system ?? '') || a.name.localeCompare(b.name));
  return { meta: { source: 'scunpacked-data resources/locations.json + resources.json', patch, fetchedAt, places: places.length, elements: Object.keys(elements).length }, elements, places };
}
const BODY_CODE = { Stanton1: 'Hurston', Stanton2: 'Crusader', Stanton3: 'ArcCorp', Stanton4: 'microTech', Pyro1: 'Pyro I', Pyro2: 'Pyro II', Pyro3: 'Pyro III', Pyro4: 'Pyro IV', Pyro5: 'Pyro V', Pyro6: 'Pyro VI', Nyx1: 'Nyx I', Nyx2: 'Nyx II', Nyx3: 'Nyx III' };
/** "Stanton2b" -> "Crusader", "Pyro5" -> "Pyro V": nome del corpo di riferimento dal codice dei file. */
export const bodyFromCode = (c) => { const m = String(c ?? '').match(/^(Stanton|Pyro|Nyx)(\d)/i); return m ? BODY_CODE[`${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}${m[2]}`] ?? null : null; };
function groupName(locs, provider = '') {
  const types = [...new Set(locs.map((l) => l.Type))];
  const sys = [...new Set(locs.map((l) => l.System))].join('/');
  const names = locs.map((l) => l.Name ?? l.Key);
  const pv = String(provider ?? '');
  if (/aaronhalo/i.test(pv)) return `Aaron Halo (${locs.length} basi minerarie)`;
  if (/deepspace/i.test(pv)) return `Asteroidi nello spazio profondo di ${sys} (${locs.length} punti)`;
  if (types.length === 1 && types[0] === 'cave') {
    const kind = /acidic/i.test(pv) ? 'acide' : /sand/i.test(pv) ? 'di sabbia' : /rock/i.test(pv) ? 'di roccia' : '';
    const occ = /unoccupied/i.test(pv) ? 'libere' : /occupied/i.test(pv) ? 'con nemici' : '';
    return `Grotte ${[kind, occ].filter(Boolean).join(' ')} (${sys}, ${locs.length})`;
  }
  if (types.length === 1 && types[0] === 'lagrange') return `Lagrange ${names.length <= 6 ? names.join(', ') : `${sys} (${names.length})`}`;
  return `${names[0]} e altri ${locs.length - 1}`;
}

/**
 * Dove trovo un elemento: per ogni luogo e metodo, probabilita' che una roccia del gruppo lo contenga
 * (somma delle probabilita' relative delle rocce che lo hanno) e % massima nella roccia.
 */
export function findOre(db, key, { method = null, system = null } = {}) {
  const out = [];
  for (const p of db.places) {
    if (system && p.system !== system) continue;
    for (const g of p.groups) {
      if (method && g.method !== method) continue;
      const hits = g.deposits.filter((d) => d.elements.some((e) => e.key === key));
      if (!hits.length) continue;
      const share = hits.reduce((n, d) => n + d.rel, 0);
      const maxPct = Math.max(...hits.flatMap((d) => d.elements.filter((e) => e.key === key).map((e) => e.max ?? 0)));
      out.push({ place: p, method: g.method, groupProb: g.prob, share, maxPct, rocks: hits.map((d) => d.rock) });
    }
  }
  return out.sort((a, b) => b.share - a.share || (b.groupProb ?? 0) - (a.groupProb ?? 0) || b.maxPct - a.maxPct);
}

/** Elementi presenti nei dati di mining, ordinati per nome, con quanti luoghi li hanno. */
export function oreList(db) {
  const count = new Map();
  for (const p of db.places) for (const g of p.groups) for (const d of g.deposits) for (const e of d.elements) {
    if (!count.has(e.key)) count.set(e.key, new Set()); count.get(e.key).add(p.id);
  }
  return [...count].map(([key, s]) => ({ key, name: db.elements[key]?.name ?? cleanElement(null, key), places: s.size }))
    .filter((e) => !/inert/i.test(e.key)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Avviso se i dati estratti sono piu' vecchi della 5.0 (LIVE dal 18/12/2026). */
export function staleNote(patch) {
  const m = String(patch ?? '').match(/^(\d+)\./);
  return m && +m[1] < 5 ? `Il gioco è alla 5.0 (Nyx I e nuove zone), ma i file estratti pubblici sono ancora alla ${String(patch).split('-')[0]}: il sito si aggiorna da solo ogni notte appena escono quelli nuovi.` : '';
}
