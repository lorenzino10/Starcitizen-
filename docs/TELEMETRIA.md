# 📡 TELEMETRIA LIVE (4.4.0)

NAVCOM legge l'**API Telemetry ufficiale** di Star Citizen (Alpha 5.0, SDK `sc.game.telemetry.v1`)
attraverso un piccolo **ponte** che gira sul tuo PC. Solo lettura: il ponte non chiama mai
`TriggerGameAction`, non legge la memoria del gioco e non tocca i suoi file.

```
Star Citizen (gRPC 127.0.0.1:2942 + passphrase) → ponte (Python) → http://127.0.0.1:8765 → NAVCOM
```

## Accendere

1. In gioco: **Opzioni › Comms, FOIP, VR & Head Tracking** → Local Services Access = **Local Only**,
   Game Telemetry = **Sì**. Lascia spente *Game Telemetry Actions*.
2. Avvia `avvia_telemetria.bat`. La prima volta incolla la passphrase (pulsante *Game Telemetry
   Passphrase* in gioco). Resta in `telemetria/dati/config.json`, che non va mai su GitHub.
3. In NAVCOM apri **📡 LIVE** e premi **COLLEGA AL PONTE**. Dal sito su GitHub il browser può
   chiedere il permesso per i dispositivi della rete locale: rispondi sì. In alternativa apri
   direttamente `http://127.0.0.1:8765/`, dove il ponte serve NAVCOM.

Opzioni: `avvia_telemetria.bat telefono` (rete di casa, vedi sotto), `avvia_telemetria.bat prova`
(simulatore, nessun gioco necessario).

## Telefono e Google Authenticator

Da 4.4.0 (fine): `avvia_telemetria.bat` senza niente accende TUTTO (PC + telefono + tasti comando);
`solopc` e `senzatasti` li tolgono. La prima volta si apre da solo `/abbina` con due QR: uno per
Authenticator, uno con l'indirizzo da aprire sul telefono.


Con `telefono` il ponte ascolta su tutta la rete di casa e **ogni pagina** chiede un codice TOTP:
1. sul PC apri `http://127.0.0.1:8765/abbina` (si apre solo dal PC) e scansiona il QR con Google
   Authenticator;
2. sul telefono apri l'indirizzo stampato dal ponte (`http://192.168.x.x:8765/`) e scrivi il codice.

