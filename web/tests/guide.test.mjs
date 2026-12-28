import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseShowLocation, findBody, makePoint, pointNow, guide, turnText, deadReckon, rotationCheck, systemOf,
  emptyStation, doorGuide, waitPoint, stationCentre, loadGuide, saveGuide, emptyGuide, mergeRemote, shared, learnFrame,
  fmtDist, wrap180, rotZ, DEG, PYRO_FRAME_DEG, dayHours,
} from '../js/guide/model.js';
import { vec, add, distance, norm, sub } from '../js/core/vector.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
// Daymar come in starmap.space (stesso frame di /showlocation): raggio 295 km
const DAYMAR = { name: 'Daymar', system: 'stanton', pos: vec(-18930539540, -2610158765, 0), radius: 295000 };
const BODIES = [DAYMAR, { name: 'Yela', system: 'stanton', pos: vec(-18942905232, -2593040591, 0), radius: 313000 }];
// un punto a terra su Daymar, all'equatore dalla parte +x
const onDaymar = (dx = 0, dy = 0, dz = 0) => add(DAYMAR.pos, vec(295000 + dx, dy, dz));

test('legge /showlocation e tre numeri', () => {
  assert.deepEqual(parseShowLocation('Coordinates: x:-18930539540.392610 y:-2610158765.943073 z:0.000000'), { x: -18930539540.39261, y: -2610158765.943073, z: 0 });
  assert.deepEqual(parseShowLocation('x: 1,5 y: -2 z: 3e3'), { x: 1.5, y: -2, z: 3000 });
  assert.deepEqual(parseShowLocation('  10 20 -30 '), { x: 10, y: 20, z: -30 });
  assert.equal(parseShowLocation('ciao mondo'), null);
  assert.equal(parseShowLocation('ore 10:20 30'), null);
  assert.equal(systemOf('Pyro'), 'pyro'); assert.equal(systemOf('Stanton System'), 'stanton'); assert.equal(systemOf('Daymar'), null);
});

test('trova il corpo: a terra su Daymar, nello spazio nessuno', () => {
  const b = findBody(onDaymar(10), BODIES, 'stanton');
  assert.equal(b.name, 'Daymar'); assert.ok(Math.abs(b.alt - 10) < 1e-3); assert.equal(b.hours, 2.48); assert.equal(b.frameDeg, 0);
  assert.equal(findBody(vec(0, 0, 0), BODIES, 'stanton'), null);
  assert.equal(findBody(onDaymar(), BODIES, 'pyro'), null); // sistema sbagliato
});

test('Pyro: prova il frame ruotato di 85,23 gradi e lo ricorda', () => {
  const pyroV = { name: 'Pyro V', system: 'pyro', pos: vec(30e9, 10e9, 0), radius: 1e6 };
  const game = rotZ(pyroV.pos, PYRO_FRAME_DEG * DEG); // il gioco usa l'altro frame
  const p = add(game, vec(0, 0, 1e6 + 50));
  const b = findBody(p, [pyroV], 'pyro');
  assert.equal(b.frameDeg, PYRO_FRAME_DEG); assert.ok(Math.abs(b.alt - 50) < 1);
  const g = emptyGuide(); const pt = makePoint(p, { system: 'pyro', bodies: [pyroV], t: 0 });
  learnFrame(g, pt); assert.equal(g.frames.pyro, PYRO_FRAME_DEG);
});

