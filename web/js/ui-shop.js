// NEGOZIO: portafoglio (i tuoi aUEC) e cosa puoi comprare, con il posto dove costa meno.
// Prezzi: segnalazioni della community UEX nello snapshot notturno del sito (DESTINAZIONI), con la
// data di ogni segnalazione. Il saldo lo scrivi tu e si aggiorna quando
// incassi la paga di un contratto nel PIANO DI VOLO.
import { buildShop, shopView, groupCounts, SHOP_GROUPS } from './shop/catalog.js';
import { loadWallet, saveWallet, setBalance, addMoney, undoLast, fromGame } from './shop/wallet.js';
import { SHIPS } from './flight/drives.js';
import { shipRows, filterShips, dealerText } from './shop/shiplist.js';
import { DEALERS, SHIPLIST_DATE } from './shop/shiplist-data.js';

const n0 = (x) => Math.round(x).toLocaleString('it-IT');
const SYS = { '': 'tutti i sistemi', stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };
const UI_KEY = 'navcom.shop.ui';
const ageDays = (d) => (d ? Math.floor((Date.now() - Date.parse(d)) / 86400000) : null);
const fmtAge = (d) => { const a = ageDays(d); return a == null ? 'data ignota' : a === 0 ? 'oggi' : a === 1 ? 'ieri' : `${a} giorni fa`; };
const shipScu = (name) => { const k = String(name).toLowerCase(); const s = SHIPS.find(([n]) => n.toLowerCase() === k) ?? SHIPS.find(([n]) => k.endsWith(n.toLowerCase().split(' ').slice(1).join(' ')) && n.split(' ').length > 1); return s?.[1] ?? null; };

