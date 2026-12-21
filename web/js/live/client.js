// Collegamento al PONTE TELEMETRIA (telemetria/avvia_telemetria.bat) con EventSource.
// Il ponte gira sul tuo PC: qui arrivano la vista del gioco (4 volte al secondo) e il registro dei salti.
// Il registro si tiene anche nel browser (navcom.live.v1), cosi' la taratura funziona a ponte spento.
import { bridgeBase } from './model.js';

const KEY = 'navcom.live.v1';
const ON = 'navcom.live.on';

function load(storage) { try { const s = JSON.parse(storage?.getItem(KEY) ?? 'null'); return Array.isArray(s?.salti) ? s.salti : []; } catch { return []; } }
function keep(storage, salti) { try { storage?.setItem(KEY, JSON.stringify({ salti: salti.slice(0, 400), at: Date.now() })); } catch { /* */ } }

export function createLive({ base = bridgeBase(), ES = globalThis.EventSource, fetchFn = globalThis.fetch?.bind(globalThis), storage = globalThis.localStorage } = {}) {
  const subs = new Set();
  let es = null; let retry = null; let qtPrev = null;
  let last = { collegamento: 'spento', messaggio: 'Ponte non collegato', fresco: false, vista: null, ponte: null };
  let salti = load(storage);
  const notify = () => { for (const f of subs) { try { f(last); } catch (e) { console.error(e); } } };

  async function refreshSalti() {
    try {
      const r = await fetchFn(`${base}/api/salti?n=400`, { credentials: 'include' });
      if (!r.ok) return salti;
      const j = await r.json();
      if (Array.isArray(j)) { salti = j; keep(storage, salti); notify(); }
    } catch { /* ponte spento: resta la copia */ }
    return salti;
  }

  function start() {
    try { storage?.setItem(ON, '1'); } catch { /* */ }
    if (es || !ES) return;
    last = { ...last, collegamento: 'cerco', messaggio: `Cerco il ponte su ${base || 'questo indirizzo'}…` }; notify();
    es = new ES(`${base}/api/flusso?hz=4`, { withCredentials: !!base });
    es.onopen = () => refreshSalti();
    es.onmessage = (e) => {
      let p; try { p = JSON.parse(e.data); } catch { return; }
      last = { ...p, ponteOk: true };
      const q = p.vista?.nave?.qt?.stato ?? null;
      if (qtPrev === 'in_viaggio' && q !== 'in_viaggio') setTimeout(refreshSalti, 1500); // salto chiuso: rileggi il registro
      qtPrev = q;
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
    base, start, stop, refreshSalti,
    wanted: () => wanted,
    get: () => last,
    salti: () => salti,
    on: () => !!es,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
