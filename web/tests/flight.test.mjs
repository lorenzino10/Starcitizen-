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

// ---- 4.1.0: tempi (flight/timing.js). Corpo e drive SINTETICI.
import { makeTimeModel, fmtDur } from '../js/flight/timing.js';
import { driveProfile, stockDriveFor, shipInfo } from '../js/flight/drives.js';

const DRIVE = { vmax: 1e8, ve: 0, a1: 0, a2: 0, spool: 10 }; // accelerazione istantanea: tempo = d/v
const fakeGeo = (list, surfaceOf = {}) => ({ places: list, surface: (id) => (surfaceOf[id] ? { ok: true, body: surfaceOf[id] } : { ok: false }) });

test('tempi: quantum = allineamento + spool + d/v, sosta per fermata, costo in secondi', () => {
  const tm = makeTimeModel({ geo: fakeGeo(places), drive: DRIVE, alignS: 20, stopMin: 10 });
  const l = tm.leg(places[0], places[1], 0); // 10 Gm
  assert.equal(l.s, 20 + 10 + 100);
  const r = planFlight({ start: 'HOME', cap: 696, contracts: [C('c1', 90, ['A', 'B'])], places, tm, t0: 0 });
  assert.ok(r.byTime);
  // tratte HOME-A 10 Gm, A-B 10 Gm, B-DEST 20 Gm = 130 + 130 + 230 s, piu' 3 soste da 600 s
  assert.equal(r.seconds, 130 + 130 + 230 + 3 * 600);
  assert.equal(r.steps[0].arrive, 130 * 1000);
  assert.equal(r.steps[1].arrive, (130 + 600 + 130) * 1000);
});

test('tempi: un luogo a terra gira col pianeta, la distanza cambia con l\'orario', () => {
  const body = { id: 'BODY', name: 'Hurston', system: 'stanton', pos: { x: 100 * G, y: 0, z: 0 } };
  const city = { id: 'CITY', name: 'Lorville', system: 'stanton', pos: { x: 100 * G + 1e6, y: 0, z: 0 } };
  const st = { id: 'ST', name: 'Stazione', system: 'stanton', pos: { x: 0, y: 0, z: 0 } };
  const tm = makeTimeModel({ geo: fakeGeo([body, city, st], { CITY: body }), drive: DRIVE, surfaceMin: 4 });
  assert.ok(tm.isSurface(city)); assert.ok(!tm.isSurface(st));
  const ds = [0, 3, 6, 9].map((h) => tm.leg(st, city, Date.UTC(2026, 11, 20, h)).m);
  assert.ok(Math.max(...ds) - Math.min(...ds) > 1e5, 'la posizione della città deve cambiare nel tempo');
  assert.equal(tm.leg(st, city, 0).surfS, 120); // meta' di discesa+risalita all'arrivo
});

test('drive di serie della C2 dai file di gioco', () => {
  assert.equal(stockDriveFor('Crusader C2 Hercules Starlifter'), 'just_s03_kama');
  const k = driveProfile('just_s03_kama');
  assert.equal(k.name, 'Kama'); assert.ok(k.vmax > 1e8 && k.a1 > 0 && k.spool > 0);
  assert.equal(fmtDur(200), '3 min 20 s'); assert.equal(fmtDur(3900), '1 h 05 min');
});

test('tutte le navi dai file: Liberator con stiva e drive di serie; M2 non ha il Kama', () => {
  const l = shipInfo('anvil liberator');
  assert.equal(l.name, 'Anvil Liberator'); assert.equal(l.scu, 400); assert.equal(l.drive, 'wetk_s03_pontes');
  assert.equal(stockDriveFor('Crusader M2 Hercules Starlifter'), 'wetk_s03_pontes');
  assert.equal(shipInfo('nave inventata'), null);
});

test('stiva libera: senza limite non scarica a metà giro, il carico può superare la nave', () => {
  const r = planFlight({ start: 'HOME', cap: Infinity, contracts: [C('c1', 120, ['A', 'B']), C('c2', 60, ['C'])], places });
  assert.equal(r.deliveries, 1);
  assert.equal(r.maxHold, 180);
});

// 4.4.0: SCARICO AUTOMATICO (soglia sotto la stiva)
import { fullAt } from '../js/flight/route.js';

