// 4.3.0: PORTAFOGLIO (shop/wallet.js) e NEGOZIO (shop/catalog.js, buildVehicleMarket).
// Mercato SINTETICO nella forma di market.json/dest.json (categorie UEX reali del 2026-11-09).
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWallet, setBalance, addMoney, undoLast, loadWallet, saveWallet } from '../js/shop/wallet.js';
import { buildShop, shopView, shopGroup, groupCounts } from '../js/shop/catalog.js';
import { buildVehicleMarket, buildMarket } from '../js/dest/build.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('portafoglio: saldo, paga incassata, spesa, annulla', () => {
  const w = emptyWallet();
  setBalance(w, 1500000, 'scritto da te', Date.UTC(2026, 11, 21));
  addMoney(w, 958250, 'paga contratto Carbon 170');
  assert.equal(w.balance, 2458250);
  addMoney(w, -300000, 'comprato Size 3 missile');
  assert.equal(w.balance, 2158250);
  undoLast(w); assert.equal(w.balance, 2458250);
  undoLast(w); assert.equal(w.balance, 1500000);
  assert.throws(() => setBalance(w, -5));
  const st = mem(); saveWallet(w, st); assert.equal(loadWallet(st).balance, 1500000);
  assert.equal(loadWallet(mem()).balance, null);
});

const market = {
  meta: { fetchedAt: '2026-12-21T05:17:00Z' },
  categories: {
    1: { id: 1, section: 'Vehicle Weapons', name: 'Guns' }, 2: { id: 2, section: 'Vehicle Weapons', name: 'Missiles' },
    3: { id: 3, section: 'Systems', name: 'Shield Generators' }, 4: { id: 4, section: 'Personal Weapons', name: 'Rifles' },
    5: { id: 5, section: 'Armor', name: 'Helmets' }, 6: { id: 6, section: 'Commodities', name: 'Foods' }, 7: { id: 7, section: 'Systems', name: 'Quantum Drives' },
  },
  items: { 10: ['CF-337 Panther Repeater', 1], 11: ['Ignite II Missile', 2], 12: ['FR-76 Shield Generator', 3], 13: ['P4-AR Rifle', 4], 14: ['Morningstar Helmet', 5], 15: ['Big Benny\'s', 6], 16: ['Kama Quantum Drive', 7] },
  itemPrices: [
    [10, 100, 21000, 0, 1766200000], [10, 200, 19500, 0, 1766300000], [11, 100, 2300, 0, 1766300000], [12, 300, 350000, 0, 1766300000],
    [13, 200, 4500, 0, 1766300000], [14, 100, 1900, 0, 1766300000], [15, 100, 9, 0, 1766300000], [16, 300, 77000, 0, 1766300000],
  ],
  vehicles: { 7: ['Drake Cutlass Black', 'Drake Interplanetary', 46] },
  vehiclePrices: [[7, 400, 2150000, 1766300000]],
};
const terminals = {
  100: { id: 100, name: 'Cubby Blast - Area18', system: 'stanton', placeId: 'a18' },
  200: { id: 200, name: 'Ruin Station - Admin', system: 'pyro', placeId: 'ruin' },
  300: { id: 300, name: 'Platinum Bay - Port Tressler', system: 'stanton', placeId: 'pt' },
  400: { id: 400, name: 'Astro Armada - Area18', system: 'stanton', placeId: 'a18' },
};
const names = { a18: 'Area18', ruin: 'Ruin Station', pt: 'Port Tressler' };
const shop = buildShop({ market, terminals, placeName: (id) => names[id] });

test('negozio: gruppi giusti, cibo escluso, prezzo più basso e posto', () => {
  assert.equal(shopGroup({ section: 'Vehicle Weapons', name: 'Missiles' }, 'Ignite II Missile'), 'missili');
  assert.equal(shopGroup({ section: 'Systems', name: 'Quantum Drives' }, 'Kama'), 'componenti');
  assert.equal(shopGroup({ section: 'Commodities', name: 'Foods' }, 'Big Benny\'s'), null);
  assert.ok(!shop.items.some((x) => x.name === "Big Benny's"));
  const gun = shop.items.find((x) => x.name.startsWith('CF-337'));
  assert.equal(gun.min, 19500); assert.equal(gun.offers[0].terminal, 'Ruin Station - Admin'); assert.equal(gun.offers[0].place, 'Ruin Station');
  const ship = shop.items.find((x) => x.group === 'navi');
  assert.deepEqual([ship.name, ship.min, ship.scu, ship.offers[0].place], ['Drake Cutlass Black', 2150000, 46, 'Area18']);
  assert.equal(shop.hasShips, true);
});

test('negozio: con 400.000 aUEC vedo solo quello che posso comprare, dal più caro', () => {
  const v = shopView(shop, { balance: 400000, mode: 'posso', sort: 'caro' });
  assert.deepEqual(v.rows.map((r) => r.name), ['FR-76 Shield Generator', 'Kama Quantum Drive', 'CF-337 Panther Repeater', 'P4-AR Rifle', 'Ignite II Missile', 'Morningstar Helmet']);
  assert.equal(v.rows[0].left, 50000);
  const tutto = shopView(shop, { balance: 400000, mode: 'tutto' });
  assert.equal(tutto.rows[0].name, 'Drake Cutlass Black'); assert.equal(tutto.rows[0].missing, 1750000); assert.equal(tutto.rows[0].canBuy, false);
});

test('negozio: filtro sistema usa solo i prezzi di quel sistema', () => {
  const v = shopView(shop, { balance: null, system: 'stanton', q: 'panther' });
  assert.equal(v.rows[0].best, 21000);
  assert.equal(shopView(shop, { system: 'pyro', group: 'navi' }).total, 0);
});

test('negozio: "mi manca poco" (fino al 25% del saldo) e ricerca in italiano', () => {
  const v = shopView(shop, { balance: 300000, mode: 'quasi' });
  assert.deepEqual(v.rows.map((r) => r.name), ['FR-76 Shield Generator']);
  assert.equal(shopView(shop, { q: 'missil', mode: 'tutto' }).rows[0].name, 'Ignite II Missile');
  assert.equal(shopView(shop, { q: 'scudo', mode: 'tutto' }).rows[0].name, 'FR-76 Shield Generator');
  const n = groupCounts(shop, { balance: 400000, mode: 'posso' });
  assert.equal(n.navi, 0); assert.equal(n.missili, 1);
});

test('mercato UEX: navi dai prezzi dei concessionari, nome dall\'elenco veicoli o dalla riga', () => {
  const r = buildVehicleMarket({
    vehicles: [{ id: 7, name: 'Cutlass Black', name_full: 'Drake Cutlass Black', company_name: 'Drake Interplanetary', scu: 46 }],
    vehicles_purchases_prices_all: [
      { id_vehicle: 7, id_terminal: 400, price_buy: 2150000, date_modified: 1766300000 },
      { id_vehicle: 9, id_terminal: 400, price_buy: 0, price_buy_avg: 950000, vehicle_name: 'Aurora MR' },
      { id_vehicle: 10, id_terminal: 400, price_buy: 0 },
    ],
  });
  assert.deepEqual(r.vehicles[7], ['Drake Cutlass Black', 'Drake Interplanetary', 46]);
  assert.deepEqual(r.vehicles[9][0], 'Aurora MR');
  assert.equal(r.vehiclePrices.length, 2);
  // senza i dati delle navi il mercato resta quello di prima
  const m = buildMarket({ items_prices_all: [], categories: [] });
  assert.deepEqual(m.vehiclePrices, []);
});