test('la nave a terra gira col pianeta: dopo mezzo giorno e\' dall\'altra parte', () => {
  const p = makePoint(onDaymar(), { system: 'stanton', bodies: BODIES, t: 0, name: 'Ironclad' });
  const half = 2.48 * 3600e3 / 2;
  const n = pointNow(p, half);
  assert.ok(n.rotated);
  assert.ok(distance(n.pos, add(DAYMAR.pos, vec(-295000, 0, 0))) < 1e-3);
  // un quarto: senso antiorario, va verso +y
  assert.ok(distance(pointNow(p, half / 2).pos, add(DAYMAR.pos, vec(0, 295000, 0))) < 1e-3);
  // nello spazio non si muove
  const s = makePoint(vec(1e9, 2e9, 3e9), { system: 'stanton', bodies: BODIES, t: 0 });
  assert.equal(s.body, null); assert.deepEqual(pointNow(s, 1e9).pos, s.pos);
  // Nyx: corpo senza durata del giorno -> non gira e lo dice
  assert.equal(dayHours('nyx', 'Delamar'), null);
});

test('guida a terra: distanza, rotta e virata (nord = +Z, est = senso di rotazione)', () => {
  const t = 1000;
  const ship = makePoint(onDaymar(0, 3000, 4000), { system: 'stanton', bodies: BODIES, t }); // 3 km est, 4 km nord (circa)
  const me = makePoint(onDaymar(), { system: 'stanton', bodies: BODIES, t });
  const g = guide(me, ship, { heading: 0, t });
  assert.ok(Math.abs(g.dist - 5000) < 70, `dist ${g.dist}`); // corda sulla sfera
  assert.ok(Math.abs(g.bearing - Math.atan2(3, 4) / DEG) < 0.5, `rotta ${g.bearing}`);
  assert.ok(g.turn > 30 && g.turn < 40); assert.match(g.turnText, /DESTRA DI 3[67]/);
  const g2 = guide(me, ship, { heading: 90, t });
  assert.match(g2.turnText, /SINISTRA DI 5[34]/);
  assert.ok(g.ground > 4990 && g.ground < 5010);
  assert.equal(turnText(3), 'DRITTO'); assert.equal(turnText(-178), 'DIETRO DI TE');
  assert.equal(wrap180(350), -10); assert.equal(wrap180(-190), 170);
});

test('guida dopo un\'ora: tiene conto della rotazione', () => {
  const ship = makePoint(onDaymar(), { system: 'stanton', bodies: BODIES, t: 0 });
  const hour = 3600e3;
  // io sono fermo a 1 km dalla nave, ma un'ora dopo: anche io ho girato col pianeta
  const shipNow = pointNow(ship, hour).pos;
  const meNow = makePoint(add(shipNow, vec(0, 0, 1000)), { system: 'stanton', bodies: BODIES, t: hour });
  const g = guide(meNow, ship, { t: hour });
  assert.ok(Math.abs(g.dist - 1000) < 1, `dist ${g.dist}`);
  // senza correzione sarebbe lontanissima
  assert.ok(distance(ship.pos, meNow.pos) > 100e3);
});

test('nello spazio: distanza e luogo piu\' allineato come mira', () => {
  const me = makePoint(vec(0, 0, 0), { system: 'pyro', t: 0 });
  const tg = makePoint(vec(10000, 0, 0), { system: 'pyro', t: 0 });
  const g = guide(me, tg, { places: [{ name: 'Ruin Station', pos: vec(1e7, 1e5, 0) }, { name: 'Pyro VI', pos: vec(0, 1e9, 0) }] });
  assert.equal(g.surface, false); assert.equal(g.dist, 10000);
  assert.equal(g.aim.name, 'Ruin Station'); assert.ok(g.aim.angle < 1);
  assert.equal(guide(me, { ...tg, system: 'stanton' }).otherSystem, true);
});

test('stima fra un /showlocation e l\'altro: avanza lungo la prua', () => {
  const me = makePoint(onDaymar(), { system: 'stanton', bodies: [{ ...DAYMAR }], t: 0 });
  me.body.hours = null; // pianeta fermo per vedere solo il moto
  const n = deadReckon(me, { speed: 100, vsi: 0, heading: 0 }, 10000); // 1 km verso nord (+Z)
  assert.ok(Math.abs(n.pos.z - 1000) < 1e-6); assert.equal(n.estimated, true); assert.equal(n.travelled, 1000);
  assert.equal(deadReckon({ ...me, body: null }, { speed: 100, heading: 0 }, 1000).pos, me.pos); // nello spazio no
});

