// 4.4.0 fase 2: PORTAFOGLIO automatico (mergeGameMoves) e CONTI (live/money.js) dal saldo del gioco.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWallet, setBalance, mergeGameMoves, fromGame, addMoney } from '../js/shop/wallet.js';
import { perDay, lastSession, paidContracts, spendByReason } from '../js/live/money.js';

const H = 3.6e6;
const T0 = new Date(2026, 11, 20, 20, 0).getTime(); // 20/12 ore 20 locali
const rows = [ // come /api/saldo: dal piu' nuovo
  { id: 4, t_ms: T0 + 2 * H, valore: 1_180_000, delta: -20_000, motivo: 'rifornimento', luogo: 'Area18' },
  { id: 3, t_ms: T0 + H, valore: 1_200_000, delta: 250_000, motivo: 'paga contratto: Consegna Red Wind', luogo: 'Ruin Station' },
  { id: 2, t_ms: T0 + 0.5 * H, valore: 950_000, delta: -50_000, motivo: 'spesa', luogo: null },
  { id: 1, t_ms: T0, valore: 1_000_000, delta: null, motivo: null, luogo: null },
];
const ses = [{ id: 1, inizio_ms: T0, fine_ms: T0 + 2 * H, saldo_inizio: 1_000_000, saldo_fine: 1_180_000 }];

test('portafoglio: i movimenti del ponte entrano una volta sola, il saldo e\' quello del gioco', () => {
  const w = emptyWallet();
  assert.equal(mergeGameMoves(w, rows), true);
  assert.equal(w.balance, 1_180_000);
  assert.equal(w.log.length, 4);
  assert.equal(w.log[0].kind, 'saldo');
  assert.equal(w.log.at(-1).delta, -20_000);
  assert.match(w.log[2].why, /^paga contratto: Consegna Red Wind · Ruin Station 📡$/);
  assert.equal(fromGame(w), true);
  assert.equal(mergeGameMoves(w, rows), false); // seconda volta: niente doppioni
  assert.equal(w.log.length, 4);
  // il ponte capisce dopo che era un rifornimento: la riga cambia motivo, non si duplica
  const again = rows.map((r) => (r.id === 2 ? { ...r, motivo: 'riparazione' } : r));
  assert.equal(mergeGameMoves(w, again), true);
  assert.match(w.log[1].why, /^riparazione/);
  assert.equal(w.log.length, 4);
});

test('portafoglio: il saldo scritto a mano dopo resta, i movimenti vecchi del ponte non lo scavalcano', () => {
  const w = emptyWallet();
  setBalance(w, 2_000_000, 'scritto da te', T0 + 3 * H);
  assert.equal(mergeGameMoves(w, rows), false);
  assert.equal(w.balance, 2_000_000);
  assert.equal(fromGame(w), false);
  addMoney(w, 10, 'x', T0 + 4 * H);
  const nuovo = [{ id: 9, t_ms: T0 + 5 * H, valore: 2_100_000, delta: 100_000, motivo: 'entrata', luogo: null }];
  assert.equal(mergeGameMoves(w, nuovo), true);
  assert.equal(w.balance, 2_100_000);
  assert.equal(fromGame(w), true);
});

test('conti: per giorno, sessione, contratti pagati, spese', () => {
  const d = perDay(rows, ses);
  assert.equal(d.length, 1);
  assert.equal(d[0].net, 180_000);
  assert.equal(d[0].in, 250_000);
  assert.equal(d[0].out, 70_000);
  assert.equal(d[0].hours, 2);
  assert.equal(d[0].perHour, 90_000);
  const s = lastSession(rows, ses);
  assert.equal(s.net, 180_000); assert.equal(s.perHour, 90_000);
  const p = paidContracts(rows);
  assert.deepEqual(p.map((x) => [x.title, x.times, x.total]), [['Consegna Red Wind', 1, 250_000]]);
  const sp = spendByReason(rows);
  assert.deepEqual(sp, [{ why: 'spesa', total: 50_000 }, { why: 'rifornimento', total: 20_000 }]);
  assert.equal(lastSession([], []), null);
  assert.equal(perDay([], [{ inizio_ms: T0, fine_ms: T0 + 60000 }])[0].perHour, null); // meno di 3 minuti: niente media
});
