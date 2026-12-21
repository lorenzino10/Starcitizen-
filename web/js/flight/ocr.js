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
 * Immagine per l'OCR: testo chiaro su fondo scuro -> nero su bianco. Si usa il canale piu' luminoso
 * (il testo del mobiGlas e' bianco, azzurro o giallo), contrasto automatico e soglia; 2x se piccola.
 */
async function binarize(file) {
  const bm = await bitmap(file);
  const k = bm.width < 2400 ? 2 : 1;
  const w = bm.width * k, h = bm.height * k;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high'; g.drawImage(bm, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h); const d = img.data;
  const hist = new Uint32Array(256); const L = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) { const v = Math.max(d[i], d[i + 1], d[i + 2]); L[j] = v; hist[v]++; }
  // contrasto automatico all'1% e soglia al 58% della gamma (tarata sugli screenshot del mobiGlas)
  const cut = (w * h) / 100; let lo = 0, hi = 255, acc = 0;
  for (; lo < 255 && (acc += hist[lo]) < cut; lo++);
  acc = 0; for (; hi > 0 && (acc += hist[hi]) < cut; hi--);
  const thr = lo + (hi - lo) * 0.58;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) { const v = L[j] > thr ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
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

/** Testo di uno screenshot con l'OCR locale. onProgress({status, progress}) per la barra. */
export async function ocrLocal(file, onProgress = null) {
  progressCb = onProgress;
  const w = await worker();
  const cv = await binarize(file);
  const r = await w.recognize(cv);
  progressCb = null;
  return r.data.text ?? '';
}
