// Lettura di una immagine del mobiGlas per IMPORTA DA FOTO e per il PORTAFOGLIO (solo browser).
// Motore 'ai' (Claude, con la tua chiave) o 'locale' (Tesseract nel sito). Restituisce sempre la
// stessa forma: contratti grezzi (da passare a buildProposals) e l'eventuale saldo.
import { parseMissionText, fromVision } from './parse.js';
import { prepareImage, ocrLocal } from './ocr.js';
import { readWithClaude, loadKey } from './vision.js';

/**
 * @param file  File/Blob immagine
 * @param o.engine 'ai' | 'locale' | 'auto' (auto = AI se c'e' la chiave)
 * @returns {{engine, contracts:[raw], wallet, text, screen, thumb}}
 */
export async function readImage(file, { engine = 'auto', onProgress = null } = {}) {
  const key = loadKey();
  const eng = engine === 'auto' ? (key ? 'ai' : 'locale') : engine;
  const img = await prepareImage(file, { max: 1600 });
  if (eng === 'ai') {
    if (!key) throw new Error('per la lettura AI serve la tua chiave API (vedi sotto)');
    onProgress?.({ status: 'lettura AI in corso', progress: null });
    const v = await readWithClaude(img, key);
    const r = fromVision(v);
    return { engine: 'ai', contracts: r.contracts, wallet: r.wallet, screen: r.screen, text: null, thumb: img.url, usage: v.usage };
  }
  const text = await ocrLocal(file, onProgress);
  const raw = parseMissionText(text);
  const contracts = raw.deliveries.length ? [raw] : [];
  return { engine: 'locale', contracts, wallet: raw.wallet, screen: contracts.length ? 'contract' : raw.wallet != null ? 'wallet' : 'other', text, thumb: img.url };
}
