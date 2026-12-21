// Lettura di una immagine del mobiGlas per IMPORTA DA FOTO (solo browser).
// Motore 'locale' (Tesseract nel sito, due passate con soglia adattiva: legge anche le foto ravvicinate
// fatte col telefono) o 'ai' (Claude, con la tua chiave, facoltativo). Restituisce sempre contratti
// grezzi: piu' foto della stessa missione si uniscono poi con mergeRaws.
import { parseMissionText, fromVision, mergeRaws } from './parse.js';
import { prepareImage, ocrLocal } from './ocr.js';
import { readWithClaude, loadKey } from './vision.js';

/**
 * @param file  File/Blob immagine
 * @param o.engine 'locale' | 'ai' | 'auto' (auto = locale; AI solo se scelta e con la chiave)
 * @returns {{engine, raws:[raw], wallet, texts, thumb, usage}}
 */
export async function readImage(file, { engine = 'auto', onProgress = null } = {}) {
  const img = await prepareImage(file, { max: 1600 });
  if (engine === 'ai') {
    const key = loadKey();
    if (!key) throw new Error('per la lettura AI serve la tua chiave API');
    onProgress?.({ status: 'lettura AI in corso', progress: null });
    const v = await readWithClaude(img, key);
    const r = fromVision(v);
    return { engine: 'ai', raws: r.contracts, wallet: r.wallet, texts: null, thumb: img.url, usage: v.usage };
  }
  const texts = await ocrLocal(file, onProgress);
  // le letture restano separate: le unisce la missione (mergeRaws con i luoghi), insieme alle altre foto
  const raws = texts.map(parseMissionText);
  return { engine: 'locale', raws, wallet: mergeRaws(raws).wallet, texts, thumb: img.url };
}
