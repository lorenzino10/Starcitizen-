// TELEMETRIA LIVE: conti puri sui dati del ponte (nessun DOM, testabili con node).
// Il ponte manda la "vista" (telemetria/navcom_tm/vista.py) e il registro dei salti quantum.
import { jumpTime } from '../core/qtdrive.js';

const SYSTEMS = { stanton: 'stanton', pyro: 'pyro', nyx: 'nyx' };
const median = (xs) => { const a = [...xs].sort((x, y) => x - y); const n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
export const normShip = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Sistema NAVCOM dal primo nome della catena del gioco ("Stanton" -> 'stanton'). */
export function systemOf(luogo) {
  const s = String(luogo?.[0]?.nome ?? luogo?.[0]?.id ?? '').toLowerCase();
  return Object.keys(SYSTEMS).find((k) => s.includes(k)) ?? null;
}

/**
 * Luogo NAVCOM per la catena del gioco (dal piu' interno verso l'esterno, il sistema escluso).
 * @returns {{place, exact:boolean, name:string}|null} exact = trovato il luogo piu' interno
 */
export function matchPlace(geo, luogo) {
  if (!geo || !Array.isArray(luogo) || luogo.length < 2) return null;
  const sys = systemOf(luogo);
  for (let i = luogo.length - 1; i >= 1; i--) {
    const name = luogo[i]?.nome; if (!name) continue;
    const r = geo.resolve(name, sys);
    if (r?.place) return { place: r.place, exact: i === luogo.length - 1, name };
  }
  return null;
}

/** Salti utili per le misure: completi, della nave scelta, piu' lunghi di 1 Gm. */
function usable(salti, ship) {
  const k = normShip(ship);
  return (salti ?? []).filter((s) => s.completo && s.distanza_m > 1e9 && s.durata_s > 0 && (!k || normShip(s.nave).includes(k) || k.includes(normShip(s.nave))));
}

/**
 * Taratura dei tempi quantum: mediana di (durata vera / durata del modello) sui tuoi salti.
 * Serve almeno 3 salti; il fattore resta fra 0.5 e 2 (oltre e' un dato sbagliato, non un drive).
 */
export function calibrate(salti, ship, drive) {
  if (!(drive?.vmax > 0)) return { factor: 1, n: 0 };
  const r = usable(salti, ship).map((s) => s.durata_s / jumpTime(s.distanza_m, drive)).filter((x) => Number.isFinite(x) && x > 0.5 && x < 2);
  return r.length >= 3 ? { factor: Math.round(median(r) * 1000) / 1000, n: r.length } : { factor: 1, n: r.length };
}

/** Consumo di carburante quantum misurato: frazione del serbatoio per Gm (mediana). */
export function fuelRate(salti, ship) {
  const r = usable(salti, ship).filter((s) => s.qt_inizio != null && s.qt_fine != null && s.qt_inizio > s.qt_fine)
    .map((s) => (s.qt_inizio - s.qt_fine) / (s.distanza_m / 1e9));
  return r.length ? { perGm: median(r), n: r.length } : { perGm: null, n: 0 };
}

/**
 * Autonomia: ce la fai con il carburante che hai?
 * @param fuel frazione 0..1 dal gioco; rate.perGm consumo misurato; meters quantum rimasti nel piano
 */
export function autonomy({ fuel, rate, meters }) {
  if (fuel == null || !(rate?.perGm > 0)) return { known: false };
  const rangeGm = fuel / rate.perGm;
  const needGm = (meters ?? 0) / 1e9;
  return { known: true, rangeGm, needGm, ok: rangeGm >= needGm * 1.1, tight: rangeGm >= needGm && rangeGm < needGm * 1.1 };
}

/** Velocita' media di un salto in Mm/s. */
export const speedMms = (s) => (s?.distanza_m > 0 && s?.durata_s > 0 ? s.distanza_m / s.durata_s / 1e6 : null);

/**
 * Stato della tappa corrente del piano in base a dove sei e cosa fai.
 *  - 'arrivato': sei nel luogo della prima tappa;
 *  - 'partito': eri arrivato e adesso sei in quantum verso altro (la tappa si puo' chiudere da sola).
 * @param memo oggetto che il chiamante conserva fra un frame e l'altro
 */
export function stepTracker(memo, { stepPlace, herePlace, qtState }) {
  if (!stepPlace) { memo.arrivedAt = null; return null; }
  if (herePlace && herePlace === stepPlace && qtState !== 'in_viaggio') { memo.arrivedAt = stepPlace; return 'arrivato'; }
  if (memo.arrivedAt === stepPlace && qtState === 'in_viaggio') { memo.arrivedAt = null; return 'partito'; }
  return memo.arrivedAt === stepPlace ? 'arrivato' : null;
}

/** "1:14", "12:05", "1 h 02" per un'ETA in secondi. */
export function fmtEta(s) {
  if (s == null || !Number.isFinite(s)) return '—';
  s = Math.max(0, Math.round(s));
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Indirizzo del ponte: stessa origine se la pagina arriva dal ponte, altrimenti il PC (127.0.0.1:8765). */
export function bridgeBase(loc = globalThis.location, storage = globalThis.localStorage) {
  let o = null; try { o = storage?.getItem('navcom.ponte'); } catch { /* */ }
  if (o) return o.replace(/\/$/, '');
  if (!loc || /github\.io$/i.test(loc.hostname) || loc.protocol === 'file:') return 'http://127.0.0.1:8765';
  return '';
}
