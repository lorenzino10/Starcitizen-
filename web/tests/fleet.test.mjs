import test from 'node:test';
import assert from 'node:assert/strict';
import { addLocal, allRows, emptyFleet, fleetView, loadFleet, saveFleet, rowFromVista, ago, whereText, statoInfo, shipKey } from '../js/fleet/model.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('una scheda per nave, con l\'ultimo posto e la storia', () => {
  const rows = [
    { id: 1, t_ms: 1000, nave: 'Anvil Liberator', classe: 'ANVL_Liberator', luogo_nome: 'Port Tressler', catena: 'Stanton › microTech › Port Tressler', stato: 'a terra', fonte: 'gioco' },
    { id: 2, t_ms: 5000, nave: 'Anvil Liberator', classe: 'ANVL_Liberator', luogo_nome: 'Lorville', catena: 'Stanton › Hurston › Lorville', stato: 'a terra', fonte: 'gioco' },
    { id: 3, t_ms: 3000, nave: 'Drake Ironclad', classe: 'DRAK_Ironclad', luogo_nome: 'Ruin Station', catena: 'Pyro › Pyro VI › Ruin Station', stato: 'distrutta', fonte: 'gioco' },
  ];
  const v = fleetView(rows);
  assert.deepEqual(v.map((s) => s.last.luogo_nome), ['Lorville', 'Ruin Station']);
  assert.equal(v[0].history.length, 1);
  assert.equal(v[0].history[0].luogo_nome, 'Port Tressler');
  assert.deepEqual(fleetView(rows, { q: 'ruin' }).map((s) => s.last.nave), ['Drake Ironclad']);
  // la nave in cui sei adesso passa davanti
  const now = rowFromVista({ gioco: 'in_gioco', io: { luogo: [{ id: 's', nome: 'Stanton' }] }, nave: { nome: 'Drake Ironclad', classe: 'DRAK_Ironclad' } }, 9000);
  const w = fleetView(rows, { now });
  assert.equal(w[0].last.stato, 'a bordo');
  assert.equal(w[0].history[0].luogo_nome, 'Ruin Station');
  assert.equal(rowFromVista({ gioco: 'menu', nave: { nome: 'x' } }), null);
});

test('scritte a mano a ponte spento: restano in questo browser', () => {
  const st = mem();
  const f = emptyFleet();
  assert.throws(() => addLocal(f, { nave: '', luogo: 'Lorville' }), /nome della nave/);
  assert.throws(() => addLocal(f, { nave: 'Ursa', luogo: ' ' }), /dove/);
  const r = addLocal(f, { nave: 'Crusader Hercules C2', luogo: 'Lorville', nota: 'hangar 07', stato: 'boh' }, 2000);
  assert.equal(r.stato, 'a terra'); assert.equal(r.solo_qui, true); assert.match(r.id, /^L/);
  saveFleet(f, st);
  const g = loadFleet(st);
  assert.equal(allRows(g)[0].nota, 'hangar 07');
  assert.equal(shipKey({ nave: '  Crusader  Hercules C2 ' }), 'crusader hercules c2');
});

test('testi: da quanto, dove, stato', () => {
  const now = 10 * 86400000;
  assert.equal(ago(now - 30_000, now), 'adesso');
  assert.equal(ago(now - 20 * 60_000, now), '20 min fa');
  assert.equal(ago(now - 3 * 3600_000, now), '3 h fa');
  assert.equal(ago(now - 30 * 3600_000, now), 'ieri');
  assert.equal(ago(now - 5 * 86400000, now), '5 giorni fa');
  assert.deepEqual(whereText({ luogo_nome: 'Lorville', catena: 'Stanton › Hurston › Lorville', fonte: 'gioco' }), { main: 'Lorville', chain: 'Stanton › Hurston' });
  assert.equal(whereText({ luogo_nome: 'Stanton', catena: 'Stanton', fonte: 'gioco' }).main, 'spazio aperto (Stanton)');
  assert.equal(whereText({ luogo_nome: 'Lorville', catena: 'Lorville', fonte: 'a mano' }).main, 'Lorville');
  assert.equal(statoInfo('distrutta').icon, '💥');
});
