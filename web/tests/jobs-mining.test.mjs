// 4.0.0: MISSIONI per mestiere (jobs/catalog.js) e MINING (mining/build.js). Dati SINTETICI, marcati come tali.
import test from 'node:test';
import assert from 'node:assert/strict';
import { jobOf, scopeOf, jobRows, searchRows, filterRows, groupByScope, countByJob } from '../js/jobs/catalog.js';
import { buildMining, findOre, oreList, methodOf, cleanElement, bodyFromCode, staleNote } from '../js/mining/build.js';

const M = (o) => ({ id: o.id, group: o.group ?? o.id, category: 'hauling', type: 'Hauling', title: 'T', systems: ['pyro'], ...o });

test('mestiere dalla categoria; taglie separate dal combattimento', () => {
  assert.equal(jobOf(M({ id: 1, category: 'combat', type: 'Bounty Hunter' })), 'taglie');
  assert.equal(jobOf(M({ id: 2, category: 'combat', type: 'Mercenary' })), 'mercenario');
  assert.equal(jobOf(M({ id: 3, category: 'mining' })), 'mining');
  assert.equal(jobOf(M({ id: 4, category: 'boh' })), 'altro');
});

test('raggio: prima i file, poi i luoghi; mai dedotto dai soli sistemi del modello', () => {
  assert.equal(scopeOf(M({ id: 1, route: 'Stellar' })).scope, 'stellare');
  assert.equal(scopeOf(M({ id: 2, type: 'Hauling - Planetary' })).scope, 'planetaria');
  assert.equal(scopeOf(M({ id: 3, interstellar: true })).scope, 'interstellare');
  assert.equal(scopeOf(M({ id: 4, systems: ['pyro', 'stanton'] })).scope, 'nd');
  const planetOf = (i) => ({ 0: 'P1', 1: 'P1', 2: 'P2' })[i] ?? null;
  const s = scopeOf(M({ id: 5, objectives: [{ ids: [0] }, { ids: [1] }] }), planetOf);
  assert.deepEqual(s, { scope: 'planetaria', how: 'luoghi' });
  assert.equal(scopeOf(M({ id: 6, objectives: [{ ids: [0] }, { ids: [2] }] }), planetOf).scope, 'stellare');
});

test('righe: varianti unite, paga min-max, ricerca e filtri, gruppi per raggio', () => {
  const ms = [
    M({ id: 'a', group: 'g1', title: 'Carbon run', route: 'Stellar', reward: 1000, orders: [{ cargo: 'Carbon' }], company: 'Red Wind Linehaul' }),
    M({ id: 'b', group: 'g1', title: 'Carbon run', route: 'Stellar', reward: 3000, orders: [{ cargo: 'Carbon' }], company: 'Red Wind Linehaul' }),
    M({ id: 'c', title: 'Bounty', category: 'combat', type: 'Bounty Hunter', systems: ['stanton'], illegal: true }),
  ];
  const rows = jobRows(ms);
  assert.equal(rows.length, 2);
  const g1 = rows.find((r) => r.id === 'g1');
  assert.equal(g1.variants, 2); assert.equal(g1.rewardMin, 1000); assert.equal(g1.rewardMax, 3000);
  assert.equal(searchRows(rows, 'carbon red').length, 1);
  assert.equal(searchRows(rows, 'pyro').length, 1);
  assert.equal(filterRows(rows, { legal: true }).length, 1);
  assert.equal(filterRows(rows, { system: 'stanton' })[0].id, 'c');
  assert.deepEqual(groupByScope(rows).map((g) => g.id), ['stellare', 'nd']);
  assert.equal(countByJob(ms).trasporto, 1);
});

const LOC = [
  { Provider: { UUID: 'p1', Name: 'HPP_Test' }, Locations: [{ Name: 'Daymar', Type: 'moon', System: 'Stanton', Location: 'Stanton2b' }],
    Groups: [
      { GroupName: 'SpaceShip_Mineables', GroupProbability: 0.06, Deposits: [
        { ResourceUUID: 'r1', RelativeProbability: 3, ResourceQualities: [{ ResourceKey: 'Raw_Quantainium', MinPercentage: 10, MaxPercentage: 70 }, { ResourceKey: 'Raw_Quantainium', MinPercentage: 2, MaxPercentage: 5 }] },
        { ResourceUUID: 'r2', RelativeProbability: 1 }] },
      { GroupName: 'Salvage_FreshDerelicts', GroupProbability: 0.1, Deposits: [{ ResourceUUID: 'r2', RelativeProbability: 1 }] },
      { GroupName: 'FPS mineables', GroupProbability: 0.2, Deposits: [{ ResourceUUID: 'r2', RelativeProbability: 1 }] },
    ] },
  { Provider: { UUID: 'p2', Name: 'Loot_Caves_Unoccupied_Sand_Pyro' }, Locations: [{ Name: 'A', Type: 'cave', System: 'Pyro' }, { Name: 'B', Type: 'cave', System: 'Pyro' }], Groups: [{ GroupName: 'Salvage_X', Deposits: [{ ResourceUUID: 'r2', RelativeProbability: 1 }] }] },
];
const RES = [
  { UUID: 'r1', Key: 'Rock_Q', Composition: { DepositName: 'Quantainium (Raw)', Parts: [{ Key: 'Raw_Quantainium', Name: 'Quantainium (Raw)', MinPercentage: 1, MaxPercentage: 2 }] } },
  { UUID: 'r2', Key: 'Rock_I', Composition: { DepositName: 'Iron Ore', Parts: [{ Key: 'Iron', Name: 'Iron Ore', MinPercentage: 20, MaxPercentage: 60 }] } },
];

test('mining: solo nave/ROC/a mano, probabilita normalizzate, fasce di qualita unite', () => {
  assert.equal(methodOf('SpaceShip_Mineables'), 'nave'); assert.equal(methodOf('FPS mineables'), 'mano'); assert.equal(methodOf('Salvage_X'), null);
  const db = buildMining(LOC, RES, { patch: '4.10.3-LIVE.1' });
  assert.equal(db.places.length, 1); // le grotte con solo salvage non entrano
  const day = db.places[0];
  assert.deepEqual(day.groups.map((g) => g.method), ['nave', 'mano']);
  const q = day.groups[0].deposits[0];
  assert.equal(q.rel, 0.75); assert.equal(q.rock, 'Quantainium');
  assert.deepEqual(q.elements, [{ key: 'Raw_Quantainium', min: 2, max: 70 }]);
  assert.equal(day.groups[0].deposits[1].elements[0].key, 'Iron'); // composizione dal file delle risorse
  const f = findOre(db, 'Raw_Quantainium');
  assert.equal(f.length, 1); assert.equal(f[0].share, 0.75); assert.equal(f[0].maxPct, 70);
  assert.equal(findOre(db, 'Iron', { method: 'mano' })[0].share, 1);
  assert.deepEqual(oreList(db).map((o) => o.name), ['Iron', 'Quantainium']);
});

test('nomi leggibili e avviso dati vecchi', () => {
  assert.equal(cleanElement('Quartz (Raw)'), 'Quartz');
  assert.equal(cleanElement(null, 'RawSilicon'), 'Silicon');
  assert.equal(bodyFromCode('Stanton2b'), 'Crusader'); assert.equal(bodyFromCode('Pyro5'), 'Pyro V');
  assert.match(staleNote('4.10.3-LIVE.1'), /5\.0/); assert.equal(staleNote('5.0.1-LIVE.2'), '');
});
