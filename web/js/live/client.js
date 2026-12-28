// Collegamento al PONTE TELEMETRIA (telemetria/avvia_telemetria.bat) con EventSource.
// Il ponte gira sul tuo PC: qui arrivano la vista del gioco (4 volte al secondo) e il registro dei salti.
// Il registro si tiene anche nel browser (navcom.live.v1), cosi' la taratura funziona a ponte spento.
import { bridgeBase } from './model.js';

const KEY = 'navcom.live.v1';
const ON = 'navcom.live.on';

function load(storage) {
  try { const s = JSON.parse(storage?.getItem(KEY) ?? 'null') ?? {}; return { salti: Array.isArray(s.salti) ? s.salti : [], saldi: Array.isArray(s.saldi) ? s.saldi : [], sessioni: Array.isArray(s.sessioni) ? s.sessioni : [] }; } catch { return { salti: [], saldi: [], sessioni: [] }; }
}
function keep(storage, d) { try { storage?.setItem(KEY, JSON.stringify({ salti: d.salti.slice(0, 400), saldi: d.saldi.slice(0, 500), sessioni: d.sessioni.slice(0, 200), at: Date.now() })); } catch { /* */ } }

export function createLive({ base = bridgeBase(), ES = globalThis.EventSource, fetchFn = globalThis.fetch?.bind(globalThis), storage = globalThis.localStorage } = {}) {
  const subs = new Set();
  let es = null; let retry = null; let qtPrev = null;
  let last = { collegamento: 'spento', messaggio: 'Ponte non collegato', fresco: false, vista: null, ponte: null };
  const mem = load(storage);
  let { salti, saldi, sessioni } = mem;
  const store = () => keep(storage, { salti, saldi, sessioni });
  let balPrev; let moneyTimer = null; let moneyAt = 0;
  const notify = () => { for (const f of subs) { try { f(last); } catch (e) { console.error(e); } } };

  async function refreshSalti() {
    try {
      const r = await fetchFn(`${base}/api/salti?n=400`, { credentials: 'include' });
      if (!r.ok) return salti;
      const j = await r.json();
      if (Array.isArray(j)) { salti = j; store(); notify(); }
    } catch { /* ponte spento: resta la copia */ }
    return salti;
  }

  /** Movimenti di saldo e sessioni di gioco (PORTAFOGLIO automatico e CONTI). */
  async function refreshMoney() {
    try {
      const [a, b] = await Promise.all([fetchFn(`${base}/api/saldo?n=500`, { credentials: 'include' }), fetchFn(`${base}/api/sessioni?n=200`, { credentials: 'include' })]);
      if (!a.ok || !b.ok) return false;
      const [ja, jb] = await Promise.all([a.json(), b.json()]);
      if (!Array.isArray(ja) || !Array.isArray(jb)) return false;
      saldi = ja; sessioni = jb; moneyAt = Date.now(); store();
      for (const f of moneySubs) { try { f(saldi, sessioni); } catch (e) { console.error(e); } }
      notify();
      return true;
    } catch { return false; }
  }
  const moneySubs = new Set();
  const balSubs = new Set();

  let visite = [];
  async function refreshVisite() {
    const r = await api('/api/visite?n=2000');
    if (Array.isArray(r.data)) { visite = r.data; notify(); }
    return visite;
  }
  /** Chiamata al ponte: GET, oppure POST JSON con l'intestazione X-NAVCOM (tasti, scatola nera). */
  async function api(path, { body } = {}) {
    try {
      const r = await fetchFn(`${base}${path}`, body === undefined ? { credentials: 'include' }
        : { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-NAVCOM': '1' }, body: JSON.stringify(body) });
      let data = null; try { data = await r.json(); } catch { /* */ }
      return { ok: r.ok, status: r.status, data };
    } catch (e) { return { ok: false, status: 0, data: null, error: String(e) }; }
  }
  async function bytes(path) {
    try { const r = await fetchFn(`${base}${path}`, { credentials: 'include' }); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
  }

  function start() {
    try { storage?.setItem(ON, '1'); } catch { /* */ }
    if (es || !ES) return;
    last = { ...last, collegamento: 'cerco', messaggio: `Cerco il ponte su ${base || 'questo indirizzo'}…` }; notify();
    es = new ES(`${base}/api/flusso?hz=4`, { withCredentials: !!base });
    es.onopen = () => { refreshSalti(); refreshMoney(); };
    es.onmessage = (e) => {
      let p; try { p = JSON.parse(e.data); } catch { return; }
      last = { ...p, ponteOk: true };
      const q = p.vista?.nave?.qt?.stato ?? null;
      if (qtPrev === 'in_viaggio' && q !== 'in_viaggio') setTimeout(refreshSalti, 1500); // salto chiuso: rileggi il registro
      qtPrev = q;
      const bal = p.vista?.io?.saldo;
      if (bal != null && bal > 0 && bal !== balPrev && p.vista?.gioco === 'in_gioco') {
        const luogo = p.vista.io?.luogo?.length > 1 ? p.vista.io.luogo.at(-1).nome : null;
        for (const f of balSubs) { try { f(bal, luogo); } catch (e) { console.error(e); } }
      }
      if (bal != null && bal !== balPrev) { // il saldo e' cambiato: il ponte ha scritto un movimento, lo rileggo fra poco
        if (balPrev !== undefined) { clearTimeout(moneyTimer); moneyTimer = setTimeout(refreshMoney, 3000); }
        balPrev = bal;
      }
      if (moneyAt && Date.now() - moneyAt > 60000) { moneyAt = Date.now(); refreshMoney(); } // sessione in corso: ore aggiornate
      notify();
    };
    es.onerror = () => {
      last = { ...last, ponteOk: false, fresco: false, collegamento: 'ponte_spento', messaggio: 'Il ponte non risponde: avvia avvia_telemetria.bat sul PC.' };
      notify();
      if (es?.readyState === 2) { es = null; clearTimeout(retry); retry = setTimeout(start, 15000); } // chiuso per errore: riprovo io
    };
  }
  function stop() {
    try { storage?.setItem(ON, '0'); } catch { /* */ }
    clearTimeout(retry); es?.close(); es = null;
    last = { collegamento: 'spento', messaggio: 'Ponte non collegato', fresco: false, vista: null }; notify();
  }
  let wanted = base === ''; // pagina servita dal ponte: collegati sempre
  try { wanted ||= storage?.getItem(ON) === '1'; } catch { /* */ }

  return {
    base, start, stop, refreshSalti, refreshMoney, refreshVisite, api, bytes,
    visite: () => visite,
    saldi: () => saldi,
    sessioni: () => sessioni,
    onMoney(fn) { moneySubs.add(fn); return () => moneySubs.delete(fn); },
    /** Ogni saldo nuovo letto dal gioco (subito, senza aspettare il registro del ponte). */
    onBalance(fn) { balSubs.add(fn); return () => balSubs.delete(fn); },
    wanted: () => wanted,
    get: () => last,
    salti: () => salti,
    on: () => !!es,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
