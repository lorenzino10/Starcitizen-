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

/**
 * PORTAFOGLIO AUTOMATICO (telemetria LIVE): unisce i movimenti registrati dal ponte (tabella saldo,
 * dal piu' vecchio al piu' nuovo) al registro. Ogni riga del ponte entra una volta sola (gid); se il
 * ponte capisce il motivo dopo (rifornimento, riparazione) la riga si aggiorna. Il saldo diventa quello
 * del gioco. Le righe che scrivi tu restano.
 * @returns true se e' cambiato qualcosa
 */
export function mergeGameMoves(w, rows) {
  if (!Array.isArray(rows) || !rows.length) return false;
  const byGid = new Map(w.log.filter((m) => m.gid != null).map((m) => [m.gid, m]));
  let changed = false;
  for (const r of [...rows].sort((a, b) => a.t_ms - b.t_ms || a.id - b.id)) {
    const why = `${r.motivo ?? (r.delta == null ? 'saldo letto dal gioco' : r.delta > 0 ? 'entrata' : 'spesa')}${r.luogo ? ` · ${r.luogo}` : ''} 📡`;
    const old = byGid.get(r.id);
    if (old) { if (old.why !== why) { old.why = why; changed = true; } continue; }
    // stesso saldo gia' preso al volo dalla vista LIVE (noteGameBalance): gli do il gid, niente doppione
    const quick = w.log.findLast((m) => m.source === 'gioco' && m.gid == null && m.value === r.valore && Math.abs(Date.parse(m.at) - r.t_ms) < 5 * 60000);
    if (quick) { quick.gid = r.id; quick.why = why; if (r.delta != null) { quick.delta = r.delta; quick.kind = r.delta > 0 ? 'entrata' : 'uscita'; } byGid.set(r.id, quick); changed = true; continue; }
    const at = new Date(r.t_ms).toISOString();
    if (w.at && at < w.at && w.balance != null) continue; // piu' vecchio del registro attuale: solo storia del ponte
    const kind = r.delta == null ? 'saldo' : r.delta > 0 ? 'entrata' : 'uscita';
    const delta = r.delta ?? (w.balance == null ? null : r.valore - w.balance);
    push(w, { at, kind, delta, value: r.valore, why, gid: r.id, source: 'gioco' });
    w.balance = r.valore; changed = true;
  }
  return changed;
}

/**
 * SALDO SEMPRE SALVATO: il saldo che il gioco manda nella vista LIVE entra subito nel portafoglio,
 * anche prima che il ponte scriva la riga (o se la rilettura del registro non riesce).
 * @returns true se e' cambiato qualcosa
 */
export function noteGameBalance(w, value, { luogo = null, now = Date.now() } = {}) {
  const v = Math.round(Number(value));
  if (!Number.isFinite(v) || v <= 0 || v === w.balance) return false; // 0 = gioco in caricamento
  const delta = w.balance == null ? null : v - w.balance;
  push(w, { at: new Date(now).toISOString(), kind: delta == null ? 'saldo' : delta > 0 ? 'entrata' : 'uscita', delta, value: v,
    why: `saldo letto dal gioco${luogo ? ` · ${luogo}` : ''} 📡`, source: 'gioco' });
  w.balance = v;
  return true;
}

/** Il saldo arriva dal gioco (ultimo movimento dal ponte)? */
export const fromGame = (w) => w.log.at(-1)?.source === 'gioco';
