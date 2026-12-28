import test from 'node:test';
import assert from 'node:assert/strict';
import {
  distToSegment, legSegments, hitsForLeg, checkPlan, putZone, removeZone, liveZones, mergeZones,
  loadDanger, saveDanger, emptyDanger, validZone, corridorOverlap, zoneLine, nearestPlace,
} from '../js/flight/danger.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const P = (id, system, x, y = 0, z = 0) => ({ id, name: id, system, pos: { x, y, z } });
// sistema finto sulla retta x (metri): A ---- M ---- B, C fuori linea, gateway per Pyro
const A = P('A', 'stanton', 0); const M = P('M', 'stanton', 10e9); const B = P('B', 'stanton', 20e9);
const C = P('C', 'stanton', 10e9, 15e9); const GW = P('GW', 'stanton', 30e9); const GI = P('GI', 'pyro', 0); const R = P('R', 'pyro', 5e9);
const all = [A, M, B, C, GW, GI, R]; const byId = (id) => all.find((p) => p.id === id) ?? null;
const rotta = (a, b, extra = {}) => ({ id: `z-${a}${b}`, kind: 'rotta', a: { id: a, name: a }, b: { id: b, name: b }, what: 'interdizione', ...extra });

test('distanza punto-segmento', () => {
  assert.equal(distToSegment({ x: 5, y: 3, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }), 3);
  assert.equal(distToSegment({ x: -4, y: 3, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }), 5);
});

test('tratti di una tappa: il salto fra gateway non e\' un tratto', () => {
  const s = legSegments(A, R, [GW, GI]);
  assert.deepEqual(s.map(([p, q]) => `${p.id}-${q.id}`), ['A-GW', 'GI-R']);
  assert.deepEqual(legSegments(null, B), []);
});

test('rotta: stessa rotta nei due versi, e un pezzo lungo della stessa strada', () => {
  const z = rotta('A', 'B');
  assert.equal(hitsForLeg([z], { from: B, to: A, byId })[0].why, 'stessa rotta');
  // A -> M e' meta' della rotta A-B: avviso
  assert.match(hitsForLeg([z], { from: A, to: M, byId })[0].why, /stessa rotta per un bel pezzo/);
  // A -> C parte dallo stesso posto ma va altrove: niente avviso
  assert.equal(hitsForLeg([z], { from: A, to: C, byId }).length, 0);
  // passando dal gateway: il tratto A -> GW copre tutta A-B
  assert.equal(hitsForLeg([z], { from: A, to: R, via: [GW, GI], byId }).length, 1);
  // rotta di un altro sistema non c'entra
  assert.equal(hitsForLeg([rotta('GI', 'R')], { from: A, to: B, byId }).length, 0);
  assert.equal(hitsForLeg([rotta('GI', 'R')], { from: A, to: R, via: [GW, GI], byId })[0].why, 'stessa rotta');
  assert.ok(corridorOverlap(A.pos, B.pos, A.pos, M.pos) > 0);
});

test('posto: fermata o partenza, non le tappe altrove', () => {
  const z = { id: 'z-p', kind: 'posto', place: { id: 'M', name: 'M' }, what: 'campeggiatori' };
  assert.equal(hitsForLeg([z], { from: A, to: M, byId })[0].why, 'ti fermi qui');
  assert.equal(hitsForLeg([z], { from: M, to: B, byId })[0].why, 'riparti da qui');
  assert.equal(hitsForLeg([z], { from: A, to: B, byId }).length, 0);
});

test('punto /showlocation: avviso se la tratta ci passa entro il raggio', () => {
  const z = { id: 'z-x', kind: 'punto', pos: { x: 12e9, y: 50e6, z: 0 }, system: 'stanton', radiusKm: 100_000, what: 'pirati' };
  assert.match(hitsForLeg([z], { from: A, to: B, byId })[0].why, /passi a 50\.000 km dal punto/);
  assert.equal(hitsForLeg([{ ...z, radiusKm: 10_000 }], { from: A, to: B, byId }).length, 0);
  assert.equal(hitsForLeg([{ ...z, system: 'pyro' }], { from: A, to: B, byId }).length, 0);
});

test('piano intero: la prima tappa parte dalla partenza, le altre dalla tappa prima', () => {
  const steps = [{ place: 'M', leg: { via: [] } }, { place: 'B', leg: { via: [] } }, { place: 'C', leg: { via: [] } }];
  const w = checkPlan(steps, [rotta('A', 'M'), { ...rotta('M', 'B'), tolta: true }], { startId: 'A', byId });
  assert.deepEqual(w.map((x) => x.length), [1, 0, 0]);
  assert.deepEqual(checkPlan(steps, [], { startId: 'A', byId }), [[], [], []]);
});

test('archivio: aggiungi, togli (resta come tolta), unisci col ponte', () => {
  const st = mem(); const d = emptyDanger();
  assert.equal(putZone(d, { id: 'z1', kind: 'rotta', a: { id: 'A' }, b: { id: 'A' } }), null); // stesso posto
  putZone(d, rotta('A', 'B', { id: 'z1' }), 1000);
  assert.deepEqual(d.pending, ['z1']);
  saveDanger(d, st); const l = loadDanger(st);
  assert.equal(liveZones(l).length, 1);
  removeZone(l, 'z1', 2000);
  assert.equal(liveZones(l).length, 0); assert.equal(l.zones.length, 1);
  // il ponte ha una versione piu' vecchia (non tolta) e una zona nuova: vince la tolta, entra la nuova
  mergeZones(l, [{ ...rotta('A', 'B', { id: 'z1' }), t_ms: 1500 }, { ...rotta('B', 'C', { id: 'z2' }), t_ms: 1800 }, { id: 'rotta' }]);
  assert.deepEqual(liveZones(l).map((z) => z.id), ['z2']);
  assert.ok(!validZone({ id: 'p', kind: 'punto', pos: { x: 1, y: 2 }, system: 'stanton' }));
  st.setItem('navcom.danger.v1', '{rotto'); assert.deepEqual(loadDanger(st), emptyDanger());
});

test('testo e luogo piu\' vicino', () => {
  assert.match(zoneLine({ what: 'interdizione', when: Date.UTC(2026, 11, 28, 12), lost: 12000, times: 2 }), /🧲 Interdizione · 28\/12\/26 · persi 12\.000 SCU · 2 volte/);
  assert.equal(nearestPlace(all, { x: 11e9, y: 0, z: 0 }, 'stanton').place.id, 'M');
});
