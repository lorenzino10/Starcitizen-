// 📍 GUIDA: GUIDAMI ALLA NAVE e PORTONI. Salvi un punto esatto con /showlocation (la nave lasciata nel
// deserto, i due portoni Large di una stazione) e NAVCOM ti dice quanto manca e di quanto girare.
// La posizione arriva dagli appunti del PC tramite il ponte (scrivi /showlocation e basta) oppure la incolli.
import {
  parseShowLocation, systemOf, makePoint, findBody, bodiesFromGeo, guide, doorGuide, waitPoint, rotationCheck, deadReckon,
  emptyStation, doorReady, DOORS, loadGuide, saveGuide, shared, mergeRemote, learnFrame, fmtDist, fmtAge, rotZ, DEG,
} from './guide/model.js';
import { SHIPS } from './flight/drives.js';

const AIM_KINDS = new Set(['star', 'planet', 'moon', 'station', 'gateway', 'city']);
const ago = (t) => fmtAge(Date.now() - t);
const nameKey = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function initGuide({ $, esc, live, geo }) {
  const G = loadGuide();
  const S = { msg: '', station: G.stations[0]?.key ?? null, naveName: '', check: null, lastN: null, est: null, estT: 0, down: false, renderT: 0, pending: null };
  const lv = () => live?.get?.() ?? {};
  const ponte = () => !!lv().ponteOk;
  const appSystem = () => document.getElementById('system')?.value ?? 'stanton';
  const bodies = () => bodiesFromGeo(geo?.());
  const shown = () => !!document.querySelector('#tab-guide.active');

  function store(sync = true) {
    G.at = Date.now(); saveGuide(G);
    if (sync && ponte()) live.api('/api/guida', { body: shared(G) }).catch(() => {});
  }
  async function pull() {
    if (!live) return;
    const r = await live.api('/api/guida');
    if (r.ok && r.data && mergeRemote(G, r.data)) { saveGuide(G); renderAll(); } else if (r.ok && (r.data?.at ?? 0) < G.at && G.at) store();
  }

  /** Una posizione nuova (dagli appunti del PC o incollata). */
  function setFix(pos, { t = Date.now(), sistema = null, catena = null, nave = null, src }) {
    const system = systemOf(sistema) ?? appSystem();
    const me = makePoint(pos, { t, system, bodies: bodies(), frameDeg: G.frames[system] ?? null, kind: 'io', extra: { src, catena, nave } });
    learnFrame(G, me);
    G.me = me; S.est = me; S.estT = t; S.check = null;
    if (nave) S.naveName ||= nave;
    store(false);
    renderAll();
  }

  /** La mia posizione adesso: l'ultima, girata col pianeta e (in volo) stimata con prua e velocita'. */
  function meNow() {
    if (!G.me) return null;
    const now = Date.now();
    let e = S.est && S.est.t >= G.me.t ? S.est : G.me;
    if (now > e.t) e = deadReckon(e, { speed: 0, vsi: 0, heading: 0 }, now - e.t);
    return e;
  }
  function heading() {
    const p = lv(); const v = p.fresco ? p.vista?.nave?.volo : null;
    return v?.prua ?? null;
  }
  function aimPlaces(system) {
    const f = (G.frames[system] ?? 0) * DEG;
    return (geo?.()?.places ?? []).filter((p) => p.system === system && p.pos && AIM_KINDS.has(p.kind)).map((p) => ({ name: p.name, kind: p.kind, pos: f ? rotZ(p.pos, f) : p.pos }));
  }

  // ------------------------------------------------------------ riquadro posizione
  function renderPos() {
    const me = G.me; const p = lv(); const a = p.posizione;
    const auto = ponte() && a?.attivo;
    let src = auto ? '<span class="ok">📡 Automatico:</span> scrivi <b>/showlocation</b> nella chat del gioco e la posizione arriva qui da sola.'
      : ponte() ? '<span class="warn">Il ponte non legge gli appunti su questo PC.</span> Incolla qui sotto il risultato di <b>/showlocation</b>.'
        : '<span class="warn">Ponte spento.</span> Scrivi <b>/showlocation</b> nel gioco, poi incolla qui sotto (Ctrl+V).';
    let where = '<div class="gd-big dim">Nessuna posizione</div>';
    if (me) {
      const old = Date.now() - me.t;
      const e = meNow();
      where = `<div class="gd-big">${me.body ? `a terra su <b>${esc(me.body.name)}</b>` : 'nello spazio'}${me.catena?.length ? ` <span class="dim">· ${esc(me.catena.slice(1).join(' › '))}</span>` : ''}</div>
        <div class="${old > 120e3 ? 'warn' : 'dim'}">/showlocation di ${esc(ago(me.t))} fa${e?.travelled > 5 ? ` · stimata da prua e velocità (${esc(fmtDist(e.travelled))} percorsi)` : ''}${old > 120e3 ? ' · rifallo per una guida precisa' : ''}</div>
        ${me.body && !me.body.hours ? '<div class="warn">Su questo corpo NAVCOM non conosce la rotazione (Nyx): coi punti a terra la guida sbaglia se è passato del tempo.</div>' : ''}`;
    }
    $('gd-pos-box').innerHTML = `<div class="gd-src">${src}</div>${where}`;
  }

  // ------------------------------------------------------------ guida grande
  function targetOf() {
    const a = G.active; if (!a) return null;
    if (a.type === 'ship') { const s = G.ships.find((x) => x.id === a.id); return s ? { kind: 'ship', point: s, label: `🚀 ${s.name || 'nave'}` } : null; }
    const st = G.stations.find((x) => x.key === a.station); if (!st) return null;
    if (a.type === 'wait') { const w = waitPoint(st); return w ? { kind: 'wait', point: w, st, label: `⏳ ${st.name}: aspetto l'ATC` } : null; }
    return { kind: 'door', st, door: a.door, label: `🚪 ${st.name}: PORTONE ${a.door}` };
  }

  function guideBox() {
    const tg = targetOf();
    if (!tg) return '<div class="gd-none">Scegli una nave o un portone qui sotto e premi <b>GUIDAMI</b>.</div>';
    const me = meNow();
    const head = `<div class="gd-tl"><b>${esc(tg.label)}</b><button class="small" data-a="stop">✕ basta</button></div>`;
    if (!me) return `${head}<div class="gd-dist dim">Fai /showlocation</div>`;
    const hdg = heading(); const places = aimPlaces(me.system);
    let g; let extra = '';
    if (tg.kind === 'door') {
      const dg = doorGuide(me, tg.st, tg.door, { heading: hdg, places, refs: places.filter((p) => ['star', 'planet', 'moon'].includes(p.kind)) });
      if (!dg) return `${head}<div class="gd-dist dim">Portone ${esc(tg.door)} senza punto FUORI</div>`;
      if (dg.otherSystem) return `${head}<div class="gd-dist warn">È in un altro sistema</div>`;
      g = dg.phase === 'soglia' && dg.toIn ? dg.toIn : dg.toOut;
      extra = dg.phase === 'soglia' ? `<div class="gd-step ok">ULTIMO PEZZO: dritto verso la soglia${dg.lane ? `, corridoio di ${esc(fmtDist(dg.lane))}` : ''}</div>`
        : `<div class="gd-step">1 · vai al punto FUORI${dg.toIn ? ` · 2 · poi dritto ${esc(fmtDist(dg.lane))} fino alla soglia` : ''}</div>`;
      if (dg.toIn && dg.sameSide === false && dg.phase !== 'soglia') extra += '<div class="gd-step warn">Il portone è dall\'altra parte della stazione: girale attorno, non passarci sopra.</div>';
      if (dg.faces && dg.faces.angle < 60) extra += `<div class="dim">Il portone guarda verso ${esc(dg.faces.name)} (${Math.round(dg.faces.angle)}°)</div>`;
    } else {
      g = guide(me, tg.point, { heading: hdg, places });
      if (g?.otherSystem) return `${head}<div class="gd-dist warn">È in un altro sistema (${esc(g.system)})</div>`;
      if (tg.kind === 'wait') extra = `<div class="gd-step">Da qui: PORTONE A a ${esc(fmtDist(tg.point.toA))}, PORTONE B a ${esc(fmtDist(tg.point.toB))}. Quando l'ATC risponde tocca il portone.</div>`;
    }
    if (!g) return head;
    const turn = g.turnText
      ? `<div class="gd-turn"><span class="gd-arrow" style="transform:rotate(${Math.round(g.turn)}deg)">⬆</span>${esc(g.turnText)}</div>`
      : g.surface ? `<div class="gd-turn dim">Rotta ${Math.round(g.bearing)}° (0 = nord)${hdg == null ? ' · col ponte acceso ti dico di quanto girare' : ''}</div>`
        : g.aim ? `<div class="gd-turn sm">Punta <b>${esc(g.aim.name)}</b>: il bersaglio è a ${Math.round(g.aim.angle)}° da lì</div>` : '';
    const vert = g.surface && g.heightDiff != null && Math.abs(g.heightDiff) > 30 ? ` · ${g.heightDiff > 0 ? 'più in alto' : 'più in basso'} di ${esc(fmtDist(Math.abs(g.heightDiff)))}` : '';
    const notes = [];
    if (g.rotated && g.rotDeg >= 0.5) notes.push(`corretto per la rotazione di ${esc(me.body?.name ?? 'pianeta')} (${Math.round(g.rotDeg)}° dal salvataggio)`);
    if (g.unknownRotation) notes.push('<span class="warn">rotazione di questo corpo non nota: la posizione può essere sbagliata</span>');
    if (!g.surface) notes.push('nello spazio la prua non basta per dirti da che parte girare: usa il luogo di riferimento');
    return `${head}<div class="gd-dist">${esc(fmtDist(g.surface && g.ground != null ? g.ground : g.dist))}</div>
      ${g.surface ? `<div class="dim">in linea d'aria ${esc(fmtDist(g.dist))}${vert}</div>` : ''}
      ${turn}${extra}${notes.length ? `<div class="gd-notes dim">${notes.join(' · ')}</div>` : ''}`;
  }
  function renderGuide(force = false) {
    if (!force && S.down) return;
    const h = guideBox();
    const el = $('gd-target');
    if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
    S.renderT = Date.now();
  }

  // ------------------------------------------------------------ navi
  function renderShips() {
    const fresh = G.me && Date.now() - G.me.t < 120e3;
    const nave = S.naveName || lv().vista?.nave?.nome || '';
    const cards = G.ships.map((s) => {
      const act = G.active?.type === 'ship' && G.active.id === s.id;
      const ck = S.check?.id === s.id ? S.check.res : null;
      return `<div class="gd-card${act ? ' on' : ''}" data-id="${esc(s.id)}">
        <div class="gd-ch"><b>🚀 ${esc(s.name || 'nave')}</b><span class="dim">${esc(ago(s.t))} fa</span></div>
        <div class="dim">${s.body ? `a terra su ${esc(s.body.name)}` : 'nello spazio'}${s.catena?.length ? ` · ${esc(s.catena.slice(1).join(' › '))}` : ''}</div>
        <button class="gd-go" data-a="go-ship">🧭 GUIDAMI</button>
        <div class="gd-row"><button class="small" data-a="check-ship" title="Sei accanto alla nave: rifai /showlocation e premi qui. NAVCOM confronta dove la aspettava con dove sei.">🎯 sono accanto: controlla</button>
          <button class="small" data-a="del-ship" title="Togli questo punto">🗑</button></div>
        ${ck ? `<div class="gd-check ${ck.error < 200 ? 'ok' : 'warn'}">${ck.error < 200 ? '✓' : '⚠'} scarto ${esc(fmtDist(ck.error))} dopo ${esc(fmtAge(ck.dt))}${ck.measuredDeg != null && Math.abs(ck.measuredDeg) > 0.05 ? ` · il pianeta ha girato ${ck.measuredDeg.toFixed(2).replace('.', ',')}° ${esc(ck.sense)}${ck.expectedDeg != null ? ` (atteso ${ck.expectedDeg.toFixed(2).replace('.', ',')}°)` : ''}` : ''}</div>` : ''}
      </div>`;
    }).join('');
    $('gd-ships').innerHTML = `<h3>🚀 GUIDAMI ALLA NAVE</h3>
      <form class="gd-save" data-f="ship" autocomplete="off">
        <input name="nave" list="gd-shiplist" value="${esc(nave)}" placeholder="nome della nave (es. Drake Ironclad)">
        <button class="gd-go primary" ${fresh ? '' : 'disabled'}>📍 LA NAVE È QUI: SALVA</button>
      </form>
      <p class="hint">${fresh ? 'Salva adesso, accanto alla nave.' : 'Prima fai /showlocation accanto alla nave (meno di 2 minuti fa).'}</p>
      ${cards || '<p class="hint">Nessuna nave salvata.</p>'}
      <datalist id="gd-shiplist">${SHIPS.map(([n]) => `<option value="${esc(n)}">`).join('')}</datalist>`;
  }

  // ------------------------------------------------------------ portoni
  function renderDoors() {
    const fresh = G.me && Date.now() - G.me.t < 120e3;
    const st = G.stations.find((x) => x.key === S.station) ?? null;
    const sys = G.me?.system ?? appSystem();
    const known = (geo?.()?.places ?? []).filter((p) => p.system === sys && ['station', 'city', 'gateway', 'outpost'].includes(p.kind)).map((p) => p.name);
    const opts = G.stations.map((s) => `<option value="${esc(s.key)}"${s.key === S.station ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
    let body = '<p class="hint">Scrivi il nome di una stazione e premi ＋ (es. Ruin Station).</p>';
    if (st) {
      const door = (d) => {
        const x = st.doors[d] ?? {}; const act = G.active?.type === 'door' && G.active.station === st.key && G.active.door === d;
        return `<div class="gd-door${act ? ' on' : ''}" data-door="${d}">
          <button class="gd-doorbtn" data-a="go-door" ${x.fuori ? '' : 'disabled'}>PORTONE ${d}</button>
          <div class="gd-row">
            <button class="small${x.fuori ? ' done' : ''}" data-a="set-fuori" ${fresh ? '' : 'disabled'} title="Circa 500 m fuori dal portone, davanti all'apertura">${x.fuori ? '✓' : '＋'} FUORI</button>
            <button class="small${x.soglia ? ' done' : ''}" data-a="set-soglia" ${fresh ? '' : 'disabled'} title="Sulla soglia del portone">${x.soglia ? '✓' : '＋'} SOGLIA</button>
            ${x.fuori || x.soglia ? `<button class="small" data-a="clr-door" title="Cancella i punti di questo portone">🗑</button>` : ''}
          </div>
          <div class="dim">${doorReady(x) ? 'pronto' : x.fuori ? 'manca la soglia (da che lato si entra)' : 'mancano i punti'}</div>
        </div>`;
      };
      const w = waitPoint(st);
      body = `<div class="gd-doors">${DOORS.map(door).join('')}</div>
        <button class="gd-go" data-a="go-wait" ${w ? '' : 'disabled'} title="Prima che l'ATC risponda: un punto da cui arrivi bene a tutti e due">⏳ ASPETTO L'ATC</button>
        <p class="hint">Chiedi l'atterraggio, guarda quale portone ti danno e toccalo. ${fresh ? 'Puoi salvare i punti adesso.' : 'Per salvare un punto fai prima /showlocation lì.'}</p>
        <div class="gd-row"><button class="small" data-a="del-station">🗑 togli ${esc(st.name)}</button></div>`;
    }
    $('gd-doors').innerHTML = `<h3>🚪 PORTONI</h3>
      <div class="gd-row">${opts ? `<select data-a="pick-station">${opts}</select>` : ''}
        <form class="gd-add" data-f="station" autocomplete="off"><input name="nome" list="gd-stlist" placeholder="nuova stazione"><button class="small">＋</button></form></div>
      <datalist id="gd-stlist">${[...new Set(known)].sort().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      ${body}`;
  }

  function renderAll() {
    if (!shown()) return;
    renderPos(); renderShips(); renderDoors(); renderGuide(true);
    $('gd-msg').textContent = S.msg;
  }

  // ------------------------------------------------------------ azioni
  const root = $('tab-guide');
  root.addEventListener('pointerdown', () => { S.down = true; });
  root.addEventListener('pointerup', () => { S.down = false; });
  root.addEventListener('pointercancel', () => { S.down = false; });

  function freshPoint(kind, name) {
    if (!G.me || Date.now() - G.me.t > 120e3) { S.msg = 'Fai prima /showlocation dove sei (meno di 2 minuti fa).'; return null; }
    return { ...G.me, id: `G${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, name };
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b || b.tagName === 'SELECT') return;
    const a = b.dataset.a; S.msg = '';
    const card = b.closest('[data-id]'); const ship = card ? G.ships.find((s) => s.id === card.dataset.id) : null;
    const st = G.stations.find((x) => x.key === S.station);
    const d = b.closest('[data-door]')?.dataset.door;
    if (a === 'stop') G.active = null;
    else if (a === 'go-ship' && ship) G.active = { type: 'ship', id: ship.id };
    else if (a === 'del-ship' && ship) { G.ships = G.ships.filter((s) => s !== ship); if (G.active?.id === ship.id) G.active = null; }
    else if (a === 'check-ship' && ship) {
      if (!G.me || G.me.t <= ship.t) S.msg = 'Rifai /showlocation accanto alla nave, poi premi di nuovo.';
      else S.check = { id: ship.id, res: rotationCheck(ship, G.me) };
    } else if (a === 'go-door' && st && d) G.active = { type: 'door', station: st.key, door: d };
    else if (a === 'go-wait' && st) G.active = { type: 'wait', station: st.key };
    else if ((a === 'set-fuori' || a === 'set-soglia') && st && d) {
      const p = freshPoint('porta', `${st.name} ${d} ${a === 'set-fuori' ? 'fuori' : 'soglia'}`);
      if (p) { st.doors[d] = { ...st.doors[d], [a === 'set-fuori' ? 'fuori' : 'soglia']: p }; st.system ||= p.system; }
    } else if (a === 'clr-door' && st && d) st.doors[d] = {};
    else if (a === 'del-station' && st) {
      G.stations = G.stations.filter((x) => x !== st); if (G.active?.station === st.key) G.active = null; S.station = G.stations[0]?.key ?? null;
    } else if (a === 'paste') { pasteClipboard(); return; } else return;
    store(); renderAll();
  });
  root.addEventListener('change', (e) => {
    if (e.target.dataset?.a === 'pick-station') { S.station = e.target.value; renderAll(); }
  });
  root.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-f]'); if (!f) return;
    e.preventDefault(); S.msg = '';
    if (f.dataset.f === 'ship') {
      const name = f.nave.value.trim() || 'nave';
      const p = freshPoint('nave', name);
      if (p) { G.ships = [p, ...G.ships.filter((s) => nameKey(s.name) !== nameKey(name))]; S.naveName = name; store(); }
    } else if (f.dataset.f === 'station') {
      const n = f.nome.value.trim(); if (!n) return;
      const key = nameKey(n);
      if (!G.stations.some((s) => s.key === key)) G.stations.push(emptyStation(n, G.me?.system ?? appSystem()));
      S.station = key; store();
    } else if (f.dataset.f === 'paste') {
      const pos = parseShowLocation(f.testo.value);
      if (!pos) S.msg = 'Non trovo x, y e z: incolla la riga intera di /showlocation (Coordinates: x:… y:… z:…).';
      else { f.testo.value = ''; setFix(pos, { src: 'incollata' }); return; }
    }
    renderAll();
  });

  async function pasteClipboard() {
    try {
      const t = await navigator.clipboard.readText();
      const pos = parseShowLocation(t);
      if (pos) { setFix(pos, { src: 'incollata' }); return; }
      S.msg = 'Negli appunti non c\'è una riga di /showlocation.';
    } catch { S.msg = 'Il browser non mi fa leggere gli appunti: incolla nella casella (Ctrl+V).'; }
    renderAll();
  }
  $('gd-paste-btn').onclick = pasteClipboard;

  // ------------------------------------------------------------ dal ponte
  live?.subscribe?.((p) => {
    const u = p?.posizione?.ultima;
    if (u && u.n !== S.lastN) {
      S.lastN = u.n;
      if (!G.me || u.t_ms > G.me.t) setFix({ x: u.x, y: u.y, z: u.z }, { t: u.t_ms, sistema: u.sistema, catena: u.catena, nave: u.nave, src: 'appunti' });
    }
    // in volo vicino a un pianeta: stima fra un /showlocation e l'altro
    const v = p?.fresco ? p.vista?.nave?.volo : null;
    const now = Date.now();
    if (S.est && v && !v.a_terra && v.velocita != null && v.prua != null && now > S.estT) {
      S.est = deadReckon(S.est, { speed: v.velocita, vsi: v.vsi ?? 0, heading: v.prua }, now - S.estT);
      S.estT = now;
    } else if (S.est) S.estT = now;
    if (shown() && now - S.renderT > 500) { renderGuide(); renderPos(); }
  });
  setInterval(() => { if (shown() && G.me) { renderGuide(); renderPos(); } }, 2000);

  return {
    show() { renderAll(); pull(); },
    /** Per altre schede: salva la nave dove sei adesso. */
    ships: () => G.ships,
  };
}
