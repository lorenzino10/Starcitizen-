// CASSE E GRIGLIE: quante casse escono da un ritiro e se entrano davvero nella stiva.
// Logica pura (nessun DOM). Serve al PIANO DI VOLO per non contare solo gli SCU: con le casse da 32
// una stiva non si riempie mai tutta, perche' la cassa da 32 e' lunga 10 m e va solo per il lungo.
//
// Casse (m, dai file di gioco, vedi web/hercules/engine.js): 1 = 1,25³, 2 = 1,25×2,5×1,25,
// 4 = 2,5×2,5×1,25, 8 = 2,5³, 16 = 2,5×5×2,5, 24 = 2,5×7,5×2,5, 32 = 2,5×10×2,5.
//
// Modello (semplice e veloce, gira migliaia di volte nell'ottimizzatore):
//  - le casse da 32 hanno un numero massimo di posti (file da 2,5×2,5 lunghe abbastanza);
//  - tutto il resto (24, 16, 8 e piu' piccole) riempie lo spazio che avanza a volume: gli spazi che
//    lasciano le 32 sono blocchi larghi 7,5 m e lunghi multipli di 2,5 m, dove 24/16/8 stanno quasi senza buchi;
//  - le stive "secure" piccole (Ironclad: 5 da 8 SCU, 2,5³) prendono solo casse fino a 8.
// Limite noto: con molte casse da 16 da sole in uno spazio largo 2,5 m puo' avanzare qualche SCU in piu'.

export const BOX_SIZES = [32, 24, 16, 8, 4, 2, 1];

/** Stive con griglie note. La chiave e' il nome della nave in minuscolo (come nell'elenco NAVE). */
export const HOLDS = {
  'drake ironclad': {
    name: 'Drake Ironclad',
    // scunpacked-data 4.10.3: hardpoint_cargogrid_front_left/right = DRAK_Ironclad_CargoGrid_Hold_Center
    // 7,5×25×7,5 m (720 SCU); rear_left/right = DRAK_Ironclad_CargoGrid_Hold 7,5×12,5×7,5 (360);
    // 5 × DRAK_Ironclad_CargoGrid_SecureHold 2,5×2,5×2,5 (8).
    grids: [
      { name: 'davanti sinistra', scu: 720, m: [7.5, 25, 7.5], max32: 18 },
      { name: 'davanti destra', scu: 720, m: [7.5, 25, 7.5], max32: 18 },
      { name: 'dietro sinistra', scu: 360, m: [7.5, 12.5, 7.5], max32: 9 },
      { name: 'dietro destra', scu: 360, m: [7.5, 12.5, 7.5], max32: 9 },
    ],
    secure: { count: 5, scu: 8, maxBox: 8 },
    tip: 'Le casse da 32 vanno solo per il lungo: 2 per fila nelle due griglie lunghe davanti (18 ciascuna), 1 per fila in quelle dietro (9 ciascuna), su 3 piani. Le casse piccole riempiono i buchi e le 5 stive secure da 8.',
  },
  'crusader c2 hercules starlifter': {
    name: 'Crusader C2 Hercules Starlifter',
    // grande 10×18,75×5 (480): 32 di traverso, 7 file × 2 piani = 14; piccola 7,5×11,25×5 (216): 3×2 = 6
    grids: [
      { name: 'grande', scu: 480, m: [10, 18.75, 5], max32: 14 },
      { name: 'piccola', scu: 216, m: [7.5, 11.25, 5], max32: 6 },
    ],
    secure: null,
    tip: 'Le casse da 32 di traverso nella griglia grande (7 file × 2 piani) e per il lungo nella piccola (3 × 2).',
  },
};

/** Stiva con griglie per un nome di nave (null = non nota: si contano solo gli SCU). */
export function holdFor(shipName) {
  const k = String(shipName ?? '').trim().toLowerCase();
  return HOLDS[k] ?? null;
}
export function holdStats(hold) {
  const main = hold.grids.reduce((n, g) => n + g.scu, 0);
  const secure = hold.secure ? hold.secure.count * hold.secure.scu : 0;
  return { main, secure, total: main + secure, max32: hold.grids.reduce((n, g) => n + g.max32, 0) };
}

/** Casse di un ritiro: dalla piu' grande permessa in giu' (come il montacarichi). maxBox null = non nota. */
export function boxesOf(scu, maxBox = 32) {
  const out = {}; let left = Math.max(0, Math.round(+scu || 0));
  const top = BOX_SIZES.includes(+maxBox) ? +maxBox : 32;
  for (const s of BOX_SIZES) {
    if (s > top) continue;
    const n = Math.floor(left / s); if (n) { out[s] = n; left -= n * s; }
  }
  return out;
}
export function addBoxes(a, b) { const o = { ...a }; for (const [s, n] of Object.entries(b)) o[s] = (o[s] ?? 0) + n; return o; }
export function boxText(c) {
  return BOX_SIZES.filter((s) => c[s]).map((s) => `${c[s]}×${s}`).join(' + ') || '—';
}

/**
 * Le casse entrano nella stiva? counts = {32: n, 24: n, ...}; sizeless = SCU senza misura delle casse
 * (contratti senza "cassa max"): contano a volume come casse piccole.
 * @returns {{fits:boolean, why:string|null}}
 */
export function packCheck(hold, counts, sizeless = 0) {
  const st = holdStats(hold);
  const n32 = counts[32] ?? 0;
  const mid = (counts[24] ?? 0) * 24 + (counts[16] ?? 0) * 16;
  const small = BOX_SIZES.filter((s) => s <= 8).reduce((n, s) => n + (counts[s] ?? 0) * s, 0) + sizeless;
  if (n32 > st.max32) return { fits: false, why: `${n32} casse da 32: ne entrano al massimo ${st.max32}` };
  if (n32 * 32 + mid > st.main) return { fits: false, why: 'casse da 32/24/16 oltre lo spazio delle griglie' };
  if (n32 * 32 + mid + small > st.total) return { fits: false, why: 'stiva piena' };
  return { fits: true, why: null };
}
