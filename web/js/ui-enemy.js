// ☠ BASI NEMICHE: elenco delle basi dove ti sparano, con difficoltà, nemici, cosa c'è dentro e un tasto
// che apre la MAPPA (ESPLORA) proprio sulla base. Dati: data/enemy/bases.json (web/tools/fetch_enemy.mjs).
// Ogni riquadro dice da dove viene il dato: FILE DI GIOCO, COMMUNITY, STIMA NAVCOM o NON NEI FILE.
import { AXES, ROLES } from './enemy/build.js';

const SRC = {
  gioco: { label: 'FILE DI GIOCO', cls: 'src-g' },
  community: { label: 'COMMUNITY', cls: 'src-c' },
  stima: { label: 'STIMA NAVCOM', cls: 'src-s' },
  none: { label: 'NON NEI FILE', cls: 'src-n' },
};
const FILTERS = [
  { id: 'all', label: 'TUTTE LE BASI' }, { id: 'ostile', label: '✖ OSTILI' }, { id: 'occupata', label: '☠ NEMICI IN MISSIONE' }, { id: 'dipende', label: '⚠ DIPENDE DA TE' }, { id: 'zone', label: '⚔ ZONE CONTESE' },
];
const SYSF = [{ id: 'all', label: 'tutti i sistemi' }, { id: 'stanton', label: 'Stanton' }, { id: 'pyro', label: 'Pyro' }, { id: 'nyx', label: 'Nyx' }];
const SYS = { stanton: 'Stanton', pyro: 'Pyro', nyx: 'Nyx' };
const SKULLS = (n) => '☠'.repeat(n) + '·'.repeat(Math.max(0, 5 - n));
const SERVICE_IT = {
  'Landing Pad S': 'piazzola S', 'Landing Pad M': 'piazzola M', 'Landing Pad L': 'piazzola L', 'Hangar L': 'hangar L', 'Vehicle Services': 'servizi nave',
  Docking: 'attracco', Clinic: 'clinica', Refinery: 'raffineria', 'Commodity Trading - Loading Dock': 'merci (molo)', 'Commodity Trading - Freight Elevator': 'merci (montacarichi)',
  'Buy Weapons': 'armi', 'Buy Ship Items and Weapons': 'componenti nave', 'Buy Armor': 'armature', 'Buy Clothing': 'vestiti', 'Rent Vehicles': 'noleggio', 'Food Court': 'cibo', 'Buy Vehicles': 'veicoli',
};

