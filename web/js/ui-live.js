// 📡 LIVE: la telemetria ufficiale di Star Citizen 5.0 letta dal PONTE sul tuo PC (solo lettura).
// Dove sei, quantum in corso (ETA e distanza vere), autonomia col consumo misurato, contratto tracciato,
// DIARIO VOLI con la taratura dei tempi del PIANO DI VOLO.
import { matchPlace, fuelRate, autonomy, calibrate, speedMms, fmtEta } from './live/model.js';
import { driveProfile, stockDriveFor } from './flight/drives.js';
import { fmtDist } from './flight/route.js';
import { perDay, lastSession, paidContracts, spendByReason } from './live/money.js';
import { loadWallet, saveWallet, mergeGameMoves } from './shop/wallet.js';
import { checkAlarms, GROUPS } from './live/alarms.js';
import { pushPerf, diagnose } from './live/perf.js';
import { career } from './live/career.js';
import { createShipView, decodeCTM, normalize, genericShip, healthColor, shieldColor } from './live/ship3d.js';

const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
const n0 = (x) => Math.round(x).toLocaleString('it-IT');
const QT = { spento: 'spento', pronto: 'pronto', allineamento: 'ALLINEAMENTO', in_viaggio: 'IN VIAGGIO', raffreddamento: 'raffreddamento' };
const STATO = {
  spento: ['off', 'SPENTO'], cerco: ['wait', 'CERCO IL PONTE'], ponte_spento: ['off', 'PONTE SPENTO'],
  avvio: ['wait', 'AVVIO'], in_attesa: ['wait', 'IN ATTESA DEL GIOCO'], collegato: ['ok', 'COLLEGATO'], passphrase: ['bad', 'PASSPHRASE'], errore: ['bad', 'ERRORE'],
};