test('prova della rotazione: stesso punto, due /showlocation', () => {
  const a = makePoint(onDaymar(), { system: 'stanton', bodies: BODIES, t: 0 });
  const later = 600e3; // 10 minuti
  const real = pointNow(a, later).pos; // il gioco fa come il dataset
  const c = rotationCheck(a, { pos: real, t: later });
  assert.ok(c.error < 1e-3); assert.equal(c.sense, 'antiorario');
  assert.ok(Math.abs(c.measuredDeg - c.expectedDeg) < 1e-6);
  assert.ok(Math.abs(c.measuredHours - 2.48) < 1e-6);
  // se il gioco girasse al contrario l'errore lo dice
  const wrong = add(DAYMAR.pos, rotZ(sub(a.pos, DAYMAR.pos), -c.measuredDeg * DEG));
  assert.ok(rotationCheck(a, { pos: wrong, t: later }).error > 1000);
});

test('portoni A e B: prima FUORI, poi la soglia; lato, punto d\'attesa', () => {
  const st = emptyStation('Ruin Station', 'pyro');
  const P = (x, y, z, t = 0) => makePoint(vec(x, y, z), { system: 'pyro', t, kind: 'porta' });
  st.doors.A = { fuori: P(600, 0, 0), soglia: P(100, 0, 0) };
  st.doors.B = { fuori: P(0, 600, 0), soglia: P(0, 100, 0) };
  assert.deepEqual(stationCentre(st), { x: 50, y: 50, z: 0 });
  const me = P(5000, 0, 0, 0);
  const g = doorGuide(me, st, 'A', { refs: [{ name: 'Pyro VI', pos: vec(1e9, 0, 0) }, { name: 'Pyro', pos: vec(-1e9, 0, 0) }] });
  assert.equal(g.phase, 'fuori'); assert.equal(g.toOut.dist, 4400); assert.equal(g.lane, 500);
  assert.equal(g.sameSide, true); assert.equal(g.faces.name, 'Pyro VI');
  const gb = doorGuide(P(-5000, 0, 0), st, 'B');
  assert.equal(gb.sameSide, false); // dall'altra parte: girale attorno
  const near = doorGuide(P(620, 0, 0), st, 'A');
  assert.equal(near.phase, 'soglia'); assert.equal(Math.round(near.toIn.dist), 520);
  const w = waitPoint(st);
  assert.ok(Math.abs(w.toA - w.toB) < 1e-6);
  assert.ok(norm(sub(w.pos, stationCentre(st))) > 500); // fuori dalla stazione
  assert.equal(doorGuide(me, st, 'A').toIn != null, true);
  assert.equal(doorGuide(me, emptyStation('X'), 'A'), null);
});

test('archivio: salva, ricarica, vince la copia piu\' recente', () => {
  const s = mem(); const g = emptyGuide();
  g.ships.push(makePoint(vec(1, 2, 3), { t: 5, name: 'Ironclad' })); g.at = 10; g.me = { pos: vec(0, 0, 0), t: 1 };
  saveGuide(g, s);
  const r = loadGuide(s); assert.equal(r.ships[0].name, 'Ironclad');
  assert.equal(shared(r).me, undefined);
  assert.equal(mergeRemote(r, { at: 5, ships: [] }), false);
  assert.equal(mergeRemote(r, { at: 20, ships: [], stations: [emptyStation('Ruin Station', 'pyro')] }), true);
  assert.equal(r.ships.length, 0); assert.equal(r.stations[0].key, 'ruinstation'); assert.ok(r.me); // la mia posizione resta
  assert.equal(fmtDist(47213), '47,2 km'); assert.equal(fmtDist(512), '512 m'); assert.equal(fmtDist(5123), '5,12 km');
});
