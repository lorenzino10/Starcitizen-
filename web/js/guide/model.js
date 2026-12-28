// 📍 GUIDA: ti riporta a un punto esatto salvato con /showlocation (la nave lasciata in giro, il portone
// di un hangar). Matematica pura, testabile in Node: niente DOM.
//
// /showlocation copia negli appunti "Coordinates: x:… y:… z:…" in metri, nel frame FISSO del sistema
// (Daymar dal gioco = Daymar di starmap.space: x -18930539540, y -2610158765). Il gioco non manda
// coordinate in telemetria: ogni posizione e' un tuo /showlocation, che NAVCOM tiene come "ultima".
//
// ROTAZIONE. Un punto a terra gira col corpo: dopo un'ora le sue coordinate di sistema sono altre.
// Serve solo la DIFFERENZA di angolo fra quando l'hai salvato e adesso: delta = 360 * (dt / durata del
// giorno). La correzione di fase del dataset si annulla, quindi conta solo la durata del giorno
// (Murphy Exploration Group via VerseTime, la stessa dell'ATLANTE). Senso: antiorario attorno a +Z,
// come nell'ATLANTE: DA PROVARE IN GIOCO (funzione rotationCheck). Nyx: durate non note.
//
// FRAME DI PYRO. Le fonti di Pyro sono ruotate fra loro di 85,23 gradi attorno alla stella. Il frame
// giusto e' quello in cui il tuo punto cade sulla superficie di un corpo noto: lo provo e lo ricordo.
//
// DIREZIONE. A terra: il nord e' verso +Z (polo del corpo), l'est e' il senso di rotazione; la prua del
// gioco e' presa come bussola 0 = nord, 90 = est. DA PROVARE IN GIOCO. Nello spazio la prua non basta
// (mancano beccheggio e rollio): do la distanza e l'angolo da un luogo che vedi sul radar.
import { vec, add, sub, scale, dot, norm, distance } from '../core/vector.js';
import { ROTATION } from '../atlas/scene3d.js';

export const KEY = 'navcom.guide.v1';
export const DEG = Math.PI / 180;
export const PYRO_FRAME_DEG = 85.2299335;
export const FRAMES = { stanton: [0], pyro: [0, PYRO_FRAME_DEG, -PYRO_FRAME_DEG], nyx: [0] };
const SYSTEMS = ['stanton', 'pyro', 'nyx'];
const k = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------------------------------------------------------------- lettura di /showlocation

const NUM = String.raw`([-+]?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?)`;
const XYZ = new RegExp(String.raw`x\s*[:=]\s*${NUM}[\s,;]*y\s*[:=]\s*${NUM}[\s,;]*z\s*[:=]\s*${NUM}`, 'i');
const THREE = new RegExp(String.raw`^\s*${NUM}[\s,;]+${NUM}[\s,;]+${NUM}\s*$`);

/** {x,y,z} in metri dal testo di /showlocation (o tre numeri), o null. */
export function parseShowLocation(text) {
  const t = String(text ?? '');
  const m = t.match(XYZ) ?? (t.includes(':') ? null : t.match(THREE));
  if (!m) return null;
  const [x, y, z] = m.slice(1, 4).map((g) => Number(g.replace(',', '.')));
  return [x, y, z].every(Number.isFinite) ? vec(x, y, z) : null;
}

/** Sistema dal nome del gioco ("Pyro", "Stanton") o null. */
export function systemOf(name) {
  const n = k(name);
  return SYSTEMS.find((s) => n === s || n.startsWith(s)) ?? null;
}

// ---------------------------------------------------------------- corpi e rotazione

export const rotZ = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return vec(p.x * c - p.y * s, p.x * s + p.y * c, p.z); };
const rotAbout = (p, c, a) => add(c, rotZ(sub(p, c), a));
const unit = (a) => { const n = norm(a); return n ? scale(a, 1 / n) : vec(0, 0, 0); };
const cross = (a, b) => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const wrap180 = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/** Ore reali per giro del corpo, o null (Nyx, Fuego, sconosciuti). */
export function dayHours(system, name) {
  const r = ROTATION[k(system)]?.[k(name)];
  return r && r[0] > 0 ? r[0] : null;
}

/** Corpi (pianeti e lune) dal catalogo dell'ATLANTE: [{name, system, pos, radius}]. */
export function bodiesFromGeo(geo) {
  return (geo?.places ?? []).filter((p) => (p.kind === 'planet' || p.kind === 'moon') && p.pos && p.radius)
    .map((p) => ({ name: p.name, system: p.system, pos: p.pos, radius: p.radius }));
}

