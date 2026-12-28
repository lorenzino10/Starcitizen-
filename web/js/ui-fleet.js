// 🅿 NAVI: dove sono parcheggiate le tue navi. Col ponte telemetria acceso si segnano da sole quando
// scendi; puoi aggiungerle a mano, scrivere una nota (hangar, pad, chi l'ha presa) e toglierle.
import { loadFleet, saveFleet, addLocal, allRows, fleetView, rowFromVista, ago, whereText, statoInfo, MANUAL_STATES } from './fleet/model.js';
import { SHIPS } from './flight/drives.js';

const fmtT = (t) => new Date(t).toLocaleString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function initFleet({ $, esc, live, geo }) {
  const F = loadFleet();
  const S = { q: '', open: null, edit: null, msg: '', bridge: null };
  let busy = false; let naveIn = undefined; let timer = null;

  const lv = () => live?.get?.() ?? {};
  const ponte = () => !!lv().ponteOk;

  async function sync() {
    if (!live || busy) return;
    busy = true;
    try {
      // prima quelle scritte a ponte spento
      for (const r of [...F.local]) {
        const a = await live.api('/api/parcheggio', { body: { azione: 'aggiungi', nave: r.nave, luogo: r.luogo_nome, catena: r.catena, stato: r.stato, nota: r.nota, t_ms: r.t_ms } });
        if (!a.ok) break;
        F.local = F.local.filter((x) => x.id !== r.id);
      }
      const g = await live.api('/api/parcheggi?n=500');
      if (g.ok && Array.isArray(g.data)) { F.rows = g.data.filter((r) => r.id != null); F.at = Date.now(); S.bridge = true; } else S.bridge = false;
      saveFleet(F);
    } finally { busy = false; }
    render();
  }

  async function post(body, local) {
    if (local) { local(); saveFleet(F); render(); return; }
    const a = await live.api('/api/parcheggio', { body });
    if (!a.ok) { S.msg = a.status === 403 ? 'Il ponte non ti fa scrivere: ricarica la pagina e scrivi la parola.' : 'Serve il ponte acceso per cambiare le navi segnate dal gioco.'; render(); return; }
    S.msg = ''; await sync();
  }

  function card(s) {
    const r = s.last; const st = statoInfo(r.stato); const w = whereText(r);
    const open = S.open === s.key;
    const hist = s.history.slice(0, 8);
    return `<div class="nv-card nv-${esc(r.stato?.replace(/[^a-z]/g, '') ?? '')}" data-k="${esc(s.key)}">
      <div class="nv-head"><span class="nv-ico">${st.icon}</span><b class="nv-ship">${esc(r.nave ?? '?')}</b>
        <span class="nv-src">${r.fonte === 'gioco' ? '📡 dal gioco' : '✍ a mano'}${r.solo_qui ? ' · solo qui' : ''}</span></div>
      <div class="nv-where">${esc(w.main)}</div>
      ${w.chain ? `<div class="dim nv-chain">${esc(w.chain)}</div>` : ''}
      <div class="nv-when"><span class="nv-st">${esc(st.label)}</span> · <span title="${esc(fmtT(r.t_ms))}">${esc(r.stato === 'a bordo' ? 'adesso' : ago(r.t_ms))}</span></div>
      ${S.edit === s.key ? `<form class="nv-edit" autocomplete="off"><input name="nota" maxlength="200" value="${esc(r.nota ?? '')}" placeholder="hangar 07, pad 3, piano -2…"><button class="small primary">SALVA</button></form>`
        : r.nota ? `<div class="nv-note">📝 ${esc(r.nota)}</div>` : ''}
      ${r.id != null ? `<div class="nv-act">
        <button class="small" data-a="nota">✎ nota</button>
        ${hist.length ? `<button class="small" data-a="storia">${open ? '▴' : '▾'} prima (${s.history.length})</button>` : ''}
        <button class="small" data-a="togli" title="Togli questa riga (la nave torna al posto di prima)">🗑</button></div>` : ''}
      ${open ? `<ul class="nv-hist">${hist.map((h) => `<li><span class="dim">${esc(fmtT(h.t_ms))}</span> ${statoInfo(h.stato).icon} ${esc(whereText(h).main)}${h.nota ? ` <span class="dim">· ${esc(h.nota)}</span>` : ''}</li>`).join('')}</ul>` : ''}
    </div>`;
  }

  function render() {
    const now = ponte() ? rowFromVista(lv().vista) : null;
    const ships = fleetView(allRows(F), { now, q: S.q });
    const on = ponte();
    $('nv-status').innerHTML = on
      ? '<span class="ok">📡 Ponte collegato:</span> quando scendi da una nave, NAVCOM segna da solo dove l\'hai lasciata.'
      : `<span class="warn">Ponte spento.</span> Vedi l'ultima copia${F.at ? ` (${esc(ago(F.at))})` : ''}. Quelle che scrivi adesso restano in questo browser e passano al ponte appena si collega.`;
    $('nv-msg').textContent = S.msg;
    const box = $('nv-list');
    box.innerHTML = ships.length ? ships.map(card).join('')
      : `<p class="hint">${S.q ? 'Nessuna nave con questo nome o posto.' : 'Nessuna nave segnata. Avvia NAVCOM dall\'icona sul desktop e gioca: quando scendi dalla nave la trovi qui. Oppure aggiungila a mano qui sotto.'}</p>`;
    box.querySelectorAll('.nv-card').forEach((el) => {
      const s = ships.find((x) => x.key === el.dataset.k); if (!s) return;
      const r = s.last; const local = r.solo_qui;
      const ed = el.querySelector('.nv-edit');
      if (ed) {
        ed.onsubmit = (e) => {
          e.preventDefault(); const n = ed.nota.value; S.edit = null;
          post({ azione: 'nota', id: r.id, nota: n }, local ? () => { r.nota = n.trim() || null; } : null);
        };
      }
      el.querySelectorAll('[data-a]').forEach((b) => {
        b.onclick = () => {
          const a = b.dataset.a;
          if (a === 'storia') { S.open = S.open === s.key ? null : s.key; render(); return; }
          if (a === 'nota') { S.edit = S.edit === s.key ? null : s.key; render(); el.querySelector('.nv-edit input')?.focus(); }
          if (a === 'togli') post({ azione: 'togli', id: r.id }, local ? () => { F.local = F.local.filter((x) => x.id !== r.id); } : null);
        };
      });
    });
  }

  function fillLists() {
    $('nv-ships').innerHTML = SHIPS.map(([n]) => `<option value="${esc(n)}">`).join('');
    const places = (geo?.()?.places ?? []).filter((p) => p.name && p.kind !== 'system');
    const names = [...new Set([...places.map((p) => p.name), ...allRows(F).map((r) => r.luogo_nome).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
    $('nv-places').innerHTML = names.map((n) => `<option value="${esc(n)}">`).join('');
    $('nv-stato').innerHTML = MANUAL_STATES.map(([k, i, l]) => `<option value="${esc(k)}">${i} ${esc(l)}</option>`).join('');
  }

  $('nv-q').oninput = () => { S.q = $('nv-q').value; render(); };
  $('nv-add').onsubmit = async (e) => {
    e.preventDefault();
    const d = { nave: $('nv-nave').value, luogo: $('nv-luogo').value, stato: $('nv-stato').value, nota: $('nv-nota').value };
    try {
      if (ponte()) {
        if (!d.nave.trim() || !d.luogo.trim()) throw new Error('Scrivi nave e posto.');
        await post({ azione: 'aggiungi', ...d });
      } else { addLocal(F, d); saveFleet(F); S.msg = ''; render(); }
      $('nv-nave').value = $('nv-luogo').value = $('nv-nota').value = '';
    } catch (x) { S.msg = x.message; render(); }
  };

  // sali o scendi da una nave: il ponte ha appena scritto (o scrivera') una riga, la rileggo
  live?.subscribe?.((p) => {
    const n = p?.ponteOk && p.vista?.gioco === 'in_gioco' ? (p.vista?.nave?.classe ?? null) : undefined;
    if (n !== naveIn) {
      const was = naveIn; naveIn = n;
      if (n !== undefined) { clearTimeout(timer); timer = setTimeout(sync, was === undefined ? 0 : 1500); }
      if (document.querySelector('#tab-fleet.active')) render();
    }
  });

  return {
    show() { fillLists(); render(); sync(); },
    count: () => fleetView(allRows(F)).length,
  };
}