export function initShop({ $, esc, dest }) {
  let W = loadWallet();
  let shop = null; let loading = null; let err = null;
  const S = { group: '', q: '', system: '', mode: 'posso', sort: 'caro', open: null };
  try { Object.assign(S, JSON.parse(localStorage.getItem(UI_KEY) ?? '{}')); } catch { /* */ }
  const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ group: S.group, system: S.system, mode: S.mode, sort: S.sort })); } catch { /* */ } };

  // ---------------------------------------------------------------- portafoglio
  function renderWallet() {
    const b = W.balance;
    const last = W.log.slice(-5).reverse();
    $('sh-wallet').innerHTML = `
      <div class="sh-bal"><span class="dim">IL MIO SALDO</span><b>${b == null ? '— aUEC' : `${n0(b)} aUEC`}</b>${fromGame(W) ? '<span class="sh-src" title="Saldo letto dal gioco con il ponte telemetria (📡 LIVE)">📡 dal gioco</span>' : ''}${W.at ? `<small class="dim">aggiornato ${esc(new Date(W.at).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</small>` : ''}</div>
      <form class="sh-set" id="sh-set" autocomplete="off">
        <input id="sh-bal-in" type="number" min="0" step="1" placeholder="${b == null ? 'quanti aUEC hai? (mobiGlas → PORTAFOGLIO)' : 'nuovo saldo'}">
        <button type="submit" class="primary">SALVA SALDO</button>
      </form>
      <div class="sh-moves">
        <input id="sh-mv-in" type="number" step="1" placeholder="entrata o spesa (es. 50000 o -12000)"><input id="sh-mv-why" placeholder="motivo (facoltativo)">
        <button type="button" class="small" id="sh-mv-add">＋ REGISTRA</button>${W.log.length ? '<button type="button" class="small" id="sh-undo">↶ annulla ultimo</button>' : ''}
      </div>
      <p class="err" id="sh-w-msg"></p>
      ${last.length ? `<ul class="sh-log">${last.map((m) => `<li><span class="dim">${esc(new Date(m.at).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }))}</span> ${m.kind === 'saldo' ? `saldo <b>${n0(m.value)}</b>` : `<b class="${m.delta > 0 ? 'ok' : 'warn'}">${m.delta > 0 ? '+' : ''}${n0(m.delta)}</b>`} <span class="dim">${esc(m.why ?? '')}</span></li>`).join('')}</ul>` : ''}`;
    const msg = (t) => { $('sh-w-msg').textContent = t; };
    $('sh-set').onsubmit = (e) => {
      e.preventDefault(); const v = $('sh-bal-in').value;
      if (v === '') return msg('Scrivi il saldo che vedi nel mobiGlas.');
      try { setBalance(W, +v, 'scritto da te'); saveWallet(W); renderAll(); } catch (x) { msg(x.message); }
    };
    $('sh-mv-add').onclick = () => {
      const v = +$('sh-mv-in').value; if (!v) return msg('Scrivi un importo (negativo per una spesa).');
      addMoney(W, v, $('sh-mv-why').value.trim() || (v > 0 ? 'entrata' : 'spesa')); saveWallet(W); renderAll();
    };
    if ($('sh-undo')) $('sh-undo').onclick = () => { undoLast(W); saveWallet(W); renderAll(); };
  }

  // ---------------------------------------------------------------- dati del negozio
  async function ensureShop() {
    if (shop || err) return shop;
    loading ??= (async () => {
      try {
        await dest()?.ensure?.();
        const snap = dest()?.snapshot?.();
        if (!snap?.market) throw new Error('prezzi non ancora disponibili (si aggiornano ogni notte con il sito)');
        const geo = dest()?.index?.()?.geo ?? null;
        shop = buildShop({ market: snap.market, terminals: snap.dest?.uex?.terminals ?? {}, placeName: (id) => geo?.get?.(id)?.name ?? null });
      } catch (e) { err = e.message ?? String(e); }
    })();
    await loading; return shop;
  }

  function renderBar() {
    const opts = { balance: W.balance, q: S.q, system: S.system, mode: S.mode };
    const counts = shop ? groupCounts(shop, opts) : {};
    $('sh-groups').innerHTML = `<button class="chip${S.group ? '' : ' on'}" data-g="">Tutto</button>` + SHOP_GROUPS.map(([g, l]) => `<button class="chip${S.group === g ? ' on' : ''}" data-g="${g}">${esc(l)}${shop ? ` <small>${counts[g] ?? 0}</small>` : ''}</button>`).join('');
    $('sh-groups').querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { S.group = b.dataset.g; saveUi(); renderList(); renderBar(); }; });
    $('sh-mode').innerHTML = [['posso', '✓ Posso comprare'], ['quasi', '⏳ Mi manca poco'], ['tutto', 'Tutto']].map(([k, l]) => `<button class="chip${S.mode === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('');
    $('sh-mode').querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { S.mode = b.dataset.m; saveUi(); renderBar(); renderList(); }; });
    $('sh-sys').value = S.system; $('sh-sort').value = S.sort;
  }

  function renderList() {
    const out = $('sh-list');
    if (err) { out.innerHTML = `<p class="err">NEGOZIO non disponibile: ${esc(err)}</p>`; return; }
    if (!shop) { out.innerHTML = '<p class="hint">Carico i prezzi…</p>'; return; }
    const v = shopView(shop, { balance: W.balance, group: S.group, q: S.q, system: S.system, mode: S.mode, sort: S.sort });
    const head = [];
    if (W.balance == null) head.push('<p class="fl-note">Scrivi il tuo saldo qui sopra: così ti dico cosa puoi permetterti e quanto ti manca.</p>');
    if (!shop.hasShips && (!S.group || S.group === 'navi')) head.push('<p class="fl-note">Navi: i prezzi dei concessionari arrivano con il prossimo aggiornamento notturno del sito. Intanto trovi i veicoli che UEX elenca fra gli articoli.</p>');
    if (!v.rows.length) {
      out.innerHTML = head.join('') + `<p class="hint">${S.mode === 'posso' && W.balance != null ? `Con ${n0(W.balance)} aUEC non trovo niente in questa categoria${S.system ? ` in ${SYS[S.system]}` : ''}. Prova "Mi manca poco" o "Tutto".` : 'Nessun articolo con questi filtri.'}</p>`;
      return;
    }
    out.innerHTML = head.join('') + `<p class="dim sh-count">${v.total > v.rows.length ? `primi ${v.rows.length} di ${n0(v.total)}` : `${n0(v.total)} articoli`} · prezzi più bassi segnalati${S.system ? ` in ${SYS[S.system]}` : ''}</p>`
      + v.rows.map((x) => row(x)).join('');
    out.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => { S.open = S.open === b.dataset.open ? null : b.dataset.open; renderList(); }; });
    out.querySelectorAll('[data-buy]').forEach((b) => { b.onclick = () => {
      const x = v.rows.find((r) => r.key === b.dataset.buy); if (!x) return;
      const o = x.offers[+b.dataset.o || 0];
      const val = prompt(`Quanto hai pagato ${x.name}? (aUEC)`, String(o.price)); if (val === null) return;
      const n = Math.round(+val); if (!(n > 0)) return;
      addMoney(W, -n, `comprato ${x.name} · ${o.terminal}`); saveWallet(W); renderAll();
    }; });
  }

  function row(x) {
    const o = x.offers[0];
    const badge = x.canBuy == null ? '' : x.canBuy ? `<span class="sh-yes">✓ puoi comprarlo · ti restano ${n0(x.left)}</span>` : `<span class="sh-no">ti mancano ${n0(x.missing)} aUEC</span>`;
    const scu = x.group === 'navi' ? (x.scu ?? shipScu(x.name)) : null;
    const where = (q) => `<b>${esc(q.terminal)}</b>${q.place && !q.terminal.includes(q.place) ? ` · ${esc(q.place)}` : ''}${q.system ? ` · ${esc(SYS[q.system] ?? q.system)}` : ''}`;
    const open = S.open === x.key;
    return `<div class="sh-row${x.canBuy === false ? ' no' : ''}">
      <div class="sh-main"><div class="sh-name"><b>${esc(x.name)}</b> <span class="dim">${esc(x.cat ?? '')}${scu ? ` · ${n0(scu)} SCU di stiva` : ''}</span></div>
        <div class="sh-where">🛒 ${where(o)} <span class="dim">· segnalato ${fmtAge(o.date)}</span>
</div>
        ${badge}</div>
      <div class="sh-price"><b>${n0(x.best)}</b><small>aUEC</small>
        ${x.offers.length > 1 ? `<button type="button" class="small" data-open="${esc(x.key)}">${open ? '▲' : '▼'} ${x.offers.length} posti</button>` : ''}
        <button type="button" class="small" data-buy="${esc(x.key)}" title="Scala il prezzo dal saldo">COMPRATO</button></div>
      ${open ? `<ul class="sh-offers">${x.offers.slice(0, 30).map((q, i) => `<li><span class="sh-op">${n0(q.price)}</span> ${where(q)} <span class="dim">· ${fmtAge(q.date)}</span> <button type="button" class="small" data-buy="${esc(x.key)}" data-o="${i}">comprato qui</button></li>`).join('')}</ul>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- elenco navi e veicoli (27/12)
  const SR = shipRows();
  const SS = { q: '', kind: '', dealer: '', mode: 'tutto', all: false };
  try { Object.assign(SS, JSON.parse(localStorage.getItem('navcom.shop.ships') ?? '{}'), { q: '', all: false }); } catch { /* */ }
  const saveSs = () => { try { localStorage.setItem('navcom.shop.ships', JSON.stringify({ kind: SS.kind, dealer: SS.dealer, mode: SS.mode })); } catch { /* */ } };
  function renderShips() {
    const count = (k) => SR.filter((r) => r.dealer === k).length;
    $('sh-ships-meta').textContent = `· ${SR.length} modelli · prezzi controllati il ${SHIPLIST_DATE.split('-').reverse().join('/')}`;
    $('sh-dealers').innerHTML = `<table class="sh-dtab"><tr><th>Dove</th><th>Rivenditore e posizione</th><th></th></tr>${Object.entries(DEALERS).map(([k, d]) => `<tr class="${SS.dealer === k ? 'on' : ''}" data-d="${k}"><td><b>${esc(d.city)}</b></td><td>${esc(dealerText(d).split(' — ')[0])} <span class="dim">— ${esc(dealerText(d).split(' — ')[1])}</span></td><td class="dim">${count(k)} mezzi</td></tr>`).join('')}</table>`;
    $('sh-dealers').querySelectorAll('[data-d]').forEach((tr) => { tr.onclick = () => { SS.dealer = SS.dealer === tr.dataset.d ? '' : tr.dataset.d; saveSs(); renderShips(); }; });
    $('sh-skind').innerHTML = [['', 'Tutti i mezzi'], ['nave', '🚀 Navi'], ['terra', '🚙 Terrestri e hover']].map(([k, l]) => `<button class="chip${SS.kind === k ? ' on' : ''}" data-k="${k}">${l}</button>`).join('');
    $('sh-skind').querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { SS.kind = b.dataset.k; saveSs(); renderShips(); }; });
    $('sh-smode').innerHTML = W.balance == null ? '' : [['tutto', 'Tutto'], ['posso', '✓ Posso comprarla'], ['quasi', '⏳ Mi manca poco']].map(([k, l]) => `<button class="chip${SS.mode === k ? ' on' : ''}" data-m="${k}">${l}</button>`).join('');
    $('sh-smode').querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { SS.mode = b.dataset.m; saveSs(); renderShips(); }; });
    const rows = filterShips(SR, { q: SS.q, kind: SS.kind, dealer: SS.dealer, balance: W.balance, mode: SS.mode });
    const shown = SS.all ? rows : rows.slice(0, 40);
    $('sh-ships').innerHTML = (SS.dealer ? `<p class="dim">Solo ${esc(dealerText(DEALERS[SS.dealer]))} · <button class="small" id="sh-dall">tutti i rivenditori</button></p>` : '')
      + (rows.length ? `<div class="tablewrap"><table class="sh-stab"><tr><th>Modello</th><th class="num">aUEC</th><th>Cosa fa</th><th>Dove costa meno</th></tr>${shown.map((r) => `<tr class="${r.left != null && r.left < 0 ? 'no' : ''}">
        <td><b>${esc(r.name)}</b>${r.ground ? ' <span class="dim">🚙</span>' : ''}${r.left == null ? '' : r.left >= 0 ? `<br><small class="ok">✓ ti restano ${n0(r.left)}</small>` : `<br><small class="warn">mancano ${n0(-r.left)}</small>`}</td>
        <td class="num">${n0(r.price)}</td><td>${esc(r.role)}</td><td>${esc(r.d.name)} <span class="dim">· ${esc(r.d.city)}, ${esc(r.d.system)}</span></td></tr>`).join('')}</table></div>`
        + (rows.length > shown.length ? `<button class="small" id="sh-sall">mostra tutti (${rows.length})</button>` : '')
        : '<p class="hint">Nessun mezzo con questi filtri.</p>')
      + '<p class="hint">Prezzo minimo trovato fra i rivenditori, senza potenziamenti; in gioco può cambiare. Senza prezzo verificabile: Polaris, Liberator, Galaxy, Railen, Guardian Qi (Wikelo è un canale diverso).</p>';
    if ($('sh-sall')) $('sh-sall').onclick = () => { SS.all = true; renderShips(); };
    if ($('sh-dall')) $('sh-dall').onclick = () => { SS.dealer = ''; saveSs(); renderShips(); };
  }
  $('sh-sq').oninput = () => { SS.q = $('sh-sq').value; SS.all = false; renderShips(); };

  function renderAll() { W = loadWallet(); renderWallet(); renderBar(); renderList(); renderShips(); }

  $('sh-q').oninput = () => { S.q = $('sh-q').value; renderBar(); renderList(); };
  $('sh-sys').onchange = () => { S.system = $('sh-sys').value; saveUi(); renderBar(); renderList(); };
  $('sh-sort').onchange = () => { S.sort = $('sh-sort').value; saveUi(); renderList(); };
  window.addEventListener('navcom:wallet', () => { W = loadWallet(); if ($('tab-shop')?.classList.contains('active')) { renderWallet(); renderBar(); renderList(); renderShips(); } });
  // aggiornamenti da un'altra scheda del browser (es. incasso fatto sul telefono non arriva qui: solo stesso browser)
  window.addEventListener('storage', (e) => { if (e.key === 'navcom.wallet.v1') renderAll(); });

  renderWallet(); renderBar(); renderList(); renderShips();
  return {
    async show() { W = loadWallet(); renderWallet(); renderBar(); renderList(); renderShips(); await ensureShop(); renderBar(); renderList(); },
  };
}
