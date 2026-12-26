// Stato del PIANO DI VOLO nel localStorage del browser (chiave navcom.flight.v1).
// Contiene solo dati inseriti da te: contratti, partenza, nave. Ogni "FATTO" salva prima una copia
// per poter annullare (massimo 30 passi).
const KEY = 'navcom.flight.v1';
const UNDO_MAX = 30;

export const DEFAULT_SHIP = { name: 'Drake Ironclad', cap: 2200 };
export const emptyFlight = () => ({ start: null, ship: { ...DEFAULT_SHIP }, capLimit: true, fullPct: 90, unloadV: 2, contracts: [], history: [] });
export const FULL_PCTS = [100, 95, 90, 85, 80, 75];

export function loadFlight(storage = globalThis.localStorage) {
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (s && Array.isArray(s.contracts)) {
      const out = { ...emptyFlight(), ...s, history: Array.isArray(s.history) ? s.history : [] };
      // 4.4.0: scarico automatico acceso una volta per tutti (richiesta del 26/12); poi resta la tua scelta
      if (!(s.unloadV >= 1)) { out.capLimit = true; out.fullPct = 90; }
      // 4.5.0: nave di partenza Drake Ironclad una volta per tutti (richiesta del 26/12); poi resta la tua scelta
      if (!(s.unloadV >= 2)) {
        out.ship = { ...DEFAULT_SHIP };
        if (out.timing && !out.timing.driveSetByUser) { const { drive, ...t } = out.timing; out.timing = t; }
      }
      out.unloadV = 2;
      return out;
    }
  } catch { /* stato rovinato: si riparte vuoti */ }
  return emptyFlight();
}
export function saveFlight(s, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(s)); } catch { /* spazio pieno o privato: il piano resta in memoria */ }
}
/** Copia per ANNULLA (senza la storia stessa). */
export function pushUndo(s) {
  const { history, ...rest } = s;
  s.history = [...(history ?? []), JSON.stringify(rest)].slice(-UNDO_MAX);
}
export function popUndo(s) {
  const h = s.history ?? []; if (!h.length) return s;
  const prev = JSON.parse(h[h.length - 1]);
  return { ...emptyFlight(), ...prev, history: h.slice(0, -1) };
}
export const newId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * Segna come fatta una tappa del piano: le merci caricate diventano "in stiva" con gli SCU reali
 * (quelli scritti da te o, se non li hai cambiati, la quantita' del piano), quelle scaricate "consegnate".
 * La tappa diventa la nuova partenza. Modifica `s` sul posto.
 * @param step tappa di planFlight; actual = Map "contract|pickupIdx" -> SCU reali caricati
 */
export function markStepDone(s, step, actual = new Map()) {
  pushUndo(s);
  const byId = new Map(s.contracts.map((c) => [c.id, c]));
  for (const x of step.load) {
    const p = byId.get(x.contract)?.pickups?.[x.pickupIdx]; if (!p) continue;
    const k = `${x.contract}|${x.pickupIdx}`;
    const v = actual.has(k) ? actual.get(k) : x.scu;
    p.loaded = (Number(p.loaded) || 0) + (Number.isFinite(+v) ? +v : 0);
  }
  for (const x of step.unload) {
    const p = byId.get(x.contract)?.pickups?.[x.pickupIdx]; if (p) p.delivered = true;
  }
  for (const c of s.contracts) c.done = c.pickups.length > 0 && c.pickups.every((p) => p.delivered);
  s.start = { id: step.place, name: step.placeName ?? null };
  return s;
}
