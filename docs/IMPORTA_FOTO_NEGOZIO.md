# IMPORTA DA FOTO, PORTAFOGLIO e NEGOZIO (4.3.0)

## IMPORTA DA FOTO (PIANO DI VOLO → 📷 DA FOTO)
Flusso: immagine → lettura (locale o AI) → dati grezzi → abbinamento ai luoghi dei file di gioco → scheda da
controllare → contratto nel piano. File: `web/js/flight/parse.js` (puro, testato), `ocr.js`, `vision.js`,
`reader.js`, `web/js/ui-import.js`; test `web/tests/import.test.mjs`.

- **Locale**: Tesseract.js 7.0.0 in `web/vendor/tesseract-7.0.0/` (core SIMD-LSTM, italiano e inglese
  `best_int`). Preparazione: canale più luminoso, contrasto automatico, soglia, 2x. Va bene sugli screenshot del
  PC; sulle foto del monitor fatte col telefono non legge (verificato sulle 8 foto del 20/12).
- **AI**: Claude (`claude-opus-5-5`) via SDK ufficiale `@anthropic-ai/sdk` 1.23.0, raccolto in un file solo
  (`web/vendor/anthropic-sdk-1.23.0.min.js`, esbuild). Risposta vincolata a uno schema JSON (structured
  outputs), fallback lato server se la richiesta viene rifiutata. La chiave è dell'utente e resta nel
  localStorage `navcom.ai.key`: non è mai nel sito o nel repository.
- Abbinamento: somiglianza sui nomi normalizzati (errori OCR tipo "Dudley aughters"); sotto 0,82 o con omonimi il
  luogo è "da controllare". "(Pyro→Nyx)" = il gateway che si trova in Pyro. I ritiri elencati nei DETTAGLI
  ("Montacarichi presso …") completano quelli degli obiettivi.
- Più consegne nello stesso contratto: una voce del piano per consegna, la paga sulla prima.

## PORTAFOGLIO
`web/js/shop/wallet.js`, localStorage `navcom.wallet.v1` {balance, at, log}. Il pulsante INCASSA di un
contratto consegnato aggiunge la paga e segna il contratto `cashed`.

## NEGOZIO
`web/js/shop/catalog.js`, `web/js/ui-shop.js`. Dati: `data/destinations/market.json` (UEX `items_prices_all`,
dal 4.3.0 anche `vehicles` e `vehicles_purchases_prices_all` → `vehicles`, `vehiclePrices`) e i terminali di
`dest.json`. I prezzi sono segnalazioni della community: si mostra sempre la data.