export function initEnemy({ $, esc, openMap }) {
  const S = { data: null, err: null, filter: 'all', sys: 'all', sel: null, loading: null };
  const all = () => [...(S.data?.bases ?? []), ...(S.data?.zones ?? [])];
  const tag = (k) => { const s = SRC[k] ?? SRC.none; return `<span class="en-src ${s.cls}">${s.label}</span>`; };

  async function load() {
    if (S.data || S.loading) return S.loading;
    S.loading = fetch('data/enemy/bases.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => { S.data = d; d.zones ??= []; S.sel ??= d.bases[0]?.id ?? null; }).catch((e) => { S.err = e.message; }).finally(() => { S.loading = null; render(); });
    return S.loading;
  }

  const list = () => (S.filter === 'zone' ? S.data?.zones ?? [] : (S.data?.bases ?? []).filter((b) => S.filter === 'all' || b.status.id === S.filter))
    .filter((b) => S.sys === 'all' || b.system === S.sys);
  const where = (b) => [b.parent && b.parent !== SYS[b.system] ? b.parent : null, SYS[b.system] ?? b.system].filter(Boolean).join(' · ') || 'posizione non nei file';
  const mapBtn = (b, cls, text) => (b.onMap === false ? `<button class="${cls}" disabled title="Questa base non ha coordinate nei file di gioco">🗺 non sulla mappa</button>` : `<button class="${cls} en-map" data-id="${esc(b.id)}">${text}</button>`);
  const ZONE_NOTE = '<div class="en-zone-note"><b>Non sono basi nemiche.</b> Ruin Station, Checkmate e Orbituary sono stazioni dove commerci normalmente (a Ruin ci scarichi). Dentro hanno una <b>zona contesa</b>: un\'area chiusa da porte e tessere, dove si spara sempre e c\'è il bottino migliore. Fuori da lì valgono le regole della stazione. Per questo stanno qui a parte. <span class="en-src src-c">COMMUNITY</span></div>';
  const diffNum = (b) => (b.difficulty?.src === 'gioco' ? `${b.difficulty.top}<small>/7</small>` : '—');

  function card(b) {
    const s = b.solo;
    return `<div class="en-card st-${b.status.id}${b.id === S.sel ? ' on' : ''}" data-id="${esc(b.id)}">
      <div class="en-ch"><b class="en-name">${esc(b.name)}</b><span class="en-badge ${b.status.cls}">${esc(b.status.label)}</span></div>
      <div class="en-where">${esc(where(b))}</div>
      <div class="en-row">
        <div class="en-diff" title="Difficoltà ufficiale più alta fra le missioni che ti mandano qui (scala del gioco 1-7)"><span class="dim">DIFFICOLTÀ</span><b>${diffNum(b)}</b></div>
        <div class="en-solo ${s?.cls ?? 'unk'}"><span class="dim">DA SOLO</span><b>${esc(s?.label ?? 'NON NOTO')}</b><span class="en-sk">${s ? SKULLS(s.level) : ''}</span></div>
        <div class="en-npc"><span class="dim">NEMICI</span><b>${b.enemies.npcMax ? `fino a ${b.enemies.npcMax}` : '?'}</b></div>
      </div>
      <div class="en-act"><button class="primary en-open" data-id="${esc(b.id)}">▸ SCHEDA</button>${mapBtn(b, '', '🗺 MAPPA')}</div>
    </div>`;
  }

  function axesBox(b) {
    if (b.difficulty?.src !== 'gioco') {
      return `<section><h3>DIFFICOLTÀ ${tag(b.difficulty?.src === 'community' ? 'community' : 'none')}</h3><p>${esc(b.difficulty?.label ?? 'nessuna missione dei file di gioco ti manda ad attaccare questa base: niente livello ufficiale')}</p></section>`;
    }
    const rows = Object.entries(AXES).map(([k, a]) => {
      const v = b.difficulty.max[k], lo = b.difficulty.min[k];
      return `<div class="en-ax"><span>${esc(a.label)}</span><span class="en-bar">${[1, 2, 3, 4, 5, 6, 7].map((i) => `<i class="${i <= (v ?? 0) ? (i >= 6 ? 'r' : i >= 5 ? 'a' : 'g') : ''}"></i>`).join('')}</span><b>${v ?? '?'}</b><small>${esc(a.steps[v] ?? '')}${lo != null && lo !== v ? ` · la più facile: ${lo}` : ''}</small></div>`;
    }).join('');
    return `<section><h3>DIFFICOLTÀ ${tag('gioco')}</h3><p class="dim">Il gioco dà a ogni missione quattro voti da 1 a 7. Qui c'è il più alto ${b.missions.length === 1 ? 'dell\'unica missione che ti manda' : `fra le ${b.missions.length} missioni che ti mandano`} ad attaccare la base.</p>${rows}</section>`;
  }

  function enemiesBox(b) {
    const e = b.enemies;
    if (!e.npcMax && !e.ships.length) return `<section><h3>NEMICI ${tag('none')}</h3><p>Nessun numero nei file: ${b.status.id === 'contesa' ? 'PNG che ricompaiono e giocatori (vedi sotto, dalla community).' : 'nessuna missione di attacco ha i gruppi di nemici per questa base.'}</p></section>`;
    const roles = ROLES.filter((r) => e.roles[r.id]).map((r) => `<li><b>${e.roles[r.id]}</b> ${esc(r.label)}${r.hint ? ` <small class="dim">${esc(r.hint)}</small>` : ''}</li>`).join('');
    return `<section><h3>NEMICI ${tag('gioco')}</h3>
      <p class="en-big">da ${e.npcMin ?? '?'} a ${e.npcMax} a piedi <small class="dim">in una sola missione (alcune hanno più zone)</small></p>
      <ul class="en-roles">${roles}</ul>
      ${e.ships.length ? `<p>Navi che arrivano: ${e.ships.map(esc).join(', ')}</p>` : '<p class="dim">Nessuna nave nemica nelle missioni di questa base.</p>'}</section>`;
  }

  function insideBox(b) {
    const c = b.community;
    const parts = [];
    if (b.objectives.length) parts.push(`<div><h4>Bersagli nelle missioni ${tag('gioco')}</h4><ul>${b.objectives.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></div>`);
    if (c?.inside?.length) parts.push(`<div><h4>Porte e tessere ${tag('community')}</h4><ul>${c.inside.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></div>`);
    if (c?.loot?.length) parts.push(`<div><h4>Bottino ${tag('community')}</h4><ul>${c.loot.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></div>`);
    if (c?.dangers?.length) parts.push(`<div><h4>Pericoli ${tag('community')}</h4><ul>${c.dangers.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></div>`);
    const svc = b.services.length ? b.services.map((s) => SERVICE_IT[s] ?? s).join(', ') : 'nessuno: niente negozi, niente piazzole registrate';
    parts.push(`<div><h4>Servizi ${tag('gioco')}</h4><p>${esc(svc)}</p></div>`);
    parts.push(`<div><h4>Difese fisse ${tag('none')}</h4><p>${esc(b.defences.text)}</p></div>`);
    return `<section><h3>COSA C'È DENTRO</h3><div class="en-in">${parts.join('')}</div></section>`;
  }

  function adviceBox(b) {
    const s = b.solo; const tips = [];
    if (s) tips.push(`<p class="en-big ${s.cls}">${esc(s.label)} <span class="en-sk">${SKULLS(s.level)}</span></p><p>${esc(s.why)}</p>`);
    const bomb = b.missions.some((m) => /bombing/i.test(m.debug ?? ''));
    if (bomb) tips.push('<p>💣 Qui ci sono missioni di <b>bombardamento</b>: è il lavoro della tua <b>Aegis Eclipse</b>.</p>');
    if (b.status.id !== 'dipende') tips.push('<p>🚚 Non portare la <b>Drake Ironclad</b> vicino: è grossa e lenta, se la vedono la colpiscono. Atterra lontano o vieni con una nave piccola.</p>');
    else tips.push('<p>🚚 Con la Ironclad puoi commerciare qui se con loro sei a posto. Se la tua reputazione con questa gang è bassa, i PNG ti sparano: controlla in gioco prima di atterrare.</p>');
    if (b.community?.kit) tips.push(`<p>🎒 Da portare: ${esc(b.community.kit)} ${tag('community')}</p>`);
    if (b.community?.order) tips.push(`<p>🧭 ${esc(b.community.order)} ${tag('community')}</p>`);
    return `<section class="en-adv"><h3>PER TE ${tag(s?.src === 'community' ? 'community' : 'stima')}</h3>${tips.join('')}</section>`;
  }

  function missionsBox(b) {
    if (!b.missions.length) return '';
    const rows = b.missions.map((m) => {
      const top = Math.max(...Object.values(m.axes).map((v) => v ?? 0));
      return `<details class="en-mis"><summary><b>${esc(m.title)}</b> <span class="dim">· ${esc(m.giver ?? '?')}</span> <span class="en-lv l${top}">${top}/7</span>${m.npcMax ? ` <span class="dim">· ${m.npcMax} nemici</span>` : ''}${m.minutes ? ` <span class="dim">· ${m.minutes} min</span>` : ''}</summary>
        <p>${m.rank ? `Grado richiesto: <b>${esc(m.rank)}</b> con ${esc(m.giver ?? '')}. ` : ''}${m.type === 'Bounty Hunter' ? 'Taglia. ' : 'Mercenario. '}${m.shared ? 'Condivisibile con altri giocatori.' : ''}</p>
        ${m.rewards.length ? `<p>Ricompensa possibile (progetti di crafting): ${m.rewards.map(esc).join(', ')}${m.rewardsMore ? ` e altri ${m.rewardsMore}` : ''}</p>` : ''}
      </details>`;
    }).join('');
    return `<section><h3>MISSIONI CHE TI MANDANO QUI ${tag('gioco')}</h3>${rows}</section>`;
  }

  function detail(b) {
    if (!b) return '<p class="hint">Scegli una base.</p>';
    const f = b.faction;
    return `<div class="en-dh"><h2>☠ ${esc(b.name)}</h2><span class="en-badge ${b.status.cls}">${esc(b.status.label)}</span></div>
      <p class="en-where">${esc(where(b))}</p>
      ${b.members ? `<p>${b.members.length} basi gemelle, stesse missioni: scegli quale aprire sulla mappa.</p><div class="en-members">${b.members.map((m) => mapBtn(m, 'en-mem', `🗺 ${esc(m.name)}`)).join('')}</div>` : mapBtn(b, 'primary en-go', `🗺 APRI LA MAPPA SU ${esc(b.name.toUpperCase())}`)}
      ${adviceBox(b)}
      <section><h3>CHI C'È ${tag(f || b.jurisdiction ? 'gioco' : 'none')}</h3>
        <p class="en-big">${esc(f?.name ?? b.jurisdiction ?? 'non indicato')}${f?.type === 'Unlawful' ? ' <small class="dim">fuorilegge</small>' : ''}</p>
        <p>${esc(b.status.why)} ${tag(b.status.src ?? 'none')}</p>${f?.description ? `<p class="dim en-lore">${esc(f.description)}</p>` : ''}</section>
      ${axesBox(b)}${enemiesBox(b)}${insideBox(b)}${missionsBox(b)}
      ${b.description ? `<section><h3>DESCRIZIONE ${tag('gioco')}</h3><p class="en-lore">“${esc(b.description)}”</p></section>` : ''}
      ${b.community?.src ? `<p class="dim">Community: <a href="${esc(b.community.src.url)}" target="_blank" rel="noopener">${esc(b.community.src.label)}</a>, letta il ${esc(b.community.src.read)}, versione del gioco ${esc(b.community.src.version)}: da verificare in gioco.</p>` : ''}`;
  }

  function render() {
    const box = $('en-list'), det = $('en-detail'), meta = $('en-meta');
    if (!box) return;
    if (S.err && !S.data) { box.innerHTML = `<p class="err">Basi nemiche non caricate: ${esc(S.err)}. Arrivano con il prossimo aggiornamento del sito.</p>`; det.innerHTML = ''; return; }
    if (!S.data) { box.innerHTML = '<p class="hint">Carico le basi…</p>'; return; }
    const m = S.data.meta;
    meta.innerHTML = `${S.data.bases.length} basi nemiche e ${S.data.zones?.length ?? 0} zone contese · file di gioco ${esc(m.patch ?? 'versione ignota')}${m.fallback ? ' · <span class="err">dati non aggiornati</span>' : ''}`;
    $('en-filters').innerHTML = FILTERS.map((f) => `<button class="chip big${S.filter === f.id ? ' on' : ''}" data-f="${f.id}">${f.label}</button>`).join('')
      + '<span class="en-sep"></span>' + SYSF.map((f) => `<button class="chip${S.sys === f.id ? ' on' : ''}" data-s="${f.id}">${f.label}</button>`).join('');
    const L = list();
    box.innerHTML = (S.filter === 'zone' ? ZONE_NOTE : '') + (L.length ? L.map(card).join('') : '<p class="hint">Nessuna base con questo filtro.</p>');
    if (!L.some((b) => b.id === S.sel)) S.sel = L[0]?.id ?? null;
    det.innerHTML = detail(all().find((b) => b.id === S.sel));
  }

  function onClick(ev) {
    const t = ev.target.closest('button, .en-card');
    if (!t) return;
    if (t.dataset.f) { S.filter = t.dataset.f; render(); return; }
    if (t.dataset.s) { S.sys = t.dataset.s; render(); return; }
    const id = t.dataset.id; if (!id) return;
    if (t.classList.contains('en-map')) { ev.stopPropagation(); openMap(id); return; }
    S.sel = id; render();
    if (t.classList.contains('en-open') || document.body.classList.contains('fold')) $('en-detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('tab-enemy').addEventListener('click', onClick);

  return { show: () => { render(); load(); }, data: () => S.data };
}
