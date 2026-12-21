// 4.4.0: 📡 LIVE, conti sulla telemetria del ponte (live/model.js) e collegamento (live/client.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchPlace, systemOf, calibrate, fuelRate, autonomy, stepTracker, fmtEta, bridgeBase, speedMms } from '../js/live/model.js';
import { createLive } from '../js/live/client.js';
import { jumpTime } from '../js/core/qtdrive.js';
import { driveProfile, stockDriveFor } from '../js/flight/drives.js';
import { makeTimeModel } from '../js/flight/timing.js';

const L = (...n) => n.map((x) => ({ id: x, nome: x }));
const fakeGeo = (names) => ({
  resolve: (name, sys) => { const p = names[name]; return p && (!sys || p.system === sys) ? { place: p, how: 'esatto' } : null; },
});
const PT = { id: 'pt', name: 'Port Tressler', system: 'stanton', kind: 'station' };
const MT = { id: 'mt', name: 'microTech', system: 'stanton', kind: 'planet' };

test('sistema e luogo dalla catena del gioco', () => {
  assert.equal(systemOf(L('Stanton', 'microTech')), 'stanton');
  assert.equal(systemOf(L('Pyro')), 'pyro');
  const g = fakeGeo({ 'Port Tressler': PT, microTech: MT });
  assert.deepEqual(matchPlace(g, L('Stanton', 'microTech', 'Port Tressler')), { place: PT, exact: true, name: 'Port Tressler' });
  // luogo piu' interno sconosciuto: risale al pianeta, ma non e' "esatto"
  assert.equal(matchPlace(g, L('Stanton', 'microTech', 'Hangar 04')).exact, false);
  assert.equal(matchPlace(g, L('Stanton', 'microTech', 'Hangar 04')).place, MT);
  assert.equal(matchPlace(g, L('Stanton')), null); // solo il sistema: spazio aperto
  assert.equal(matchPlace(g, L('Pyro', 'Port Tressler')), null); // sistema diverso
});

const drive = driveProfile(stockDriveFor('Anvil Liberator') ?? 'just_s03_kama');
const salto = (gm, f = 1, extra = {}) => ({ completo: 1, distanza_m: gm * 1e9, durata_s: jumpTime(gm * 1e9, drive) * f, nave: 'Anvil Liberator', qt_inizio: 0.9, qt_fine: 0.9 - 0.019 * gm, ...extra });

test('taratura: mediana sui salti veri, almeno 3, scarta i dati assurdi', () => {
  assert.equal(calibrate([salto(20, 1.1), salto(30, 1.1)], 'Anvil Liberator', drive).factor, 1);
  const c = calibrate([salto(20, 1.1), salto(30, 1.12), salto(5, 1.08), salto(25, 9), salto(0.5, 3), salto(10, 1.1, { completo: 0 })], 'Anvil Liberator', drive);
  assert.equal(c.n, 3);
  assert.ok(Math.abs(c.factor - 1.1) < 1e-3);
  assert.equal(calibrate([salto(20, 1.1), salto(30, 1.1), salto(5, 1.1)], 'Crusader C2 Hercules Starlifter', drive).n, 0); // altra nave
});

test('il fattore allunga davvero i tempi quantum del piano', () => {
  const geo = { places: [], surface: () => null };
  const a = { id: 'a', system: 'stanton', pos: { x: 0, y: 0, z: 0 } }; const b = { id: 'b', system: 'stanton', pos: { x: 20e9, y: 0, z: 0 } };
  const t1 = makeTimeModel({ geo, drive, alignS: 0 }).leg(a, b, 0).s;
  const t2 = makeTimeModel({ geo, drive, alignS: 0, qtFactor: 1.2 }).leg(a, b, 0).s;
  assert.ok(Math.abs((t2 - drive.spool) / (t1 - drive.spool) - 1.2) < 1e-9);
});

test('consumo e autonomia', () => {
  const r = fuelRate([salto(20), salto(30), salto(10, 1, { qt_fine: null })], 'Liberator');
  assert.equal(r.n, 2); assert.ok(Math.abs(r.perGm - 0.019) < 1e-9);
  const ok = autonomy({ fuel: 0.62, rate: r, meters: 20e9 });
  assert.ok(ok.known && ok.ok && Math.abs(ok.rangeGm - 0.62 / 0.019) < 1e-9);
  assert.equal(autonomy({ fuel: 0.62, rate: r, meters: 41e9 }).ok, false);
  assert.equal(autonomy({ fuel: 0.62, rate: r, meters: 31e9 }).tight, true);
  assert.equal(autonomy({ fuel: null, rate: r, meters: 1 }).known, false);
});

