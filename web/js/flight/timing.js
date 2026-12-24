// TEMPI DEL PIANO DI VOLO: quanto dura ogni tratta e ogni sosta, all'orario in cui la fai.
//  - Quantum: modello a due stadi di core/qtdrive.js con i parametri del drive dai file di gioco
//    (velocita' max, ingaggio, accelerazioni) + spool del drive + allineamento (stima tua).
//  - Salto fra sistemi: durata del tunnel NON nei file -> minuti scritti da te (stima).
//  - Luoghi a terra (citta', basi): girano col pianeta. La posizione e' quella all'ORARIO DI ARRIVO,
//    dalla rotazione reale dei corpi (VerseTime/Murphy, vedi atlas/scene3d.js); si aggiungono i minuti
//    di discesa e risalita. Stazioni e punti di Lagrange sono fermi (in SC i pianeti non orbitano).
//  - Sosta: minuti per fermata (atterraggio, ascensore merci, carico, decollo), stima tua.
import { jumpTime } from '../core/qtdrive.js';
import { rotationAngle, rotateZ, localSun } from '../atlas/scene3d.js';
import { gatewayIn } from './route.js';

export const TIMING_DEFAULTS = { alignS: 20, stopMin: 10, surfaceMin: 4, jumpMin: 5 };
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * @param geo   Geo dell'atlante (serve surface() per sapere se un luogo e' a terra e su quale corpo)
 * @param drive profilo {vmax, ve, a1, a2, spool}
 * @param qtFactor moltiplicatore della durata quantum misurato sui tuoi salti (1 = nessuna taratura)
 */
export function makeTimeModel({ geo, drive, alignS = TIMING_DEFAULTS.alignS, stopMin = TIMING_DEFAULTS.stopMin, surfaceMin = TIMING_DEFAULTS.surfaceMin, jumpMin = TIMING_DEFAULTS.jumpMin, qtFactor = 1 }) {
  if (!(drive?.vmax > 0)) return null;
  const places = geo.places;
  const surf = new Map();
  const bodyOf = (p) => {
    if (!surf.has(p.id)) { const s = typeof geo.surface === 'function' ? geo.surface(p.id) : null; surf.set(p.id, s?.ok ? s.body : null); }
    return surf.get(p.id);
  };
  const isSurface = (p) => !!bodyOf(p);
  /** Posizione all'istante t: ruotata col corpo se a terra e la rotazione e' nota, altrimenti quella dei file. */
  const posAt = (p, t) => {
    const b = bodyOf(p); if (!b) return p.pos;
    const a = rotationAngle(b.system, b.name, t);
    return a == null ? p.pos : rotateZ(p.pos, b.pos, a);
  };
  const rotKnown = (p) => { const b = bodyOf(p); return !b || rotationAngle(b.system, b.name, 0) != null; };
  // qtFactor: taratura dai tuoi salti veri (telemetria LIVE), 1 = modello dei file di gioco
  const qt = (d) => (d > 1 ? alignS + (drive.spool ?? 0) + jumpTime(d, drive) * (qtFactor > 0 ? qtFactor : 1) : 0);

  // tratta senza luoghi a terra: non dipende dall'orario, si memorizza
  const cache = new Map();
  function segments(a, pa, b, pb) {
    if (a.system === b.system) return { segs: [d3(pa, pb)], jumps: 0, via: [] };
    let best = null;
    const tryPath = (systems) => {
      const segs = []; const via = []; let cur = pa;
      for (let i = 0; i < systems.length - 1; i++) {
        const out = gatewayIn(places, systems[i], systems[i + 1]); const inn = gatewayIn(places, systems[i + 1], systems[i]);
        if (!out || !inn) return;
        segs.push(d3(cur, out.pos)); via.push(out, inn); cur = inn.pos;
      }
      segs.push(d3(cur, pb));
      const jumps = systems.length - 1;
      const s = segs.reduce((n, d) => n + qt(d), 0) + jumps * jumpMin * 60;
      if (!best || s < best.s) best = { segs, jumps, via, s };
    };
    tryPath([a.system, b.system]);
    for (const mid of ['stanton', 'pyro', 'nyx']) if (mid !== a.system && mid !== b.system) tryPath([a.system, mid, b.system]);
    return best;
  }
  function legAt(a, b, t, tb) {
    const pa = posAt(a, t), pb = posAt(b, tb);
    const sg = segments(a, pa, b, pb); if (!sg) return null;
    const qtS = sg.segs.reduce((n, d) => n + qt(d), 0);
    const surfS = (isSurface(a) ? surfaceMin * 30 : 0) + (isSurface(b) ? surfaceMin * 30 : 0); // meta' discesa + meta' risalita a luogo
    return { s: qtS + sg.jumps * jumpMin * 60 + surfS, m: sg.segs.reduce((n, d) => n + d, 0), jumps: sg.jumps, via: sg.via, qtS, surfS };
  }
  /** Tratta da a a b partendo all'istante t (ms). Un passo di punto fisso per l'orario di arrivo. */
  function leg(a, b, t) {
    if (!a?.pos || !b?.pos) return null;
    if (a.id === b.id) return { s: 0, m: 0, jumps: 0, via: [], qtS: 0, surfS: 0 };
    const still = !isSurface(a) && !isSurface(b);
    const k = `${a.id}|${b.id}`;
    if (still && cache.has(k)) return cache.get(k);
    let l = legAt(a, b, t, t);
    if (l && !still) l = legAt(a, b, t, t + l.s * 1000) ?? l;
    if (still) cache.set(k, l);
    return l;
  }
  /** Ora locale e luce all'arrivo per un luogo a terra (o null). */
  function sunAt(p, t) {
    const b = bodyOf(p); if (!b) return null;
    const star = places.find((x) => x.system === p.system && x.kind === 'star'); const a = rotationAngle(b.system, b.name, t);
    if (a == null || !star?.pos) return null;
    return localSun({ x: p.pos.x - b.pos.x, y: p.pos.y - b.pos.y, z: p.pos.z - b.pos.z }, b, star.pos, a);
  }
  return { leg, stopS: () => stopMin * 60, posAt, isSurface, rotKnown, sunAt, drive, params: { alignS, stopMin, surfaceMin, jumpMin, qtFactor } };
}

/** Durata leggibile: "3 min 20 s", "1 h 05 min". */
export function fmtDur(s) {
  if (s == null || !Number.isFinite(s)) return '—';
  s = Math.round(s);
  if (s < 60) return `${s} s`;
  if (s < 3600) { const m = Math.floor(s / 60), r = s % 60; return r && m < 10 ? `${m} min ${r} s` : `${Math.round(s / 60)} min`; }
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return `${h} h ${String(m).padStart(2, '0')} min`;
}
export const fmtClock = (t) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
