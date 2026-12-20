// MINING: dove trovo un minerale e cosa trovo in un luogo, per nave, ROC o a mano.
// Dati: data/atlas/mining.json (dai file di gioco, vedi mining/build.js). Probabilita' relative dei file,
// nessun prezzo (nessuna fonte collegata), nessuna posizione esatta delle rocce (il gioco le genera).
import { METHODS, findOre, oreList, typeLabel, staleNote } from './mining/build.js';

const SYS = { stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };
const pct = (x) => `${(x * 100).toLocaleString('it-IT', { maximumFractionDigits: x < 0.1 ? 1 : 0 })}%`;
const PREF = 'navcom.mining';

export function initMining({ $, esc, openJob }) {
  const S = { ore: null, method: '', system: '', place: null, mode: 'ore' };
  try { Object.assign(S, JSON.parse(localStorage.getItem(PREF) ?? '{}')); } catch { /* */ }
  const save = () => { try { localStorage.setItem(PREF, JSON.stringify(S)); } catch { /* */ } };
  let db = null; let ores = []; let loading = null;

  async function ensure() {
    if (db) return true;
    loading ??= fetch('data/atlas/mining.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((j) => { db = j; ores = oreList(db); });
    try { await loading; return true; } catch (e) {
      loading = null;
      $('mn-body').innerHTML = `<p class="err">Dati di mining non disponibili (${esc(e.message)}). Arrivano con il prossimo aggiornamento automatico del sito.</p>`;
      return false;
    }
  }

  const chips = (id, list, cur, key) => {
    $(id).innerHTML = list.map(([k, v]) => `<button class="chip${cur === k ? ' on' : ''}" data-${key}="${esc(k)}">${esc(v)}</button>`).join('');
    $(id).querySelectorAll(`[data-${key}]`).forEach((b) => { b.onclick = () => { S[key] = b.dataset[key]; save(); render(); }; });
  };

  function render() {
    chips('mn-mode', [['ore', 'Dove trovo un minerale'], ['place', 'Cosa trovo in un luogo']], S.mode, 'mode');
    chips('mn-method', [['', 'Tutti i metodi'], ...Object.entries(METHODS).map(([k, m]) => [k, m.short])], S.method, 'method');
    chips('mn-sys', [['', 'Tutti i sistemi'], ...Object.entries(SYS)], S.system, 'system');
    if (!db) return;
    const body = $('mn-body');
    if (S.mode === 'ore') {
      body.innerHTML = `<div class="mn-ores">${ores.map((o) => `<button class="chip big${S.ore === o.key ? ' on' : ''}" data-ore="${esc(o.key)}">${esc(o.name)}</button>`).join('')}</div><div id="mn-res"></div>`;
      body.querySelectorAll('[data-ore]').forEach((b) => { b.onclick = () => { S.ore = b.dataset.ore; save(); render(); }; });
      renderOre();
    } else renderPlaces(body);
    $('mn-meta').textContent = `Dati dei file di gioco ${db.meta?.patch ?? ''} · ${db.meta?.places ?? 0} luoghi. ${staleNote(db.meta?.patch)}`;
  }

  function renderOre() {
    const box = $('mn-res');
    if (!S.ore) { box.innerHTML = '<p class="hint">Tocca un minerale: vedi dove si trova, con quale mezzo e quanto è frequente.</p>'; return; }
    const name = ores.find((o) => o.key === S.ore)?.name ?? S.ore;
    const res = findOre(db, S.ore, { method: S.method || null, system: S.system || null });
    if (!res.length) { box.innerHTML = `<p class="hint">${esc(name)}: nessun luogo con questi filtri.</p>`; return; }
    box.innerHTML = `<h2>${esc(name)}: ${res.length} luoghi</h2>
      <table class="mn-tab"><thead><tr><th>Luogo</th><th>Mezzo</th><th title="Quante rocce del gruppo contengono il minerale (probabilità relativa dei file)">Rocce che lo hanno</th><th title="Percentuale massima del minerale nella roccia">% max</th><th>Tipo di roccia</th></tr></thead><tbody>
      ${res.map((r) => `<tr><td><b>${esc(r.place.name)}</b><br><small>${esc(SYS[r.place.system] ?? '')} · ${esc(typeLabel(r.place.type))}</small></td>
        <td>${esc(METHODS[r.method].short)}</td>
        <td><div class="mn-meter"><i style="width:${Math.min(100, r.share * 100)}%"></i></div>${pct(r.share)}</td>
        <td>${r.maxPct ? `${Math.round(r.maxPct)}%` : '—'}</td><td><small>${esc(r.rocks.join(', '))}</small></td></tr>`).join('')}
      </tbody></table>
      <p class="hint">"Rocce che lo hanno": su 100 rocce di quel tipo di mining in quel luogo, quante contengono ${esc(name)} (probabilità relativa dei file di gioco). Il gioco decide dove compaiono: qui non ci sono coordinate delle rocce.</p>`;
  }

  function renderPlaces(body) {
    const list = db.places.filter((p) => (!S.system || p.system === S.system) && p.groups.some((g) => !S.method || g.method === S.method));
    const cur = list.find((p) => p.id === S.place) ?? null;
    body.innerHTML = `<div class="mn-split"><div class="mn-list">${list.map((p) => `<button class="mn-pl${p.id === S.place ? ' on' : ''}" data-pl="${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc(SYS[p.system] ?? '')} · ${esc(typeLabel(p.type))} · ${p.groups.map((g) => METHODS[g.method].short).join(' / ')}</small></button>`).join('')}</div>
      <div class="mn-place">${cur ? placeHtml(cur) : '<p class="hint">Scegli un luogo a sinistra.</p>'}</div></div>`;
    body.querySelectorAll('[data-pl]').forEach((b) => { b.onclick = () => { S.place = b.dataset.pl; save(); render(); }; });
  }
  function placeHtml(p) {
    const name = (k) => db.elements[k]?.name ?? k;
    return `<h2>${esc(p.name)}</h2><p class="dim">${esc(SYS[p.system] ?? '')} · ${esc(typeLabel(p.type))}${p.spots.length > 1 ? ` · ${p.spots.length} punti: ${esc(p.spots.slice(0, 12).map((s) => s.name).join(', '))}${p.spots.length > 12 ? '…' : ''}` : ''}</p>
      ${p.groups.filter((g) => !S.method || g.method === S.method).map((g) => `<h3>${esc(METHODS[g.method].label)}</h3>
        <table class="mn-tab"><thead><tr><th>Roccia</th><th>Frequenza</th><th>Contiene</th></tr></thead><tbody>
        ${g.deposits.map((d) => `<tr><td><b>${esc(d.rock)}</b></td><td><div class="mn-meter"><i style="width:${d.rel * 100}%"></i></div>${pct(d.rel)}</td>
          <td><small>${d.elements.filter((e) => !/inert/i.test(e.key)).map((e) => `${esc(name(e.key))} ${e.min != null ? `${Math.round(e.min)}–${Math.round(e.max)}%` : ''}`).join(' · ')}</small></td></tr>`).join('')}
        </tbody></table>`).join('')}`;
  }

  $('mn-missions').onclick = () => openJob?.('mining');
  return { async show() { render(); if (await ensure()) render(); } };
}
