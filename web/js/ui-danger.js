// ⚠ ZONE PERICOLOSE nel PIANO DI VOLO: segni dove ti hanno fermato, il piano ti avvisa quando ci ripassi.
// Le zone stanno in questo browser (navcom.danger.v1) e, col ponte acceso, nel registro del PC:
// cosi' una zona segnata dal telefono si vede anche sul PC e sul tablet.
import {
  loadDanger, saveDanger, putZone, removeZone, liveZones, mergeZones, newDangerId, checkPlan,
  zoneTitle, zoneLine, whatInfo, WHATS, RADII_KM, DEFAULT_RADIUS_KM, fmtKm, nearestPlace,
} from './flight/danger.js';
import { parseShowLocation } from './core/instructions.js';

const SYS = { stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };
const today = () => new Date().toISOString().slice(0, 10);

export function initDanger({ $, esc, geo, live = null, resolve, kinds, onChange, systemNow = () => null }) {
  const D = loadDanger();
  const F = { open: false, edit: null, kind: 'rotta', what: 'interdizione', msg: '' };
  let busy = false; let bridge = null;
  const G = () => geo();
  const byId = (id) => G()?.get(id) ?? null;

  const changed = () => { saveDanger(D); render(); onChange?.(); sync(); };

  // ---------------------------------------------------------------- ponte
  async function sync() {
    if (!live?.get?.().ponteOk || busy) return;
    busy = true;
    try {
      for (const id of [...D.pending]) {
        const z = D.zones.find((x) => x.id === id);
        if (z) { const a = await live.api('/api/pericolo', { body: { zona: z } }); if (!a.ok) break; }
        D.pending = D.pending.filter((x) => x !== id);
      }
      const g = await live.api('/api/pericoli?n=2000');
      bridge = g.ok && Array.isArray(g.data);
      if (bridge) {
        const before = JSON.stringify(liveZones(D));
        mergeZones(D, g.data);
        saveDanger(D);
        if (JSON.stringify(liveZones(D)) !== before) { render(); onChange?.(); return; }
      }
    } finally { busy = false; }
    render();
  }
  let wasOk = false;
  live?.subscribe?.((p) => { const ok = !!p?.ponteOk; if (ok && !wasOk) setTimeout(sync, 500); wasOk = ok; });

  // ---------------------------------------------------------------- elenco
  function card(z) {
    return `<div class="dz-card" data-id="${esc(z.id)}">
      <div class="dz-h"><span class="dz-ico">${whatInfo(z.what).icon}</span><b>${esc(zoneTitle(z))}</b></div>
      <div class="dz-s">${esc(zoneLine(z))}${z.kind === 'punto' ? ` · ${esc(SYS[z.system] ?? z.system)}, raggio ${esc(fmtKm((z.radiusKm ?? DEFAULT_RADIUS_KM) * 1000))}` : ''}</div>
      ${z.note ? `<div class="dz-n">📝 ${esc(z.note)}</div>` : ''}
      <div class="dz-act"><button data-a="again" title="Ti hanno fermato di nuovo qui">＋1 DI NUOVO</button><button data-a="edit">✎ CAMBIA</button><button class="danger" data-a="del">🗑 TOGLI</button></div>
    </div>`;
  }
  function render() {
    const box = $('fl-danger'); if (!box) return;
    const list = liveZones(D);
    $('fl-dz-n').textContent = list.length ? `(${list.length})` : '';
    const sync = live?.get?.().ponteOk ? (bridge ? '📡 uguali su PC, tablet e telefono' : '📡 ponte acceso, non ancora salvate') : 'solo in questo schermo: accendi il ponte per averle anche sugli altri';
    box.innerHTML = (F.open ? formHtml() : `<button class="primary dz-add" id="dz-add">⚠ SEGNA UN PERICOLO</button>`)
      + (list.length ? list.map(card).join('') : (F.open ? '' : '<p class="hint">Ti hanno interdetto o attaccato? Segna la rotta o il posto: quando il piano di volo ci ripassa ti avviso.</p>'))
      + (list.length ? `<p class="hint dz-sync">${esc(sync)}</p>` : '');
    $('dz-add')?.addEventListener('click', () => openForm());
    box.querySelectorAll('.dz-card').forEach((c) => {
      const z = D.zones.find((x) => x.id === c.dataset.id);
      c.querySelector('[data-a="again"]').onclick = () => { putZone(D, { ...z, times: (z.times ?? 1) + 1, when: Date.now() }); changed(); };
      c.querySelector('[data-a="edit"]').onclick = () => openForm(z);
      c.querySelector('[data-a="del"]').onclick = () => { if (confirm(`Togliere la zona ${zoneTitle(z)}?`)) { removeZone(D, z.id); changed(); } };
    });
    if (F.open) bindForm();
  }

  // ---------------------------------------------------------------- modulo
  const tile = (group, id, txt, on) => `<button type="button" class="dz-tile${on ? ' on' : ''}" data-${group}="${esc(id)}">${txt}</button>`;
  function formHtml() {
    const z = F.edit ?? {};
    const k = F.kind;
    const sysNow = F.sys ?? 'stanton';
    return `<form id="dz-form" class="dz-form" autocomplete="off">
      <h3>${F.edit?.id ? 'CAMBIA ZONA' : 'SEGNA UN PERICOLO'}</h3>
      <div class="dz-lab">Dove?</div>
      <div class="dz-tiles">${tile('k', 'rotta', '🛣 SU UNA ROTTA', k === 'rotta')}${tile('k', 'posto', '📍 IN UN POSTO', k === 'posto')}${tile('k', 'punto', '⌖ COORDINATE', k === 'punto')}</div>
      ${k === 'rotta' ? `<div class="dz-f2"><label>Da <input id="dz-a" list="fl-places" value="${esc(z.a?.name ?? '')}" placeholder="es. Levski"></label>
        <label>A <input id="dz-b" list="fl-places" value="${esc(z.b?.name ?? '')}" placeholder="es. Nyx I"></label></div>
        <p class="hint">Vale nei due versi. Ti avviso anche se una tratta del piano fa un bel pezzo della stessa strada.</p>` : ''}
      ${k === 'posto' ? `<label>Posto <input id="dz-p" list="fl-places" value="${esc(z.place?.name ?? '')}" placeholder="es. Ruin Station"></label>
        <p class="hint">Ti avviso quando il piano si ferma lì o riparte da lì.</p>` : ''}
      ${k === 'punto' ? `<label>Incolla /showlocation <textarea id="dz-xyz" rows="2" placeholder="Coordinates: x:… y:… z:…">${z.pos ? `x:${z.pos.x} y:${z.pos.y} z:${z.pos.z}` : ''}</textarea></label>
        <div class="dz-f2"><label>Sistema <select id="dz-sys">${Object.entries(SYS).map(([id, n]) => `<option value="${id}"${id === (z.system ?? sysNow) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Avvisami entro <select id="dz-r">${RADII_KM.map((r) => `<option value="${r}"${r === (z.radiusKm ?? DEFAULT_RADIUS_KM) ? ' selected' : ''}>${fmtKm(r * 1000)}</option>`).join('')}</select></label></div>
        <p class="hint">Scrivi /showlocation nella chat del gioco subito dopo, poi incolla qui la riga.</p>` : ''}
      <div class="dz-lab">Cosa è successo?</div>
      <div class="dz-tiles">${WHATS.map((w) => tile('w', w.id, `${w.icon} ${w.label.toUpperCase()}`, F.what === w.id)).join('')}</div>
      <div class="dz-f2"><label>Quando <input id="dz-when" type="date" value="${esc(z.when ? new Date(z.when).toISOString().slice(0, 10) : today())}"></label>
        <label>SCU persi <small>(facoltativo)</small> <input id="dz-lost" type="number" min="0" step="1" value="${z.lost ?? ''}"></label></div>
      <label>Nota <small>(facoltativa)</small> <input id="dz-note" maxlength="200" value="${esc(z.note ?? '')}" placeholder="es. 2 Mantis + Cutlass, ore 21"></label>
      <p id="dz-msg" class="err"${F.msg ? '' : ' hidden'}>${esc(F.msg)}</p>
      <div class="dz-f2"><button type="submit" class="primary">SALVA</button><button type="button" id="dz-cancel" class="dz-big">ANNULLA</button></div>
    </form>`;
  }
  /** Legge i campi scritti (per non perderli quando cambi tipo di zona). */
  function readDraft() {
    const z = { ...(F.edit ?? {}) };
    if ($('dz-a')) z.a = { name: $('dz-a').value.trim() };
    if ($('dz-b')) z.b = { name: $('dz-b').value.trim() };
    if ($('dz-p')) z.place = { name: $('dz-p').value.trim() };
    if ($('dz-when')?.value) z.when = new Date(`${$('dz-when').value}T12:00:00`).getTime();
    if ($('dz-lost')) z.lost = +$('dz-lost').value || null;
    if ($('dz-note')) z.note = $('dz-note').value.trim() || null;
    return z;
  }
  function bindForm() {
    const f = $('dz-form');
    f.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { F.edit = readDraft(); F.kind = b.dataset.k; F.msg = ''; render(); }; });
    f.querySelectorAll('[data-w]').forEach((b) => { b.onclick = () => { F.what = b.dataset.w; f.querySelectorAll('[data-w]').forEach((x) => x.classList.toggle('on', x === b)); }; });
    $('dz-cancel').onclick = closeForm;
    f.onsubmit = (e) => { e.preventDefault(); submit(); };
  }
  function submit() {
    const err = (t) => { F.edit = readDraft(); F.msg = t; render(); };
    const d = readDraft();
    const z = { id: F.edit?.id ?? newDangerId(), kind: F.kind, what: F.what, when: d.when ?? Date.now(), lost: d.lost, note: d.note, times: F.edit?.times ?? 1 };
    if (F.kind === 'rotta') {
      const a = resolve($('dz-a').value); const b = resolve($('dz-b').value, a?.system);
      if (!a) return err('Partenza non trovata: sceglila dall\'elenco.');
      if (!b) return err('Arrivo non trovato: sceglilo dall\'elenco.');
      if (a.id === b.id) return err('Partenza e arrivo sono lo stesso posto: usa IN UN POSTO.');
      Object.assign(z, { a: { id: a.id, name: a.name }, b: { id: b.id, name: b.name }, system: a.system });
    } else if (F.kind === 'posto') {
      const p = resolve($('dz-p').value);
      if (!p) return err('Posto non trovato: sceglilo dall\'elenco.');
      Object.assign(z, { place: { id: p.id, name: p.name }, system: p.system });
    } else {
      const pos = parseShowLocation($('dz-xyz').value);
      if (!pos) return err('Coordinate non lette: incolla la riga di /showlocation ("Coordinates: x:… y:… z:…").');
      const system = $('dz-sys').value;
      const nn = nearestPlace((G()?.places ?? []).filter((p) => kinds.has(p.kind) || p.kind === 'planet' || p.kind === 'moon'), pos, system);
      Object.assign(z, { pos, system, radiusKm: +$('dz-r').value || DEFAULT_RADIUS_KM, near: nn && nn.m < 5e9 ? nn.place.name : null });
    }
    putZone(D, z); closeForm(false); changed();
  }
  function openForm(z = null, opts = {}) {
    F.open = true; F.msg = '';
    F.edit = z ? { ...z } : (opts.prefill ?? null);
    F.kind = z?.kind ?? opts.kind ?? 'rotta';
    F.what = z?.what ?? 'interdizione';
    F.sys = opts.system ?? z?.system ?? systemNow() ?? null;
    render();
    $('fl-danger')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function closeForm(draw = true) { F.open = false; F.edit = null; F.msg = ''; if (draw) render(); }

  render(); sync();
  return {
    /** Avvisi per le tappe del piano (stesso indice di steps). */
    check: (steps, startId) => (G() ? checkPlan(steps, D.zones, { startId, byId }) : steps.map(() => [])),
    /** "MI HANNO FERMATO QUI": modulo gia' compilato con la tratta in corso. */
    markLeg(fromId, toId) {
      const a = fromId ? byId(fromId) : null; const b = toId ? byId(toId) : null;
      if (a && b && a.id !== b.id) openForm(null, { kind: 'rotta', prefill: { a: { name: a.name }, b: { name: b.name } }, system: a.system });
      else openForm(null, { kind: 'posto', prefill: { place: { name: (b ?? a)?.name ?? '' } }, system: (b ?? a)?.system });
    },
    count: () => liveZones(D).length,
    sync,
  };
}
