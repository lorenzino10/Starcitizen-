import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEnemyBases, soloVerdict, MAX_POOL } from '../js/enemy/build.js';
import { COMMUNITY } from '../js/enemy/community.js';

const sm = [
  { UUID: 'sys', Name: 'Pyro', Type: { Name: 'Star' }, ParentUUID: null },
  { UUID: 'bloom', Name: 'Bloom', Type: { Name: 'Planet' }, ParentUUID: 'sys' },
  { UUID: 'sf', Name: 'Shadowfall', Type: { Name: 'Outpost' }, ParentUUID: 'bloom', Jurisdiction: { Name: 'XenoThreat' }, Amenities: [], Description: 'There is no bright side to life.' },
  { UUID: 'rv', Name: 'Rustville', Type: { Name: 'Outpost' }, ParentUUID: 'bloom', Jurisdiction: { Name: 'Headhunters' }, Amenities: ['Buy Weapons'] },
  { UUID: 'ruin', Name: 'Ruin Station', Type: { Name: 'Manmade' }, ParentUUID: 'bloom', Jurisdiction: { Name: 'Rough & Ready' }, Amenities: [] },
];
const fac = [
  { file: 'factionreputation_xenothreat.json', json: { Name: 'XenoThreat', FactionType: 'Unlawful', DefaultReaction: 'Neutral', Reputation: {} } },
  { file: 'faction_unlawful_xenothreat.json', json: { Name: 'XenoThreat', FactionType: 'Unlawful', DefaultReaction: 'Hostile' } },
  { file: 'faction_reputation_unlawful_headhunters.json', json: { Name: 'Headhunters', FactionType: 'Unlawful', DefaultReaction: 'Neutral', Reputation: {} } },
  { file: 'faction_unlawful_roughandready.json', json: { Name: 'Rough & Ready', FactionType: 'Unlawful', DefaultReaction: 'Neutral' } },
];
const D = (n) => `X_${n}`;
const mis = (o) => ({ UUID: o.id, Title: o.title, MissionGiver: o.giver, MissionType: { Name: o.type ?? 'Mercenary' }, DebugName: o.debug ?? 'x',
  Difficulty: { MechanicalSkill: D(o.d[0]), MentalLoad: D(o.d[1]), RiskOfLoss: D(o.d[2]), GameKnowledge: D(o.d[3]) },
  LocationPools: o.pools, Combat: o.combat ?? [], Blueprints: o.bp ?? [], MinStanding: { Name: 'Contractor' }, TimeToComplete: 30 });
const at = (...ids) => ({ ResolvedLocations: ids.map((id) => ({ StarmapUUID: id })) });
const contracts = [
  mis({ id: 'm1', title: 'Purge XenoThreat Servers', giver: 'Headhunters', d: [6, 6, 6, 6], debug: 'HH_Shadowfall_BombingRun', pools: { MissionLocationBP: at('sf') },
    combat: [{ SpawnKind: 'Npc', GroupName: 'Soldier x 2', MinGroupSize: 1, MaxSpawns: 2 }, { SpawnKind: 'Npc', GroupName: 'Juggernaut x 1', MinGroupSize: 1, MaxSpawns: 1 }],
    bp: [{ PoolContents: [{ ItemName: 'Atzkav Sniper Rifle' }] }] }),
  // consegna: non e' un attacco
  mis({ id: 'm2', title: 'Deliver', giver: 'Headhunters', type: 'Delivery', d: [3, 3, 3, 3], pools: { MissionLocationBP: at('sf') } }),
  // gruppo regionale troppo grande
  mis({ id: 'm3', title: 'Kill ship', giver: 'Headhunters', d: [4, 4, 4, 4], pools: { MissionLocationBP: at('sf', ...Array.from({ length: MAX_POOL }, (_, i) => `p${i}`)) } }),
  // "vicino a": non e' la base
  mis({ id: 'm4', title: 'Nearby', giver: 'Headhunters', d: [5, 5, 5, 5], pools: { NearbyLocation: at('sf') } }),
  // offerta dalla fazione che comanda la base: non la attacca
  mis({ id: 'm5', title: 'Rustville job', giver: 'Headhunters', d: [5, 5, 5, 5], pools: { MissionLocationBP: at('rv') } }),
  mis({ id: 'm6', title: 'Disable Headhunter Comm Towers', giver: 'Citizens for Prosperity', d: [3, 4, 5, 4], pools: { MissionLocationBP: at('rv') } }),
];

test('basi nemiche: regole della missione di attacco, stato e fonti', () => {
  const { bases } = buildEnemyBases({ starmap: sm, contracts, factions: fac, names: ['Shadowfall', 'Rustville', 'Ruin Station'], community: COMMUNITY });
  const by = Object.fromEntries(bases.map((b) => [b.name, b]));
  const sf = by.Shadowfall;
  assert.equal(sf.system, 'pyro'); assert.equal(sf.parent, 'Bloom');
  assert.equal(sf.status.id, 'ostile');
  assert.deepEqual(sf.missions.map((m) => m.id), ['m1']);
  assert.equal(sf.difficulty.top, 6); assert.equal(sf.difficulty.src, 'gioco');
  assert.equal(sf.enemies.npcMax, 3); assert.equal(sf.enemies.roles.jugg, 1); assert.equal(sf.enemies.roles.soldier, 2);
  assert.equal(sf.solo.label, 'DURA DA SOLO'); assert.equal(sf.solo.src, 'stima');
  assert.deepEqual(sf.missions[0].rewards, ['Atzkav Sniper Rifle']);
  assert.ok(sf.objectives.some((o) => /server/.test(o)));
  assert.equal(sf.defences.src, null);
  const rv = by.Rustville;
  assert.equal(rv.status.id, 'dipende');
  assert.deepEqual(rv.missions.map((m) => m.id), ['m6']);
  const ruin = by['Ruin Station'];
  assert.equal(ruin.status.id, 'contesa'); assert.equal(ruin.difficulty.src, 'community'); assert.equal(ruin.solo.src, 'community');
  assert.equal(bases[0].name, 'Ruin Station');
});

test('basi nemiche: giudizio da solo dalla scala ufficiale 1-7', () => {
  assert.equal(soloVerdict({ skill: 5, mental: 7, risk: 5, know: 5 }).label, 'NON DA SOLO');
  assert.equal(soloVerdict({ skill: 6, mental: 4, risk: 5, know: 5 }).label, 'DURA DA SOLO');
  assert.equal(soloVerdict({ skill: 5, mental: 4, risk: 4, know: 4 }).label, 'IMPEGNATIVA');
  assert.equal(soloVerdict({ skill: 3, mental: 3, risk: 3, know: 3 }).label, 'TRANQUILLA');
  assert.equal(soloVerdict({}), null);
});
