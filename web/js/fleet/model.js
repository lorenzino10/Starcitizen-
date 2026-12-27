// LE MIE NAVI: dove hai lasciato ogni nave. Le righe arrivano dal ponte telemetria (si segnano da sole
// quando scendi) o le scrivi tu. Copia in localStorage navcom.fleet.v1: si vede anche a ponte spento;
// quelle scritte a ponte spento restano "solo qui" e passano al ponte appena si collega.
const KEY = 'navcom.fleet.v1';

export const STATI = [
  ['a terra', '🅿', 'parcheggiata'],
  ["nell'hangar", '🏠', "nell'hangar / ASOP"],
  ['nello spazio', '🛰', 'ferma nello spazio'],
  ['in movimento', '💨', 'lasciata in movimento'],
  ['gioco chiuso a bordo', '⏻', 'gioco chiuso a bordo'],
  ['distrutta', '💥', 'distrutta: da reclamare'],
  ['a bordo', '🧑‍🚀', 'ci sei sopra adesso'],
];
const BY = new Map(STATI.map(([k, i, l]) => [k, { icon: i, label: l }]));
export const statoInfo = (s) => BY.get(s) ?? { icon: '❔', label: s ?? '?' };
export const MANUAL_STATES = STATI.filter(([k]) => !['a bordo', 'gioco chiuso a bordo', 'in movimento'].includes(k));

export const emptyFleet = () => ({ rows: [], local: [], at: null });

export function loadFleet(st = globalThis.localStorage) {
  try {
    const f = JSON.parse(st?.getItem(KEY) ?? 'null');
    if (f && typeof f === 'object') return { ...emptyFleet(), ...f, rows: Array.isArray(f.rows) ? f.rows : [], local: Array.isArray(f.local) ? f.local : [] };
  } catch { /* rovinato */ }
  return emptyFleet();
}
export function saveFleet(f, st = globalThis.localStorage) {
  try { st?.setItem(KEY, JSON.stringify({ rows: f.rows.slice(0, 500), local: f.local.slice(0, 200), at: f.at })); } catch { /* */ }
}

/** Chiave di una nave: la classe del gioco se c'e', se no il nome (maiuscole e spazi non contano). */
export const shipKey = (r) => String(r.classe || r.nave || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Una riga scritta a mano a ponte spento (id locale "L…"). */
export function addLocal(f, { nave, luogo, stato = 'a terra', nota = '' }, now = Date.now()) {
  const n = String(nave ?? '').trim(); const l = String(luogo ?? '').trim();
  if (!n) throw new Error('Scrivi il nome della nave.');
  if (!l) throw new Error('Scrivi dove l\'hai lasciata.');
  const row = { id: `L${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, t_ms: now, nave: n.slice(0, 80), classe: n.slice(0, 80),
    luogo_nome: l.slice(0, 120), catena: l.slice(0, 200), stato: MANUAL_STATES.some(([k]) => k === stato) ? stato : 'a terra',
    fonte: 'a mano', nota: String(nota ?? '').trim().slice(0, 200) || null, solo_qui: true };
  f.local = [row, ...f.local];
  return row;
}

/** Tutte le righe (ponte + solo qui), dalla piu' recente. */
export function allRows(f) {
  return [...f.local, ...f.rows].sort((a, b) => (b.t_ms ?? 0) - (a.t_ms ?? 0));
}

/** Una scheda per nave: l'ultimo posto noto e la storia dei posti di prima. `now` = nave in cui sei adesso (dal LIVE). */
export function fleetView(rows, { now = null, q = '' } = {}) {
  const m = new Map();
  const list = now ? [now, ...rows.filter((r) => r.stato !== 'a bordo')] : rows;
  for (const r of [...list].sort((a, b) => (b.t_ms ?? 0) - (a.t_ms ?? 0))) {
    const k = shipKey(r); if (!k) continue;
    if (!m.has(k)) m.set(k, { key: k, last: r, history: [] });
    else m.get(k).history.push(r);
  }
  const needle = String(q).trim().toLowerCase();
  return [...m.values()].filter((s) => !needle || [s.last.nave, s.last.luogo_nome, s.last.catena, s.last.nota].some((x) => String(x ?? '').toLowerCase().includes(needle)));
}

/** La nave in cui sei adesso, dalla vista LIVE (stessa forma delle righe del ponte). */
export function rowFromVista(v, t = Date.now()) {
  const n = v?.nave; if (!n || v.gioco !== 'in_gioco') return null;
  const luogo = v.io?.luogo ?? []; const dove = luogo.at(-1) ?? {};
  return { id: null, t_ms: t, nave: n.nome ?? n.classe, classe: n.classe ?? n.nome, costruttore: n.costruttore ?? null, luogo_id: dove.id ?? null,
    luogo_nome: dove.nome ?? null, catena: luogo.map((x) => x.nome).join(' › ') || null, stato: 'a bordo', fonte: 'gioco', nota: null };
}

/** "3 min fa", "2 h fa", "ieri", "5 giorni fa". */
export function ago(t, now = Date.now()) {
  if (!t) return '';
  const s = Math.max(0, (now - t) / 1000);
  if (s < 90) return 'adesso';
  if (s < 3600) return `${Math.round(s / 60)} min fa`;
  if (s < 86400) return `${Math.round(s / 3600)} h fa`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'ieri' : `${d} giorni fa`;
}

/** Dove: il luogo piu' interno, e "spazio aperto" se il gioco dice solo il sistema. */
export function whereText(r) {
  const parts = String(r.catena ?? '').split(' › ').filter(Boolean);
  if (r.luogo_nome && parts.length > 1) return { main: r.luogo_nome, chain: parts.slice(0, -1).join(' › ') };
  if (parts.length === 1 && r.fonte === 'gioco') return { main: `spazio aperto (${parts[0]})`, chain: '' };
  return { main: r.luogo_nome ?? parts.at(-1) ?? 'posto sconosciuto', chain: '' };
}
