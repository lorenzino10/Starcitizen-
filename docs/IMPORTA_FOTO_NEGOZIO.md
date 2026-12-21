# IMPORTA DA FOTO, PORTAFOGLIO e NEGOZIO (4.3.0)

## IMPORTA DA FOTO (PIANO DI VOLO → 📷 DA FOTO)
Flusso: immagine → lettura (locale o AI) → dati grezzi → abbinamento ai luoghi dei file di gioco → scheda da
controllare → contratto nel piano. File: `web/js/flight/parse.js` (puro, testato), `ocr.js`, `vision.js`,
`reader.js`, `web/js/ui-import.js`; test `web/tests/import.test.mjs`.

- **Locale**: Tesseract.js 7.0.0 in `web/vendor/tesseract-7.0.0/` (core SIMD-LSTM, italiano e inglese
  `best_int`). Preparazione: canale più luminoso, 2x, soglia adattiva sulla media locale (immagine integrale) in
  due passaggi (raggio w/86 scarto 25, raggio w/54 scarto 30). Legge le foto ravvicinate del monitor fatte col
  telefono (6 delle 8 foto del 20/12; quelle da lontano no). È il motore predefinito.
- **AI** (facoltativa, nascosta in "Altre opzioni"): Claude (`claude-opus-5-5`) via SDK ufficiale `@anthropic-ai/sdk` 1.23.0, raccolto in un file solo
  (`web/vendor/anthropic-sdk-1.23.0.min.js`, esbuild). Risposta vincolata a uno schema JSON (structured
  outputs), fallback lato server se la richiesta viene rifiutata. La chiave è dell'utente e resta nel
  localStorage `navcom.ai.key`: non è mai nel sito o nel repository.
- Abbinamento: somiglianza sui nomi normalizzati (errori OCR tipo "Dudley aughters"); sotto 0,82 o con omonimi il
  luogo è "da controllare". "(Pyro→Nyx)" = il gateway che si trova in Pyro. I ritiri elencati nei DETTAGLI
  ("Montacarichi presso …") completano quelli degli obiettivi.
- Più consegne nello stesso contratto: una voce del piano per consegna, la paga sulla prima.
- Più foto della stessa missione (`mergeRaws`): le letture si raggruppano per luogo di consegna riconosciuto
  (o merce uguale se il luogo è illeggibile); SCU, merce, destinazione e paga si scelgono a maggioranza, le
  letture discordanti diventano `scuDoubt`/`rewardDoubt` e il campo resta evidenziato. Con più letture i ritiri
  non riconosciuti vengono scartati e mostrati come avviso.

## PORTAFOGLIO
`web/js/shop/wallet.js`, localStorage `navcom.wallet.v1` {balance, at, log}. Saldo solo a mano (niente
lettura da foto), per browser: PC e telefono non sono sincronizzati. Il pulsante INCASSA di un
contratto consegnato aggiunge la paga e segna il contratto `cashed`.

## NEGOZIO
`web/js/shop/catalog.js`, `web/js/ui-shop.js`. Dati: `data/destinations/market.json` (UEX `items_prices_all`,
dal 4.3.0 anche `vehicles` e `vehicles_purchases_prices_all` → `vehicles`, `vehiclePrices`) e i terminali di
`dest.json`. I prezzi sono segnalazioni della community: si mostra sempre la data.
