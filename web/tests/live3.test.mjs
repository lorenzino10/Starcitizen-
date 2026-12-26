// 4.4.0 fase 3: ALLARMI, DIAGNOSTICA LAG, CARRIERA, PLANCIA 3D (funzioni pure).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { checkAlarms } from '../js/live/alarms.js';
import { pushPerf, diagnose } from '../js/live/perf.js';
import { career } from '../js/live/career.js';
import { faceOf, healthColor, shieldColor, normalize, genericShip, bounds, computeNormals, decodeCTM } from '../js/live/ship3d.js';

const ship = (o = {}) => ({ nome: 'Anvil Liberator', scafo: 0.9, scudi: { livello: 0.9, facce: [0.9, 0.9, 0.9, 0.9] }, spie: { hit: 'ok', misl: 'ok' }, volo: { quantum: 0.8, idrogeno: 0.8 }, qt: { stato: 'spento' }, ...o });
const V = (nave, io = {}, contratto = null) => ({ nave, io: { crimestat: 0, armistizio: true, ...io }, contratto });

test('allarmi: scattano una volta quando la condizione diventa vera, i gravi si ripetono dopo la pausa', () => {
  const m = {};
  assert.deepEqual(checkAlarms(V(ship()), m, 0), []);
  const low = ship({ scudi: { livello: 0.6, facce: [0.9, 0.2, 0.9, 0.9] } });
  let a = checkAlarms(V(low), m, 1000);
  assert.deepEqual(a.map((x) => x.text), ['Scudo posteriore al 20 per cento']);
  assert.deepEqual(checkAlarms(V(low), m, 2000), []);
  assert.equal(checkAlarms(V(low), m, 32000).length, 1); // ripetuto dopo 30 s
  checkAlarms(V(ship()), m, 33000);
  assert.equal(checkAlarms(V(low), m, 34000).length, 1); // tornato sopra e di nuovo giu': riscatta
  a = checkAlarms(V(ship({ scafo: 0.2, spie: { hit: 'grave_lampeggia', misl: 'minore' } })), m, 40000);
  assert.deepEqual(a.map((x) => x.key).sort(), ['colpi', 'missile', 'scafo25']);
  assert.ok(a.every((x) => x.level === 'crit'));
});

test('allarmi: crimestat, armistizio, arrivo quantum, contratto, autonomia', () => {
  const m = {};
  checkAlarms(V(ship()), m, 0);
  let a = checkAlarms(V(ship(), { crimestat: 1, armistizio: false }), m, 1000);
  assert.deepEqual(a.map((x) => x.key).sort(), ['armistizio', 'crimestat']);
  const qt = (eta) => ship({ qt: { stato: 'in_viaggio', eta_s: eta, destinazione: { id: 'a18', nome: 'Area18' } } });
  assert.equal(checkAlarms(V(qt(90)), m, 2000).length, 0);
  a = checkAlarms(V(qt(29)), m, 3000);
  assert.deepEqual(a.map((x) => x.text), ['Arrivo fra trenta secondi a Area18']);
  assert.equal(checkAlarms(V(qt(10)), m, 4000).length, 0);
  checkAlarms(V(ship()), m, 5000); // salto finito
  assert.equal(checkAlarms(V(qt(20)), m, 6000).length, 1); // salto nuovo verso lo stesso posto: di nuovo
  const c = { id: 'k1', titolo: 'Consegna', scade_ms: 100000 + 9 * 60000 };
  a = checkAlarms(V(ship(), {}, c), m, 100000);
  assert.deepEqual(a.map((x) => x.key), ['scade10']);
  assert.equal(checkAlarms(V(ship(), {}, c), m, 100500).length, 0);
  assert.deepEqual(checkAlarms(V(ship(), {}, c), m, 100000 + 7 * 60000).map((x) => x.key), ['scade3']);
  assert.deepEqual(checkAlarms(V(ship()), m, 200000, { autonomyOk: false }).map((x) => x.key), ['autonomia']);
});

test('lag: server, rete, PC (GPU o CPU), tutto ok', () => {
  const run = (d) => { const b = []; for (let i = 0; i < 20; i++) pushPerf(b, d, i * 1000); return diagnose(b, 19000); };
  assert.equal(run({ fps: 60, ping_ms: 40, perdita: 0, server_fps: 6, main_ms: 8, gpu_ms: 10 }).who, 'server');
  assert.equal(run({ fps: 60, ping_ms: 250, perdita: 0, server_fps: 30 }).who, 'rete');
  const gpu = run({ fps: 22, ping_ms: 40, perdita: 0, server_fps: 30, main_ms: 20, gpu_ms: 44 });
  assert.equal(gpu.who, 'pc'); assert.match(gpu.detail, /Scheda video/);
  assert.match(run({ fps: 22, ping_ms: 40, perdita: 0, server_fps: 30, main_ms: 44, gpu_ms: 20 }).detail, /Processore/);
  assert.equal(run({ fps: 70, ping_ms: 40, perdita: 0, server_fps: 30 }).who, 'ok');
  assert.equal(diagnose([]).who, 'dati');
  const b = []; for (let i = 0; i < 400; i++) pushPerf(b, { fps: 60 }, i * 500);
  assert.ok(b.length <= 241); // solo gli ultimi 2 minuti
});