/**
 * Su che corpo sta il punto. Prova i frame possibili del sistema (prima quello gia' imparato) e prende
 * il corpo piu' vicino entro 1,5 raggi (cioe' a terra o in atmosfera). null = nello spazio.
 * @returns {{name, system, centre, radius, alt, hours, frameDeg}|null}
 */
export function findBody(pos, bodies, system, { frameDeg = null, near = 1.5 } = {}) {
  const sys = k(system);
  const frames = [...new Set([frameDeg, ...(FRAMES[sys] ?? [0])].filter((x) => x != null))];
  for (const f of frames) {
    let best = null;
    for (const b of bodies) {
      if (b.system !== sys) continue;
      const c = f ? rotZ(b.pos, f * DEG) : b.pos;
      const d = distance(c, pos);
      if (d <= b.radius * near && (!best || d - b.radius < best.alt)) best = { name: b.name, system: sys, centre: c, radius: b.radius, alt: d - b.radius, hours: dayHours(sys, b.name), frameDeg: f };
    }
    if (best) return best;
  }
  return null;
}

/** Un punto salvato: posizione, istante e corpo su cui stava (se a terra o in atmosfera). */
export function makePoint(pos, { t = Date.now(), system, bodies = [], frameDeg = null, name = '', kind = 'nave', extra = {} } = {}) {
  const body = system ? findBody(pos, bodies, system, { frameDeg }) : null;
  return { id: `G${t.toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: String(name).trim().slice(0, 80), kind, pos, t, system: k(system) || null, body, ...extra };
}

/** Dove sta ADESSO un punto salvato: se e' su un corpo che gira, lo giro con lui. */
export function pointNow(p, t = Date.now()) {
  const b = p.body;
  if (!b || !b.hours) return { pos: p.pos, rotated: false, sure: !b };
  const a = 2 * Math.PI * ((t - p.t) / (b.hours * 3600e3));
  return { pos: rotAbout(p.pos, b.centre, a), rotated: true, sure: true, deg: ((a / DEG) % 360 + 360) % 360 };
}

// ---------------------------------------------------------------- guida

/** Base locale (su, nord, est) in un punto sopra un corpo. */
export function localFrame(pos, centre) {
  const up = unit(sub(pos, centre));
  const z = vec(0, 0, 1);
  let north = sub(z, scale(up, dot(z, up)));
  if (norm(north) < 1e-6) north = vec(1, 0, 0); // sul polo: nord convenzionale
  north = unit(north);
  return { up, north, east: cross(north, up) };
}

/** Testo della virata: + = destra. */
export function turnText(turn) {
  if (turn == null) return null;
  const a = Math.round(Math.abs(turn));
  if (a <= 5) return 'DRITTO';
  if (a >= 175) return 'DIETRO DI TE';
  return `GIRA A ${turn > 0 ? 'DESTRA' : 'SINISTRA'} DI ${a}°`;
}

/**
 * Distanza e direzione da me al bersaglio.
 * @param me {pos, t, body}  la tua ultima posizione (eventualmente stimata)
 * @param target punto salvato
 * @param heading prua del gioco 0-360 (o null)
 * @param places [{name, pos}] luoghi del catalogo (nel frame del gioco) per il riferimento nello spazio
 */
export function guide(me, target, { heading = null, t = me?.t ?? Date.now(), places = [] } = {}) {
  if (!me?.pos || !target?.pos) return null;
  if (me.system && target.system && me.system !== target.system) return { otherSystem: true, system: target.system };
  const tn = pointNow(target, t);
  const d = sub(tn.pos, me.pos);
  const dist = norm(d);
  const out = { dist, targetNow: tn.pos, rotated: tn.rotated, rotDeg: tn.deg ?? 0, unknownRotation: !!target.body && !target.body.hours && t - target.t > 60e3 };
  const body = me.body && target.body && me.body.name === target.body.name ? target.body : (me.body ?? null);
  if (body) {
    const f = localFrame(me.pos, body.centre);
    const hor = Math.hypot(dot(d, f.north), dot(d, f.east));
    out.surface = true;
    out.body = body.name;
    out.bearing = ((Math.atan2(dot(d, f.east), dot(d, f.north)) / DEG) + 360) % 360;
    out.climb = dot(d, f.up);
    out.elevation = Math.atan2(out.climb, hor) / DEG;
    if (target.body && target.body.name === body.name) {
      const ra = sub(me.pos, body.centre), rb = sub(tn.pos, body.centre);
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(ra, rb) / (norm(ra) * norm(rb)))));
      out.ground = ang * body.radius;
      out.heightDiff = norm(rb) - norm(ra);
    }
    if (heading != null && Number.isFinite(heading)) { out.turn = wrap180(out.bearing - heading); out.turnText = turnText(out.turn); }
  } else {
    // nello spazio: il luogo del catalogo piu' allineato col bersaglio, da usare come mira
    let best = null;
    for (const p of places) {
      if (!p.pos) continue;
      const v = sub(p.pos, me.pos); const n = norm(v); if (n < 1000) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(v, d) / (n * (dist || 1))))) / DEG;
      if (!best || ang < best.angle) best = { name: p.name, angle: ang, dist: n };
    }
    out.surface = false;
    out.aim = best;
  }
  return out;
}

/**
 * Stima della posizione fra un /showlocation e l'altro (solo vicino a un corpo): giro col corpo e
 * avanzo lungo la prua con la velocita' orizzontale. Errore che cresce: dopo un po' rifai /showlocation.
 */
export function deadReckon(me, { speed, vsi = 0, heading }, dtMs) {
  if (!me?.body || !(dtMs > 0) || speed == null || heading == null) return me;
  let pos = me.pos;
  if (me.body.hours) pos = rotAbout(pos, me.body.centre, 2 * Math.PI * (dtMs / (me.body.hours * 3600e3)));
  const f = localFrame(pos, me.body.centre);
  const s = dtMs / 1000; const h = Math.sqrt(Math.max(0, speed * speed - vsi * vsi));
  const dir = add(scale(f.north, Math.cos(heading * DEG)), scale(f.east, Math.sin(heading * DEG)));
  pos = add(pos, add(scale(dir, h * s), scale(f.up, vsi * s)));
  return { ...me, pos, t: me.t + dtMs, estimated: true, travelled: (me.travelled ?? 0) + speed * s };
}

/**
 * Prova della rotazione: sei fermo nello stesso punto (o alla nave) e rifai /showlocation.
 * Confronta dove NAVCOM ti aspettava con dove sei: errore in metri e angolo misurato contro previsto.
 */
export function rotationCheck(saved, now) {
  if (!saved?.pos || !now?.pos) return null;
  const pred = pointNow(saved, now.t).pos;
  const out = { error: distance(pred, now.pos), still: distance(saved.pos, now.pos), dt: now.t - saved.t };
  const b = saved.body;
  if (b) {
    const a = sub(saved.pos, b.centre), c = sub(now.pos, b.centre);
    const meas = Math.atan2(a.x * c.y - a.y * c.x, a.x * c.x + a.y * c.y) / DEG;
    out.measuredDeg = meas;
    out.expectedDeg = b.hours ? wrap180(360 * (out.dt / (b.hours * 3600e3))) : null;
    if (Math.abs(meas) > 0.01 && out.dt > 0) out.measuredHours = (360 / Math.abs(meas)) * (out.dt / 3600e3); // vale se in mezzo e' passato meno di mezzo giro
    out.sense = meas > 0 ? 'antiorario' : meas < 0 ? 'orario' : null;
  }
  return out;
}

// ---------------------------------------------------------------- portoni

export const DOORS = ['A', 'B'];

/** Stazione (o citta') con due portoni Large: A e B, ognuno col punto FUORI (circa 500 m) e la SOGLIA. */
export function emptyStation(name, system) {
  return { key: k(name), name: String(name).trim().slice(0, 80), system: k(system) || null, doors: { A: {}, B: {} } };
}
export const doorReady = (d) => !!(d?.fuori && d?.soglia);

/**
 * Guida a un portone: prima al punto FUORI, poi dritto verso la SOGLIA. Dice anche se il portone e'
 * dalla tua parte della stazione e da che lato guarda (stella o pianeta piu' vicino alla sua direzione).
 */
export function doorGuide(me, station, door, { heading = null, centre = null, refs = [], places = [] } = {}) {
  const d = station?.doors?.[door];
  if (!me?.pos || !d?.fuori) return null;
  const t = me.t ?? Date.now();
  const toOut = guide(me, d.fuori, { heading, t, places });
  if (!toOut || toOut.otherSystem) return toOut;
  const out = { door, toOut, phase: 'fuori' };
  if (d.soglia) {
    const f = pointNow(d.fuori, t).pos, s = pointNow(d.soglia, t).pos;
    const toIn = guide(me, d.soglia, { heading, t, places });
    out.toIn = toIn;
    out.lane = distance(f, s);
    const n = unit(sub(f, s)); // verso cui guarda il portone (da dentro a fuori)
    const c = centre ?? stationCentre(station, t) ?? s;
    const mine = unit(sub(me.pos, c));
    out.sameSide = dot(mine, n) > 0;
    let face = null;
    for (const r of refs) { const a = Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(r.pos, s)), n)))) / DEG; if (!face || a < face.angle) face = { name: r.name, angle: a }; }
    out.faces = face;
    // vicino al punto FUORI (o gia' nel corridoio): ultima parte, dritto alla soglia
    if (toOut.dist < Math.max(150, out.lane * 0.3) || toIn.dist < out.lane) out.phase = 'soglia';
  }
  return out;
}

/** Centro stimato della stazione: media delle soglie salvate. */
export function stationCentre(st, t = Date.now()) {
  const pts = DOORS.map((x) => st?.doors?.[x]?.soglia).filter(Boolean).map((p) => pointNow(p, t).pos);
  if (!pts.length) return null;
  return scale(pts.reduce((a, b) => add(a, b), vec(0, 0, 0)), 1 / pts.length);
}

/**
 * Punto d'attesa prima della risposta dell'ATC: a meta' fra i due punti FUORI, spinto fuori dalla
 * stazione alla stessa distanza dei punti FUORI. Da li' l'uno e l'altro portone sono vicini.
 */
export function waitPoint(st, t = Date.now()) {
  const a = st?.doors?.A?.fuori, b = st?.doors?.B?.fuori;
  if (!a || !b) return null;
  const pa = pointNow(a, t).pos, pb = pointNow(b, t).pos;
  const mid = scale(add(pa, pb), 0.5);
  const c = stationCentre(st, t);
  let pos = mid;
  if (c) {
    const r = Math.max(distance(c, pa), distance(c, pb));
    const dir = sub(mid, c);
    pos = norm(dir) > 1 ? add(c, scale(unit(dir), r)) : mid; // portoni opposti: resta il punto di mezzo
  }
  const base = a.body ? { ...a, pos, t } : { ...a, pos, t, body: null };
  return { ...base, id: `wait:${st.key}`, name: `attesa ${st.name}`, kind: 'attesa', toA: distance(pos, pa), toB: distance(pos, pb) };
}

// ---------------------------------------------------------------- archivio

export const emptyGuide = () => ({ at: 0, ships: [], stations: [], frames: {}, me: null, active: null });

export function loadGuide(st = globalThis.localStorage) {
  try {
    const g = JSON.parse(st?.getItem(KEY) ?? 'null');
    if (g && typeof g === 'object') return normalize(g);
  } catch { /* rovinato */ }
  return emptyGuide();
}
export function normalize(g) {
  const e = emptyGuide();
  return { ...e, ...g, ships: Array.isArray(g?.ships) ? g.ships : [], stations: Array.isArray(g?.stations) ? g.stations : [], frames: g?.frames && typeof g.frames === 'object' ? g.frames : {} };
}
export function saveGuide(g, st = globalThis.localStorage) {
  try { st?.setItem(KEY, JSON.stringify({ ...g, ships: g.ships.slice(0, 100), stations: g.stations.slice(0, 60) })); } catch { /* */ }
}
/** Solo la parte da tenere uguale fra PC e telefono (la posizione "me" resta su ogni schermo). */
export const shared = (g) => ({ at: g.at, ships: g.ships, stations: g.stations, frames: g.frames });
/** Unisce la copia del ponte: vince la piu' recente. */
export function mergeRemote(g, r) {
  if (!r || typeof r !== 'object' || !(r.at > (g.at ?? 0))) return false;
  const n = normalize(r); g.at = n.at; g.ships = n.ships; g.stations = n.stations; g.frames = n.frames;
  return true;
}

/** Il frame imparato si ricorda per sistema. */
export function learnFrame(g, p) { if (p?.body && p.system) g.frames[p.system] = p.body.frameDeg; }

// ---------------------------------------------------------------- testi

export function fmtDist(m) {
  if (m == null || !Number.isFinite(m)) return '—';
  const a = Math.abs(m);
  if (a < 1000) return `${Math.round(m)} m`;
  if (a < 100e3) return `${(m / 1000).toFixed(a < 10e3 ? 2 : 1).replace('.', ',')} km`;
  if (a < 1e9) return `${Math.round(m / 1000).toLocaleString('it-IT')} km`;
  return `${(m / 1e9).toFixed(2).replace('.', ',')} Gm`;
}
export function fmtAge(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${(s / 3600).toFixed(1).replace('.', ',')} h`;
  return `${Math.round(s / 86400)} giorni`;
}
