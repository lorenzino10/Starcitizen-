// MISSIONI: una pagina per ogni mestiere (categoria di missione), ricerca libera e raggruppamento
// per raggio (interstellare / stellare / planetaria / locale), sistema o compagnia.
// Fonte: catalogo missioni 2.0 (modelli dei file di gioco). Non sono le offerte vive del mobiGlas.
import { staleNote } from './mining/build.js';
import { JOBS, SCOPES, jobRows, searchRows, filterRows, groupByScope, countByJob } from './jobs/catalog.js';

const SYS = { stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };
const n0 = (x) => Math.round(x).toLocaleString('it-IT');
const PREF = 'navcom.jobs';

export function initJobs({ $, esc, missionDb, geo, openMining }) {
  const S = { job: null, q: '', system: '', legal: '', by: null, open: new Set() };
  try { Object.assign(S, JSON.parse(localStorage.getItem(PREF) ?? '{}'), { open: new Set() }); } catch { /* */ }
  const save = () => { try { localStorage.setItem(PREF, JSON.stringify({ job: S.job, system: S.system, legal: S.legal, by: S.by })); } catch { /* */ } };
  let cat = null; let rows = null; let meta = null; let loading = null;

  async function ensure() {
    if (rows) return true;
    loading ??= (async () => {
      const r = await missionDb();
      cat = r?.res?.cat ?? null; meta = r?.res?.index ?? null;
      if (!cat?.missions?.length) throw new Error(r?.res?.error ?? 'catalogo missioni non disponibile');
      const g = geo();
      const planetOf = g ? (i) => { const id = cat.places?.[i]; const pl = id ? g.planetOf(id) : null; return pl?.id ?? null; } : null;
      rows = jobRows(cat.missions, { planetOf });
    })();
    try { await loading; return true; } catch (e) { loading = null; $('jb-body').innerHTML = `<p class="err">${esc(e.message)}</p>`; return false; }
  }

  // ---------------------------------------------------------------- barra
  function renderBar() {
    $('jb-q').value = S.q;
    $('jb-sys').innerHTML = [['', 'Tutti i sistemi'], ...Object.entries(SYS)].map(([k, v]) => `<button class="chip${S.system === k ? ' on' : ''}" data-sys="${k}">${v}</button>`).join('');
    $('jb-sys').querySelectorAll('[data-sys]').forEach((b) => { b.onclick = () => { S.system = b.dataset.sys; save(); render(); }; });
    $('jb-legal').value = S.legal;
  }
  $('jb-q').oninput = () => { S.q = $('jb-q').value; renderBody(); };
  $('jb-legal').onchange = () => { S.legal = $('jb-legal').value; save(); renderBody(); };

  const filtered = (list) => filterRows(searchRows(list, S.q), { system: S.system || null, legal: S.legal === '' ? null : S.legal === 'legali' });

  // ---------------------------------------------------------------- corpo
  function renderBody() {
    const box = $('jb-body');
    if (!rows) { box.innerHTML = '<p class="hint">Carico il catalogo delle missioni…</p>'; return; }
    if (!S.job && !S.q.trim()) return renderTiles(box);
    const list = filtered(S.job ? rows.filter((r) => r.job === S.job) : rows);
    const job = JOBS.find((j) => j.id === S.job);
    const by = S.by ?? (['trasporto', 'consegne'].includes(S.job) ? 'raggio' : 'sistema');
    const head = `<div class="jb-head">
      ${S.job ? '<button class="small" id="jb-back">← tutti i mestieri</button>' : ''}
      <h2>${job ? `${job.icon} ${esc(job.label)}` : 'Risultati in tutti i mestieri'}</h2>
      <span class="jb-count">${n0(list.length)} missioni${list.reduce((n, r) => n + r.variants, 0) > list.length ? ` (${n0(list.reduce((n, r) => n + r.variants, 0))} varianti)` : ''}</span>
      <span class="jb-by">Raggruppa per ${['raggio', 'sistema', 'compagnia', ...(S.job ? [] : ['mestiere'])].map((k) => `<button class="chip${by === k ? ' on' : ''}" data-by="${k}">${k}</button>`).join('')}</span>
      ${S.job === 'mining' && openMining ? '<button class="small" id="jb-mining">⛏ Dove trovo i minerali</button>' : ''}
    </div>`;
    const groups = groupRows(list, S.job ? by : (S.by ?? 'mestiere'));
    box.innerHTML = head + (groups.length ? groups.map((g) => `<section class="jb-group"><h3>${esc(g.label)} <small>${n0(g.rows.length)}${g.hint ? ` · ${esc(g.hint)}` : ''}</small></h3>
        ${g.rows.slice(0, g.limit ?? 200).map(rowHtml).join('')}${g.rows.length > (g.limit ?? 200) ? `<p class="hint">…altre ${g.rows.length - (g.limit ?? 200)}: restringi la ricerca.</p>` : ''}</section>`).join('')
      : '<p class="hint">Nessuna missione con questi filtri.</p>')
      + `<p class="hint jb-foot">Modelli di missione dai file di gioco ${esc(meta?.patch ?? '')}: dicono cosa può comparire, non cosa c'è adesso nel mobiGlas. Paga "variabile" = decisa dal gioco al momento. ${esc(staleNote(meta?.patch))}</p>`;
    $('jb-back')?.addEventListener('click', () => { S.job = null; S.by = null; save(); render(); });
    $('jb-mining')?.addEventListener('click', () => openMining());
    box.querySelectorAll('[data-by]').forEach((b) => { b.onclick = () => { S.by = b.dataset.by; save(); renderBody(); }; });
    box.querySelectorAll('[data-row]').forEach((el) => { el.onclick = () => { const id = el.dataset.row; S.open.has(id) ? S.open.delete(id) : S.open.add(id); renderBody(); }; });
  }

  function groupRows(list, by) {
    if (by === 'raggio') return groupByScope(list);
    const key = by === 'sistema' ? (r) => (r.systems.length ? r.systems.map((s) => SYS[s] ?? s).join(' + ') : 'Sistema non indicato')
      : by === 'compagnia' ? (r) => r.company ?? 'Compagnia non indicata'
        : (r) => r.job;
    const m = new Map();
    for (const r of list) { const k = key(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    let out = [...m].map(([k, rs]) => ({ id: k, label: by === 'mestiere' ? `${JOBS.find((j) => j.id === k)?.icon ?? ''} ${JOBS.find((j) => j.id === k)?.label ?? k}` : k, rows: rs.sort((a, b) => (b.rewardMax ?? -1) - (a.rewardMax ?? -1) || a.title.localeCompare(b.title)), limit: by === 'mestiere' ? 30 : 200 }));
    out = by === 'mestiere' ? out.sort((a, b) => JOBS.findIndex((j) => j.id === a.id) - JOBS.findIndex((j) => j.id === b.id)) : out.sort((a, b) => b.rows.length - a.rows.length);
    return out;
  }

  const pay = (r) => {
    if (r.rewardMax == null) return '<span class="jb-pay dim">paga variabile</span>';
    const t = r.rewardMin != null && r.rewardMin !== r.rewardMax ? `${n0(r.rewardMin)} – ${n0(r.rewardMax)}` : n0(r.rewardMax);
    return `<span class="jb-pay">${t} aUEC</span>`;
  };
  function rowHtml(r) {
    const open = S.open.has(r.id);
    const tags = [
      ...r.systems.map((s) => `<span class="jb-tag">${esc(SYS[s] ?? s)}</span>`),
      r.scope !== 'nd' ? `<span class="jb-tag sc">${esc(SCOPES.find((s) => s.id === r.scope)?.label ?? r.scope)}</span>` : '',
      r.illegal ? '<span class="jb-tag warn">illegale</span>' : '',
      r.rank ? `<span class="jb-tag">grado ${esc(r.rank)}</span>` : '',
      r.cargo.length ? `<span class="jb-tag">${esc(r.cargo.slice(0, 3).join(', '))}${r.cargo.length > 3 ? '…' : ''}</span>` : '',
    ].join('');
    const m = r.missions[0];
    const detail = open ? `<div class="jb-detail">
        <div><b>Tipo</b> ${esc(r.type ?? '—')} · <b>Compagnia</b> ${esc(r.company ?? '—')}${r.faction && r.faction !== r.company ? ` (${esc(r.faction)})` : ''}</div>
        <div><b>Raggio</b> ${esc(SCOPES.find((s) => s.id === r.scope)?.label ?? '—')}${r.scopeHow === 'luoghi' ? ' (dedotto dai luoghi)' : ''} · <b>Varianti</b> ${r.variants}</div>
        ${r.maxBox ? `<div><b>Cassa più grande</b> ${r.maxBox} SCU</div>` : ''}
        ${r.timeLimit ? `<div><b>Tempo limite</b> ${Math.round(r.timeLimit)} min</div>` : ''}
        ${r.risk != null ? `<div><b>Rischio</b> ${r.risk}/5</div>` : ''}
        ${r.prereq ? `<div><b>Prima servono</b> ${r.prereq} missioni propedeutiche</div>` : ''}
        ${m.repReq?.min ? `<div><b>Reputazione</b> da ${esc(m.repReq.min)}${m.repReq.max ? ` a ${esc(m.repReq.max)}` : ''}</div>` : ''}
        ${m.cooldown ? `<div><b>Attesa fra una e l'altra</b> ${m.cooldown} min</div>` : ''}
        <div class="dim">Titolo ${esc(r.titleStatus ?? '')} · file: ${esc(m.debug ?? '')}</div>
      </div>` : '';
    return `<div class="jb-row${open ? ' open' : ''}" data-row="${esc(r.id)}">
      <div class="jb-r1"><b>${esc(r.title)}</b>${pay(r)}</div>
      <div class="jb-r2"><span class="dim">${esc(r.company ?? '')}</span> ${tags}${r.variants > 1 ? `<span class="dim"> · ${r.variants} varianti</span>` : ''}</div>
      ${detail}</div>`;
  }

  function renderTiles(box) {
    const visible = filtered(rows);
    const c = {}; for (const r of visible) c[r.job] = (c[r.job] ?? 0) + 1;
    box.innerHTML = `<div class="jb-tiles">${JOBS.filter((j) => c[j.id]).map((j) => `<button class="jb-tile" data-job="${j.id}"><span class="jb-ico">${j.icon}</span><b>${esc(j.label)}</b><small>${n0(c[j.id])} missioni</small></button>`).join('')}
      ${openMining ? '<button class="jb-tile mine" id="jb-mine2"><span class="jb-ico">🪨</span><b>Dove trovo i minerali</b><small>pagina MINING</small></button>' : ''}</div>
      <p class="hint">Scegli un mestiere, oppure scrivi in alto (es. "carbon pyro", "red wind", "bounty", "quantainium").</p>`;
    box.querySelectorAll('[data-job]').forEach((b) => { b.onclick = () => { S.job = b.dataset.job; S.by = null; S.open.clear(); save(); render(); }; });
    $('jb-mine2')?.addEventListener('click', () => openMining());
  }

  function render() { renderBar(); renderBody(); }
  render();
  return {
    async show() { render(); if (await ensure()) renderBody(); },
    openJob(id) { S.job = id; S.q = ''; save(); render(); },
    counts: () => (cat ? countByJob(cat.missions) : null),
  };
}
