// NEGOZIO: cosa puoi comprare con i tuoi aUEC e dove. Prezzi segnalati dalla community (UEX Corp,
// snapshot notturno del sito in data/destinations/market.json); i terminali vengono da dest.json.
// Puro: nessun DOM. Un prezzo segnalato non e' una garanzia: si mostra sempre la data della segnalazione.
import { itemCategory } from '../dest/model.js';

/** Gruppi del NEGOZIO, nell'ordine dei bottoni. */
export const SHOP_GROUPS = [
  ['navi', '🚀 Navi e veicoli'], ['armi_nave', '🔫 Armi delle navi'], ['missili', '🎯 Missili, siluri, bombe'],
  ['componenti', '🛡 Componenti nave'], ['armi_fps', '🔫 Armi personali'], ['armature', '🦺 Armature e tute'],
  ['mining', '⛏ Mining'], ['utili', '🧰 Medicine e attrezzi'], ['altro', '📦 Altro'],
];
const MISSILE = /\bmissile|\btorpedo|\bsiluro|\bbomb\b|\bbombs?\b|missile rack|\brack\b/i;

/** Gruppo NEGOZIO di un articolo UEX (null = da non mostrare: cibo, merci da commercio). */
export function shopGroup(cat, name) {
  const catName = String(cat?.name ?? '');
  if (MISSILE.test(catName) || MISSILE.test(name)) return 'missili';
  const [k] = itemCategory(cat, name);
  switch (k) {
    case 'armi_nave': return 'armi_nave';
    case 'componenti': case 'qd': return 'componenti';
    case 'armi_fps': case 'munizioni': return 'armi_fps';
    case 'armature': case 'caschi': case 'tute': return 'armature';
    case 'mining_eq': case 'mining_laser': return 'mining';
    case 'medico': case 'multitool': case 'tractor': return 'utili';
    case 'veicoli': return 'navi';
    case 'cibo': case 'merci': return null;
    default: return 'altro';
  }
}

const iso = (t) => (t ? new Date(t > 1e12 ? t : t * 1000).toISOString() : null);

/**
 * Catalogo unico: un articolo con tutte le offerte (dove, quanto, quando segnalato).
 * @param market  market.json (items, itemPrices, categories, vehicles, vehiclePrices)
 * @param terminals  dest.json uex.terminals
 * @param placeName  (placeId) -> nome del luogo nella starmap (facoltativo)
 */
export function buildShop({ market, terminals = {}, placeName = () => null }) {
  const out = new Map();
  const offerOf = (termId, price, date) => {
    const t = terminals[termId]; if (!t) return null;
    const place = t.placeId ? placeName(t.placeId) : null;
    return { price, terminal: t.name ?? t.displayname ?? `terminale ${termId}`, terminalId: t.id ?? termId, system: t.system ?? null, place, placeId: t.placeId ?? null, planet: t.moon ?? t.planet ?? null, date: iso(date) };
  };
  const add = (key, base, offer) => {
    if (!offer) return;
    if (!out.has(key)) out.set(key, { ...base, offers: [] });
    out.get(key).offers.push(offer);
  };
  for (const r of market?.itemPrices ?? []) {
    const [itemId, termId, buy, , date] = r; if (!(buy > 0)) continue;
    const it = market.items?.[itemId]; if (!it) continue;
    const cat = market.categories?.[it[1]] ?? null;
    const group = shopGroup(cat, it[0]); if (!group) continue;
    add(`i${itemId}`, { key: `i${itemId}`, name: it[0], group, cat: cat?.name ?? null }, offerOf(termId, buy, date));
  }
  for (const r of market?.vehiclePrices ?? []) {
    const [vehId, termId, buy, date] = r; if (!(buy > 0)) continue;
    const v = market.vehicles?.[vehId] ?? [`veicolo ${vehId}`, null, null];
    add(`v${vehId}`, { key: `v${vehId}`, name: v[0], group: 'navi', cat: v[1] ?? 'Navi', scu: v[2] ?? null }, offerOf(termId, buy, date));
  }
  const items = [...out.values()];
  for (const x of items) {
    x.offers.sort((a, b) => a.price - b.price);
    x.min = x.offers[0].price; x.max = x.offers.at(-1).price;
  }
  return { items, hasShips: (market?.vehiclePrices ?? []).length > 0, fetchedAt: market?.meta?.fetchedAt ?? null };
}

/** Parole italiane -> nomi inglesi del gioco, per la ricerca. */
const IT_EN = [['nave', 'ship'], ['missil', 'missile'], ['silur', 'torpedo'], ['bomb', 'bomb'], ['scud', 'shield'], ['generator', 'power plant'], ['raffredd', 'cooler'],
  ['cannon', 'cannon'], ['mitragl', 'repeater'], ['fucil', 'rifle'], ['pistol', 'pistol'], ['cecchin', 'sniper'], ['casc', 'helmet'], ['armatur', 'armor'], ['tuta', 'undersuit'],
  ['medic', 'med'], ['laser', 'laser'], ['quantum', 'quantum'], ['torrett', 'turret']];
function queryKeys(q) {
  const t = String(q ?? '').toLowerCase().trim(); if (!t) return [];
  const keys = [t];
  for (const [it, en] of IT_EN) if (t.startsWith(it) || it.startsWith(t)) keys.push(en);
  return keys;
}

/**
 * Elenco filtrato per lo schermo.
 * @param o.balance aUEC disponibili (null = non so)
 * @param o.mode 'posso' (solo quello che posso comprare), 'quasi' (mi manca poco: fino al 25%), 'tutto'
 * @param o.system 'stanton' | 'pyro' | 'nyx' | '' (prezzi solo da quel sistema)
 * @param o.sort 'caro' (piu' caro che posso permettermi prima), 'economico', 'nome'
 */
export function shopView(shop, { balance = null, group = '', q = '', system = '', mode = 'posso', sort = 'caro', limit = 150 } = {}) {
  const keys = queryKeys(q);
  const rows = [];
  for (const x of shop.items) {
    if (group && x.group !== group) continue;
    if (keys.length && !keys.some((k) => x.name.toLowerCase().includes(k) || String(x.cat ?? '').toLowerCase().includes(k))) continue;
    const offers = system ? x.offers.filter((o) => o.system === system) : x.offers;
    if (!offers.length) continue;
    const best = offers[0].price;
    const missing = balance == null ? null : Math.max(0, best - balance);
    if (balance != null && mode === 'posso' && missing > 0) continue;
    if (balance != null && mode === 'quasi' && (missing === 0 || missing > balance * 0.25)) continue;
    rows.push({ ...x, offers, best, missing, canBuy: balance == null ? null : missing === 0, left: balance == null ? null : balance - best });
  }
  const by = { caro: (a, b) => b.best - a.best, economico: (a, b) => a.best - b.best, nome: (a, b) => a.name.localeCompare(b.name) }[sort] ?? ((a, b) => b.best - a.best);
  rows.sort(by);
  return { rows: rows.slice(0, limit), total: rows.length };
}

/** Quanti articoli per gruppo (con gli stessi filtri tranne il gruppo): i numeri sui bottoni. */
export function groupCounts(shop, opts) {
  const n = {};
  for (const [g] of SHOP_GROUPS) n[g] = shopView(shop, { ...opts, group: g, limit: 0 }).total;
  return n;
}
