// 4.0.0: PIANO DI VOLO multi-punto (flight/route.js, flight/store.js). Luoghi SINTETICI su una retta, in Gm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planFlight, buildTasks, legCost, fmtDist } from '../js/flight/route.js';
import { markStepDone, emptyFlight, pushUndo, popUndo } from '../js/flight/store.js';

const G = 1e9;
const P = (id, x, system = 'pyro', name = id) => ({ id, name, system, pos: { x: x * G, y: 0, z: 0 } });
const places = [P('HOME', 0), P('A', 10), P('B', 20), P('C', 30), P('DEST', 40),
  P('SGW', -50, 'pyro', 'Stanton Gateway'), P('PGW', 900, 'stanton', 'Pyro Gateway'), P('LOR', 910, 'stanton')];
const C = (id, total, pickups, dest = 'DEST') => ({ id, label: id, commodity: 'Carbon', totalScu: total, dest: { id: dest }, pickups: pickups.map((p) => (typeof p === 'string' ? { id: p } : p)) });

test('stima: il totale si divide in interi che sommano esattamente', () => {
  const { tasks } = buildTasks([C('c1', 170, ['A', 'B', 'C', { id: 'HOME', scu: 20 }])]);
  assert.equal(tasks.reduce((n, t) => n + t.scu, 0), 170);
  assert.deepEqual(tasks.map((t) => t.scu), [50, 50, 50, 20]);
  assert.deepEqual(tasks.map((t) => t.estimated), [true, true, true, false]);
});

test('tutto in stiva: un giro solo, luoghi in ordine lungo la strada, una consegna', () => {
  const r = planFlight({ start: 'HOME', cap: 696, contracts: [C('c1', 90, ['C', 'A', 'B'])], places });
  assert.deepEqual(r.steps.map((s) => s.place), ['A', 'B', 'C', 'DEST']);
  assert.equal(r.deliveries, 1);
  assert.equal(r.meters, 40 * G);
  assert.equal(r.steps.at(-1).unload.reduce((n, x) => n + x.scu, 0), 90);
});

test('stiva piccola: scarica a metà giro e non supera mai la capacità', () => {
  const r = planFlight({ start: 'HOME', cap: 100, contracts: [C('c1', 120, ['A', 'B']), C('c2', 60, ['C'])], places });
  assert.ok(r.deliveries >= 2);
  for (const s of r.steps) assert.ok(s.holdAfter <= 100);
  assert.equal(r.totalScu, 180);
  const unloaded = r.steps.flatMap((s) => s.unload).reduce((n, x) => n + x.scu, 0);
  assert.equal(unloaded, 180);
});

test('un ritiro più grande della stiva: carico parziale, consegno, torno', () => {
  const r = planFlight({ start: 'HOME', cap: 50, contracts: [C('c1', 80, [{ id: 'A', scu: 80 }])], places });
  assert.deepEqual(r.steps.map((s) => s.place), ['A', 'DEST', 'A', 'DEST']);
  assert.ok(r.steps[0].load[0].partial);
});

test('cambio di sistema: passa dai gateway e conta il salto', () => {
  const l = legCost(places.find((p) => p.id === 'A'), places.find((p) => p.id === 'LOR'), places);
  assert.equal(l.jumps, 1);
  assert.equal(l.m, 60 * G + 10 * G);
  assert.equal(l.via[0].name, 'Stanton Gateway');
  const r = planFlight({ start: 'HOME', cap: 696, contracts: [C('c1', 10, ['LOR'], 'DEST')], places });
  assert.equal(r.jumps, 2);
});

test('errori chiari: stiva mancante o luogo senza posizione', () => {
  assert.match(planFlight({ cap: 0, contracts: [C('c1', 10, ['A'])], places }).error, /stiva/);
  assert.match(planFlight({ cap: 10, contracts: [C('c1', 10, ['ZZZ'])], places }).error, /ritiro/);
});

test('FATTO: SCU reali in stiva, consegna chiude il contratto, ANNULLA torna indietro', () => {
  const s = { ...emptyFlight(), cap: 696, contracts: [C('c1', 100, ['A', 'B'])] };
  let r = planFlight({ start: 'HOME', cap: 696, contracts: s.contracts, places });
  markStepDone(s, r.steps[0], new Map([['c1|0', 47]]));
  assert.equal(s.contracts[0].pickups[0].loaded, 47);
  assert.equal(s.start.id, 'A');
  r = planFlight({ start: s.start.id, cap: 696, contracts: s.contracts, places });
  assert.equal(r.steps[0].place, 'B');
  assert.equal(r.steps[0].load[0].scu, 53); // il resto del totale va sul ritiro che manca
  markStepDone(s, r.steps[0]);
  r = planFlight({ start: s.start.id, cap: 696, contracts: s.contracts, places });
  assert.deepEqual(r.steps.map((x) => x.place), ['DEST']);
  assert.equal(r.steps[0].unload.reduce((n, x) => n + x.scu, 0), 100);
  markStepDone(s, r.steps[0]);
  assert.equal(s.contracts[0].done, true);
  const back = popUndo(s);
  assert.equal(back.contracts[0].done, false);
  assert.equal(back.history.length, 2);
});

test('ANNULLA conserva al massimo 30 passi', () => {
  const s = emptyFlight();
  for (let i = 0; i < 40; i++) { s.start = { id: String(i) }; pushUndo(s); }
  assert.equal(s.history.length, 30);
});

test('formato distanze', () => {
  assert.equal(fmtDist(56.5e9), '56,5 Gm');
  assert.equal(fmtDist(1.8e9), '1,8 Gm');
  assert.equal(fmtDist(250e3), '250 km');
});
