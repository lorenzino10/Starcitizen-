// ALLARMI (telemetria LIVE): regole pure sullo stato del gioco -> avvisi da dire a voce o suonare.
// Scattano quando una condizione DIVENTA vera; i gravi si ripetono dopo una pausa se restano veri.
// Solo avvisi: nessun allarme manda comandi al gioco.
const FACE = ['anteriore', 'posteriore', 'sinistro', 'destro'];
const pctS = (x) => `${Math.round(x * 100)} per cento`;
const bad = (s) => s && s !== 'ok' && s !== 'spenta' && s !== '?';

export const GROUPS = {
  difesa: 'Scudi, scafo, colpi e missili',
  carburante: 'Carburante quantum e idrogeno, autonomia del piano',
  legge: 'CrimeStat e zona armistizio',
  viaggio: 'Arrivo del quantum, scadenza del contratto',
  corpo: 'Salute e ossigeno del personaggio',
};

/**
 * @param v       vista attuale (dal ponte)
 * @param memo    stato tra una chiamata e l'altra ({} la prima volta)
 * @param now     ms
 * @param ctx     { autonomyOk: bool|null }
 * @returns [{ key, group, level: 'info'|'warn'|'crit', text }]
 */
export function checkAlarms(v, memo, now, ctx = {}) {
  memo.on ??= {}; memo.at ??= {}; memo.once ??= {};
  const out = [];
  const seen = new Set();
  const rule = (key, group, level, cond, text, again = 0) => {
    if (!cond) return;
    seen.add(key);
    const first = !memo.on[key];
    if (first || (again && now - (memo.at[key] ?? 0) >= again)) { out.push({ key, group, level, text }); memo.at[key] = now; }
    memo.on[key] = true;
  };
  const once = (key, group, level, id, cond, text) => {
    if (!cond || id == null || memo.once[key] === id) return;
    memo.once[key] = id; out.push({ key, group, level, text });
  };
  const io = v?.io ?? {}; const nave = v?.nave; const sh = nave?.scudi; const vol = nave?.volo; const qt = nave?.qt;
  if (nave) {
    (sh?.facce?.length === 4 ? sh.facce : []).forEach((f, i) => rule(`scudo${i}`, 'difesa', 'warn', f < 0.3 && sh.livello > 0.05, `Scudo ${FACE[i]} al ${pctS(f)}`, 30000));
    rule('scudi0', 'difesa', 'crit', sh && sh.livello != null && sh.livello <= 0.05, 'Scudi a zero', 30000);
    rule('scafo25', 'difesa', 'crit', nave.scafo != null && nave.scafo < 0.25, `Scafo al ${pctS(nave.scafo ?? 0)}`, 20000);
    rule('scafo50', 'difesa', 'warn', nave.scafo != null && nave.scafo < 0.5 && nave.scafo >= 0.25, 'Scafo sotto la metà');
    rule('colpi', 'difesa', 'crit', bad(nave.spie?.hit), 'Ti stanno colpendo', 20000);
    rule('missile', 'difesa', 'crit', bad(nave.spie?.misl), 'Missile in arrivo', 8000);
    rule('qt15', 'carburante', 'warn', vol?.quantum != null && vol.quantum < 0.15, `Carburante quantum al ${pctS(vol?.quantum ?? 0)}`);
    rule('h15', 'carburante', 'warn', vol?.idrogeno != null && vol.idrogeno < 0.15, `Idrogeno al ${pctS(vol?.idrogeno ?? 0)}`);
    rule('autonomia', 'carburante', 'warn', ctx.autonomyOk === false, 'Col carburante quantum che hai non finisci il piano di volo');
    once('arrivo', 'viaggio', 'info', qt?.stato === 'in_viaggio' ? `${qt.destinazione?.id ?? '?'}@${memo.jump ?? 0}` : null,
      qt?.stato === 'in_viaggio' && qt.eta_s != null && qt.eta_s <= 30, `Arrivo fra trenta secondi${qt?.destinazione?.nome ? ` a ${qt.destinazione.nome}` : ''}`);
    if (qt?.stato !== 'in_viaggio' && memo.qtPrev === 'in_viaggio') memo.jump = (memo.jump ?? 0) + 1;
    memo.qtPrev = qt?.stato ?? null;
  }
  const vt = io.vitali; const fr = (g) => (g && g[1] ? g[0] / g[1] : null);
  const ox = fr(vt?.ossigeno); const hp = fr(vt?.salute);
  rule('ossigeno', 'corpo', 'crit', ox != null && ox < 0.25, `Ossigeno al ${pctS(ox ?? 0)}`, 20000);
  rule('salute', 'corpo', 'crit', hp != null && hp < 0.3, `Salute al ${pctS(hp ?? 0)}`, 30000);
  const cs = io.crimestat ?? 0;
  if (memo.cs != null && cs > memo.cs) out.push({ key: 'crimestat', group: 'legge', level: 'crit', text: `CrimeStat salito a ${cs}` });
  memo.cs = cs;
  if (memo.arm === true && io.armistizio === false) out.push({ key: 'armistizio', group: 'legge', level: 'info', text: 'Fuori dalla zona armistizio' });
  if (io.armistizio != null) memo.arm = io.armistizio;
  const c = v?.contratto;
  if (c?.scade_ms) {
    const left = c.scade_ms - now;
    once('scade10', 'viaggio', 'warn', c.id, left > 0 && left <= 600000, `Il contratto ${c.titolo} scade fra ${Math.ceil(left / 60000)} minuti`);
    once('scade3', 'viaggio', 'crit', c.id, left > 0 && left <= 180000, `Il contratto ${c.titolo} scade fra ${Math.ceil(left / 60000)} minuti`);
  }
  for (const k of Object.keys(memo.on)) if (!seen.has(k)) memo.on[k] = false;
  return out;
}