test('carriera: ore, salti, Gm, soldi, luoghi, rotte, giornata migliore', () => {
  const T = Date.UTC(2026, 11, 20, 12);
  const k = career({
    salti: [{ inizio_ms: T, durata_s: 60, completo: 1, distanza_m: 26e9, da_nome: 'Port Tressler', arrivo_nome: 'Area18', nave: 'Anvil Liberator' },
      { inizio_ms: T + 1e6, durata_s: 30, completo: 1, distanza_m: 1e9, da_nome: 'Area18', arrivo_nome: 'Port Tressler', nave: 'Anvil Liberator' },
      { inizio_ms: T + 2e6, durata_s: 5, completo: 0, distanza_m: 9e9, nave: 'C2 Hercules' }],
    visite: [{ luogo_nome: 'Area18' }, { luogo_nome: 'Area18' }, { luogo_nome: 'Port Tressler' }],
    saldi: [{ t_ms: T, delta: 200000, motivo: 'paga contratto: X' }, { t_ms: T + 1, delta: -50000, motivo: 'rifornimento' }, { t_ms: T + 864e5, delta: 10000, motivo: 'entrata' }],
    sessioni: [{ inizio_ms: T, fine_ms: T + 2 * 3.6e6 }],
  });
  assert.equal(k.hours, 2); assert.equal(k.jumps, 2); assert.equal(k.broken, 1); assert.equal(k.gm, 27);
  assert.equal(k.earned, 210000); assert.equal(k.spent, 50000); assert.equal(k.paid, 1); assert.equal(k.perHour, 80000);
  assert.deepEqual(k.places[0], { name: 'Area18', n: 2 });
  assert.equal(k.bestDay.day, '2026-12-20'); assert.equal(k.bestDay.net, 150000);
  assert.equal(k.longest.gm, 26); assert.equal(k.ships[0].name, 'Anvil Liberator');
  assert.equal(career().since, null);
});

test('plancia 3D: facce scudo, colori, normalizzazione del modello, sagoma generica', () => {
  assert.deepEqual([faceOf(0, 1), faceOf(0, -1), faceOf(-1, 0.2), faceOf(1, -0.2)], [0, 1, 2, 3]);
  assert.deepEqual(healthColor(0.9), [0.25, 0.85, 0.55]); assert.deepEqual(healthColor(0.1), [0.95, 0.27, 0.22]);
  assert.ok(shieldColor(0.1)[3] > shieldColor(0.9)[3]); // scudo debole piu' visibile
  // nave lunga 10 lungo x, larga 4 lungo z, alta 2 lungo y -> lungo su z, lato piu' lungo = 2
  const pos = new Float32Array([-5, -1, -2, 5, 1, 2, 5, -1, 2]);
  const n = normalize({ positions: pos, indices: new Uint32Array([0, 1, 2]) });
  const b = bounds(n.positions);
  assert.ok(Math.abs(b.size[2] - 2) < 1e-5 && Math.abs(b.size[0] - 0.8) < 1e-5 && Math.abs(b.size[1] - 0.4) < 1e-5);
  const f = normalize({ positions: pos, indices: new Uint32Array([0, 1, 2]) }, { flip: true });
  assert.equal(f.positions[2], -n.positions[2]);
  const g = genericShip(); assert.ok(g.generic && g.indices.length % 3 === 0 && g.positions.length === g.normals.length);
  const nn = computeNormals(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), [0, 1, 2]);
  assert.deepEqual([...nn.slice(0, 3)], [0, 0, 1]);
});

test('plancia 3D: legge un file OpenCTM MG2 (ben.ctm di three.js, se presente)', { skip: !existsSync('/tmp/ben.ctm') }, () => {
  const m = decodeCTM(readFileSync('/tmp/ben.ctm'));
  assert.equal(m.triangles, 78029); assert.equal(m.indices.length, 78029 * 3);
  const n = normalize(m); assert.ok(Math.max(...bounds(n.positions).size) - 2 < 1e-5);
});
