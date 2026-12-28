// PIANO DI VOLO: schermata principale di NAVCOM.
// Inserisci i contratti accettati (merce, SCU, consegna, ritiri): NAVCOM ordina le tappe e a ogni
// fermata dice dove andare, cosa caricare, cosa scaricare e quanto e' piena la stiva.
import { planFlight, fmtDist, fullAt } from './flight/route.js';
import { loadFlight, saveFlight, popUndo, newId, markStepDone, FULL_PCTS } from './flight/store.js';
import { RED_WIND_2026_12_20 } from './flight/example.js';
import { makeTimeModel, fmtDur, fmtClock, TIMING_DEFAULTS } from './flight/timing.js';
import { DRIVES, SHIPS, driveProfile, stockDriveFor, shipInfo } from './flight/drives.js';
import { initImport } from './ui-import.js';
import { holdFor, holdStats, boxesOf, boxText } from './flight/cargo.js';
import { loadWallet, saveWallet, addMoney, fromGame } from './shop/wallet.js';
import { initDanger } from './ui-danger.js';
import { zoneTitle, zoneLine } from './flight/danger.js';
import { matchPlace, calibrate, fuelRate, autonomy, stepTracker, fmtEta } from './live/model.js';

const KINDS = new Set(['station', 'gateway', 'city', 'outpost', 'poi', 'personal']);
const SYS = { stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };
const n0 = (x) => Math.round(x).toLocaleString('it-IT');

