// NAVCOM P50: ponte fra la pagina e l'app Android (voce, appunti, salvataggio file).
// Caricato dal server interno in testa a ogni pagina HTML, prima degli script di NAVCOM.
(() => {
  const N = window.NavcomApp;
  if (!N) return;
  document.documentElement.classList.add('app-p50');
  window.NAVCOM_APP = { piattaforma: 'p50', stato: () => { try { return JSON.parse(N.stato()); } catch { return null; } }, cercaPc: () => N.cercaPc() };

  // --- voce (allarmi in italiano): il WebView di Android non parla, uso il TextToSpeech del tablet
  class Utt {
    constructor(text = '') { this.text = String(text); this.lang = 'it-IT'; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; this.onend = null; this.onstart = null; this.onerror = null; }
    addEventListener(t, f) { if (t === 'end') this.onend = f; else if (t === 'start') this.onstart = f; }
    removeEventListener() {}
  }
  const synth = {
    get speaking() { try { return N.speaking(); } catch { return false; } },
    pending: false, paused: false, onvoiceschanged: null,
    speak(u) {
      if (!u) return;
      try { N.speak(String(u.text ?? ''), String(u.lang || 'it-IT'), Number(u.rate) || 1, false); } catch { /* */ }
      try { u.onstart?.({ utterance: u }); } catch { /* */ }
      const ms = 600 + String(u.text ?? '').length * 70 / (Number(u.rate) || 1);
      setTimeout(() => { try { u.onend?.({ utterance: u }); } catch { /* */ } }, ms);
    },
    cancel() { try { N.stopSpeak(); } catch { /* */ } },
    pause() {}, resume() {},
    getVoices() { return [{ name: 'Tablet (italiano)', lang: 'it-IT', default: true, localService: true, voiceURI: 'android-tts-it' }]; },
    addEventListener() {}, removeEventListener() {},
  };
  try { Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true }); } catch { /* */ }
  try { Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utt, configurable: true, writable: true }); } catch { /* */ }

  // --- appunti (/showlocation incollato dal gioco o dal telefono)
  const clip = {
    readText: async () => N.clipboardRead(),
    writeText: async (t) => { N.clipboardWrite(String(t ?? '')); },
    read: async () => [], write: async () => {},
  };
  try { Object.defineProperty(navigator, 'clipboard', { value: clip, configurable: true }); } catch { /* */ }

  // --- download (backup JSON, export CSV): il WebView non salva i blob, li passo all'app
  const save = async (href, name) => {
    try {
      const b = await (await fetch(href)).blob();
      const b64 = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = ko; r.readAsDataURL(b); });
      N.saveFile(name || 'navcom.dat', b.type || 'application/octet-stream', b64);
    } catch (e) { console.error('NAVCOM P50: salvataggio fallito', e); }
  };
  window.__navcomSave = (href) => save(href, '');
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const h = this.href || '';
    if (this.hasAttribute('download') && (h.startsWith('blob:') || h.startsWith('data:'))) { save(h, this.getAttribute('download') || ''); return; }
    return click.call(this);
  };
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[download]');
    if (!a) return;
    const h = a.href || '';
    if (h.startsWith('blob:') || h.startsWith('data:')) { e.preventDefault(); save(h, a.getAttribute('download') || ''); }
  }, true);

  // --- schermo intero e schermo acceso li tiene gia' l'app
  const okp = function () { return Promise.resolve(); };
  try { Element.prototype.requestFullscreen = okp; } catch { /* */ }
  try { if (!navigator.wakeLock) Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => ({ release: async () => {}, addEventListener() {} }) }, configurable: true }); } catch { /* */ }
})();
