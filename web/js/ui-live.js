// 📡 LIVE: la telemetria ufficiale di Star Citizen 5.0 letta dal PONTE sul tuo PC (solo lettura).
// Dove sei, quantum in corso (ETA e distanza vere), autonomia col consumo misurato, contratto tracciato,
// DIARIO VOLI con la taratura dei tempi del PIANO DI VOLO.
import { matchPlace, fuelRate, autonomy, calibrate, speedMms, fmtEta } from './live/model.js';
import { driveProfile, stockDriveFor } from './flight/drives.js';
import { fmtDist } from './flight/route.js';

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
      <p class="dim">La PLANCIA completa (3D, spie, comandi) arriva nella fase 3.</p></div>` : '';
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

  let pending = false;
  function render() {
    if (pending) return; pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!$('tab-live')?.classList.contains('active')) return;
      const p = live.get();
      box.innerHTML = header(p) + (p.vista ? cards(p) : help()) + diary();
      $('lv-on')?.addEventListener('click', () => live.start());
      $('lv-off')?.addEventListener('click', () => live.stop());
    });
  }
  live.subscribe(render);
  if (live.wanted()) live.start();
  return { show: () => { lastSalti = null; render(); if (live.on()) live.refreshSalti(); } };
}