export function initFlight({ $, esc, geo, home, live = null }) {
  let S = loadFlight();
  let plan = null; let editing = null; let geoReady = false;
  const G = () => geo();

  const save = () => saveFlight(S);
  const placeName = (id) => G()?.get(id)?.name ?? id;
  const where = (id) => {
    const g = G(); const p = g?.get(id); if (!p) return '';
    const chain = g.path(id).filter((x) => x.kind !== 'star' && x.id !== id).map((x) => x.name);
    return [SYS[p.system], ...chain].join(' · ');
  };
  const resolve = (name, sys = null) => {
    const g = G(); const t = String(name ?? '').trim(); if (!g || !t) return null;
    const r = g.resolve(t, sys); if (r?.place?.pos) return r.place;
    const s = g.search(t, { system: sys, limit: 5 }).filter((p) => p.pos && KINDS.has(p.kind));
    return s.length === 1 ? s[0] : null;
  };
  const label = (id) => S.contracts.find((c) => c.id === id)?.label ?? '?';
  const danger = initDanger({ $, esc, geo, live, resolve: (n, sys) => resolve(n, sys), kinds: KINDS, onChange: () => renderPlan(), systemNow: () => G()?.get(S.start?.id)?.system ?? null });

  // ---------------------------------------------------------------- dati dei luoghi
  function fillPlaces() {
    const g = G(); if (!g) return false;
    const seen = new Set();
    const opts = g.places.filter((p) => p.pos && KINDS.has(p.kind)).sort((a, b) => a.name.localeCompare(b.name))
      .filter((p) => (seen.has(p.name) ? false : seen.add(p.name)))
      .map((p) => `<option value="${esc(p.name)}">${esc(SYS[p.system])}</option>`);
    $('fl-places').innerHTML = opts.join('');
    return true;
  }
  function waitGeo(tries = 0) {
    if (fillPlaces()) { geoReady = true; render(); return; }
    $('fl-steps').innerHTML = '<p class="hint">Carico i luoghi dai file di gioco…</p>';
    if (tries < 120) setTimeout(() => waitGeo(tries + 1), 500);
    else $('fl-steps').innerHTML = '<p class="err">Luoghi non disponibili: apri DATI e aggiorna, poi ricarica la pagina.</p>';
  }

  // ---------------------------------------------------------------- barra in alto
  // NAVE + STIVA + SCARICO AUTOMATICO: due copie degli stessi comandi (barra in alto e IMPORTA DA FOTO)
  const SHIP_SETS = [
    { ship: 'fl-ship', cap: 'fl-cap', lim: 'fl-limit', pct: 'fl-pct' },
    { ship: 'fl-i-ship', cap: 'fl-i-cap', lim: 'fl-i-limit', pct: 'fl-i-pct' },
  ];
  const pctOpts = () => FULL_PCTS.map((p) => `<option value="${p}">${p === 100 ? 'stiva piena' : `${p}%`}</option>`).join('');
  const shipCapNow = () => (S.ship?.cap > 0 ? S.ship.cap : null);
  /** Soglia di scarico in SCU (null = scarico automatico spento o stiva non scritta). */
  const fullNow = () => (S.capLimit && shipCapNow() ? fullAt(shipCapNow(), S.fullPct ?? 90) : null);
  function renderTop() {
    $('fl-start').value = S.start?.name ?? (S.start ? placeName(S.start.id) : '');
    for (const k of SHIP_SETS) {
      if (!$(k.ship)) continue;
      $(k.ship).value = S.ship?.name ?? '';
      $(k.cap).value = S.ship?.cap ?? '';
      $(k.lim).checked = !!S.capLimit;
      $(k.pct).value = String(S.fullPct ?? 90); $(k.pct).disabled = !S.capLimit;
    }
    renderShipNote();
  }
  function renderShipNote() {
    const el = $('fl-i-note'); if (!el) return;
    const cap = shipCapNow(); const f = fullNow();
    const tot = S.contracts.filter((c) => !c.done).reduce((n, c) => n + (+c.totalScu || 0) - c.pickups.reduce((m, p) => m + (p.delivered ? (+p.loaded || 0) : 0), 0), 0);
    el.innerHTML = !cap ? 'Scrivi la stiva: senza non posso dirti quando scaricare.'
      : !S.capLimit ? `Scarico automatico spento: il piano non ti manda a scaricare a metà giro.${tot ? ` Merce nei contratti: <b>${n0(tot)} SCU</b> su ${n0(cap)}.` : ''}`
      : `Quando a bordo arrivi a <b>${n0(f)} SCU</b>${f < cap ? ` (${S.fullPct}% di ${n0(cap)})` : ''}, o il prossimo ritiro non entra, ti mando a scaricare e poi torni a caricare.${tot ? ` Merce nei contratti: <b>${n0(tot)} SCU</b>${tot > f ? ` → almeno <b>${Math.ceil(tot / cap)}</b> viaggi a scaricare` : ' → entra tutta in un giro'}.` : ''}`;
  }
  $('fl-start').onchange = () => {
    const v = $('fl-start').value.trim();
    if (!v) { S.start = null; save(); render(); return; }
    const p = resolve(v);
    $('fl-start-msg').textContent = p ? '' : 'luogo non trovato: scegli dall\'elenco';
    if (p && p.id === S.start?.id) return; // niente ridisegno inutile (il blur rimanda change)
    if (p) { S.start = { id: p.id, name: p.name }; save(); render(); }
  };
  $('fl-here').onclick = () => {
    const pos = home?.()?.position; const pl = pos?.place;
    if (pl?.id && G()?.get(pl.id)) { S.start = { id: pl.id, name: pl.name }; save(); renderTop(); render(); }
    else $('fl-start-msg').textContent = 'Nessuna posizione salvata: scrivi dove sei.';
  };
  function bindShipSet(k) {
    $(k.pct).innerHTML = pctOpts();
    $(k.ship).onchange = () => {
      const v = $(k.ship).value.trim();
      if (v === (S.ship?.name ?? '')) return;
      const info = shipInfo(v);
      // nave dei file: stiva e drive di serie presi da li' (il drive resta cambiabile in TEMPI)
      S.ship = { ...S.ship, name: info?.name ?? v, ...(info?.scu ? { cap: info.scu } : {}) };
      if (info?.drive) S.timing = { ...timing(), drive: info.drive, driveSetByUser: false };
      save(); renderTop(); renderTiming(); render();
    };
    $(k.cap).onchange = () => { const v = +$(k.cap).value; S.ship = { ...S.ship, cap: v > 0 ? v : null }; save(); renderTop(); render(); };
    $(k.lim).onchange = () => { S.capLimit = $(k.lim).checked; save(); renderTop(); render(); };
    $(k.pct).onchange = () => { S.fullPct = +$(k.pct).value || 100; save(); renderTop(); render(); };
  }

  // ---------------------------------------------------------------- tempi
  const timing = () => ({ ...TIMING_DEFAULTS, drive: stockDriveFor(S.ship?.name) ?? 'just_s03_kama', ...(S.timing ?? {}) });
  function renderTiming() {
    const t = timing();
    $('fl-drive').innerHTML = Object.entries(DRIVES).map(([id, d]) => `<option value="${id}"${id === t.drive ? ' selected' : ''}>${esc(d[0])} (taglia ${d[1]}, ${Math.round(d[2] / 1e6)} Mm/s)</option>`).join('');
    $('fl-stop').value = t.stopMin; $('fl-surf').value = t.surfaceMin; $('fl-jump').value = t.jumpMin; $('fl-align').value = t.alignS;
    const cal = calib();
    $('fl-tsum').textContent = `drive ${DRIVES[t.drive]?.[0] ?? '?'} · sosta ${t.stopMin} min${cal.n >= 3 ? ` · tarato ×${cal.factor.toFixed(2)} su ${cal.n} salti veri` : ''}`;
  }
  /** Taratura dei tempi quantum dai salti registrati dal ponte (DIARIO VOLI); 1 se non ci sono dati. */
  const calib = () => (live && S.timing?.useCalib !== false ? calibrate(live.salti(), S.ship?.name, driveProfile(timing().drive)) : { factor: 1, n: 0 });
  const setT = (k, v) => { S.timing = { ...timing(), [k]: v }; save(); renderTiming(); render(); };
  $('fl-drive').onchange = () => { S.timing = { ...timing(), drive: $('fl-drive').value, driveSetByUser: true }; save(); renderTiming(); render(); };
  for (const [id, k] of [['fl-stop', 'stopMin'], ['fl-surf', 'surfaceMin'], ['fl-jump', 'jumpMin'], ['fl-align', 'alignS']]) $(id).onchange = () => { const v = +$(id).value; setT(k, v >= 0 ? v : TIMING_DEFAULTS[k]); };
  $('fl-now').onclick = () => render();
  $('fl-ships').innerHTML = SHIPS.map(([n, scu]) => `<option value="${esc(n)}">${scu ? `${scu} SCU` : 'senza stiva'}</option>`).join('');

  // ---------------------------------------------------------------- contratti
  function renderContracts() {
    const box = $('fl-contracts');
    if (!S.contracts.length) {
      box.innerHTML = `<div class="fl-empty"><p>Nessun contratto.</p><p class="hint">Premi <b>＋ CONTRATTO</b> e copia dal mobiGlas: merce, SCU, dove consegnare e i luoghi di ritiro.</p>
        <button id="fl-example" class="small">Prova con i 5 contratti Red Wind del 20/12 (Pyro → Ruin Station)</button></div>`;
      $('fl-example').onclick = loadExample;
      return;
    }
    const pay = S.contracts.filter((c) => !c.done).reduce((n, c) => n + (+c.reward || 0), 0);
    box.innerHTML = S.contracts.map((c) => {
      const loaded = c.pickups.filter((p) => p.loaded != null).length; const deliv = c.pickups.filter((p) => p.delivered).length;
      const state = c.done ? '<span class="ok">✓ CONSEGNATO</span>' : loaded ? `caricati ${loaded}/${c.pickups.length}` : `${c.pickups.length} ritiri`;
      const cash = c.done && c.reward && !c.cashed ? `<button class="small primary" data-cash="${esc(c.id)}" title="Aggiunge la paga al PORTAFOGLIO">💰 INCASSA ${n0(c.reward)} aUEC</button>` : c.cashed ? '<span class="ok">💰 incassato</span>' : '';
      return `<div class="fl-card${c.done ? ' done' : ''}">
        <div class="fl-card-h"><b>${esc(c.commodity)} ${n0(c.totalScu)} SCU</b> → ${esc(c.dest.name)}
          <span class="fl-card-btn"><button class="small" data-edit="${esc(c.id)}" title="Modifica">✎</button><button class="small danger" data-del="${esc(c.id)}" title="Elimina">✕</button></span></div>
        <div class="fl-card-s">${state}${deliv && !c.done ? ` · consegnati ${deliv}` : ''}${c.maxBox ? ` · casse fino a ${c.maxBox}` : ''}${c.reward ? ` · ${n0(c.reward)} aUEC` : ''}${c.source === 'foto' ? ' · 📷' : ''} ${cash}</div>
        <div class="fl-card-p">${c.pickups.map((p) => `<span class="${p.delivered ? 'ok' : p.loaded != null ? 'fl-in' : ''}">${esc(p.name)}${p.scu ? ` (${n0(p.scu)})` : ''}</span>`).join(' · ')}</div>
      </div>`;
    }).join('') + (pay ? `<p class="fl-pay">Paga in corso: <b>${n0(pay)} aUEC</b></p>` : '')
      + '<p><button class="small danger" id="fl-clear">Svuota tutti i contratti</button></p>';
    box.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => openForm(S.contracts.find((c) => c.id === b.dataset.edit)); });
    box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => {
      const c = S.contracts.find((x) => x.id === b.dataset.del);
      if (!confirm(`Eliminare il contratto ${c.commodity} ${c.totalScu} SCU?`)) return;
      S.contracts = S.contracts.filter((x) => x.id !== c.id); save(); render();
    }; });
    box.querySelectorAll('[data-cash]').forEach((b) => { b.onclick = () => {
      const c = S.contracts.find((x) => x.id === b.dataset.cash); if (!c?.reward || c.cashed) return;
      const w = loadWallet();
      // con il ponte acceso la paga arriva gia' dal saldo del gioco: segno solo incassato, niente doppio conto
      if (!(fromGame(w) && live?.get?.().fresco)) { addMoney(w, c.reward, `paga contratto ${c.label} → ${c.dest.name}`); saveWallet(w); }
      c.cashed = true; save(); render();
    }; });
    $('fl-clear').onclick = () => { if (confirm('Eliminare TUTTI i contratti del piano di volo?')) { S.contracts = []; S.history = []; save(); render(); } };
  }

  function loadExample() {
    if (!geoReady) return;
    const add = [];
    for (const c of RED_WIND_2026_12_20) {
      const d = resolve(c.dest, 'pyro');
      const pk = c.pickups.map((n) => resolve(n, 'pyro'));
      if (!d || pk.some((x) => !x)) { alert(`Esempio: luogo non trovato nei dati (${c.label}).`); return; }
      add.push({ id: newId(), label: c.label, commodity: c.commodity, totalScu: c.totalScu, reward: c.reward, dest: { id: d.id, name: d.name }, pickups: pk.map((p) => ({ id: p.id, name: p.name, scu: null })) });
    }
    S.contracts = add; save(); render();
  }

  // ---------------------------------------------------------------- modulo contratto
  const pickRow = (p = {}) => `<div class="fl-pick"><input class="fl-pk-name" list="fl-places" placeholder="es. Checkmate" value="${esc(p.name ?? '')}">
    <input class="fl-pk-scu" type="number" min="0" step="1" placeholder="SCU ?" value="${p.scu ?? ''}" title="Facoltativo: il gioco di solito mostra solo il totale">
    <button type="button" class="small" data-rm title="Togli">✕</button></div>`;
  function bindPickRows() { $('fl-picks').querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => b.parentElement.remove(); }); }
  function openForm(c = null) {
    editing = c?.id ?? null;
    $('fl-form').hidden = false; $('fl-add').hidden = true;
    $('fl-f-title').textContent = c ? 'MODIFICA CONTRATTO' : 'NUOVO CONTRATTO';
    $('fl-f-com').value = c?.commodity ?? ''; $('fl-f-scu').value = c?.totalScu ?? ''; $('fl-f-pay').value = c?.reward ?? '';
    $('fl-f-box').value = c?.maxBox ? String(c.maxBox) : '';
    $('fl-f-dest').value = c?.dest?.name ?? '';
    $('fl-picks').innerHTML = (c?.pickups?.length ? c.pickups : [{}, {}]).map(pickRow).join(''); bindPickRows();
    $('fl-f-msg').textContent = '';
    $('fl-f-com').focus();
  }
  function closeForm() { $('fl-form').hidden = true; $('fl-add').hidden = false; editing = null; }
  $('fl-add').onclick = () => openForm();
  $('fl-f-cancel').onclick = closeForm;
  $('fl-f-addpick').onclick = () => { $('fl-picks').insertAdjacentHTML('beforeend', pickRow()); bindPickRows(); $('fl-picks').lastElementChild.querySelector('input').focus(); };
  $('fl-form').onsubmit = (e) => {
    e.preventDefault();
    const err = (t) => { $('fl-f-msg').textContent = t; };
    const commodity = $('fl-f-com').value.trim(); const total = +$('fl-f-scu').value;
    if (!commodity) return err('Scrivi la merce (es. Carbon).');
    if (!(total > 0)) return err('Scrivi gli SCU totali del contratto.');
    const d = resolve($('fl-f-dest').value);
    if (!d) return err('Luogo di consegna non trovato: sceglilo dall\'elenco.');
    const rows = [...$('fl-picks').querySelectorAll('.fl-pick')].map((r) => ({ name: r.querySelector('.fl-pk-name').value.trim(), scu: r.querySelector('.fl-pk-scu').value })).filter((r) => r.name);
    if (!rows.length) return err('Aggiungi almeno un luogo di ritiro.');
    const pickups = [];
    for (const r of rows) {
      const p = resolve(r.name, d.system);
      if (!p) return err(`Ritiro "${r.name}" non trovato: sceglilo dall'elenco.`);
      const scu = r.scu === '' ? null : +r.scu;
      pickups.push({ id: p.id, name: p.name, scu: scu > 0 ? scu : null });
    }
    const known = pickups.reduce((n, p) => n + (p.scu ?? 0), 0);
    if (known > total) return err(`Gli SCU dei ritiri (${known}) superano il totale (${total}).`);
    const old = S.contracts.find((c) => c.id === editing);
    const c = { id: editing ?? newId(), label: `${commodity} ${total}`, commodity, totalScu: total, reward: +$('fl-f-pay').value || null, maxBox: +$('fl-f-box').value || null, dest: { id: d.id, name: d.name }, pickups };
    if (old) { // conserva lo stato dei ritiri rimasti uguali
      for (const p of c.pickups) { const o = old.pickups.find((x) => x.id === p.id); if (o) { p.loaded = o.loaded; p.delivered = o.delivered; } }
      S.contracts = S.contracts.map((x) => (x.id === editing ? c : x));
    } else S.contracts.push(c);
    save(); closeForm(); render();
  };

  // ---------------------------------------------------------------- piano
  function renderPlan() {
    const out = $('fl-steps'); const sum = $('fl-sum');
    const active = S.contracts.filter((c) => !c.done);
    if (!geoReady) return;
    if (!active.length) {
      sum.innerHTML = '';
      out.innerHTML = S.contracts.length ? '<p class="fl-big ok">✓ Tutto consegnato. Bel lavoro.</p>' : '<p class="hint">Aggiungi i contratti a sinistra: qui compare l\'elenco delle tappe.</p>';
      $('fl-undo').hidden = !S.history.length; return;
    }
    const t = timing();
    const tm = makeTimeModel({ geo: G(), drive: driveProfile(t.drive), alignS: t.alignS, stopMin: t.stopMin, surfaceMin: t.surfaceMin, jumpMin: t.jumpMin, qtFactor: calib().factor });
    const t0 = Date.now();
    const shipCap = S.ship?.cap > 0 ? S.ship.cap : null;
    // stiva vincolante solo se lo chiedi: di serie le soste non dipendono dalla nave (si carica anche oltre)
    const full = fullNow();
    // griglie della nave: solo se la stiva scritta e' quella vera (se carichi oltre, contano solo gli SCU)
    const hg = holdFor(S.ship?.name); const grid = S.capLimit && hg && shipCap === holdStats(hg).total ? hg : null;
    plan = planFlight({ start: S.start?.id ?? null, cap: S.capLimit && shipCap ? shipCap : Infinity, full: full ?? Infinity, grid, contracts: active, places: G().places, tm, t0 });
    renderShipNote();
    $('fl-calc').textContent = `calcolato alle ${fmtClock(t0)}`;
    $('fl-undo').hidden = !S.history.length;
    if (plan.error) { sum.innerHTML = ''; out.innerHTML = `<p class="err">${esc(plan.error)}</p>`; return; }
    const warns = danger.check(plan.steps, S.start?.id ?? null);
    const warnAt = warns.map((w, i) => (w.length ? i + 1 : 0)).filter(Boolean);
    const dests = [...new Set(plan.steps.filter((s) => s.unload.length).map((s) => placeName(s.place)))];
    const cap = shipCap ?? Infinity;
    const pct = shipCap ? Math.round((plan.maxHold / shipCap) * 100) : null;
    sum.innerHTML = `<div class="fl-sumrow">
        ${plan.byTime ? `<span>durata <b>${fmtDur(plan.seconds)}</b></span><span>fine verso le <b>${fmtClock(plan.end)}</b></span>` : ''}
        <span><b>${plan.steps.length}</b> tappe</span><span><b>${fmtDist(plan.meters)}</b> in quantum</span>
        ${plan.jumps ? `<span><b>${plan.jumps}</b> salti</span>` : ''}
        <span><b>${plan.deliveries}</b> ${plan.deliveries === 1 ? 'consegna' : 'consegne'} a ${esc(dests.join(', '))}</span>
        <span><b>${n0(plan.totalScu)}</b> SCU da muovere</span><span>carico max <b>${n0(plan.maxHold)}${shipCap ? `/${n0(shipCap)}` : ''}</b>${pct != null ? ` (${pct}%)` : ''}</span></div>
      ${S.capLimit && shipCap && plan.unloadStops ? `<p class="fl-note">🟥 Scarico automatico: la merce (${n0(plan.totalScu)} SCU) non sta tutta in un giro con soglia ${n0(full)} SCU${full < shipCap ? ` (${S.fullPct}% di ${n0(shipCap)})` : ''}. Il piano ti manda a scaricare <b>${plan.unloadStops} ${plan.unloadStops === 1 ? 'volta' : 'volte'}</b> a metà giro: la tappa è segnata VAI A SCARICARE.</p>` : ''}
      ${!S.capLimit && shipCap && plan.maxHold > shipCap ? `<p class="fl-warn">⚠ A bordo arrivi a ${n0(plan.maxHold)} SCU su una stiva da ${n0(shipCap)}: oltre il limite. Se non ci sta tutto, spunta "scarico automatico" e il piano ti manda a scaricare a metà giro.</p>` : ''}
      ${warnAt.length ? `<p class="fl-dz-sum">⚠ Il piano passa da <b>${warnAt.length === 1 ? 'una zona pericolosa' : `${warnAt.length} tappe con zone pericolose`}</b> segnate da te: tappa ${warnAt.join(', ')}. Valuta un'altra strada o un punto intermedio.</p>` : ''}
      ${boxNote(plan, active)}
      ${plan.estimated ? '<p class="fl-note">Il gioco mostra solo il totale del contratto: gli SCU di ogni ritiro sono <b>stimati</b> (parti uguali, segno ≈). Quando carichi scrivi quelli veri e premi FATTO: il resto si ricalcola.</p>' : ''}
      ${S.start ? '' : '<p class="fl-note">Scrivi <b>Parto da</b> in alto: senza partenza la prima tappa è solo l\'inizio del giro.</p>'}`;

    out.innerHTML = plan.steps.map((s, i) => {
      const first = i === 0;
      const loads = [...s.load].sort((a, b) => (b.box ?? 0) - (a.box ?? 0)).map((x) => `<li><span class="fl-up">⬆ CARICA</span> <b>${esc(x.commodity)}</b>
          ${first ? `<input class="fl-real" type="number" min="0" step="1" value="${x.scu}" data-k="${esc(`${x.contract}|${x.pickupIdx}`)}" title="SCU caricati davvero"> SCU` : `<b>${x.estimated ? '≈' : ''}${n0(x.scu)}</b> SCU`}
          <small>(${esc(label(x.contract))}${x.box ? ` · casse ${x.estimated ? '≈' : ''}${boxText(boxesOf(x.scu, x.box))}` : ''}${x.partial ? ', solo una parte: si torna dopo' : ''})</small></li>`).join('');
      const bigFirst = s.load.length > 1 && s.load.some((x) => x.box >= 24) && s.load.some((x) => x.box && x.box < 24) ? '<li class="dim">prima le casse grandi, poi le piccole sopra e nei buchi</li>' : '';
      // scarico: una riga sola con il totale e la somma per merce (i contratti si chiudono da soli nel terminale)
      const byCom = new Map(); let est = false;
      for (const x of s.unload) { byCom.set(x.commodity, (byCom.get(x.commodity) ?? 0) + x.scu); est ||= x.estimated; }
      const totU = s.unload.reduce((n, x) => n + x.scu, 0);
      const unl = s.unload.length ? `<li><span class="fl-down">⬇ SCARICA TUTTO</span> <b>${est ? '≈' : ''}${n0(totU)} SCU</b> <small>(${[...byCom].map(([c, v]) => `${esc(c)} ${est ? '≈' : ''}${n0(v)}`).join(' · ')} · ${new Set(s.unload.map((x) => x.contract)).size} contratti)</small></li>` : '';
      const tmm = plan.byTime && s.arrive ? `<span class="fl-eta">arrivo <b>${fmtClock(s.arrive)}</b>${s.leg?.s ? ` · viaggio ${fmtDur(s.leg.s)}` : ''}${sunTxt(s)}</span>` : '';
      const leg = s.leg && s.leg.m > 0 ? `QT ${fmtDist(s.leg.m)}${s.leg.jumps ? ` · ${s.leg.jumps} salto via ${esc(s.leg.via.filter((_, k) => k % 2 === 0).map((g) => g.name).join(', '))}` : ''}` : (S.start ? 'sei qui' : 'inizio');
      const fill = shipCap ? Math.min(100, Math.round((s.holdAfter / shipCap) * 100)) : 0;
      const over = shipCap && s.holdAfter > shipCap;
      const why = s.reason ? `<div class="fl-full">🟥 VAI A SCARICARE: a bordo ${n0(s.holdBefore ?? 0)}${shipCap ? `/${n0(shipCap)}` : ''} SCU, ${s.reason === 'full' ? `${(s.holdBefore ?? 0) >= (shipCap ?? Infinity) ? 'stiva piena' : `oltre la soglia di ${n0(plan.full)}`}` : 'il prossimo ritiro non entra'}. Poi si torna a caricare.</div>` : '';
      const dz = warns[i].length ? `<div class="fl-dz">${warns[i].map((h) => `<div>⚠ <b>ZONA PERICOLOSA</b> · ${esc(zoneTitle(h.zone))} <small>(${esc(h.why)})</small><br><small>${esc(zoneLine(h.zone))}${h.zone.note ? ` · ${esc(h.zone.note)}` : ''}</small></div>`).join('')}</div>` : '';
      return `<div class="fl-step${first ? ' now' : ''}${s.reason ? ' unl' : ''}${dz ? ' dz' : ''}${first && liveStep === 'arrivato' ? ' arrived' : ''}">
        <div class="fl-num">${i + 1}</div>
        <div class="fl-body">${why}${dz}
          <div class="fl-dest"><b>${esc(placeName(s.place))}</b> <span class="fl-where">${esc(where(s.place))}</span><span class="fl-leg">${leg}</span></div>
          ${tmm}
          <ul class="fl-ops">${unl}${loads}${bigFirst}</ul>
          <div class="fl-hold${over ? ' over' : ''}"><div class="fl-bar"><i style="width:${fill}%"></i></div><span>a bordo dopo: ${n0(s.holdAfter)}${shipCap ? `/${n0(shipCap)}` : ''} SCU${over ? ' ⚠ oltre la stiva' : ''}</span></div>
          ${first && liveStep === 'arrivato' ? '<p class="fl-arr">📡 Sei arrivato qui. Carica e scarica, poi premi FATTO (se riparti in quantum la segno fatta io).</p>' : ''}
          ${first ? '<div class="fl-firstbtn"><button class="primary fl-done" id="fl-done">✓ FATTO, PROSSIMA TAPPA</button><button class="fl-stopped" id="fl-stopped" title="Segna questa tratta come pericolosa">⚠ MI HANNO FERMATO</button></div>' : ''}
        </div></div>`;
    }).join('');
    $('fl-stopped')?.addEventListener('click', () => danger.markLeg(S.start?.id ?? null, plan.steps[0].place));
    $('fl-done')?.addEventListener('click', () => {
      const step = { ...plan.steps[0], placeName: placeName(plan.steps[0].place) };
      const actual = new Map([...out.querySelectorAll('.fl-real')].map((el) => [el.dataset.k, el.value === '' ? 0 : +el.value]));
      markStepDone(S, step, actual); save(); renderTop(); render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  $('fl-undo').onclick = () => { S = popUndo(S); save(); renderTop(); render(); };

  /** Riga sulle casse: cosa sa il piano e il consiglio di sistemazione della nave. */
  function boxNote(p, active) {
    const noBox = active.filter((c) => !c.maxBox).length;
    const hg = holdFor(S.ship?.name);
    const parts = [];
    if (p.grid) {
      const st = holdStats(p.grid);
      parts.push(`📦 <b>${esc(p.grid.name)}</b>: entrano al massimo <b>${st.max32} casse da 32</b> (${n0(st.max32 * 32)} SCU su ${n0(st.total)}) e il piano conta le casse, non solo gli SCU. <span class="dim">${esc(p.grid.tip)}</span>`);
      if (p.bigLate) parts.push(`Per fare prima, ${p.bigLate === 1 ? '1 cassa grande va caricata' : `${p.bigLate} casse grandi vanno caricate`} dopo merce più piccola: lascia spazio libero in fondo alle griglie lunghe.`);
    } else if (hg && S.capLimit && S.ship?.cap !== holdStats(hg).total) parts.push(`📦 Stiva scritta a mano (${n0(S.ship.cap)} SCU): le griglie della ${esc(hg.name)} non si usano, contano solo gli SCU.`);
    else if (!hg && active.some((c) => c.maxBox)) parts.push('📦 Griglie di questa nave non ancora nei dati: per le casse conto solo gli SCU.');
    if (noBox && active.length) parts.push(`${noBox === active.length ? 'Nessun contratto ha' : `${noBox} contratti su ${active.length} non hanno`} la <b>cassa più grande</b>: scrivila (✎) se vuoi che il piano conti le casse da 32.`);
    return parts.length ? `<p class="fl-note">${parts.join(' ')}</p>` : '';
  }
  function sunTxt(s) {
    const g = G(); const p = g?.get(s.place); if (!p || !plan?.tm) return '';
    const sun = plan.tm.sunAt(p, s.arrive); if (!sun) return plan.tm.isSurface(p) && !plan.tm.rotKnown(p) ? ' · a terra (rotazione non nota)' : '';
    const h = Math.floor(sun.hour), m = Math.round((sun.hour - h) * 60) % 60;
    return ` · a terra, ora locale ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${sun.day ? '☀ giorno' : '☾ notte'}`;
  }
  function render() { renderContracts(); renderPlan(); renderShipNote(); }


  // ---------------------------------------------------------------- 📡 LIVE (ponte telemetria)
  // Partenza presa da dove sei, tappa segnata "arrivato" quando ci sei, chiusa da sola quando riparti.
  let liveStep = null; const memo = {}; let lastHereId = null; let autoNote = '';
  let stripAt = 0;
  function onLive(p) {
    const strip = $('fl-live'); if (!strip) return;
    const v = p?.vista;
    if (!live?.on() || !v) { strip.hidden = !live?.on(); if (live?.on()) strip.innerHTML = `<span class="lv-badge wait">📡</span> ${esc(p?.messaggio ?? 'Ponte telemetria in attesa')}`; return; }
    strip.hidden = false;
    const qt = v.nave?.qt; const qs = qt?.stato ?? null;
    const here = geoReady ? matchPlace(G(), v.io?.luogo) : null;
    if (here?.exact && qs !== 'in_viaggio' && S.liveStart !== false && here.place.id !== lastHereId) {
      lastHereId = here.place.id;
      if (here.place.id !== S.start?.id && KINDS.has(here.place.kind)) { S.start = { id: here.place.id, name: here.place.name }; save(); renderTop(); render(); }
    }
    if (!here) lastHereId = null;
    // nave: quella su cui sei seduto ai comandi, se e' nei file (stiva e drive di serie)
    const nv = v.nave?.nome; const info = nv && v.io?.ruolo === 'pilota' && S.liveShip !== false ? shipInfo(nv) : null;
    if (info && info.name !== S.ship?.name) {
      S.ship = { ...S.ship, name: info.name, ...(info.scu ? { cap: info.scu } : {}) };
      if (info.drive && !S.timing?.driveSetByUser) S.timing = { ...timing(), drive: info.drive, driveSetByUser: false };
      save(); renderTop(); renderTiming(); render();
    }
    const step0 = plan?.steps?.[0];
    const st = stepTracker(memo, { stepPlace: step0?.place ?? null, herePlace: here?.place?.id ?? null, qtState: qs });
    if (st === 'partito' && S.liveAdvance !== false && step0) {
      markStepDone(S, { ...step0, placeName: placeName(step0.place) }); save();
      autoNote = `Tappa ${placeName(step0.place)} segnata FATTA da sola (sei ripartito). Se è sbagliato premi ↶ ANNULLA ULTIMO FATTO.`;
      liveStep = null; renderTop(); render();
    } else if ((st === 'arrivato') !== (liveStep === 'arrivato')) { liveStep = st; render(); }
    if (Date.now() - stripAt < 1000 && !st) return; // la striscia si ridisegna al massimo una volta al secondo
    stripAt = Date.now();
    const where = (v.io?.luogo ?? []).map((x) => x.nome).join(' › ');
    const vol = v.nave?.volo;
    const au = autonomy({ fuel: vol?.quantum ?? null, rate: fuelRate(live.salti(), S.ship?.name), meters: plan?.meters });
    strip.innerHTML = `<span class="lv-badge ${p.fresco ? 'ok' : 'wait'}">📡 LIVE</span>
      <span>sei a <b>${esc(where || '—')}</b>${here && !here.exact ? ' <small class="dim">(vicino a ' + esc(here.place.name) + ')</small>' : ''}</span>
      ${qs === 'in_viaggio' || qs === 'allineamento' ? `<span>⚡ ${qt.destinazione ? `→ <b>${esc(qt.destinazione.nome)}</b> ` : ''}${qt.eta_s != null ? `ETA <b>${fmtEta(qt.eta_s)}</b>` : ''}</span>` : ''}
      ${au.known && plan?.meters ? `<span class="${au.ok ? 'ok' : au.tight ? 'warn' : 'err'}">⛽ ${au.ok ? 'carburante ok' : au.tight ? 'carburante al limite' : 'NON ci arrivi: rifornisci'} (${au.rangeGm.toFixed(0)}/${(plan.meters / 1e9).toFixed(0)} Gm)</span>` : ''}
      <label><input type="checkbox" id="fl-lv-start"${S.liveStart !== false ? ' checked' : ''}> partenza automatica</label>
      <label><input type="checkbox" id="fl-lv-adv"${S.liveAdvance !== false ? ' checked' : ''}> tappe automatiche</label>
      ${autoNote ? `<span class="fl-lv-note">${esc(autoNote)}</span>` : ''}`;
    $('fl-lv-start').onchange = (e) => { S.liveStart = e.target.checked; save(); };
    $('fl-lv-adv').onchange = (e) => { S.liveAdvance = e.target.checked; save(); };
  }
  if (live) live.subscribe(onLive);

  // ---------------------------------------------------------------- IMPORTA DA FOTO
  const importer = initImport({
    $, esc, newId,
    places: () => (G()?.places ?? []).filter((p) => p.pos && KINDS.has(p.kind)),
    resolve: (name, sys) => resolve(name, sys),
    existing: () => S.contracts,
    add: (list) => { S.contracts.push(...list); save(); render(); },
    isActive: () => $('tab-flight')?.classList.contains('active'),
  });
  for (const k of SHIP_SETS) if ($(k.ship)) bindShipSet(k);

  renderTop(); renderTiming(); renderContracts(); waitGeo();
  return {
    show: () => { if (!geoReady) waitGeo(); else render(); }, openImport: () => importer.open(),
    planMeters: () => (plan && !plan.error ? plan.meters : null), shipName: () => S.ship?.name ?? null, timing,
    // prossima tappa del PIANO DI VOLO, per la plancia LIVE
    nextStep: () => {
      const st = plan && !plan.error ? plan.steps?.[0] : null; if (!st) return null;
      const sum = (a) => a.reduce((n, x) => n + x.scu, 0);
      const byCom = (a) => { const m = new Map(); for (const x of a) m.set(x.commodity, (m.get(x.commodity) ?? 0) + x.scu); return [...m].map(([what, scu]) => ({ what, scu })); };
      const st2 = plan.steps[1];
      return {
        name: placeName(st.place), where: where(st.place), steps: plan.steps.length,
        load: sum(st.load), unload: sum(st.unload), loads: byCom(st.load), unloads: byCom(st.unload),
        estimated: [...st.load, ...st.unload].some((x) => x.estimated),
        legM: st.leg?.m ?? null, arrive: plan.byTime ? st.arrive ?? null : null,
        arrived: liveStep === 'arrivato', after: st2 ? placeName(st2.place) : null,
      };
    },
    // ✓ FATTO dalla plancia: come il pulsante del PIANO DI VOLO, con gli SCU del piano (correggibili con ↶ ANNULLA)
    doneStep: () => {
      const st = plan && !plan.error ? plan.steps?.[0] : null; if (!st) return false;
      markStepDone(S, { ...st, placeName: placeName(st.place) }); save(); renderTop(); render();
      return true;
    },
  };
}
