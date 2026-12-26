// IMPORTA DA FOTO (dentro PIANO DI VOLO): fai una o piu' foto del contratto col telefono (o uno
// screenshot), NAVCOM legge merce, SCU, consegna, ritiri e paga, te li fa controllare e li aggiunge al
// piano. Piu' foto della stessa missione si uniscono. Niente entra nel piano senza il tuo ✓.
import { readImage } from './flight/reader.js';
import { buildProposals, proposalToContract, signature, mergeRaws } from './flight/parse.js';
import { loadKey, saveKey, AI_MODEL } from './flight/vision.js';

const n0 = (x) => Math.round(x).toLocaleString('it-IT');
const ENGINE_KEY = 'navcom.import.engine';
const SAME_KEY = 'navcom.import.same';

/**
 * @param o.places   () => luoghi con posizione [{id,name,system,kind}]
 * @param o.resolve  (nome, sistema) -> luogo (stesso abbinamento del modulo contratto)
 * @param o.existing () => contratti gia' nel piano
 * @param o.add      (contratti) => void
 * @param o.newId    () => id
 * @param o.isActive () => true se il PIANO DI VOLO e' la scheda aperta (per Ctrl+V)
 */
export function initImport({ $, esc, places, resolve, existing, add, newId, isActive }) {
  const box = $('fl-imp');
  let engine = 'locale'; let same = true;
  try { engine = localStorage.getItem(ENGINE_KEY) === 'ai' ? 'ai' : 'locale'; same = localStorage.getItem(SAME_KEY) !== '0'; } catch { /* */ }
  // una scheda = una missione: una o piu' foto, ognuna con le sue letture
  const jobs = []; // {id, photos:[{name, status, error, result}], proposals:[{p, added, dropped}]}

  box.innerHTML = `
    <div class="fl-imp-h"><h3>📷 IMPORTA DA FOTO</h3><button type="button" class="small" id="fl-imp-x" title="Chiudi">✕</button></div>
    <div class="fl-imp-ship">
      <div class="row wrap"><label class="fl-tl fl-shipl">CON CHE NAVE? <input id="fl-i-ship" list="fl-ships" placeholder="scegli o scrivi (es. Drake Ironclad)"></label>
        <label class="fl-tl fl-capl">STIVA <input id="fl-i-cap" type="number" min="1" step="1"> SCU</label>
        <span class="fl-tl fl-lim"><label><input type="checkbox" id="fl-i-limit"> scarico automatico</label> al <select id="fl-i-pct"></select></span></div>
      <p class="hint" id="fl-i-note"></p>
    </div>
    <label class="fl-drop" id="fl-drop" tabindex="0">
      <b>📷 Fai la foto del contratto o scegli le foto</b>
      <span>Avvicinati: inquadra <b>OBIETTIVI PRIMARI</b> e <b>Pagamento</b>, testo grande e dritto, senza riflessi. Se non entra tutto, fai più foto: si uniscono.</span>
      <span class="dim">sul PC puoi anche trascinare qui le foto o incollarle con Ctrl+V</span>
      <input type="file" id="fl-imp-file" accept="image/*" multiple hidden>
    </label>
    <label class="fl-same"><input type="checkbox" id="fl-same"> le foto scelte insieme sono della <b>stessa missione</b></label>
    <details class="fl-key" id="fl-key"><summary></summary>
      <label class="fl-same"><input type="checkbox" id="fl-ai"> usa la lettura AI invece di quella nel sito</label>
      <p class="hint">Facoltativa. Manda la foto a Claude (${esc(AI_MODEL)}) con una <b>tua</b> chiave API di <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>: legge meglio le foto difficili, costa 2-5 centesimi di dollaro a foto. La chiave resta solo in questo browser.</p>
      <div class="row wrap"><input id="fl-key-in" type="password" autocomplete="off" placeholder="sk-ant-..." style="flex:1 1 260px"><button type="button" class="small" id="fl-key-save">SALVA</button><button type="button" class="small danger" id="fl-key-del">TOGLI</button></div>
    </details>
    <div id="fl-imp-out"></div>`;

  const keyState = () => {
    const k = loadKey();
    if (!k && engine === 'ai') engine = 'locale';
    $('fl-key').querySelector('summary').textContent = engine === 'ai' ? `⚙ Lettura AI attiva (chiave …${k.slice(-4)})` : '⚙ Altre opzioni (lettura AI, facoltativa)';
    $('fl-ai').checked = engine === 'ai'; $('fl-ai').disabled = !k;
    $('fl-key-in').value = ''; $('fl-key-in').placeholder = k ? `chiave salvata …${k.slice(-4)}` : 'sk-ant-...';
  };
  const setEngine = (e) => { engine = e; try { localStorage.setItem(ENGINE_KEY, e); } catch { /* */ } keyState(); };
  keyState();
  $('fl-key-save').onclick = () => { const v = $('fl-key-in').value.trim(); if (v) { saveKey(v); setEngine('ai'); } };
  $('fl-key-del').onclick = () => { saveKey(''); setEngine('locale'); };
  $('fl-ai').onchange = () => setEngine($('fl-ai').checked ? 'ai' : 'locale');
  $('fl-same').checked = same;
  $('fl-same').onchange = () => { same = $('fl-same').checked; try { localStorage.setItem(SAME_KEY, same ? '1' : '0'); } catch { /* */ } };

  const open = () => { box.hidden = false; $('fl-photo').hidden = true; };
  const close = () => { box.hidden = true; $('fl-photo').hidden = false; };
  $('fl-photo').onclick = open;
  $('fl-imp-x').onclick = close;
  $('fl-imp-file').onchange = (e) => { handle([...e.target.files]); e.target.value = ''; };
  const drop = $('fl-drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handle([...(e.dataTransfer?.files ?? [])]); });
  // Ctrl+V di un'immagine quando il PIANO DI VOLO e' aperto
  document.addEventListener('paste', (e) => {
    if (!isActive()) return;
    const files = [...(e.clipboardData?.items ?? [])].filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault(); open(); handle(files.map((f, i) => new File([f], `immagine incollata${files.length > 1 ? ` ${i + 1}` : ''}.png`, { type: f.type })));
  });

  /** Nuove foto: una missione per foto, oppure tutte nella stessa (o aggiunte a una missione esistente). */
  async function handle(files, into = null) {
    const imgs = files.filter((f) => !f.type || f.type.startsWith('image/')); // alcuni telefoni non dicono il tipo
    if (!imgs.length) return;
    const groups = into ? [[into, imgs]] : same ? [[null, imgs]] : imgs.map((f) => [null, [f]]);
    for (const [target, list] of groups) {
      const job = target ?? { id: newId(), photos: [], proposals: [] };
      if (!target) jobs.unshift(job);
      const ph = list.map((f) => ({ name: f.name || 'foto', status: 'in coda', error: null, result: null }));
      job.photos.push(...ph); render();
      for (const [i, f] of list.entries()) {
        const x = ph[i];
        try {
          x.status = 'lettura…'; renderStatus(job);
          x.result = await readImage(f, { engine, onProgress: (m) => {
            const pct = m?.progress != null ? ` ${Math.round(m.progress * 100)}%` : '';
            x.status = `${statusIt(m?.status)}${m?.passes ? ` (passata ${m.pass}/${m.passes})` : ''}${pct}`; renderStatus(job);
          } });
          x.status = 'letta';
        } catch (e) { x.error = e.message ?? String(e); x.status = 'errore'; console.error(e); }
        recompute(job); render();
      }
    }
  }
  /** Proposte della missione da tutte le letture delle sue foto (unite). Le proposte gia' aggiunte restano. */
  function recompute(job) {
    const raws = job.photos.flatMap((x) => x.result?.raws ?? []);
    const fresh = raws.length ? buildProposals(mergeRaws(raws, { places: places() }), { places: places() }) : [];
    const kept = job.proposals.filter((x) => x.added);
    job.proposals = [...kept, ...fresh.slice(kept.length).map((p) => ({ p, added: false, dropped: false }))];
  }
  const statusIt = (s) => ({ 'loading tesseract core': 'carico il lettore', 'initializing tesseract': 'avvio il lettore', 'loading language traineddata': 'carico italiano e inglese', 'initializing api': 'avvio', 'recognizing text': 'leggo il testo' }[s] ?? s ?? 'lettura');
  const jobStatus = (j) => j.photos.map((x, i) => `foto ${i + 1}: ${x.error ? `errore: ${x.error}` : x.status}`).join(' · ');
  function renderStatus(job) { const el = box.querySelector(`[data-job="${job.id}"] .fl-job-st`); if (el) el.textContent = jobStatus(job); }

  // ---------------------------------------------------------------- schede delle missioni
  function render() {
    const out = $('fl-imp-out');
    out.innerHTML = jobs.map((j, n) => {
      const reads = j.photos.filter((x) => x.result);
      const busy = j.photos.some((x) => !x.result && !x.error);
      const usage = reads.map((x) => x.result.usage).filter(Boolean);
      const cost = usage.length ? usage.reduce((c, u) => c + ((u.input_tokens ?? 0) * 4 + (u.output_tokens ?? 0) * 20) / 1e6, 0) : null;
      const head = `<div class="fl-job-h"><div class="fl-thumbs">${reads.map((x) => `<img src="${x.result.thumb}" alt="">`).join('')}</div>
        <div><b>Missione ${jobs.length - n}</b> <small class="dim">${j.photos.length} ${j.photos.length === 1 ? 'foto' : 'foto unite'}${cost != null ? ` · costo AI ≈ $${cost.toFixed(3)}` : ''}</small><br><span class="fl-job-st dim">${esc(jobStatus(j))}</span></div>
        <button type="button" class="small" data-close="${esc(j.id)}" title="Togli dall'elenco">✕</button></div>`;
      let body = '';
      const open = j.proposals.filter((x) => !x.dropped);
      if (!busy && reads.length && !open.length) {
        body += '<p class="fl-warn">Non trovo ancora la riga "Consegna … SCU di … a …". Rifai la foto più vicina agli <b>OBIETTIVI PRIMARI</b>, dritta e senza riflessi, e aggiungila qui sotto.</p>';
        const texts = reads.flatMap((x) => x.result.texts ?? []);
        if (texts.length) body += `<details><summary class="dim">testo letto</summary><pre class="fl-ocr">${esc(texts.join('\n-----\n'))}</pre></details>`;
      }
      body += j.proposals.map((x, i) => proposalCard(j, x, i)).join('');
      if (!j.proposals.length || j.proposals.some((x) => !x.added && !x.dropped)) body += `<label class="fl-more">📷 aggiungi un'altra foto di questa missione<input type="file" accept="image/*" multiple hidden data-more="${esc(j.id)}"></label>`;
      return `<div class="fl-job" data-job="${esc(j.id)}">${head}${body}</div>`;
    }).join('');
    bind(out);
  }

  const dupOf = (p) => {
    const c = proposalToContract(p, 'x'); if (!c) return null;
    const sig = signature(c);
    return existing().find((e) => !e.done && signature(e) === sig) ?? null;
  };
  function proposalCard(j, x, i) {
    const p = x.p; const k = `${j.id}:${i}`;
    if (x.added) return `<div class="fl-prop ok">✓ Aggiunto: <b>${esc(p.commodity)} ${n0(p.totalScu)} SCU</b> → ${esc(p.dest.name)}</div>`;
    if (x.dropped) return '';
    const dup = dupOf(p);
    const bad = (cond) => (cond ? ' class="bad"' : '');
    return `<form class="fl-prop" data-k="${esc(k)}" autocomplete="off">
      ${p.company || p.title ? `<div class="dim fl-prop-t">${esc([p.company, p.title].filter(Boolean).join(' · '))}</div>` : ''}
      <div class="fl-f2"><label>Merce <input name="com" list="fl-coms" value="${esc(p.commodity)}"></label><label>SCU <input name="scu" type="number" min="1" step="1" value="${p.totalScu || ''}"${bad(p.scuDoubt || !(p.totalScu > 0))}></label></div>
      <label>Consegna a <input name="dest" list="fl-places" value="${esc(p.dest.name ?? '')}"${bad(!p.dest.id || !p.dest.sure)}></label>
      <div class="fl-f-lab">Ritiri</div>
      <div class="fl-prop-picks">${p.pickups.map((q) => `<div class="fl-pick"><input class="fl-pk-name" list="fl-places" value="${esc(q.name)}"${bad(!q.id || !q.sure)}><input class="fl-pk-scu" type="number" min="1" step="1" placeholder="SCU ?" value="${q.scu ?? ''}"><button type="button" class="small" data-rm>✕</button></div>`).join('')}</div>
      <button type="button" class="small" data-addpick>＋ ritiro</button>
      <div class="fl-f2"><label>Cassa più grande <select name="box">${'<option value="">non so</option><option value="32">32 (mega)</option><option value="24">24</option><option value="16">16</option><option value="8">8</option><option value="4">4</option><option value="2">2</option><option value="1">1</option>'.replace(`value="${p.maxBox ?? ''}"`, `value="${p.maxBox ?? ''}" selected`)}</select></label>
      <label>Paga in aUEC <input name="pay" type="number" min="0" step="1" value="${p.reward ?? ''}"${bad(p.rewardDoubt)}></label></div>${p.rewardNote ? `<small class="dim">${esc(p.rewardNote)}</small>` : ''}
      ${p.issues.length ? `<ul class="fl-issues">${p.issues.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p class="ok fl-okread">✓ Letto tutto: controlla e aggiungi.</p>'}
      ${dup ? `<p class="fl-warn">Sembra già nel piano: ${esc(dup.label)} → ${esc(dup.dest?.name ?? '')}.</p>` : ''}
      <p class="err fl-prop-msg"></p>
      <div class="fl-f2"><button type="submit" class="primary">✓ AGGIUNGI AL PIANO</button><button type="button" data-drop>SCARTA</button></div>
    </form>`;
  }

  function bind(out) {
    out.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => { const i = jobs.findIndex((j) => j.id === b.dataset.close); if (i >= 0) jobs.splice(i, 1); render(); }; });
    out.querySelectorAll('[data-more]').forEach((inp) => { inp.onchange = (e) => { const j = jobs.find((x) => x.id === inp.dataset.more); const f = [...e.target.files]; e.target.value = ''; if (j) handle(f, j); }; });
    out.querySelectorAll('form.fl-prop').forEach((f) => {
      const [jid, idx] = f.dataset.k.split(':'); const j = jobs.find((x) => x.id === jid); const x = j?.proposals[+idx]; if (!x) return;
      f.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => b.parentElement.remove(); });
      f.querySelector('[data-addpick]').onclick = () => {
        f.querySelector('.fl-prop-picks').insertAdjacentHTML('beforeend', '<div class="fl-pick"><input class="fl-pk-name" list="fl-places" placeholder="es. Checkmate"><input class="fl-pk-scu" type="number" min="1" step="1" placeholder="SCU ?"><button type="button" class="small" data-rm>✕</button></div>');
        const last = f.querySelector('.fl-prop-picks').lastElementChild; last.querySelector('[data-rm]').onclick = () => last.remove(); last.querySelector('input').focus();
      };
      f.querySelector('[data-drop]').onclick = () => { x.dropped = true; render(); };
      f.onsubmit = (e) => { e.preventDefault(); submit(f, x); };
    });
  }

  function submit(f, x) {
    const msg = (t) => { f.querySelector('.fl-prop-msg').textContent = t; };
    const p = x.p;
    const commodity = f.com.value.trim(); const total = +f.scu.value;
    if (!commodity) return msg('Scrivi la merce.');
    if (!(total > 0)) return msg('Scrivi gli SCU del contratto.');
    // stesso testo della proposta -> luogo gia' abbinato; testo cambiato -> abbinamento del modulo contratto
    const pick = (text, orig, sys) => (orig?.id && text === orig.name ? { id: orig.id, name: orig.name, system: orig.system } : resolve(text, sys));
    const d = pick(f.dest.value.trim(), p.dest, null);
    if (!d) return msg('Luogo di consegna non trovato: sceglilo dall\'elenco.');
    const rows = [...f.querySelectorAll('.fl-pick')].map((r) => ({ name: r.querySelector('.fl-pk-name').value.trim(), scu: r.querySelector('.fl-pk-scu').value })).filter((r) => r.name);
    if (!rows.length) return msg('Aggiungi almeno un luogo di ritiro.');
    const pickups = [];
    for (const r of rows) {
      const orig = p.pickups.find((q) => q.name === r.name);
      const pl = pick(r.name, orig, d.system);
      if (!pl) return msg(`Ritiro "${r.name}" non trovato: sceglilo dall'elenco.`);
      const scu = r.scu === '' ? null : +r.scu;
      pickups.push({ id: pl.id, name: pl.name, scu: scu > 0 ? scu : null });
    }
    const known = pickups.reduce((n, q) => n + (q.scu ?? 0), 0);
    if (known > total) return msg(`Gli SCU dei ritiri (${known}) superano il totale (${total}).`);
    add([{ id: newId(), label: `${commodity} ${total}`, commodity, totalScu: total, reward: +f.pay.value || null, maxBox: +f.box.value || null, dest: { id: d.id, name: d.name }, pickups, source: 'foto' }]);
    x.p = { ...p, commodity, totalScu: total, dest: { ...p.dest, name: d.name } };
    x.added = true; render();
  }

  return { open, refresh: render };
}
