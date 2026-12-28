import test from 'node:test';
import assert from 'node:assert/strict';
import { shipRows, filterShips, dealerText } from '../js/shop/shiplist.js';
import { DEALERS, SHIPLIST } from '../js/shop/shiplist-data.js';
import { emptyWallet, noteGameBalance, mergeGameMoves } from '../js/shop/wallet.js';

test('elenco navi: 182 modelli, rivenditori noti, dal piu\' caro', () => {
  assert.equal(SHIPLIST.length, 182);
  const rows = shipRows();
  assert.ok(rows.every((r) => r.d && r.price > 0));
  assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].price >= r.price));
  assert.equal(rows[0].name, 'Origin 890 Jump');
  assert.equal(dealerText(DEALERS.lorville), 'New Deal, dentro Teasa Spaceport — Lorville, Hurston, Stanton');
  assert.equal(dealerText(DEALERS.ruin), 'Buy and Fly — Ruin Station, Pyro');
});

test('elenco navi: cerca, tipo, rivenditore, saldo', () => {
  const rows = shipRows();
  assert.deepEqual(filterShips(rows, { q: 'hercules' }).map((r) => r.name).sort(), ['Crusader A2 Hercules Starlifter', 'Crusader C2 Hercules Starlifter', 'Crusader M2 Hercules Starlifter']);
  assert.ok(filterShips(rows, { kind: 'terra' }).every((r) => r.ground));
  assert.ok(filterShips(rows, { dealer: 'levski' }).every((r) => r.d.city === 'Levski'));
  const p = filterShips(rows, { balance: 2_000_000, mode: 'posso' });
  assert.ok(p.length && p.every((r) => r.price <= 2_000_000 && r.left >= 0));
  const q = filterShips(rows, { balance: 2_000_000, mode: 'quasi' });
  assert.ok(q.length && q.every((r) => r.price > 2_000_000 && r.price <= 3_000_000));
});

test('saldo sempre salvato: dalla vista LIVE, poi il ponte non fa doppioni', () => {
  const w = emptyWallet();
  assert.equal(noteGameBalance(w, 0), false);                     // caricamento
  assert.equal(noteGameBalance(w, 1_000_000, { luogo: 'Lorville', now: 1000 }), true);
  assert.equal(noteGameBalance(w, 1_000_000), false);             // uguale: niente
  assert.equal(w.balance, 1_000_000);
  noteGameBalance(w, 1_200_000, { now: 5000 });
  assert.equal(w.log.at(-1).delta, 200_000);
  assert.equal(w.log.length, 2);
  // il ponte manda le stesse due righe: prendono il gid, nessuna riga nuova
  mergeGameMoves(w, [{ id: 7, t_ms: 1200, valore: 1_000_000, delta: null, luogo: 'Lorville' }, { id: 8, t_ms: 5100, valore: 1_200_000, delta: 200_000, motivo: 'paga contratto: X' }]);
  assert.equal(w.log.length, 2);
  assert.deepEqual(w.log.map((m) => m.gid), [7, 8]);
  assert.match(w.log[1].why, /paga contratto/);
  assert.equal(w.balance, 1_200_000);
});
