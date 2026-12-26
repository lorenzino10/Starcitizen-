// MINING (mining/build.js). MISSIONI per mestiere tolte in 4.5.0. Dati SINTETICI, marcati come tali.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMining, findOre, oreList, methodOf, cleanElement, bodyFromCode, staleNote } from '../js/mining/build.js';

const M = (o) => ({ id: o.id, group: o.group ?? o.id, category: 'hauling', type: 'Hauling', title: 'T', systems: ['pyro'], ...o });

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