test('fullAt: percentuale della stiva per difetto, 100% = stiva', () => {
  assert.equal(fullAt(2200, 90), 1980);
  assert.equal(fullAt(2200, 100), 2200);
  assert.equal(fullAt(400, 85), 340);
  assert.equal(fullAt(Infinity, 90), Infinity);
});

test('Ironclad 2200: 3 ritiri e sei a 2000 (oltre il 90%) → vai a scaricare prima del 4°', () => {
  const contracts = [C('c1', 2600, [{ id: 'A', scu: 700 }, { id: 'B', scu: 700 }, { id: 'C', scu: 600 }, { id: 'HOME', scu: 600 }])];
  const r = planFlight({ start: 'HOME', cap: 2200, full: fullAt(2200, 90), contracts, places });
  assert.ok(!r.error, r.error);
  const mid = r.steps.find((s) => s.reason === 'full');
  assert.ok(mid, 'deve esserci una tappa VAI A SCARICARE');
  assert.equal(mid.place, 'DEST');
  assert.ok(mid.holdBefore >= 1980 && mid.holdBefore <= 2200);
  assert.ok(r.steps.every((s) => s.holdAfter <= 2200));
  assert.equal(r.unloadStops, 1);
  assert.equal(r.steps.reduce((n, s) => n + s.unload.reduce((m, x) => m + x.scu, 0), 0), 2600);
});

test('senza soglia (100%) si riempie fino alla stiva; con 90% si scarica prima', () => {
  const contracts = [C('c1', 2150, [{ id: 'A', scu: 1000 }, { id: 'B', scu: 1000 }, { id: 'C', scu: 150 }])];
  const r100 = planFlight({ start: 'HOME', cap: 2200, full: 2200, contracts, places });
  assert.equal(r100.deliveries, 1);
  assert.equal(r100.unloadStops, 0);
  const r90 = planFlight({ start: 'HOME', cap: 2200, full: 1980, contracts, places });
  assert.equal(r90.deliveries, 2);
  assert.equal(r90.steps.find((s) => s.reason)?.reason, 'full');
});

test('merce gia\' a bordo oltre la soglia: la prima tappa e\' lo scarico', () => {
  const contracts = [C('c1', 2400, [{ id: 'A', loaded: 2000 }, { id: 'B', scu: 400 }])];
  const r = planFlight({ start: 'C', cap: 2200, full: 1980, contracts, places });
  assert.equal(r.steps[0].place, 'DEST');
  assert.equal(r.steps[0].reason, 'full');
  assert.equal(r.steps[0].holdBefore, 2000);
});

test('store: lo scarico automatico si accende una volta sui piani salvati prima del 4.4.0', async () => {
  const { loadFlight } = await import('../js/flight/store.js');
  const mem = { v: JSON.stringify({ contracts: [], capLimit: false }), getItem() { return this.v; }, setItem(_, v) { this.v = v; } };
  const s = loadFlight(mem);
  assert.equal(s.capLimit, true); assert.equal(s.fullPct, 90);
  const mem2 = { v: JSON.stringify({ contracts: [], capLimit: false, unloadV: 1 }), getItem() { return this.v; } };
  assert.equal(loadFlight(mem2).capLimit, false);
});

// 4.5.0: CASSE (cargo.js) e griglie Ironclad
import { boxesOf, packCheck, holdFor, holdStats, boxText } from '../js/flight/cargo.js';
import { fitsHold } from '../js/flight/route.js';

test('casse: dalla piu\' grande permessa in giu\'', () => {
  assert.deepEqual(boxesOf(233, 32), { 32: 7, 8: 1, 1: 1 });
  assert.deepEqual(boxesOf(233, 8), { 8: 29, 1: 1 });
  assert.equal(boxText(boxesOf(100, 32)), '3×32 + 1×4');
});

test('Ironclad: griglie dei file di gioco, 2200 SCU, al massimo 54 casse da 32', () => {
  const h = holdFor('Drake Ironclad');
  assert.deepEqual(holdStats(h), { main: 2160, secure: 40, total: 2200, max32: 54 });
  assert.equal(packCheck(h, { 32: 54 }).fits, true);
  assert.equal(packCheck(h, { 32: 55 }).fits, false);
  assert.equal(packCheck(h, { 32: 54, 16: 27 }).fits, true); // 1728 + 432 = 2160
  assert.equal(packCheck(h, { 32: 54, 16: 28 }).fits, false); // le 16 non entrano nelle secure da 8
  assert.equal(packCheck(h, { 32: 54, 16: 27, 8: 5 }).fits, true); // le 8 nelle 5 secure: 2200
  assert.equal(holdStats(holdFor('Crusader C2 Hercules Starlifter')).max32, 20);
  assert.equal(holdFor('Anvil Liberator'), null);
});

