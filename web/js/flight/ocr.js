// Lettura delle immagini per IMPORTA DA FOTO (solo browser).
// - prepareImage: ridimensiona la foto/screenshot (JPEG per la lettura AI, costa meno e viaggia piu' veloce)
// - ocrLocal: Tesseract.js dentro il sito (web/vendor/tesseract-7.0.0, italiano + inglese), nessun
//   collegamento esterno. Va bene sugli screenshot del PC; sulle foto del monitor fatte col telefono
//   (riflessi, moire', testo piccolo) non legge quasi nulla: per quelle serve la lettura AI.
const TESS = new URL('../../vendor/tesseract-7.0.0/', import.meta.url).href;

/** File/Blob immagine -> ImageBitmap (rispettando la rotazione EXIF delle foto del telefono). */
async function bitmap(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return await createImageBitmap(file); }
}

/**
 * Immagine ridotta per la lettura AI: lato lungo al massimo `max` px, JPEG.
 * @returns {{base64, mediaType, width, height, url}}
 */
export async function prepareImage(file, { max = 1600, quality = 0.88 } = {}) {
  const bm = await bitmap(file);
  const k = Math.min(1, max / Math.max(bm.width, bm.height));
  const w = Math.round(bm.width * k), h = Math.round(bm.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(bm, 0, 0, w, h);
  const url = cv.toDataURL('image/jpeg', quality);
  return { base64: url.split(',')[1], mediaType: 'image/jpeg', width: w, height: h, url };
}

/**
 * Immagine per l'OCR: testo chiaro su fondo scuro -> nero su bianco, con soglia ADATTIVA: ogni pixel
 * e' confrontato con la media della sua zona (finestra quadrata di lato 2r+1). Regge i riflessi e il
 * fondo che cambia nelle foto del monitor fatte col telefono. Canale piu' luminoso (testo bianco,
 * azzurro o giallo); 2x se l'immagine e' piccola.
 * @param L luminanza (w*h), r raggio della finestra in px, off soglia sopra la media (0-255)
 */
export function adaptiveBinarize(L, w, h, r, off) {
  // immagine integrale (somme cumulative) per la media di zona in tempo costante
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += L[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      out[y * w + x] = L[y * w + x] > sum / ((x1 - x0) * (y1 - y0)) + off ? 0 : 255;
    }
  }
  return out;
}
/** Le due passate di lettura (tarate sulle foto del 20/12): finestra media e larga. */
export const PASSES = [{ rFrac: 1 / 86, off: 25 }, { rFrac: 1 / 54, off: 30 }];

async function luminance(file) {
  const bm = await bitmap(file);
  const k = Math.max(bm.width, bm.height) < 2400 ? 2 : 1;
  const w = bm.width * k, h = bm.height * k;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(bm, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h); const d = img.data;
  const L = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) L[j] = Math.max(d[i], d[i + 1], d[i + 2]);
  return { cv, g, img, L, w, h };
}
function toCanvas({ cv, g, img, w, h }, bw) {
  const d = img.data;
  for (let i = 0, j = 0; j < w * h; i += 4, j++) { d[i] = d[i + 1] = d[i + 2] = bw[j]; d[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return cv;
}

let workerP = null; let progressCb = null;
async function worker() {
  if (!workerP) {
    workerP = (async () => {
      const { default: Tesseract } = await import(`${TESS}tesseract.esm.min.js`);
      return Tesseract.createWorker(['ita', 'eng'], 1, {
        workerPath: `${TESS}worker.min.js`, corePath: `${TESS}tesseract-core-simd-lstm.wasm.js`, langPath: `${TESS}lang`,
        gzip: true, cacheMethod: 'none', logger: (m) => progressCb?.(m),
      });
    })();
    workerP.catch(() => { workerP = null; });
  }
  return workerP;
}

/**
 * Testi di una foto o screenshot con l'OCR locale: una lettura per ogni passata (PASSES). Il lettore
 * dei contratti li confronta: un numero letto uguale due volte e' piu' affidabile.
 * onProgress({status, progress}) per la barra.
 */
export async function ocrLocal(file, onProgress = null) {
  const w = await worker();
  const base = await luminance(file);
  const texts = [];
  for (const [i, p] of PASSES.entries()) {
    progressCb = (m) => onProgress?.({ ...m, status: `${m.status ?? ''}`, pass: i + 1, passes: PASSES.length });
    const bw = adaptiveBinarize(base.L, base.w, base.h, Math.max(6, Math.round(base.w * p.rFrac)), p.off);
    const r = await w.recognize(toCanvas(base, bw));
    texts.push(r.data.text ?? '');
  }
  progressCb = null;
  return texts;
}