export function initLive({ $, esc, live, geo, flight }) {
  const box = $('lv-body');
  let lastSalti = null; let diaryHtml = '';
  let lastSaldi = null; let moneyHtml = '';
  // PORTAFOGLIO AUTOMATICO: ogni movimento letto dal ponte entra nel portafoglio di NEGOZIO.
  live.onMoney((saldi) => { const w = loadWallet(); if (mergeGameMoves(w, saldi)) saveWallet(w); });

  function header(p) {
    const [cls, txt] = STATO[p.collegamento] ?? ['wait', p.collegamento];
    const stale = p.collegamento === 'collegato' && !p.fresco;
    return `<div class="lv-head">
      <span class="lv-badge ${stale ? 'wait' : cls}">${stale ? 'IN ATTESA DI DATI' : txt}</span>
      <span class="lv-msg">${esc(stale ? 'Collegato al gioco, ma non arrivano frame: sei nel menu o in caricamento?' : p.messaggio ?? '')}</span>
      ${p.hz ? `<span class="dim">${p.hz} Hz</span>` : ''}
      <span class="lv-sp"></span>
      ${live.on() ? '<button class="small" id="lv-off">SCOLLEGA</button>' : '<button class="primary" id="lv-on">📡 COLLEGA AL PONTE</button>'}
    </div>`;
  }
  const help = () => `<div class="panel lv-help"><h3>Come si accende</h3><ol>
      <li>In Star Citizen: <b>Opzioni › Comms, FOIP, VR &amp; Head Tracking</b> → <b>Local Services Access = Local Only</b>, <b>Game Telemetry = Sì</b>. Lascia <b>spente</b> le Game Telemetry Actions: NAVCOM non manda comandi.</li>
      <li>Sul PC avvia <code>avvia_telemetria.bat</code> (cartella di NAVCOM). La prima volta incolla la passphrase che copi dal gioco.</li>
      <li>Qui premi <b>📡 COLLEGA AL PONTE</b>. Il browser può chiederti il permesso di accedere ai dispositivi della rete locale: rispondi sì.</li>
      <li>Telefono: <code>avvia_telemetria.bat telefono</code>, abbina Google Authenticator da <code>http://127.0.0.1:8765/abbina</code> sul PC, poi apri sul telefono l'indirizzo che stampa il ponte.</li>
      <li>Senza gioco: <code>avvia_telemetria.bat prova</code> manda dati finti per provare.</li></ol>
      <p class="hint">Fonte: API Telemetry ufficiale di Star Citizen (SDK 5.0). Niente lettura della memoria, niente file del gioco toccati, niente comandi. Il registro resta sul tuo PC. NAVCOM è indipendente da CIG/RSI.</p></div>`;

  function cards(p) {
    const v = p.vista; if (!v) return '';
    const io = v.io ?? {}; const nave = v.nave; const qt = nave?.qt; const vol = nave?.volo;
    const here = matchPlace(geo(), io.luogo);
    const chain = (io.luogo ?? []).map((x) => esc(x.nome)).join(' › ') || 'sconosciuto';
    const dove = `<div class="panel lv-card"><h3>📍 DOVE SEI</h3><div class="lv-chain">${chain}</div>
      <p>${io.giurisdizione ? `Giurisdizione <b>${esc(io.giurisdizione.nome)}</b>` : 'Fuori da ogni giurisdizione'}${io.armistizio ? ' · <span class="ok">zona armistizio</span>' : ''}${io.crimestat ? ` · <span class="err">CrimeStat ${io.crimestat}</span>` : ''}</p>
      <p>${here ? `In NAVCOM: <b>${esc(here.place.name)}</b>${here.exact ? '' : ' <small class="dim">(il luogo più interno non è nei dati: uso quello sopra)</small>'}` : '<span class="dim">Nessun luogo NAVCOM corrispondente (spazio aperto o luogo nascosto dalla starmap).</span>'}</p>
      <p class="dim">Solo nomi: il gioco non manda coordinate.</p></div>`;
    let qtc = '';
    if (qt) {
      const travel = qt.stato === 'in_viaggio';
      const vmeas = travel && qt.eta_s > 0 && qt.distanza_m > 0 ? qt.distanza_m / qt.eta_s / 1e6 : null;
      qtc = `<div class="panel lv-card${travel ? ' lv-hot' : ''}"><h3>⚡ QUANTUM <span class="lv-tag">${QT[qt.stato] ?? '—'}</span></h3>
        ${qt.destinazione ? `<div class="lv-big">→ ${esc(qt.destinazione.nome)}</div>` : '<div class="dim">Nessuna destinazione con nome</div>'}
        <div class="lv-grid">
          <div><small>ETA</small><b class="lv-num">${fmtEta(qt.eta_s)}</b></div>
          <div><small>MANCANO</small><b class="lv-num">${qt.distanza_m != null ? fmtDist(qt.distanza_m) : '—'}</b></div>
          <div><small>VELOCITÀ MEDIA RESTANTE</small><b class="lv-num">${vmeas ? `${n0(vmeas)} Mm/s` : '—'}</b></div>
        </div>
        ${qt.stato === 'allineamento' ? `<div class="lv-bars"><span>spool</span><i><b style="width:${pct(qt.spool)}"></b></i><span>calibrazione</span><i><b style="width:${pct(qt.calibrazione)}"></b></i></div>` : ''}
      </div>`;
    }
    const shipName = nave?.nome ?? flight?.shipName?.();
    const rate = fuelRate(live.salti(), shipName);
    const meters = flight?.planMeters?.();
    const au = autonomy({ fuel: vol?.quantum ?? null, rate, meters });
    const aut = `<div class="panel lv-card"><h3>⛽ AUTONOMIA</h3>
      <div class="lv-grid"><div><small>QUANTUM</small><b class="lv-num">${pct(vol?.quantum)}</b></div><div><small>IDROGENO</small><b class="lv-num">${pct(vol?.idrogeno)}</b></div>
      <div><small>CONSUMO MISURATO</small><b class="lv-num">${rate.perGm ? `${(rate.perGm * 100).toFixed(2)}% / Gm` : '—'}</b></div></div>
      ${au.known ? `<p>Raggio rimasto <b>≈ ${au.rangeGm.toFixed(1)} Gm</b>${meters ? ` · piano di volo rimasto <b>${(meters / 1e9).toFixed(1)} Gm</b>` : ''}</p>
        ${meters ? (au.ok ? '<p class="ok">✓ Ci arrivi senza rifornimento.</p>' : au.tight ? '<p class="warn">⚠ Ci arrivi giusto giusto: margine sotto il 10%.</p>' : '<p class="err">✕ Non ci arrivi: fai rifornimento lungo il giro.</p>') : '<p class="dim">Nessun piano di volo attivo.</p>'}`
        : `<p class="dim">${vol?.quantum == null ? 'Siediti ai comandi della nave per leggere il carburante.' : `Servono salti completi oltre 1 Gm con questa nave per misurare il consumo (finora ${rate.n}).`}</p>`}
      <p class="dim">Il consumo è misurato sui tuoi salti con ${esc(shipName ?? 'questa nave')}, non preso dai file.</p></div>`;
    const c = v.contratto;
    const con = `<div class="panel lv-card"><h3>📋 CONTRATTO TRACCIATO</h3>${c ? `<div class="lv-big">${esc(c.titolo)}</div>
      <p>${c.committente ? `da <b>${esc(c.committente)}</b> · ` : ''}obiettivi ${c.fatti}/${c.totale}${c.scade_ms ? ` · scade alle <b>${new Date(c.scade_ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</b> (${fmtEta((c.scade_ms - Date.now()) / 1000)})` : ''}</p>
      ${c.obiettivo ? `<p>▸ ${esc(c.obiettivo)}</p>` : ''}` : '<p class="dim">Nessun contratto tracciato. Il gioco manda solo quello che tracci, non la lista completa.</p>'}</div>`;
    const sh = nave?.scudi;
    const nv = nave ? `<div class="panel lv-card"><h3>🚀 ${esc(nave.nome)}</h3><div class="lv-grid">
      <div><small>SCAFO</small><b class="lv-num">${pct(nave.scafo)}</b></div>
      <div><small>SCUDI</small><b class="lv-num">${sh ? pct(sh.livello) : '—'}</b>${sh?.facce?.length === 4 ? `<small>F ${pct(sh.facce[0])} · R ${pct(sh.facce[1])} · S ${pct(sh.facce[2])} · D ${pct(sh.facce[3])}</small>` : ''}</div>
      <div><small>VELOCITÀ</small><b class="lv-num">${vol ? (vol.velocita >= 10000 ? `${n0(vol.velocita / 1000)} km/s` : `${n0(vol.velocita)} m/s`) : '—'}</b></div></div>
      <p class="dim">Ologramma, spie e tasti nella scheda 🚀 PLANCIA.</p></div>` : '';
    return `<div class="lv-cards">${dove}${qtc}${aut}${con}${nv}</div>`;
  }

  function diary() {
    const salti = live.salti();
    if (salti === lastSalti && diaryHtml) return diaryHtml;
    lastSalti = salti;
    const ship = flight?.shipName?.();
    const t = flight?.timing?.(); const drive = driveProfile(t?.drive ?? stockDriveFor(ship));
    const cal = calibrate(salti, ship, drive);
    const rows = salti.slice(0, 60).map((s) => `<tr><td>${new Date(s.inizio_ms).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
      <th scope="row">${esc(s.da_nome ?? '?')} → ${esc(s.arrivo_nome ?? s.a_nome ?? 'senza nome')}</th>
      <td class="r">${s.distanza_m ? (s.distanza_m / 1e9).toFixed(2) : '—'}</td><td class="r">${fmtEta(s.durata_s)}</td>
      <td class="r">${speedMms(s) ? n0(speedMms(s)) : '—'}</td>
      <td class="r">${s.qt_inizio != null && s.qt_fine != null ? `${((s.qt_inizio - s.qt_fine) * 100).toFixed(2)}%` : '—'}</td>
      <td>${esc(s.nave ?? '')}</td><td>${s.completo ? '✓' : '<span class="warn">interrotto</span>'}</td></tr>`).join('');
    diaryHtml = `<div class="panel lv-diary"><h3>📒 DIARIO VOLI <small class="dim">${salti.length} salti registrati</small></h3>
      <p>${cal.n >= 3 ? `Taratura tempi quantum per <b>${esc(ship ?? '—')}</b>: <b>×${cal.factor.toFixed(3)}</b> sul modello dei file (${cal.n} salti). Il PIANO DI VOLO la usa da solo.` : `Per tarare i tempi del PIANO DI VOLO servono almeno 3 salti completi oltre 1 Gm con ${esc(ship ?? 'la nave del piano')} (finora ${cal.n}).`}</p>
      ${salti.length ? `<div class="lv-scroll"><table class="lv-t"><thead><tr><th scope="col">Quando</th><th scope="col">Tratta</th><th scope="col" class="r">Gm</th><th scope="col" class="r">Durata</th><th scope="col" class="r">Mm/s</th><th scope="col" class="r">Carb. QT</th><th scope="col">Nave</th><th scope="col">Esito</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : '<p class="dim">Ancora nessun salto: si registrano da soli mentre voli con il ponte acceso.</p>'}</div>`;
    return diaryHtml;
  }

  const sign = (x) => `${x > 0 ? '+' : ''}${n0(x)}`;
  const cls = (x) => (x > 0 ? 'ok' : x < 0 ? 'warn' : 'dim');
  function money() {
    const saldi = live.saldi(); const sessioni = live.sessioni();
    if (saldi === lastSaldi && moneyHtml) return moneyHtml;
    lastSaldi = saldi;
    if (!saldi.length) {
      moneyHtml = '<div class="panel lv-money"><h3>💰 CONTI</h3><p class="dim">Ancora nessun movimento: il ponte registra il saldo del gioco da solo e lo passa al PORTAFOGLIO.</p></div>';
      return moneyHtml;
    }
    const days = perDay(saldi, sessioni, 7);
    const ses = lastSession(saldi, sessioni);
    const top = Math.max(1, ...days.map((d) => Math.abs(d.perHour ?? 0)));
    const bars = days.map((d) => `<div class="lv-day" title="${esc(d.day)}: netto ${sign(d.net)} aUEC in ${d.hours.toFixed(1)} h">
        <i><b class="${d.perHour < 0 ? 'neg' : ''}" style="height:${Math.round((Math.abs(d.perHour ?? 0) / top) * 100)}%"></b></i>
        <small>${d.perHour == null ? '—' : `${n0(d.perHour / 1000)}k`}</small><span>${esc(d.day.slice(8))}/${esc(d.day.slice(5, 7))}</span></div>`).join('');
    const today = days.at(-1);
    const week0 = Date.now() - 7 * 864e5;
    const spend = spendByReason(saldi, week0);
    const paid = paidContracts(saldi).slice(0, 8);
    const moves = saldi.filter((r) => r.delta != null).slice(0, 15).map((r) => `<tr><td>${new Date(r.t_ms).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
        <td class="r ${cls(r.delta)}">${sign(r.delta)}</td><td>${esc(r.motivo ?? '')}</td><td class="dim">${esc(r.luogo ?? '')}</td><td class="r">${n0(r.valore)}</td></tr>`).join('');
    moneyHtml = `<div class="panel lv-money"><h3>💰 CONTI <small class="dim">dal saldo vero del gioco</small></h3>
      <div class="lv-grid">
        <div><small>SALDO</small><b class="lv-num">${n0(saldi[0].valore)}</b></div>
        <div><small>SESSIONE ${ses ? `(${ses.hours.toFixed(1)} h)` : ''}</small><b class="lv-num ${cls(ses?.net ?? 0)}">${ses ? sign(ses.net) : '—'}</b><small>${ses?.perHour != null ? `${n0(ses.perHour)} aUEC/ora` : ''}</small></div>
        <div><small>OGGI</small><b class="lv-num ${cls(today?.net ?? 0)}">${today ? sign(today.net) : '—'}</b><small>${today?.perHour != null ? `${n0(today.perHour)} aUEC/ora` : ''}</small></div>
      </div>
      ${days.length ? `<h4>aUEC all'ora, ultimi giorni</h4><div class="lv-days">${bars}</div>` : ''}
      <div class="lv-two">
        <div><h4>Contratti pagati</h4>${paid.length ? `<table class="lv-t"><tbody>${paid.map((x) => `<tr><th scope="row">${esc(x.title)}</th><td class="r">${x.times}×</td><td class="r ok">${n0(x.total)}</td><td class="r dim">media ${n0(x.avg)}</td></tr>`).join('')}</tbody></table>` : '<p class="dim">Nessuna paga riconosciuta: serve che il contratto sia tracciato quando finisce.</p>'}</div>
        <div><h4>Spese ultimi 7 giorni</h4>${spend.length ? `<table class="lv-t"><tbody>${spend.map((x) => `<tr><th scope="row">${esc(x.why)}</th><td class="r warn">${n0(x.total)}</td></tr>`).join('')}</tbody></table>` : '<p class="dim">Nessuna spesa.</p>'}</div>
      </div>
      <h4>Ultimi movimenti</h4><div class="lv-scroll"><table class="lv-t"><thead><tr><th scope="col">Quando</th><th scope="col" class="r">aUEC</th><th scope="col">Motivo</th><th scope="col">Dove</th><th scope="col" class="r">Saldo</th></tr></thead><tbody>${moves}</tbody></table></div>
      <p class="dim">I motivi sono dedotti: paga se il contratto tracciato si chiude in quel momento, rifornimento o riparazione se carburante o scafo salgono subito dopo. Finiscono anche nel PORTAFOGLIO (📡).</p></div>`;
    return moneyHtml;
  }

  // ================================================================== FASE 3
  const VIEWS = [['situazione', '📍 SITUAZIONE'], ['plancia', '🚀 PLANCIA'], ['conti', '💰 CONTI'], ['diario', '📒 DIARIO'],
    ['allarmi', '🔔 ALLARMI'], ['scatola', '⬛ SCATOLA NERA'], ['prestazioni', '📶 LAG'], ['carriera', '🏆 CARRIERA']];
  let view = 'situazione';
  try { view = localStorage.getItem('navcom.live.view') || view; } catch { /* */ }
  if (!VIEWS.some(([k]) => k === view)) view = 'situazione';

  // ---------------------------------------------------------------- allarmi (girano sempre, anche fuori da LIVE)
  const AKEY = 'navcom.live.alarms';
  const A = { voice: true, beep: true, groups: Object.fromEntries(Object.keys(GROUPS).map((g) => [g, true])) };
  try { const x = JSON.parse(localStorage.getItem(AKEY) ?? 'null'); if (x) { Object.assign(A, x); A.groups = { ...Object.fromEntries(Object.keys(GROUPS).map((g) => [g, true])), ...x.groups }; } } catch { /* */ }
  const saveA = () => { try { localStorage.setItem(AKEY, JSON.stringify(A)); } catch { /* */ } };
  const amemo = {}; const alog = []; let audio = null;
  function beep(level) {
    if (!A.beep) return;
    try {
      audio ??= new AudioContext();
      const t = audio.currentTime; const n = level === 'crit' ? 3 : level === 'warn' ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const o = audio.createOscillator(); const g = audio.createGain();
        o.frequency.value = level === 'crit' ? 880 : level === 'warn' ? 660 : 520; o.type = 'square';
        g.gain.setValueAtTime(0.0001, t + i * 0.18); g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.18 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.14);
        o.connect(g).connect(audio.destination); o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.16);
      }
    } catch { /* niente audio */ }
  }
  function say(text, level) {
    beep(level);
    if (!A.voice || !globalThis.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text); u.lang = 'it-IT'; u.rate = 1.05;
    const it = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('it')); if (it) u.voice = it;
    if (level === 'crit') speechSynthesis.cancel();
    setTimeout(() => speechSynthesis.speak(u), 450);
  }
  function autonomyOk(v) {
    const meters = flight?.planMeters?.(); if (!meters) return null;
    const au = autonomy({ fuel: v?.nave?.volo?.quantum ?? null, rate: fuelRate(live.salti(), v?.nave?.nome ?? flight?.shipName?.()), meters });
    return au.known ? au.ok || au.tight : null;
  }
  let lastSeq = null;
  function alarms(p) {
    const v = p.vista; if (!v || !p.fresco || v.seq === lastSeq) return;
    lastSeq = v.seq;
    for (const a of checkAlarms(v, amemo, Date.now(), { autonomyOk: autonomyOk(v) })) {
      alog.unshift({ ...a, t: Date.now() }); alog.length = Math.min(alog.length, 40);
      if (A.groups[a.group]) say(a.text, a.level);
    }
  }

  // ---------------------------------------------------------------- lag
  const perf = [];
  function perfView() {
    const d = diagnose(perf, Date.now());
    const spark = (k, max, col, label, unit) => {
      const pts = perf.filter((s) => s[k] != null);
      if (pts.length < 2) return `<div class="lv-spark"><small>${label}</small><span class="dim">—</span></div>`;
      const t0 = Math.max(Date.now() - 120000, pts[0].t); const span = Math.max(1000, Date.now() - t0); const top = max ?? Math.max(1, ...pts.map((s) => s[k])) * 1.15;
      const path = pts.map((s, i) => `${i ? 'L' : 'M'}${(((s.t - t0) / span) * 300).toFixed(1)},${(60 - Math.min(1, s[k] / top) * 58).toFixed(1)}`).join('');
      return `<div class="lv-spark"><small>${label}</small><b class="lv-num">${pts.at(-1)[k].toFixed(k === 'loss' ? 1 : 0)} ${unit}</b>
        <svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="${label}, ultimi 2 minuti"><path d="${path}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg></div>`;
    };
    const cls = { ok: 'ok', dati: 'dim', server: 'warn', rete: 'warn', pc: 'warn' }[d.who];
    const last = perf.at(-1);
    return `<div class="panel lv-perf"><h3>📶 DIAGNOSTICA LAG</h3>
      <div class="lv-verdict ${cls}"><b>${esc(d.title)}</b><span>${esc(d.detail)}</span></div>
      <div class="lv-sparks">${spark('fps', null, '#3fd0ff', 'FPS TUOI', '')}${spark('sfps', 30, '#3fbf7f', 'FPS SERVER', '')}${spark('ping', null, '#e0a030', 'PING', 'ms')}${spark('loss', 10, '#e05050', 'PACCHETTI PERSI', '%')}${spark('gpu', null, '#b48cff', 'GPU', 'ms')}${spark('main', null, '#8a9ab5', 'CPU (thread principale)', 'ms')}</div>
      <p class="dim">${last?.vram ? `VRAM ${last.vram[0]} / ${last.vram[1]} MB · ` : ''}${esc(live.get().vista?.debug?.shard ?? '')}. Ultimi 2 minuti; la diagnosi guarda gli ultimi 30 secondi. Server sotto 10 fps = colpa del server, ping alto o pacchetti persi = rete, fps bassi = PC.</p></div>`;
  }

  // ---------------------------------------------------------------- scatola nera
  let boxes = null; let boxSel = null; let boxData = null;
  async function loadBoxes() { const r = await live.api('/api/scatole?n=50'); boxes = Array.isArray(r.data) ? r.data : []; render(); }
  async function openBox(id) { boxSel = id; boxData = null; render(); const r = await live.api(`/api/scatola?id=${id}`); boxData = r.data; render(); }
  function boxChart(b) {
    const c = b.campioni ?? []; if (c.length < 2) return '<p class="dim">Troppo pochi campioni.</p>';
    const t1 = c.at(-1).t; const t0 = t1 - 120000; const X = (t) => (((t - t0) / 120000) * 600).toFixed(1);
    const line = (k, col, top = 1) => { const p = c.filter((s) => s[k] != null); return p.length ? `<path d="${p.map((s, i) => `${i ? 'L' : 'M'}${X(s.t)},${(150 - Math.min(1, s[k] / top) * 140).toFixed(1)}`).join('')}" fill="none" stroke="${col}" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ''; };
    const vmax = Math.max(1, ...c.filter((s) => s.qt !== 'in_viaggio').map((s) => s.vel ?? 0)); // il quantum (migliaia di km/s) schiaccerebbe il resto
    const marks = c.filter((s) => s.eventi || (s.spie && (s.spie.hit || s.spie.misl))).map((s) => `<line x1="${X(s.t)}" x2="${X(s.t)}" y1="0" y2="150" stroke="${s.eventi ? '#fff' : '#e0505055'}" stroke-width="1"/>`).join('');
    return `<svg class="lv-box" viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label="Scafo, scudi e velocità negli ultimi 2 minuti">${marks}${line('vel', '#8a9ab5', vmax)}${line('scudi', '#3fd0ff')}${line('scafo', '#3fbf7f')}</svg>
      <div class="lv-legend"><span style="--c:#3fbf7f">scafo</span><span style="--c:#3fd0ff">scudi</span><span style="--c:#8a9ab5">velocità (fino a ${n0(vmax)} m/s, quantum tagliato)</span><span style="--c:#e05050">colpi/missili</span><span style="--c:#fff">eventi</span><span class="dim">−120 s … 0</span></div>`;
  }
  function boxView() {
    if (boxes === null) { loadBoxes(); return '<div class="panel"><p class="dim">Leggo la scatola nera…</p></div>'; }
    const list = boxes.map((b) => `<li><button class="small${b.id === boxSel ? ' primary' : ''}" data-box="${b.id}">${new Date(b.t_ms).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</button> <b>${esc(b.motivo)}</b> <span class="dim">${esc(b.nave ?? '')}${b.luogo ? ` · ${esc(b.luogo)}` : ''}</span></li>`).join('');
    let det = '';
    if (boxSel && !boxData) det = '<p class="dim">Carico…</p>';
    if (boxData?.campioni) {
      const c = boxData.campioni; const end = c.at(-1);
      const ev = c.filter((s) => s.eventi).map((s) => `${((s.t - end.t) / 1000).toFixed(1)} s: ${s.eventi.join(', ')}`);
      const spie = [...new Set(c.flatMap((s) => Object.entries(s.spie ?? {}).map(([k, x]) => `${k} ${x}`)))];
      det = `<h4>${esc(boxData.motivo)} · ${esc(boxData.nave ?? '')} ${boxData.luogo ? `· ${esc(boxData.luogo)}` : ''}</h4>${boxChart(boxData)}
        <p>Alla fine: scafo <b>${pct(end.scafo)}</b>, scudi <b>${pct(end.scudi)}</b>${end.facce ? ` (F ${pct(end.facce[0])} · R ${pct(end.facce[1])} · S ${pct(end.facce[2])} · D ${pct(end.facce[3])})` : ''}, velocità <b>${end.vel != null ? n0(end.vel) : '—'} m/s</b>${end.quota != null ? `, quota radar ${n0(end.quota)} m` : ''}, quantum ${esc(end.qt ?? '—')}.</p>
        ${ev.length ? `<p>Eventi: ${esc(ev.join(' · '))}</p>` : ''}${spie.length ? `<p>Spie accese: <span class="lv-hl">${esc(spie.join(', '))}</span></p>` : ''}
        ${c.some((s) => s.fps != null) ? `<p class="dim">FPS minimi ${Math.min(...c.filter((s) => s.fps != null).map((s) => s.fps)).toFixed(0)}, ping massimo ${Math.max(...c.filter((s) => s.ping != null).map((s) => s.ping)).toFixed(0)} ms: se erano brutti, forse non era (solo) colpa tua.</p>` : ''}`;
    }
    return `<div class="panel lv-boxes"><h3>⬛ SCATOLA NERA <span class="lv-sp"></span><button class="small" id="lv-box-save">💾 SALVA ADESSO</button> <button class="small" id="lv-box-reload">↻</button></h3>
      <p class="dim">Il ponte tiene sempre gli ultimi 2 minuti e li salva da solo quando muori, finisci a terra o la nave crolla (scafo sotto il 5%). Il tasto salva quelli di adesso.</p>
      ${boxes.length ? `<ul class="lv-boxlist">${list}</ul>` : '<p>Nessun incidente registrato. Meglio così.</p>'}${det}</div>`;
  }

  // ---------------------------------------------------------------- carriera
  function careerView() {
    const k = career({ salti: live.salti(), visite: live.visite(), saldi: live.saldi(), sessioni: live.sessioni() });
    const li = (a, f) => a.slice(0, 8).map(f).join('');
    return `<div class="panel lv-career"><h3>🏆 CARRIERA ${k.since ? `<small class="dim">dal ${new Date(k.since).toLocaleDateString('it-IT')}</small>` : ''}</h3>
      <div class="lv-grid lv-grid4">
        <div><small>ORE IN GIOCO</small><b class="lv-num">${k.hours.toFixed(1)}</b></div>
        <div><small>ORE IN QUANTUM</small><b class="lv-num">${k.qtHours.toFixed(1)}</b></div>
        <div><small>SALTI</small><b class="lv-num">${k.jumps}</b>${k.broken ? `<small>${k.broken} interrotti</small>` : ''}</div>
        <div><small>Gm PERCORSI</small><b class="lv-num">${k.gm.toFixed(0)}</b></div>
        <div><small>GUADAGNATI</small><b class="lv-num ok">${n0(k.earned)}</b></div>
        <div><small>SPESI</small><b class="lv-num warn">${n0(k.spent)}</b></div>
        <div><small>CONTRATTI PAGATI</small><b class="lv-num">${k.paid}</b></div>
        <div><small>aUEC / ORA</small><b class="lv-num">${k.perHour != null ? n0(k.perHour) : '—'}</b></div>
      </div>
      <p>${k.bestDay ? `Giornata migliore: <b>${esc(k.bestDay.day.split('-').reverse().join('/'))}</b> con <b>${n0(k.bestDay.net)}</b> aUEC. ` : ''}${k.longest ? `Salto più lungo: <b>${esc(k.longest.from ?? '?')} → ${esc(k.longest.to ?? '?')}</b>, ${k.longest.gm.toFixed(1)} Gm.` : ''}</p>
      <div class="lv-two">
        <div><h4>Luoghi più visitati</h4>${k.places.length ? `<table class="lv-t"><tbody>${li(k.places, (x) => `<tr><th scope="row">${esc(x.name)}</th><td class="r">${x.n}</td></tr>`)}</tbody></table>` : '<p class="dim">—</p>'}</div>
        <div><h4>Rotte più fatte</h4>${k.routes.length ? `<table class="lv-t"><tbody>${li(k.routes, (x) => `<tr><th scope="row">${esc(x.route)}</th><td class="r">${x.n}×</td><td class="r dim">${x.gm.toFixed(0)} Gm</td></tr>`)}</tbody></table>` : '<p class="dim">—</p>'}</div>
        <div><h4>Navi</h4>${k.ships.length ? `<table class="lv-t"><tbody>${li(k.ships, (x) => `<tr><th scope="row">${esc(x.name)}</th><td class="r">${x.n} salti</td></tr>`)}</tbody></table>` : '<p class="dim">—</p>'}</div>
      </div><p class="dim">Conta solo quello che il ponte ha visto: le ore di gioco senza ponte acceso non ci sono.</p></div>`;
  }

  // ---------------------------------------------------------------- allarmi (impostazioni)
  function alarmView() {
    return `<div class="panel lv-alarms"><h3>🔔 ALLARMI</h3>
      <div class="lv-opts"><label><input type="checkbox" id="lv-a-voice" ${A.voice ? 'checked' : ''}> voce (italiano)</label>
      <label><input type="checkbox" id="lv-a-beep" ${A.beep ? 'checked' : ''}> suono</label>
      <button class="small" id="lv-a-test">▶ PROVA</button></div>
      <div class="lv-opts">${Object.entries(GROUPS).map(([g, t]) => `<label><input type="checkbox" data-ag="${g}" ${A.groups[g] ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>
      <p class="dim">Il browser fa parlare la pagina solo dopo un tuo clic: dopo averla aperta premi PROVA una volta. Funziona anche con NAVCOM in un'altra scheda o sul secondo monitor. Gli allarmi avvisano e basta: non toccano mai il gioco.</p>
      <h4>Ultimi avvisi</h4>${alog.length ? `<ul class="lv-alog">${alog.map((a) => `<li class="${a.level}"><span class="dim">${new Date(a.t).toLocaleTimeString('it-IT')}</span> ${esc(a.text)}${A.groups[a.group] ? '' : ' <small class="dim">(muto)</small>'}</li>`).join('')}</ul>` : '<p class="dim">Nessun avviso finora.</p>'}</div>`;
  }

  // ---------------------------------------------------------------- plancia
  const SPIE = { pwr: 'PWR', wpn: 'WPN', thr: 'THR', shld: 'SHLD', cool: 'COOL', qdrv: 'QDRV', radr: 'RADR', prox: 'PROX', hit: 'HIT', misl: 'MISL' };
  // ALTRO: i comandi che non stanno in una pagina sola
  const TASTI = [['v_lights', '💡 Luci'], ['v_open_all_doors', '🚪 Apri porte'], ['v_close_all_doors', '🚪 Chiudi porte'], ['v_lock_all_doors', '🔒 Blocca porte'],
    ['v_unlock_all_doors', '🔓 Sblocca porte'], ['v_toggle_all_doors', '🚪 Porte (cambia)'], ['v_toggle_all_doorlocks', '🔒 Blocco (cambia)'],
    ['v_lock_all_ports', '🔒 Blocca boccaporti'], ['v_unlock_all_ports', '🔓 Sblocca boccaporti'], ['v_invoke_ping', '📡 Ping radar'],
    ['mobiglas', '📱 mobiGlas'], ['v_starmap', '🗺 Mappa stellare'], ['v_enter_remote_turret_1', 'Torretta 1'], ['v_enter_remote_turret_2', 'Torretta 2'],
    ['v_enter_remote_turret_3', 'Torretta 3'], ['v_ifcs_reset_gmeter_max', 'Azzera G max']];
  // NAVE: assistenze di volo (stato dal gioco -> tasto che lo cambia)
  const ASSIST = [['coupled', 'Coupled', 'v_ifcs_vector_decoupling_toggle'], ['esp', 'ESP', 'v_ifcs_toggle_esp'], ['gravita', 'Comp. gravità', 'v_ifcs_gravity_compensation_toggle'],
    ['vento', 'Comp. vento', 'v_ifcs_wind_compensation_toggle'], ['stabilita', 'Stabilità', 'v_ifcs_stability_toggle'], ['gsafe', 'G-safe', 'v_ifcs_toggle_gforce_safety'],
    ['limiter', 'Limitatore', 'v_ifcs_speed_limiter_toggle'], ['prossimita', 'Assist. prossimità', 'v_ifcs_proximity_assist_toggle'], ['atterraggio', 'Assist. atterraggio', null],
    ['comando', 'Command', 'v_ifcs_command_toggle'], ['core', '⚠ IFCS core', 'v_ifcs_core_toggle'], ['cruise', 'Cruise', null], ['visione_notturna', 'Visione notturna', 'v_light_amplification_toggle']];
  // 27/12 Lorenzo: via MODO NAV, MODO SCM e CAMBIA MODO dalla plancia (restano in ALTRO › TUTTI col loro nome)
  const OLDNAV = [['v_master_mode_set_nav', 'Modo NAV'], ['v_master_mode_set_scm', 'Modo SCM'], ['v_master_mode_cycle', '⇄ Cambia modo'], ['v_target_hail', 'Chiama il bersaglio (hail)']];
  const NAVCMD = [['v_set_quantum_mode', '⚡ Modalità quantum'],
    ['v_toggle_qdrive_engagement', '⚠ Salta in quantum'], ['v_toggle_landing_system', '🛬 Carrello'], ['v_vtol_toggle', 'VTOL'], ['v_transform_cycle', 'Trasforma'],
    ['v_flight_advanced_hud_toggle', 'HUD avanzato'], ['v_lights', '💡 Luci'], ['v_atc_request', '🛬 ATC']];
  // ENERGIA: i 9 interruttori che il gioco manda, e i comandi on/off che accetta (le barre 6/24 no: il gioco non le espone)
  const PW = { powerplants: 'Generatori', engines: 'Motori', weapons: 'Armi', shield_generators: 'Generatori scudi', shield_emitters: 'Emettitori scudi',
    coolers: 'Raffreddamento', life_support: 'Supporto vitale', gravity_generators: 'Gravità', sensors: 'Sensori' };
  const PWSET = [['engines', 'thrusters', 'Motori'], ['shield_generators', 'shields', 'Scudi'], ['weapons', 'weapons', 'Armi']];
  const COMMS = [['v_atc_request', '🛬 Chiedi atterraggio / hangar'],
    ['v_atc_loading_area_request', '📦 Chiedi area di carico'], ['v_toggle_docking_request', '🔗 Richiesta di attracco'], ['foip_cyclechannel', '🎙 Cambia canale voce']];
  const ARMICMD = [['v_set_guns_mode', '🎯 Modalità armi'], ['v_weapon_gimbals_state_toggle', 'Gimbal blocca/sblocca'], ['v_weapon_staggered_fire_toggle', 'Fuoco sfalsato'],
    ['v_weapon_pip_toggle_lead_lag', 'Mirino lead/lag'], ['v_weapon_pip_combination_type_toggle', 'Mirino unico/per arma']];
  const MINECMD = [['v_set_mining_mode', '⛏ Modalità mining'], ['v_toggle_mining_laser_type', 'Cambia tipo di laser'], ['v_mining_use_consumable1', 'Consumabile 1'],
    ['v_mining_use_consumable2', 'Consumabile 2'], ['v_mining_use_consumable3', 'Consumabile 3'], ['v_mining_use_permanent_modifier', 'Modificatore fisso'],
    ['v_set_scan_mode', '🔍 Modalità scansione'], ['v_scanning_trigger_scan', '📡 Scansiona (tiene 1,5 s)', 1500], ['v_inc_scan_focus_level', 'Fuoco scansione +'],
    ['v_dec_scan_focus_level', 'Fuoco scansione −'], ['v_invoke_ping', '📡 Ping (tiene 1,5 s)', 1500], ['v_jettison_volatile_cargo', '⚠ SGANCIA CARICO INSTABILE']];
  const BODYCMD = [['toggleEquipHelmet', '⛑ Casco'], ['toggle_flashlight', '🔦 Torcia'], ['visor_wipe', '🧽 Pulisci visiera'], ['pc_pit_inventory', '🎒 Inventario'], ['mobiglas', '📱 mobiGlas']];
  const HOLD = Object.fromEntries(MINECMD.filter((x) => x[2]).map(([k, , h]) => [k, h]));
  const LABEL = Object.fromEntries([...TASTI, ...NAVCMD, ...OLDNAV, ...COMMS, ...ARMICMD, ...MINECMD, ...BODYCMD, ...ASSIST.filter((x) => x[2]).map(([, l, k]) => [k, l]),
    ['v_flightready', 'Accendi tutto'], ['v_power_set_on', 'Tutto acceso'], ['v_power_set_off', 'Tutto spento'],
    ...PWSET.flatMap(([, a, l]) => [[`v_power_set_${a}_on`, `${l} accesi`], [`v_power_set_${a}_off`, `${l} spenti`]])].map(([k, l]) => [k, l]));
  const RISKY = new Set(['v_power_set_off', 'v_power_set_shields_off', 'v_power_set_thrusters_off', 'v_toggle_qdrive_engagement', 'v_ifcs_core_toggle', 'v_jettison_volatile_cargo']);
  const PAGES = [['nave', '🚀 NAVE'], ['energia', '⚡ ENERGIA'], ['armi', '🛡 ARMI'], ['mining', '⛏ MINING'], ['salute', '❤ SALUTE'], ['comms', '📞 COMUNIC.'], ['tasti', '🎛 ALTRO']];
  const OPER = { nessuna: '—', volo: 'volo', armi: 'armi', torretta: 'torretta', missili: 'missili', scansione: 'scansione', mining: 'mining', quantum: 'quantum', rifornimento: 'rifornimento', salvage: 'salvage' };
  let page = 'nave'; try { page = localStorage.getItem('navcom.live.page') || 'nave'; if (!PAGES.some(([k]) => k === page)) page = 'nave'; } catch { /* */ }
  let view3d = null; let meshFor = null; let meshNote = ''; let azioni = null; let armed = null; let cmdMsg = ''; let allOpen = false;
  const MKEY = 'navcom.live.model';
  // Ologramma spento di serie (Lorenzo 21/12: "togli ologramma"); si riaccende da ℹ in fondo alla plancia
  let holoOn = false; try { holoOn = localStorage.getItem('navcom.live.holo') === '1'; } catch { /* */ }
  const FLIP = { 'Anvil Liberator': true }; // ologrammi RSI con la prua verso -z (controllato sui motori)
  let morient = {}; try { morient = JSON.parse(localStorage.getItem(MKEY) ?? '{}'); } catch { /* */ }
  async function loadMesh(name) {
    meshFor = name ?? '';
    const o = morient[meshFor] ?? {};
    let mesh = null;
    if (name && live.on()) {
      meshNote = 'Scarico l\'ologramma ufficiale RSI sul tuo PC (la prima volta, ~5 MB)…'; renderSide();
      const b = await live.bytes(`/api/modello?nave=${encodeURIComponent(name)}`);
      if (b) { try { const raw = decodeCTM(b); mesh = normalize(raw, { upAxis: o.up ?? null, flip: o.flip ?? !!FLIP[name] }); meshNote = `Ologramma RSI di ${name} (${n0(raw.triangles)} triangoli), tenuto sul tuo PC.`; } catch (e) { meshNote = `Ologramma non leggibile (${e.message ?? e}): sagoma generica.`; } }
      else meshNote = `Nessun ologramma per ${name}: sagoma generica. Puoi mettere un file .ctm in telemetria/cache/modelli/.`;
    } else meshNote = name ? 'Ponte spento: sagoma generica.' : 'Nessuna nave: sagoma generica.';
    view3d?.setMesh(mesh ?? genericShip());
    renderSide();
  }
  function ensure3d() {
    const host = $('lv-3d'); if (!host || view3d) return;
    const cv = document.createElement('canvas'); cv.className = 'lv-canvas'; cv.setAttribute('aria-label', 'Ologramma della nave con scudi'); host.prepend(cv);
    view3d = createShipView(cv, () => { const n = live.get().vista?.nave; return { scafo: n?.scafo ?? null, facce: n?.scudi?.facce ?? [] }; });
    if (!view3d.ok) { host.innerHTML = '<p class="err">Il browser non ha WebGL2.</p>'; return; }
    loadMesh(live.get().vista?.nave?.nome ?? flight?.shipName?.());
  }
  async function loadAzioni() { const r = await live.api('/api/azioni'); azioni = r.data ?? { attivi: false, azioni: [] }; renderSide(); }
  // ---- pagine della plancia (una alla volta, come gli schermi in nave)
  const bar = (x, lab, txt, cls = '') => `<div class="lv-meter ${cls}"><span>${lab}</span><i><b style="width:${x == null ? 0 : Math.max(0, Math.min(100, x * 100))}%"></b></i><em>${txt}</em></div>`;
  const cell = (lab, val, sub = '', cls = '') => `<div><small>${lab}</small><b class="lv-num ${cls}">${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const onoff = (x) => (x == null ? '—' : x ? 'ON' : 'OFF');
  const fmtV = (x) => (x == null ? '—' : x >= 10000 ? `${n0(x / 1000)} km/s` : `${n0(x)} m/s`);
  const fmtM = (x) => (x == null ? '—' : Math.abs(x) >= 10000 ? `${(x / 1000).toFixed(1)} km` : `${n0(x)} m`);
  function pageNave(nave, b, ready) {
    const vol = nave.volo ?? {}; const qt = nave.qt; const as = vol.assist ?? {}; const hud = vol.hud ?? {};
    const next = flight?.nextStep?.();
    const travel = qt?.stato === 'in_viaggio';
    const asChips = ASSIST.map(([k, l, a]) => { const x = as[k]; const cls = x == null ? 'off' : x ? 'ok' : 'off';
      return a && b.has(a) ? `<button class="lv-chip ${cls}${armed === a ? ' primary' : ''}" data-cmd="${a}" title="tocca per cambiare">${armed === a ? 'ANCORA' : `${l} ${onoff(x)}`}</button>` : `<span class="lv-chip ${cls}">${l} ${onoff(x)}</span>`; }).join('');
    const box = (area, inner) => `<div class="lv-bx" style="grid-area:${area}">${inner}</div>`;
    const norm = (x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const qtTo = qt?.destinazione?.nome;
    const aim = !next || !qtTo ? '' : norm(qtTo).includes(norm(next.name)) || norm(next.name).includes(norm(qtTo))
      ? '<span class="lv-chip ok">✓ QUANTUM PUNTATO QUI</span>' : `<span class="lv-chip warn">⚠ IL QUANTUM PUNTA A ${esc(qtTo.toUpperCase())}</span>`;
    const ops = (arr) => arr.map((x) => `${esc(x.what)} ${next.estimated ? '≈' : ''}${n0(x.scu)}`).join(' · ');
    const nx = next ? `<small>PROSSIMA DESTINAZIONE · ${next.steps} TAPP${next.steps === 1 ? 'A' : 'E'} NEL PIANO</small>
        <div class="lv-nx"><div><b class="lv-l lv-nxname">→ ${esc(next.name)}</b><p class="lv-k">${esc(next.where ?? '')}${next.legM ? ` · ${fmtDist(next.legM)}` : ''}${next.after ? ` · POI ${esc(next.after.toUpperCase())}` : ' · ULTIMA TAPPA'}</p></div>
        <div class="lv-nxops">${next.unload ? `<p><span class="lv-op dn">⬇ SCARICA</span> <b>${next.estimated ? '≈' : ''}${n0(next.unload)} SCU</b> <small>${ops(next.unloads)}</small></p>` : ''}${next.load ? `<p><span class="lv-op up">⬆ CARICA</span> <b>${next.estimated ? '≈' : ''}${n0(next.load)} SCU</b> <small>${ops(next.loads)}</small></p>` : ''}</div>
        <div class="lv-nxact">${next.arrived ? '<span class="lv-chip ok">📡 SEI ARRIVATO</span>' : aim}${b('v_starmap', '🗺 MAPPA STELLARE')}<button class="lv-nxdone${armed === '#fatto' ? ' lv-armed' : ''}" data-nx="fatto">${armed === '#fatto' ? 'PREMI ANCORA' : '✓ FATTO, PROSSIMA'}</button></div></div>`
      : `<small>PROSSIMA DESTINAZIONE</small><p class="lv-m dim">Nessun piano di volo.</p><button class="small" data-goto="flight">🧭 apri PIANO DI VOLO</button>`;
    return `<div class="lv-pg lv-pg-nave">
      ${box('nx', nx)}
      ${box('vel', `<small>VELOCITÀ</small><b class="lv-xl">${vol.velocita == null ? '—' : vol.velocita >= 10000 ? n0(vol.velocita / 1000) : n0(vol.velocita)}<em>${vol.velocita >= 10000 ? ' km/s' : ' m/s'}</em></b>
        ${bar(vol.boost, 'BOOST', vol.boost_critico ? 'CRITICO' : pct(vol.boost), vol.boost_critico ? 'bad' : '')}`)}
      ${box('quo', `<small>QUOTA</small><b class="lv-l">${fmtM(vol.altitudine)}</b><div class="lv-grid">${cell('RADAR', fmtM(vol.quota_radar))}${cell('VSI', vol.vsi == null ? '—' : `${vol.vsi > 0 ? '↑' : vol.vsi < 0 ? '↓' : ''}${Math.abs(vol.vsi).toFixed(1)}`)}${cell('PRUA', vol.prua == null ? '—' : `${n0(vol.prua)}°`)}</div>
        <p class="lv-k">G ${vol.g == null ? '—' : vol.g.toFixed(1)} · MAX ${vol.g_max == null ? '—' : vol.g_max.toFixed(1)} · ARIA ${vol.atmosfera == null ? '—' : vol.atmosfera < 0.001 ? 'VUOTO' : vol.atmosfera.toFixed(3)}</p>`)}
      ${box('fuel', `${bar(vol.idrogeno, 'IDROGENO', pct(vol.idrogeno), vol.idrogeno != null && vol.idrogeno < 0.15 ? 'bad' : '')}${bar(vol.quantum, 'QUANTUM', pct(vol.quantum), vol.quantum != null && vol.quantum < 0.15 ? 'bad' : '')}
        <p class="lv-k">MODO ${esc(nave.modo ?? '—')} ${nave.spool ? '· PRONTO' : '· IN CARICA'} · CARRELLO ${esc(vol.carrello ?? '—')}${vol.vtol ? ` · VTOL ${esc(vol.vtol)}` : ''}${vol.a_terra ? ' · A TERRA' : ''}</p>`)}
      ${box('qt', `<small>QUANTUM ▸ ${esc(QT[qt?.stato] ?? '—')}</small>
        ${qt ? `<b class="lv-m">${qt.destinazione ? `→ ${esc(qt.destinazione.nome)}` : '<span class="dim">nessuna destinazione</span>'}</b>
        <p class="lv-mono">ETA ${fmtEta(qt.eta_s)} · ${qt.distanza_m != null ? fmtDist(qt.distanza_m) : '—'}</p>
        ${qt.stato === 'allineamento' || travel ? `${bar(qt.spool, 'SPOOL', pct(qt.spool))}${bar(qt.calibrazione, 'CALIBRAZ.', pct(qt.calibrazione))}` : ''}` : '<p class="dim">—</p>'}
`)}
      ${box('as', `<small>ASSISTENZE · TOCCA PER CAMBIARE</small><div class="lv-chips">${asChips}</div>
        <p class="dim lv-note">Vento: il gioco dice solo se la compensazione è accesa. HUD avanzato ${onoff(hud.avanzato_nav || hud.avanzato_scm)}, previsione rotta ${onoff(hud.previsione_rotta)}. STEALTH non ha un tasto diretto: prova ⇄.</p>`)}
      <div class="lv-cmds lv-cmdgrid" style="grid-area:cmd">${ready}${NAVCMD.map(([k, l]) => b(k, l)).join('')}</div>
    </div>`;
  }
  function pageEnergia(nave, b) {
    const tiles = Object.entries(PW).map(([k, l]) => { const x = nave.power?.[k]; return `<span class="lv-pw ${x ? 'ok' : 'off'}">${esc(l)} ${onoff(x)}</span>`; }).join('');
    const rows = PWSET.map(([k, a, l]) => { const x = nave.power?.[k];
      return `<div class="lv-pwrow"><span>${esc(l)}</span><b class="${x ? 'ok' : 'warn'}">${x == null ? '—' : x ? 'ACCESI' : 'SPENTI'}</b>${x === false || x == null ? b(`v_power_set_${a}_on`, 'ACCENDI') : ''}${x !== false ? b(`v_power_set_${a}_off`, `${a === 'weapons' ? '' : '⚠ '}SPEGNI`) : ''}</div>`; }).join('');
    return `<div class="lv-pws lv-pwall">${tiles}</div>${rows}<div class="lv-cmds lv-cmdgrid lv-two-btn">${b('v_power_set_on', '⏻ TUTTO ACCESO', ' lv-readybtn')}${b('v_power_set_off', '⚠ SPEGNI TUTTO')}</div>
      <p class="dim">Le barre dell'energia (i 6/24 dello schermo in nave) il gioco non le fa muovere da fuori; raffreddamento, supporto vitale e gravità si vedono ma non hanno un comando.</p>`;
  }
  function pageArmi(nave, b) {
    const a = nave.armi;
    const list = a?.lista?.length ? `<table class="lv-t"><tbody>${a.lista.map((w) => `<tr><th scope="row">${esc(w.nome)}</th><td class="${w.accesa ? 'ok' : 'dim'}">${w.accesa ? 'accesa' : 'spenta'}</td><td class="${w.pronta ? 'ok' : 'warn'}">${w.pronta ? 'pronta' : 'non pronta'}</td><td class="dim">${w.nel_gruppo ? 'nel gruppo' : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="dim">Il gioco non manda armi adesso (non sei al posto con le armi?).</p>';
    const cm = a?.contromisure ?? {};
    return `<div class="lv-grid lv-grid4">${cell('DECOY', cm.decoy ?? '—', 'contro missili IR/EM', cm.decoy === 0 ? 'warn' : '')}${cell('NOISE', cm.noise ?? '—', 'contro aggancio', cm.noise === 0 ? 'warn' : '')}
        ${cell('GRUPPO', esc(a?.gruppo ?? '—'))}${cell('GIMBAL', a ? (a.gimbal_bloccati ? 'bloccati' : 'liberi') : '—', a?.fuoco_sfalsato ? 'fuoco sfalsato' : '')}</div>
      ${list}<div class="lv-cmds lv-cmdgrid">${ARMICMD.map(([k, l]) => b(k, l)).join('')}${b(nave.power?.weapons ? 'v_power_set_weapons_off' : 'v_power_set_weapons_on', nave.power?.weapons ? 'Spegni armi' : 'Accendi armi')}</div>
      <p class="dim">Il gioco non manda munizioni, missili rimasti, bersagli né contatti radar. I tasti non sparano: solo impostazioni.</p>`;
  }
  function pageMining(io, nave, b) {
    return `<div class="lv-grid">${cell('MODALITÀ', esc(OPER[io?.operatore] ?? '—'), '', io?.operatore === 'mining' ? 'ok' : '')}${cell('ARMI/LASER', onoff(nave?.power?.weapons))}${cell('SENSORI', onoff(nave?.power?.sensors))}</div>
      <div class="lv-cmds lv-cmdgrid lv-big">${MINECMD.map(([k, l]) => b(k, l)).join('') || '<span class="dim">Il gioco non offre comandi di mining adesso: siediti al posto del laser.</span>'}</div>
      <p class="dim">Massa, instabilità, resistenza e composizione della roccia, e la potenza del laser, il gioco non le manda fuori: restano sullo schermo in nave. Dove trovare i minerali: <button class="small" data-goto="mining">⛏ scheda MINING</button></p>`;
  }
  function pageSalute(io, b) {
    const vt = io?.vitali; const am = io?.ambiente;
    if (!vt) return '<p class="dim">Il gioco non manda ancora i dati del personaggio.</p>';
    const g = (x) => (x && x[1] ? x[0] / x[1] : null);
    const gv = (x, u = '') => (x ? `${n0(x[0])}${u} / ${n0(x[1])}${u}` : '—');
    return `${bar(g(vt.salute), 'SALUTE', pct(g(vt.salute)), g(vt.salute) != null && g(vt.salute) < 0.3 ? 'bad' : '')}
      ${bar(g(vt.ossigeno), 'OSSIGENO', pct(g(vt.ossigeno)), g(vt.ossigeno) != null && g(vt.ossigeno) < 0.25 ? 'bad' : '')}
      ${bar(g(vt.fame), 'FAME', gv(vt.fame))}${bar(g(vt.sete), 'SETE', gv(vt.sete))}
      <div class="lv-grid lv-grid4">${cell('TEMPERATURA', vt.temp ? `${vt.temp[0].toFixed(1)}°` : '—', 'corpo')}${cell('BATTITO', vt.battito ? `${n0(vt.battito)}` : '—', 'bpm', vt.battito > 150 ? 'warn' : '')}
        ${cell('GRAVITÀ', vt.gravita != null ? `${vt.gravita.toFixed(2)} g` : '—')}${cell('PRESSIONE', vt.pressione != null ? vt.pressione.toFixed(2) : '—')}
        ${cell('FUORI', am ? `${am.temp_esterna.toFixed(0)}°` : '—', 'temperatura')}${cell('ARIA', am ? (am.aria_respirabile ? 'respirabile' : 'NO') : '—', '', am && !am.aria_respirabile ? 'warn' : 'ok')}
        ${cell('RADIAZIONI', am ? am.radiazioni.toFixed(4) : '—', '', am?.radiazioni > 0.1 ? 'warn' : '')}${cell('EBBREZZA', vt.ebbrezza ?? '—', '', vt.ebbrezza > 0 ? 'warn' : '')}</div>
      <p>${io.armistizio ? '🛡 Zona di armistizio' : '⚔ Fuori dall\'armistizio'} · CrimeStat <b>${io.crimestat ?? 0}</b>${io.giurisdizione ? ` · ${esc(io.giurisdizione.nome)}` : ''}</p>
      <div class="lv-cmds lv-cmdgrid">${BODYCMD.map(([k, l]) => b(k, l)).join('')}</div>
      <p class="dim">Fame e sete sono i numeri del gioco così come arrivano (come nel mobiGlas).</p>`;
  }
  // ALTRO › TUTTI: la lista vera che manda il gioco, per categoria. Quelli che NAVCOM non conosce vanno premuti due volte.
  function allCmds(b) {
    const list = Array.isArray(azioni?.azioni) ? azioni.azioni.filter((a) => !VIETATI.test(a.azione)) : [];
    if (!list.length) return '';
    const byCat = new Map(); for (const a of list) { const c = a.categoria || 'altro'; if (!byCat.has(c)) byCat.set(c, []); byCat.get(c).push(a); }
    const nice = (k) => LABEL[k] ?? k.replace(/^v_|^pc_/, '').replace(/_/g, ' ');
    return `<details class="lv-all"${allOpen ? ' open' : ''}><summary>📋 TUTTI I COMANDI DEL GIOCO (${list.length})</summary>
      <p class="dim">La lista esatta che il gioco offre adesso. Il nome tecnico è sotto il tasto. Quelli che NAVCOM non conosce sono a strisce: due tocchi. L'autodistruzione è nascosta e bloccata.</p>
      ${[...byCat].sort(([x], [y]) => x.localeCompare(y)).map(([c, arr]) => `<h4>${esc(c)} <small class="dim">${arr.length}</small></h4><div class="lv-cmds lv-cmdgrid">${arr.map((a) => b(a.azione, `${esc(nice(a.azione))}${a.tenibile ? ' ⏱' : ''}<small class="lv-raw">${esc(a.azione)}</small>`)).join('')}</div>`).join('')}</details>`;
  }
  function pagesHtml(io, nave, have, note) {
    const b = (k, l, cls = '') => (have.has(k) ? `<button class="small${cls}${twice(k) ? ' lv-w' : ''}${armed === k ? ' lv-armed' : ''}" data-cmd="${k}">${armed === k ? 'PREMI ANCORA' : l}</button>` : '');
    b.has = (k) => have.has(k);
    const ready = have.has('v_flightready') ? 'v_flightready' : 'v_power_set_on';
    const tabs = PAGES.map(([k, l]) => `<button class="small${page === k ? ' on' : ''}" data-page="${k}" aria-pressed="${page === k}">${l}</button>`).join('');
    const needShip = '<p class="dim">Siediti ai comandi di una nave per questa pagina.</p>';
    const body = page === 'salute' ? pageSalute(io, b) : page === 'mining' ? pageMining(io, nave, b) : !nave ? needShip
      : page === 'energia' ? pageEnergia(nave, b) : page === 'armi' ? pageArmi(nave, b) : page === 'comms'
        ? `<div class="lv-cmds lv-cmdgrid lv-big">${COMMS.map(([k, l]) => b(k, l)).join('') || '<span class="dim">Il gioco non offre comandi di comunicazione adesso.</span>'}</div>
          <p class="dim">Chiamate in arrivo e risposte il gioco non le manda fuori.</p>`
        : page === 'tasti' ? `<div class="lv-cmds lv-cmdgrid">${TASTI.map(([k, l]) => b(k, l)).join('') || '<span class="dim">Nessun comando adesso.</span>'}</div>${allCmds(b)}` : pageNave(nave, b, b(ready, '⏻ ACCENDI TUTTO', ' lv-readybtn'));
    const quick = page === 'nave' ? `<div class="lv-quick">${[['energia', '⚡ ENERGIA'], ['comms', '📞 COMUNICAZIONI'], ['tasti', '🎛 ALTRO']].map(([k, l]) => `<button data-page="${k}">${l}</button>`).join('')}</div>` : '';
    return `${quick}<div class="lv-page">${page === 'nave' && nave ? body : `<div class="lv-bx">${body}</div>`}</div>${note || `<p class="dim lv-cmdmsg">${esc(cmdMsg) || 'Un tocco = un comando. Quelli a strisce vanno premuti due volte.'}</p>`}
      <div class="lv-pages">${tabs}</div>`;
  }
  function side() {
    const v = live.get().vista; const nave = v?.nave;
    const sh = nave?.scudi; const f = sh?.facce ?? [];
    const spie = Object.entries(SPIE).map(([k, l]) => { const x = nave?.spie?.[k]; const c = !x ? 'off' : x === 'ok' ? 'ok' : x === 'spenta' ? 'off' : x.startsWith('grave') ? 'bad' : 'warn'; return `<span class="lv-spia ${c}${x?.endsWith('lampeggia') ? ' blink' : ''}" title="${esc(x ?? '—')}">${l}</span>`; }).join('');
    const fbox = (i, lab) => `<div class="lv-face" style="--c:${f[i] >= 0.7 ? 'var(--lg)' : `rgba(${shieldColor(f[i]).slice(0, 3).map((x) => Math.round(x * 255)).join(',')},1)`}"><small>${lab}</small><b>${pct(f[i])}</b></div>`;
    let note = ''; let have = new Set();
    if (azioni === null) { if (live.on()) loadAzioni(); }
    else if (!azioni.attivi) note = '<p class="dim">Tasti comando spenti: si vedono i dati ma non si comanda. Per accenderli avvia NAVCOM dall\'icona (con i tasti) e nel gioco metti <b>GameTelemetryTriggerActions = Sì</b>.</p>';
    else if (azioni.errore) note = `<p class="warn">${esc(azioni.errore)}</p>`;
    else have = new Set(azioni.azioni.map((a) => a.azione));
    const p = live.get(); const [bc, bt] = STATO[p.collegamento] ?? ['wait', p.collegamento];
    return `<div class="lv-side-top"><h3>🚀 ${esc(nave?.nome ?? 'nessuna nave')}</h3><span class="lv-sp"></span>
      <span class="lv-badge ${p.collegamento === 'collegato' && !p.fresco ? 'wait' : bc} lv-cp-only">${esc(p.collegamento === 'collegato' && !p.fresco ? 'IN ATTESA' : bt)}</span>
      <button class="small lv-cpbtn" id="lv-cockpit" title="Solo la plancia, a tutto schermo: per tablet e telefono">${cpOn ? '✕ ESCI' : '⛶ SOLO PLANCIA'}</button></div>
      ${nave ? `<div class="lv-bx lv-integ"><div class="lv-grid"><div><small>SCAFO</small><b class="lv-num" style="color:rgb(${healthColor(nave.scafo).map((x) => Math.round(x * 255)).join(',')})">${pct(nave.scafo)}</b></div>
        <div><small>SCUDI</small><b class="lv-num">${pct(sh?.livello)}</b></div><div><small>MODO</small><b class="lv-num">${esc(nave.modo ?? '—')}</b></div></div>
      <div class="lv-faces">${fbox(0, 'ANTERIORE')}${fbox(2, 'SINISTRO')}${fbox(3, 'DESTRO')}${fbox(1, 'POSTERIORE')}</div></div>
      <div class="lv-spie">${spie}</div>
      <p class="lv-state">Luci <b>${nave.luci ? 'accese' : 'spente'}</b> · porte <b>${nave.porte ? `${nave.porte.aperte ? 'aperte' : 'chiuse'}${nave.porte.bloccate ? ', bloccate' : ''}` : '—'}</b> · carrello <b>${esc(nave.volo?.carrello ?? '—')}</b>${nave.volo?.a_terra ? ' · a terra' : ''}</p>` : '<p class="dim">Nessuna nave: SALUTE e MINING funzionano anche a piedi.</p>'}
      ${pagesHtml(v?.io, nave, have, note)}
      <details class="lv-more"${moreOpen ? ' open' : ''}><summary>ℹ ologramma</summary>
      <p><label><input type="checkbox" id="lv-holo" ${holoOn ? 'checked' : ''}> mostra l'ologramma 3D della nave</label></p>${holoOn ? `<p class="dim">${esc(meshNote)} Trascina per girare, rotella o due dita per lo zoom, doppio tocco ferma la rotazione.</p>
      <p><button class="small" id="lv-m-flip">↺ gira prua</button> <button class="small" id="lv-m-up">⇅ cambia asse</button></p>
      <p class="dim">Il gioco manda uno scafo solo (non i singoli pezzi) e 4 facce di scudo: l'ologramma è colorato con quelli.</p>` : ''}</details>`;
  }
  // Aspetto secondo il costruttore della nave su cui sei (dato del gioco). Solo colori e forme nostri: nessuna grafica CIG.
  const THEMES = [[/drake/i, 'drake'], [/aegis/i, 'aegis'], [/roberts|\brsi\b/i, 'rsi'], [/anvil/i, 'anvil']];
  function themeFor(nave) { const m = `${nave?.costruttore ?? ''} ${nave?.nome ?? ''}`; return (THEMES.find(([re]) => re.test(m)) ?? [null, 'anvil'])[1]; }
  function applyTheme(nave) {
    const t = themeFor(nave);
    for (const [, x] of THEMES) document.body.classList.toggle(`lv-t-${x}`, x === t);
  }
  // La plancia si ridisegna a ogni dato del gioco (fino a 20 volte al secondo). Se si ridisegna mentre il dito è giù, il tocco
  // finisce su un tasto che non esiste più e va perso (27/12: "tocco gli assistenti e non cambiano"). Quindi: mai ridisegnare
  // col dito giù, e al massimo 5 volte al secondo.
  let holding = false; let sideAt = 0; let sideTimer = null; let lastSide = '';
  function renderSide(force) {
    const el = $('lv-side'); if (!el || view !== 'plancia') return;
    const wait = holding ? 150 : force === true ? 0 : 200 - (Date.now() - sideAt);
    if (wait > 0) { if (!sideTimer) sideTimer = setTimeout(() => { sideTimer = null; renderSide(); }, wait); return; }
    sideAt = Date.now(); applyTheme(live.get().vista?.nave);
    const html = side(); if (html !== lastSide) { el.innerHTML = html; lastSide = html; }
  }
  const VIETATI = /self_destruct|selfdestruct/i; // mai: anche il ponte lo rifiuta
  const twice = (k) => RISKY.has(k) || !(k in LABEL);
  async function press(k) {
    if (VIETATI.test(k)) { cmdMsg = 'Autodistruzione: bloccata in NAVCOM.'; renderSide(); return; }
    if (twice(k) && armed !== k) { armed = k; renderSide(); setTimeout(() => { if (armed === k) { armed = null; renderSide(); } }, 3000); return; }
    armed = null; cmdMsg = 'Mando…'; holding = false; renderSide(true);
    const r = await live.api('/api/comando', { body: HOLD[k] ? { azione: k, tenuta_ms: HOLD[k] } : { azione: k } });
    const e = r.data?.esito;
    cmdMsg = e === 'ok' ? `✓ ${LABEL[k] ?? k}` : e === 'filtered' ? 'Il gioco l\'ha bloccato adesso (menu, filmato, pilota a terra).' : e === 'rate_limited' ? 'Troppo presto, riprova.' : `Non fatto: ${r.data?.messaggio ?? e ?? r.status}`;
    renderSide();
  }

  // ---------------------------------------------------------------- disegno
  let pending = false; let lastShip = null; let lastHtml = null;
  function render() {
    if (pending) return; pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!$('tab-live')?.classList.contains('active')) return;
      const p = live.get();
      document.body.classList.toggle('lv-cockpit', cpOn && view === 'plancia');
      if (!$('lv-h')) {
        box.innerHTML = `<div id="lv-h"></div><nav class="lv-nav" role="tablist">${VIEWS.map(([k, l]) => `<button role="tab" data-lv="${k}">${l}</button>`).join('')}</nav>
          <div id="lv-v"></div><div id="lv-pl" class="lv-pl" hidden><div id="lv-3d" class="panel lv-3d"></div><div id="lv-side" class="panel lv-side"></div></div>`;
        lastSide = '';
        box.querySelector('.lv-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-lv]'); if (!b) return; view = b.dataset.lv; try { localStorage.setItem('navcom.live.view', view); } catch { /* */ } if (view === 'scatola') boxes = null; if (view === 'carriera') live.refreshVisite(); render(); });
        box.addEventListener('pointerdown', (e) => { if (e.target.closest('#lv-side button')) holding = true; }, true);
        const up = () => { setTimeout(() => { holding = false; }, 60); };
        box.addEventListener('pointerup', up, true); box.addEventListener('pointercancel', up, true);
        box.addEventListener('click', onClick);
        box.addEventListener('change', onChange);
        box.addEventListener('toggle', (e) => { if (e.target.classList?.contains('lv-more')) moreOpen = e.target.open; if (e.target.classList?.contains('lv-all')) allOpen = e.target.open; }, true);
      }
      $('lv-h').innerHTML = header(p);
      for (const b of box.querySelectorAll('[data-lv]')) b.setAttribute('aria-selected', String(b.dataset.lv === view));
      const pl = view === 'plancia';
      $('lv-pl').hidden = !pl; $('lv-v').hidden = pl;
      if (pl) {
        $('lv-pl').classList.toggle('noholo', !holoOn); $('lv-3d').hidden = !holoOn;
        if (holoOn) ensure3d();
        const ship = p.vista?.nave?.nome ?? null;
        if (holoOn && view3d?.ok && ship && ship !== lastShip && ship !== meshFor) loadMesh(ship);
        lastShip = ship ?? lastShip;
        renderSide();
        return;
      }
      const html = {
        situazione: () => (p.vista ? cards(p) : help()),
        conti: money, diario: diary, allarmi: alarmView, scatola: boxView, prestazioni: perfView, carriera: careerView,
      }[view]?.() ?? '';
      if (html !== lastHtml) { $('lv-v').innerHTML = html; lastHtml = html; }
    });
  }
  function onClick(e) {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'lv-on') live.start();
    else if (t.id === 'lv-off') live.stop();
    else if (t.id === 'lv-a-test') { beep('warn'); A.voice && say('Prova allarmi NAVCOM. Scudo posteriore al trenta per cento.', 'info'); }
    else if (t.id === 'lv-box-reload') { boxes = null; render(); }
    else if (t.id === 'lv-box-save') { live.api('/api/scatola', { body: {} }).then((r) => { boxes = null; if (!r.data?.salvata) cmdMsg = ''; render(); }); }
    else if (t.dataset.box) openBox(+t.dataset.box);
    else if (t.dataset.nx === 'fatto') {
      // tappa fatta: due tocchi (si annulla dal PIANO DI VOLO con ↶ ANNULLA ULTIMO FATTO)
      if (armed !== '#fatto') { armed = '#fatto'; renderSide(); setTimeout(() => { if (armed === '#fatto') { armed = null; renderSide(); } }, 3000); return; }
      armed = null; cmdMsg = flight?.doneStep?.() ? 'Tappa segnata FATTA. Per tornare indietro: PIANO DI VOLO › ↶ ANNULLA ULTIMO FATTO.' : 'Nessun piano di volo.'; renderSide();
    }
    else if (t.dataset.cmd) press(t.dataset.cmd);
    else if (t.dataset.goto) document.querySelector(`.tabs [data-tab="${t.dataset.goto}"]`)?.click();
    else if (t.dataset.page) { page = t.dataset.page; armed = null; try { localStorage.setItem('navcom.live.page', page); } catch { /* */ } renderSide(); }
    else if (t.id === 'lv-cockpit') cockpit(!cpOn, true);
    else if (t.id === 'lv-m-flip' || t.id === 'lv-m-up') {
      const o = morient[meshFor] ?? {};
      if (t.id === 'lv-m-flip') o.flip = !(o.flip ?? !!FLIP[meshFor]); else o.up = ((o.up ?? -1) + 1) % 3;
      morient[meshFor] = o; try { localStorage.setItem(MKEY, JSON.stringify(morient)); } catch { /* */ }
      loadMesh(meshFor || null);
    }
  }
  // SOLO PLANCIA: niente menu di NAVCOM, la plancia riempie lo schermo (tablet sul cruscotto, Honor aperto)
  function cockpit(on, user = false) {
    cpOn = on;
    try { localStorage.setItem('navcom.live.cockpit', on ? '1' : '0'); } catch { /* */ }
    if (user) {
      try { if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen?.(); } catch { /* */ }
      try { if (on) navigator.wakeLock?.request('screen').catch(() => {}); } catch { /* */ } // lo schermo non si spegne
    }
    if (on && view !== 'plancia') { view = 'plancia'; try { localStorage.setItem('navcom.live.view', view); } catch { /* */ } }
    render();
  }
  let cpOn = false; let moreOpen = false;
  try { cpOn = localStorage.getItem('navcom.live.cockpit') === '1'; if (cpOn) view = 'plancia'; } catch { /* */ }
  function onChange(e) {
    const t = e.target;
    if (t.id === 'lv-holo') { holoOn = t.checked; try { localStorage.setItem('navcom.live.holo', holoOn ? '1' : '0'); } catch { /* */ } render(); return; }
    if (t.id === 'lv-a-voice') A.voice = t.checked; else if (t.id === 'lv-a-beep') A.beep = t.checked; else if (t.dataset.ag) A.groups[t.dataset.ag] = t.checked; else return;
    saveA(); render();
  }
  live.subscribe((p) => { alarms(p); pushPerf(perf, p.vista?.debug, Date.now()); render(); });
  if (live.wanted()) live.start();
  return { show: () => { lastSalti = null; lastSaldi = null; render(); if (live.on()) { live.refreshSalti(); live.refreshMoney(); live.refreshVisite(); } } };
}