Il telefono resta abbinato 30 giorni (cookie `HttpOnly`, sul PC si salva solo l'impronta). Massimo
5 codici sbagliati al minuto. "Nuovo segreto" sulla pagina di abbinamento scollega tutti i telefoni.
Il collegamento non è cifrato (HTTP): usalo solo sul Wi-Fi di casa.

## Cosa fa NAVCOM con i dati

- **LIVE**: dove sei, quantum (ETA, distanza), autonomia, contratto tracciato, nave, DIARIO VOLI.
- **PIANO DI VOLO**: partenza da dove sei, nave da quella che piloti, tappa *arrivato* quando ci sei e
  *fatta* quando riparti in quantum (ANNULLA disponibile), avviso carburante, tempi quantum tarati
  (`flight/timing.js`, parametro `qtFactor`: mediana di durata vera / modello su ≥ 3 salti completi
  oltre 1 Gm della stessa nave, limitata a 0,5–2).
- **PORTAFOGLIO automatico** (fase 2): ogni movimento del saldo letto dal gioco entra nel PORTAFOGLIO di
  NEGOZIO una volta sola (`shop/wallet.js` `mergeGameMoves`, chiave `gid` = id della riga del ponte), con
  il badge "📡 dal gioco". Con il ponte acceso INCASSA nel PIANO DI VOLO segna solo *incassato*: la paga
  è già arrivata dal saldo.
- **CONTI** (fase 2, `live/money.js`): saldo, netto della sessione e di oggi con aUEC/ora, barre degli
  ultimi 7 giorni, contratti pagati (volte, totale, media), spese per motivo, ultimi movimenti.

- **Fase 3**: PLANCIA 3D (`live/ship3d.js`), ALLARMI (`live/alarms.js`), LAG (`live/perf.js`),
  CARRIERA (`live/career.js`), SCATOLA NERA (registro del ponte).

## Tasti comando (spenti di serie)

`avvia_telemetria.bat comandi` (opzione `--comandi`) + nel gioco **Game Telemetry Actions = Sì**.
`POST /api/comando {"azione": "v_lights"}` con intestazione `X-NAVCOM: 1` (un altro sito non può
mandarla). Un'azione per clic, al massimo una ogni 0,4 s, solo fra quelle che il gioco elenca
(`ListTriggerableActions`). Licenza SDK: l'azione la deve decidere il giocatore; niente automatismi.

## Ologramma 3D

`/api/modello?nave=<nome>`: il ponte scarica l'ologramma OpenCTM dal sito RSI la prima volta e lo tiene
in `telemetria/cache/modelli/<nome>.ctm` (ignorata da git). Oggi conosce solo la Liberator; per altre
navi metti tu un file `.ctm` con il nome giusto (es. `anvil_liberator.ctm`). I pulsanti "gira prua" e
"cambia asse" sistemano l'orientamento se il file è girato.

## Registro (`telemetria/dati/registro.sqlite3`)

| Tabella | Contenuto |
|---|---|
| `salti` | inizio/fine, durata, nave, partenza, destinazione e arrivo vero, distanza, carburante quantum prima e dopo, completo o interrotto |
| `visite` | ogni cambio del luogo più interno con nome (lo spazio aperto non conta) |
| `saldo` | ogni cambio del saldo aUEC con delta e **motivo dedotto**: `paga contratto: <titolo>` se il contratto tracciato si chiude o sparisce entro 2 minuti, `rifornimento`/`riparazione` se carburante (+2%) o scafo (+1%) salgono entro 2 minuti dalla spesa, altrimenti `entrata`/`spesa` |
| `scatole` | scatola nera: motivo (morte, a terra, nave distrutta, salvata a mano), nave, luogo, 2 minuti di campioni |
| `sessioni` | periodi di gioco col ponte acceso (una pausa di oltre 10 minuti apre una sessione nuova), saldo a inizio e fine |

API del ponte: `/api/stato`, `/api/flusso` (Server-Sent Events, 1–20 Hz), `/api/salti`, `/api/visite`,
`/api/saldo`, `/api/sessioni`, `/api/scatole`, `/api/scatola?id=`, `/api/modello?nave=`, `/api/azioni`;
POST `/api/scatola` (salva adesso) e `/api/comando`.

## Limiti (dal gioco, non da NAVCOM)

- Niente coordinate: solo la catena di nomi, tagliata al primo luogo nascosto dalla starmap.
- Solo il contratto **tracciato**, inviato una volta per revisione.
- Niente cargo in SCU; scafo = una sola percentuale; scudi = 1, 2 o 4 facce (fronte, retro, sinistra, destra).
- Destinazione quantum solo verso luoghi visibili con nome.
- CIG non garantisce compatibilità: i `.proto` cambiano con le patch. La conversione è tutta in
  `telemetria/navcom_tm/vista.py`.

## Licenza e terze parti

I file `.proto` in `telemetria/proto/` sono copiati dallo
[Star Citizen SDK](https://github.com/cig-oss/starcitizen-sdk) (SDK 5.0.0) e restano coperti dalla
*Star Citizen Developer Terms and Licence* (`telemetria/proto/LICENSE-CIG.txt`). Il codice generato in
`telemetria/gen/` deriva da quei file. NAVCOM è un progetto **indipendente, gratuito e non ufficiale**:
non è approvato né supportato da Roberts Space Industries o Cloud Imperium Games. Nel repository non c'è
grafica né modelli del gioco. `telemetria/static/qrcode-generator-1.4.4.js`: Kazuhiko Arase, licenza MIT.