test('tappa: arrivato, poi partito quando riparti in quantum', () => {
  const m = {};
  assert.equal(stepTracker(m, { stepPlace: 'A', herePlace: 'X', qtState: 'pronto' }), null);
  assert.equal(stepTracker(m, { stepPlace: 'A', herePlace: 'A', qtState: 'pronto' }), 'arrivato');
  assert.equal(stepTracker(m, { stepPlace: 'A', herePlace: null, qtState: 'allineamento' }), 'arrivato');
  assert.equal(stepTracker(m, { stepPlace: 'A', herePlace: null, qtState: 'in_viaggio' }), 'partito');
  assert.equal(stepTracker(m, { stepPlace: 'A', herePlace: null, qtState: 'in_viaggio' }), null); // una volta sola
});

test('formati e indirizzo del ponte', () => {
  assert.equal(fmtEta(74), '1:14'); assert.equal(fmtEta(3725), '1 h 02'); assert.equal(fmtEta(null), '—');
  assert.equal(speedMms({ distanza_m: 26.4e9, durata_s: 74 }).toFixed(0), '357');
  const st = (v) => ({ getItem: () => v });
  assert.equal(bridgeBase({ hostname: 'lorenzino10.github.io', protocol: 'https:' }, st(null)), 'http://127.0.0.1:8765');
  assert.equal(bridgeBase({ hostname: '192.168.1.20', protocol: 'http:' }, st(null)), '');
  assert.equal(bridgeBase({ hostname: 'lorenzino10.github.io', protocol: 'https:' }, st('http://10.0.0.2:8765/')), 'http://10.0.0.2:8765');
});

test('client: legge il flusso, rilegge il registro quando un salto finisce, tiene la copia', async () => {
  const store = new Map(); const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  let es = null;
  class FakeES { constructor(url) { this.url = url; es = this; this.readyState = 1; } close() { this.readyState = 2; } }
  let calls = 0;
  const fetchFn = async (url) => { if (url.includes('/api/salti')) calls++; return { ok: true, json: async () => [{ id: calls, completo: 1 }] }; };
  const live = createLive({ base: '', ES: FakeES, fetchFn, storage });
  assert.equal(live.wanted(), true); // pagina servita dal ponte
  const seen = []; live.subscribe((p) => seen.push(p));
  live.start();
  assert.equal(es.url, '/api/flusso?hz=4');
  es.onopen(); await new Promise((r) => setTimeout(r, 0));
  assert.equal(live.salti().length, 1);
  const frame = (stato) => ({ data: JSON.stringify({ collegamento: 'collegato', fresco: true, vista: { seq: 1, nave: { qt: { stato } } } }) });
  es.onmessage(frame('in_viaggio'));
  assert.equal(live.get().vista.nave.qt.stato, 'in_viaggio');
  es.onmessage(frame('raffreddamento'));
  await new Promise((r) => setTimeout(r, 1600));
  assert.equal(calls, 2);
  assert.ok(JSON.parse(store.get('navcom.live.v1')).salti.length === 1);
  es.readyState = 2; es.onerror();
  assert.equal(live.get().collegamento, 'ponte_spento');
  live.stop();
  assert.equal(store.get('navcom.live.on'), '0');
});

test('client: rilegge saldo e sessioni quando il saldo del gioco cambia', async () => {
  const store = new Map(); const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  let es = null;
  class FakeES { constructor(url) { this.url = url; es = this; this.readyState = 1; } close() { this.readyState = 2; } }
  const urls = [];
  let bal = 1000;
  const fetchFn = async (url) => { urls.push(url); return { ok: true, json: async () => (url.includes('/api/saldo') ? [{ id: urls.length, t_ms: 1, valore: bal, delta: null }] : []) }; };
  const live = createLive({ base: '', ES: FakeES, fetchFn, storage });
  const got = []; live.onMoney((s) => got.push(s[0].valore));
  live.start(); es.onopen(); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(got, [1000]);
  const frame = (saldo) => ({ data: JSON.stringify({ collegamento: 'collegato', fresco: true, vista: { io: { saldo } } }) });
  es.onmessage(frame(1000)); es.onmessage(frame(1000));
  bal = 5000; es.onmessage(frame(5000));
  await new Promise((r) => setTimeout(r, 3100));
  assert.deepEqual(got, [1000, 5000]);
  assert.equal(urls.filter((u) => u.includes('/api/sessioni')).length, 2);
  assert.equal(JSON.parse(store.get('navcom.live.v1')).saldi[0].valore, 5000);
  live.stop();
});