test('fitsHold: senza griglie contano gli SCU, con le griglie le casse', () => {
  const h = holdFor('Drake Ironclad');
  const big = [{ scu: 1792, box: 32 }]; // 56 casse da 32
  assert.equal(fitsHold(big, 2200), true);
  assert.equal(fitsHold(big, 2200, h), false);
  assert.equal(fitsHold([{ scu: 1792, box: 8 }], 2200, h), true);
  assert.equal(fitsHold([{ scu: 1792 }], 2200, h), true); // cassa non nota: a volume
});

test('Ironclad con soli 32: 2000 SCU in SCU entrano, in casse no → il piano scarica a metà', () => {
  const contracts = [
    { ...C('a', 1024, [{ id: 'A', scu: 1024 }]), maxBox: 32 },
    { ...C('b', 960, [{ id: 'B', scu: 960 }]), maxBox: 32 },
  ];
  const noGrid = planFlight({ start: 'HOME', cap: 2200, contracts, places });
  assert.equal(noGrid.deliveries, 1);
  const grid = planFlight({ start: 'HOME', cap: 2200, grid: holdFor('Drake Ironclad'), contracts, places });
  assert.ok(!grid.error, grid.error);
  assert.equal(grid.deliveries, 2);
  assert.equal(grid.steps.find((s) => s.reason)?.reason, 'room');
  assert.ok(grid.boxed);
});

test('a parità di strada si caricano prima le casse da 32', () => {
  // A e B alla stessa distanza da HOME e da DEST (punti simmetrici): l'ordine lo decidono le casse
  const pl = [P('HOME', 0), { id: 'A', name: 'A', system: 'pyro', pos: { x: 10 * G, y: 1 * G, z: 0 } }, { id: 'B', name: 'B', system: 'pyro', pos: { x: 10 * G, y: -1 * G, z: 0 } }, P('DEST', 20)];
  const contracts = [{ ...C('small', 64, [{ id: 'A', scu: 64 }]), maxBox: 8 }, { ...C('big', 64, [{ id: 'B', scu: 64 }]), maxBox: 32 }];
  const r = planFlight({ start: 'HOME', cap: 2200, grid: holdFor('Drake Ironclad'), contracts, places: pl });
  assert.deepEqual(r.steps.map((s) => s.place), ['B', 'A', 'DEST']);
  assert.equal(r.bigLate, 0);
});

test('store: Ironclad come nave di partenza una volta sui piani vecchi, poi resta la scelta', async () => {
  const { loadFlight } = await import('../js/flight/store.js');
  const old = { getItem: () => JSON.stringify({ contracts: [], ship: { name: 'Anvil Liberator', cap: 400 }, unloadV: 1, capLimit: false, timing: { drive: 'wetk_s03_pontes', driveSetByUser: false } }) };
  const s = loadFlight(old);
  assert.equal(s.ship.name, 'Drake Ironclad'); assert.equal(s.ship.cap, 2200);
  assert.equal(s.capLimit, false); // scelta sullo scarico rispettata
  assert.equal(s.timing.drive, undefined);
  const now = { getItem: () => JSON.stringify({ contracts: [], ship: { name: 'Anvil Liberator', cap: 400 }, unloadV: 2 }) };
  assert.equal(loadFlight(now).ship.name, 'Anvil Liberator');
});

test('parse: cassa piu\' grande dal testo, se c\'e\'', async () => {
  const { parseMissionText } = await import('../js/flight/parse.js');
  assert.equal(parseMissionText('Consegna 0/156 SCU di Carbon a Ruin Station. Contenitori fino a 32 SCU.').maxBox, 32);
  assert.equal(parseMissionText('Max container size: 16 SCU').maxBox, 16);
  assert.equal(parseMissionText('Consegna 0/156 SCU di Carbon a Ruin Station').maxBox, null);
});
