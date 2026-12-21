// PORTAFOGLIO: i tuoi aUEC, scritti da te (o letti da una foto del mobiGlas) e aggiornati quando
// incassi la paga di un contratto del PIANO DI VOLO. localStorage navcom.wallet.v1, solo in questo
// browser. Ogni movimento resta in un registro (ultimi 200) per capire da dove viene il saldo.
const KEY = 'navcom.wallet.v1';
const LOG_MAX = 200;

export const emptyWallet = () => ({ balance: null, at: null, log: [] });

export function loadWallet(st = globalThis.localStorage) {
  try {
    const w = JSON.parse(st?.getItem(KEY) ?? 'null');
    if (w && typeof w === 'object') return { ...emptyWallet(), ...w, log: Array.isArray(w.log) ? w.log : [] };
  } catch { /* rovinato: si riparte */ }
  return emptyWallet();
}
export function saveWallet(w, st = globalThis.localStorage) {
  try { st?.setItem(KEY, JSON.stringify(w)); } catch { /* spazio pieno o navigazione privata */ }
  try { globalThis.dispatchEvent?.(new CustomEvent('navcom:wallet', { detail: w })); } catch { /* fuori dal browser */ }
}
function push(w, entry) { w.log = [...w.log, entry].slice(-LOG_MAX); w.at = entry.at; }

/** Saldo scritto da te o letto dal mobiGlas: sostituisce quello di prima. */
export function setBalance(w, value, why = 'saldo aggiornato', now = Date.now()) {
  const v = Math.round(Number(value));
  if (!Number.isFinite(v) || v < 0) throw new Error('saldo non valido');
  push(w, { at: new Date(now).toISOString(), kind: 'saldo', value: v, delta: w.balance == null ? null : v - w.balance, why });
  w.balance = v;
  return w;
}
/** Entrata (+) o uscita (-). Senza saldo di partenza il saldo diventa il movimento stesso solo se positivo. */
export function addMoney(w, delta, why, now = Date.now()) {
  const d = Math.round(Number(delta));
  if (!Number.isFinite(d) || d === 0) return w;
  const base = w.balance ?? 0;
  push(w, { at: new Date(now).toISOString(), kind: d > 0 ? 'entrata' : 'uscita', delta: d, why, value: Math.max(0, base + d) });
  w.balance = Math.max(0, base + d);
  return w;
}
/** Annulla l'ultimo movimento (anche un saldo scritto per errore). */
export function undoLast(w) {
  const last = w.log.at(-1); if (!last) return w;
  w.log = w.log.slice(0, -1);
  const prev = w.log.at(-1);
  w.balance = prev ? prev.value : (last.kind === 'saldo' ? null : (w.balance ?? 0) - (last.delta ?? 0));
  w.at = prev?.at ?? null;
  return w;
}
