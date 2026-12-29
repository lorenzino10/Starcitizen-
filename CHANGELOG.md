# Registro delle modifiche

## App NAVCOM P50 (Android) — app.1

- Nuova app per il tablet **TECLAST P50** (`android/`): tutto NAVCOM dentro l'APK con i dati dell'ultima pubblicazione, funziona anche a PC spento.
- Con il PC acceso sullo stesso Wi-Fi trova da sola il ponte (porta 8765) e porta dati dal vivo, plancia e tasti; la prima volta chiede la parola.
- Voce degli allarmi con la sintesi vocale del tablet, backup in `Download/NAVCOM`, incolla dagli appunti, link esterni nel browser.
- Costruita da GitHub Actions (`android.yml`), l'APK sta nelle Release del repository.

## 4.12.0-web — ☠ BASI NEMICHE

- Nuova scheda **☠ BASI NEMICHE** nel menu principale: **28 basi** a terra di Stanton, Pyro e Nyx, tutte quelle che i file di gioco 5.0 permettono di riconoscere.
  - **✖ OSTILI**: comandate da XenoThreat (Shadowfall, Last Ditch, Stonetree, Scarper's Turn): i loro PNG ti sparano di serie.
  - **☠ NEMICI IN MISSIONE**: nessuno le comanda, ma ci sono missioni per ripulirle (Farro Data Center, Lazarus Transport Hub, OLP di Daymar e Aberdeen, avamposti abbandonati di Pyro IV e V…). Le basi gemelle stanno in una scheda sola, con un tasto mappa per ognuna.
  - **⚠ DIPENDE DA TE**: avamposti degli Headhunters, neutrali di serie, ostili con reputazione bassa.
  - **⚔ ZONE CONTESE** a parte: Ruin Station, Checkmate e Orbituary **non sono basi nemiche** (ci commerci e scarichi); dentro hanno un'area chiusa dove si spara sempre.
- Niente stazioni nell'elenco delle basi nemiche.
- Per ogni base: **difficoltà ufficiale** del gioco (4 voti da 1 a 7) presa dalle missioni che ti mandano ad attaccarla, **nemici** per tipo (soldati, assalto ravvicinato, cecchini, tecnici, corazzati pesanti) e navi, **cosa c'è dentro** (bersagli delle missioni, servizi; porte, tessere e bottino delle zone contese dalla community), missioni con grado, tempo e ricompense, **DA SOLO** con un consiglio per le tue navi. Filtro per sistema.
- Ogni riquadro dice da dove viene il dato: FILE DI GIOCO, COMMUNITY (da verificare), STIMA NAVCOM, NON NEI FILE (torrette e contraerea).
- **🗺 MAPPA** apre ESPLORA direttamente sulla base (cambia sistema da sola).
- Dati: `web/tools/fetch_enemy.mjs` (nuovo passo del workflow Pages) scrive `data/enemy/bases.json`.

## 4.11.0-web — 📍 GUIDA: guidami alla nave e ai portoni

- Nuova scheda **📍 GUIDA** nel menu principale.
- **Automatico col ponte:** scrivi `/showlocation` nella chat del gioco e la posizione arriva da sola. Il ponte guarda gli appunti del PC una volta al secondo e tiene solo le righe `Coordinates: x:… y:… z:…`: il resto che copi non viene salvato né mandato. Senza ponte la incolli tu.
- **GUIDAMI ALLA NAVE:** accanto alla nave fai `/showlocation` e premi LA NAVE È QUI. Poi da dove sei: distanza (sulla superficie e in linea d'aria), più in alto o più in basso, e col ponte acceso "GIRA A DESTRA DI 28°" (dalla prua del gioco).
- A terra il punto gira col pianeta (stessa durata del giorno dell'ATLANTE, Stanton e Pyro; Nyx no, e lo dice). In volo vicino a un pianeta, fra un `/showlocation` e l'altro, la posizione è stimata con prua e velocità.
- Nello spazio la prua non basta (il gioco non manda beccheggio e rollio): distanza, più il luogo da puntare e di quanti gradi è fuori.
- **🎯 sono accanto: controlla:** rifai `/showlocation` vicino alla nave e NAVCOM ti dice lo scarto e quanto ha girato davvero il pianeta. È la prova della rotazione in gioco.
- **PORTONI:** per ogni stazione due tasti grandi, PORTONE A e PORTONE B, ognuno con due punti (FUORI a circa 500 m e SOGLIA). Prima ti porta a FUORI, poi dritto alla soglia. Ti avvisa se il portone è dall'altra parte della stazione. **⏳ ASPETTO L'ATC** ti manda in un punto vicino a tutti e due i portoni.
- Il frame di Pyro (ruotato di 85,23° fra le fonti) viene scelto da solo dal primo punto a terra e poi ricordato.
- Ponte: `posizione` nel flusso, `GET/POST /api/guida` (file telemetria/dati/guida.json, così PC e telefono vedono gli stessi punti).

## 4.10.0-web — ⚠ ZONE PERICOLOSE nel PIANO DI VOLO

- Nuovo riquadro **⚠ ZONE PERICOLOSE** sotto i contratti: segni dove ti hanno fermato. Tre modi: **su una rotta** (da → a, vale nei due versi), **in un posto** (stazione, base), **coordinate** (incolli /showlocation e scegli il raggio: 10.000 km, 100.000 km, 1 milione di km).
- Cosa è successo: interdizione, pirati, agguato al posto, altro; data, SCU persi e una nota. **＋1 ANCORA** se ti fermano ancora lì.
- Sulla tappa in corso c'è il tasto **⚠ MI HANNO FERMATO**: apre il modulo già compilato con la tratta che stai facendo (partenza → tappa).
- Il piano di volo ti avvisa con un riquadro rosso sulla tappa e una riga in cima: stessa rotta (anche al contrario), un bel pezzo della stessa strada, fermata o partenza da un posto segnato, passaggio vicino alle coordinate. I tratti fino ai gateway contano, il salto no.
- Conosce solo i pericoli che segni tu: niente server, niente condivisione. Col ponte acceso le zone passano nel registro del PC (`/api/pericoli`, `POST /api/pericolo`) e si vedono uguali su PC, tablet e telefono; a ponte spento restano in quel browser e passano appena si collega.

## 4.9.2-web — ESPLORA, IL POSTO (storia e riassunto del luogo)
- **📖 IL POSTO** in cima alla scheda di ESPLORA: un riassunto in italiano scritto solo con i dati presenti
  (cos'è e dove sta, giorno/notte e ora locale o durata del giorno, temperatura, aria, paesaggi, giurisdizione,
  armistizio, servizi) e la **storia** del luogo: la descrizione ufficiale nei file di gioco (CIG, in inglese),
  presente per 1.152 luoghi. Gli elenchi "Potential … Mineables/Harvestables/Creatures" sono separati in
  minerali, cose da raccogliere e creature.
- **Meteo**: resta N.D. con il motivo spiegato. Il gioco genera tempeste, nebbia e vento sul momento e nessuna
  fonte pubblica dati per luogo; la Wiki starcitizen.tools vieta la lettura automatica (robots.txt).

## 4.9.1-web — raggio traente in plancia

- PLANCIA: nuova pagina 📦 CARICO con ⬅ AVVICINA / ALLONTANA ➡ del raggio traente della nave (tractor_beam_vehicle_decrease/increase_distance, gli unici due comandi del traente che il gioco offre), più area di carico e porte. Lo stato del raggio il gioco non lo manda.

## 4.9.0-web — saldo sempre salvato, elenco navi in vendita

- Saldo: ogni saldo nuovo che il gioco manda (ponte acceso) entra subito nel portafoglio, senza aspettare il registro del ponte; quando la riga del ponte arriva si aggancia a quella, niente doppioni.
- NEGOZIO › **🚀 NAVI E VEICOLI IN VENDITA**: 182 modelli con prezzo aUEC (controllo del 27/12/2026), cosa fanno e dove costano meno; tabella dei 5 rivenditori (tocca una riga per filtrare), filtri navi/terrestri, "posso comprarla" / "mi manca poco" col tuo saldo.

## 4.8.0-web — 🅿 NAVI: dove sono parcheggiate le navi

- Nuova scheda **🅿 NAVI** nel menu principale: una scheda per nave con il posto dove l'hai lasciata, da quanto, lo stato (parcheggiata, nell'hangar, ferma nello spazio, distrutta da reclamare, gioco chiuso a bordo) e i posti di prima.
- Col ponte acceso si segna **da sola**: quando scendi dalla nave, quando il gioco si chiude con te a bordo, o se la nave crolla. Risalire e riscendere nello stesso posto non crea righe nuove.
- Nota per ogni nave (hangar, pad, piano): il gioco non dice il numero dell'hangar né del pad.
- Aggiungi o togli a mano. A ponte spento restano in questo browser e passano al ponte appena si collega.
- Ponte: tabella `parcheggi` nel registro, `/api/parcheggi` e `POST /api/parcheggio` (X-NAVCOM, come i tasti).

## 4.7.0-web — parola per il telefono, via QR e ologramma

- Telefono: niente più QR e Google Authenticator. Il ponte crea `telemetria/dati/parola.txt` (solo sul PC) con una parola; sul telefono la scrivi una volta e resta dentro 30 giorni. Cambi la parola nel file → tutti i telefoni la devono riscrivere. Maiuscole e spazi non contano; 5 tentativi sbagliati al minuto, poi pausa.
- Tolto il pulsante 📱 COLLEGA TELEFONO e la pagina /abbina.
- Ologramma 3D tolto del tutto: niente download del modello RSI, niente /api/modello, niente ship3d.js né OpenCTM.

## 4.6.3-web — tasti grandi e diario dei tasti

- Tasti grandi (72 px) su tutte le pagine della plancia, non solo NAVE; assistenze più alte.
- Il ponte scrive ogni tasto premuto e la risposta del gioco in telemetria/dati/tasti.log (solo sul PC), anche quando il telefono non è abbinato.

## 4.6.2-web — tocchi sulla plancia

- La plancia si ridisegnava a ogni dato del gioco (fino a 20 volte al secondo): un tocco col dito poteva finire su un tasto appena sostituito e andare perso (assistenze che "non cambiano mai"). Ora non si ridisegna col dito giù e al massimo 5 volte al secondo, e solo se è cambiato qualcosa.
- Simulatore: le assistenze cambiano davvero quando premi il tasto.

## 4.6.1-web — plancia ridisegnata

- Via MODO NAV, MODO SCM, CAMBIA MODO dalla pagina NAVE e "chiama il bersaglio" da COMUNICAZIONI (restano in ALTRO › TUTTI). VTOL resta.
- ENERGIA, COMUNICAZIONI e ALTRO grandi in alto, tasti della NAVE più grandi, barra in basso invariata.
- L'aspetto segue il costruttore della nave su cui sei: Anvil verde, Drake ambra squadrato, Aegis bianco/rosso, RSI azzurro. Simulatore con NAVE=ironclad/eclipse.

## 4.6.0-web — telemetria LIVE + 4.5.0 insieme

- Unite la 4.5.0 (scarico a stiva piena, casse da 32, Ironclad) e il lavoro di telemetria (LIVE, plancia Liberator, pulizia menu 4.4.1).

## 4.4.1-web — pulizia menu

- Tolte su richiesta di Lorenzo: MISSIONI (scheda, codice e test), MISSION CONTROL, LOGISTICS, DESTINAZIONI. Le ultime tre restano solo come archivio dati dietro le quinte: servono a MAPPA, NEGOZIO e PIANO DI VOLO.
- Tolti i pulsanti che portavano lì (MINING › missioni di mining, NEGOZIO › scheda negozio, MAPPA › scheda/missioni qui).

## 4.4.0-web (2026-12-21): 📡 LIVE, telemetria ufficiale di Star Citizen 5.0 (fase 1)
- **PONTE TELEMETRIA** (`avvia_telemetria.bat`, cartella `telemetria/`): programma Python sul tuo PC che legge
  l'**API Telemetry ufficiale** di Star Citizen 5.0 (gRPC su 127.0.0.1:2942, con la passphrase del gioco) e la
  passa a NAVCOM. **Solo lettura**: non chiama mai i comandi del gioco, niente memoria, niente file del client.
  Si riconnette da solo, spiega cosa manca (gioco chiuso, telemetria spenta, passphrase sbagliata).
- **Registro sul PC** (SQLite in `telemetria/dati/`, mai su GitHub): ogni salto quantum (da, verso, distanza,
  durata, carburante quantum usato, nave, completo o interrotto), ogni luogo visitato, ogni cambio di saldo.
- **📡 LIVE** (menu principale): dove sei (catena di nomi del gioco abbinata ai luoghi NAVCOM), quantum in corso
  con ETA e distanza vere, autonomia col consumo misurato sui tuoi salti, contratto tracciato con scadenza,
  nave (scafo, scudi per faccia), **DIARIO VOLI**.
- **PIANO DI VOLO con il ponte acceso**: partenza presa da dove sei, nave presa da quella che piloti (stiva e
  drive di serie), tappa evidenziata quando ci arrivi e **segnata fatta da sola quando riparti in quantum**
  (ANNULLA sempre disponibile), avviso carburante sul giro, **tempi quantum tarati** sui tuoi salti veri
  (mediana su almeno 3 salti completi oltre 1 Gm). Tutto disattivabile dalle spunte.
- **Telefono**: `avvia_telemetria.bat telefono` apre il ponte alla rete di casa. Il ponte serve tutto NAVCOM e
  chiede un **codice Google Authenticator** (abbinamento col QR solo dal PC, `/abbina`; telefono ricordato 30
  giorni; 5 tentativi al minuto). Dal PC stesso non serve codice.
- **Prova senza gioco**: `avvia_telemetria.bat prova` usa un simulatore con un giro Port Tressler → ARC-L1 →
  Area18 → Everus Harbor → Lorville.
- **Fase 2, soldi veri**: il **PORTAFOGLIO** si aggiorna da solo col saldo del gioco (badge "📡 dal gioco";
  i movimenti scritti a mano restano). Ogni movimento ha un **motivo dedotto**: paga del contratto tracciato,
  rifornimento, riparazione, spesa. In LIVE la sezione **💰 CONTI**: netto e aUEC/ora della sessione e di
  oggi, barre degli ultimi 7 giorni, contratti pagati con media, spese per motivo. Con il ponte acceso
  INCASSA nel PIANO DI VOLO non somma più la paga una seconda volta.
- **Fase 3**: LIVE diviso in schede (SITUAZIONE, PLANCIA, CONTI, DIARIO, ALLARMI, SCATOLA NERA, LAG, CARRIERA).
  - **🚀 PLANCIA**: ologramma 3D (WebGL2) con lo scafo colorato dalla salute, guscio scudi a 4 facce, lampo
    rosso quando ti colpiscono, 10 spie, alimentazione, assistenze. Il modello è l'ologramma ufficiale RSI
    (OpenCTM) che il ponte scarica **sul tuo PC** in `telemetria/cache/modelli` (mai nel repository);
    altrimenti una sagoma generica. Decoder OpenCTM/LZMA di Juan Mellado (MIT) in `web/vendor/openctm-js`.
  - **Tasti comando** (luci, porte, carrello, limitatore, ping...): spenti di serie. Si accendono solo con
    `avvia_telemetria.bat comandi` e "Game Telemetry Actions" nel gioco. Un tuo clic = un'azione; scudi e
    motori vanno premuti due volte. Gli allarmi non mandano mai comandi.
  - **🔔 ALLARMI** a voce (italiano) e con suono: scudo per faccia, scafo, colpi, missili, carburante,
    autonomia del piano, CrimeStat, armistizio, arrivo del quantum, scadenza del contratto. Gruppi spegnibili.
  - **⬛ SCATOLA NERA**: il ponte tiene sempre gli ultimi 2 minuti (2 campioni al secondo) e li salva quando
    muori, finisci a terra o la nave crolla; grafico scafo/scudi/velocità con colpi ed eventi.
  - **📶 LAG**: FPS tuoi e del server, ping, pacchetti persi, GPU/CPU; dice se è colpa del server, della rete o del PC.
  - **🏆 CARRIERA**: ore, salti, Gm, guadagni, luoghi e rotte più fatte, giornata migliore.
  - Ponte: CORS con credenziali sistemato (dal sito pubblicato le richieste al ponte venivano bloccate).
- Limiti del gioco: niente coordinate XYZ, solo il contratto tracciato, niente cargo in SCU, una sola
  percentuale di scafo. Schema `sc.game.telemetry.v1` dell'SDK 5.0.0: a ogni patch può cambiare.
## 4.5.0-web (2026-12-26): CASSE DA 32 e Ironclad
- **Cassa più grande** per ogni contratto (modulo ✎ e IMPORTA DA FOTO: 32 "mega", 24, 16, 8, 4, 2, 1, oppure
  "non so"). Dalla foto si legge solo se il testo la scrive ("contenitori fino a 32 SCU").
- **Le casse contano**: con la Drake Ironclad il piano controlla che le casse entrino davvero nelle griglie dei
  file di gioco (davanti 2 × 7,5×25×7,5 m da 720 SCU, dietro 2 × 7,5×12,5×7,5 m da 360, 5 secure da 8). La
  cassa da 32 è lunga 10 m e va solo per il lungo: ne entrano al massimo **54 (1.728 SCU, non 2.200)**. Se non
  ci stanno, il piano ti manda a scaricare prima. Stesso controllo per la C2 (20 casse da 32).
- **Ordine**: resta il giro più veloce con meno fermate (un luogo si visita una volta per tutti i contratti).
  A parità quasi esatta vince l'ordine che carica **prima le casse da 32**; a ogni fermata le casse grandi sono
  in cima all'elenco, con le casse stimate di ogni ritiro.
- **Drake Ironclad** è la nave di partenza (anche sui piani già salvati, una volta sola: poi resta la tua scelta).
  Se scrivi in STIVA un numero diverso da 2.200 (carico oltre la griglia) le griglie non si usano e contano solo
  gli SCU.

## 4.4.0-web (2026-12-26): SCARICO AUTOMATICO a stiva piena
- **Scarico automatico** nel PIANO DI VOLO (prende il posto di "rispetta la stiva"): quando a bordo arrivi alla
  soglia scelta (stiva piena, 95%, **90%** di serie, 85, 80, 75%) o il prossimo ritiro non entra, il piano ti
  manda a scaricare e poi torni a caricare. La tappa è segnata in rosso **🟥 VAI A SCARICARE** con quanto hai a
  bordo e il perché. Esempio Drake Ironclad 2.200 SCU: tre ritiri e sei a 2.000 → vai a scaricare.
- **IMPORTA DA FOTO** chiede subito **CON CHE NAVE?**: nave, stiva e scarico automatico sono gli stessi della
  barra in alto, e sotto vedi la soglia in SCU e quanta merce hanno i contratti.
- Gli SCU di ogni ritiro restano stime finché non scrivi quelli veri e premi FATTO: il piano si ricalcola e, se
  hai caricato più del previsto, la tappa dopo diventa lo scarico.
- Carichi oltre la griglia? Scrivi in STIVA quanto ci metti davvero: la soglia si calcola su quel numero.
  Lo scarico automatico si accende una volta da solo sui piani già salvati; se lo spegni resta spento.

## 4.3.0-web (2026-12-21): IMPORTA DA FOTO, PORTAFOGLIO, NEGOZIO
- **📷 DA FOTO** nel PIANO DI VOLO: trascini, scegli o incolli le foto dei contratti, anche fatte col telefono
  al monitor. NAVCOM legge merce, SCU, consegna, ritiri e paga, li abbina ai luoghi dei file di gioco e ti mostra
  una scheda da controllare: quello che non è sicuro resta evidenziato, niente entra nel piano senza il tuo ✓.
  Riconosce i doppioni, i gateway con l'indicazione "(Pyro→Nyx)", le consegne già iniziate e i contratti con
  più consegne.
- **Più foto della stessa missione**: le foto scelte insieme (o aggiunte con "📷 aggiungi un'altra foto") si
  uniscono in un solo contratto; i numeri letti in modo diverso fra le foto restano evidenziati.
- Lettura **locale** (Tesseract dentro il sito, gratis, offline) con soglia adattiva in due passaggi: legge le
  foto ravvicinate del telefono (prova sulle 8 foto del 20/12: 6 lette, le 2 da lontano no). SCU e paga a volte
  escono sbagliati: vanno controllati. La lettura AI con chiave propria resta facoltativa, nascosta in
  "Altre opzioni".
- **💰 PORTAFOGLIO**: saldo aUEC scritto a mano; ogni contratto consegnato ha **INCASSA**, che aggiunge la paga.
  Registro movimenti con annulla. Il saldo è salvato nel browser: PC e telefono hanno ognuno il suo.
- **💰 NEGOZIO** (menu principale): cosa puoi comprare con il saldo, nel posto dove costa meno: navi, armi delle
  navi, missili/siluri/bombe, componenti, armi personali, armature, mining. Filtri "posso comprare",
  "mi manca poco", sistema, ricerca anche in italiano. Prezzi segnalati dalla community (UEX) con la data;
  i prezzi delle navi nei concessionari arrivano dal prossimo aggiornamento notturno del sito.

## 4.2.0-web (2026-12-20): tutte le navi, stiva libera
- **NAVE**: elenco di tutte le 235 navi dei file di gioco (anche Anvil Liberator). Scegliendo una nave si
  prendono stiva e drive quantico di serie (Liberator: 400 SCU, Pontes; M2/A2: Pontes; C2: Kama).
- **Stiva libera** (di serie): l'ordine delle soste non dipende più dalla stiva, perché in gioco si carica anche
  oltre. Se il carico supera la stiva compare solo un avviso. Spunta "rispetta la stiva" per tornare al piano che
  scarica a metà giro.

## 4.1.0-web (2026-12-20): PIANO DI VOLO sul tempo
- L'ordine delle tappe ora è scelto sul **tempo totale**, non sulla distanza: quantum (modello a due stadi con
  velocità, ingaggio e accelerazioni del drive dai file di gioco; C2/M2/A2: **Kama** di serie), spool,
  allineamento, salti fra sistemi, discesa e risalita dai pianeti, sosta a ogni fermata.
- Ogni tappa mostra **orario di arrivo** e durata del viaggio; in alto durata totale e ora di fine.
  "↻ ricalcola adesso" e ogni ✓ FATTO ripartono dall'ora attuale.
- **Luoghi a terra** (città, basi): girano col pianeta. La posizione usata è quella all'orario di arrivo
  (rotazione reale, stessa fonte dell'ATLANTE 3D), con ora locale e giorno/notte all'arrivo. Stazioni e punti di
  Lagrange sono fermi: in Star Citizen i pianeti non orbitano.
- ⏱ TEMPI: drive (58 dai file 4.10.3), minuti di sosta, discesa+risalita, salto, secondi di allineamento.
  Sono stime da adattare ai tuoi tempi reali; la durata del tunnel di salto non è nei file.

## 4.0.0-web (2026-12-20): PIANO DI VOLO, MISSIONI per mestiere, MINING, menu semplice
- **🧭 PIANO DI VOLO** è la nuova schermata di apertura. Scrivi i contratti accettati (merce, SCU totali, dove
  consegnare, luoghi di ritiro) e NAVCOM ordina le tappe per fare meno strada: a ogni fermata dice dove andare
  (distanza QT), cosa **caricare**, cosa **scaricare** e quanto è piena la stiva. Se la merce non entra tutta
  (es. 1.130 SCU su una C2 da 696) il piano scarica a metà giro e poi riparte.
- Il gioco mostra solo il totale del contratto: gli SCU dei singoli ritiri sono **stimati** (parti uguali, ≈).
  Alla tappa scrivi quanti SCU hai caricato davvero e premi **✓ FATTO**: il resto del piano si ricalcola da lì.
  **↶ ANNULLA ULTIMO FATTO** torna indietro (30 passi).
- Cambio di sistema dai gateway, con il salto contato. Distanze in linea retta, ostacoli non controllati.
- Esempio pronto: i 5 contratti Red Wind Linehaul del 20/12 (Carbon e Potassium per Ruin Station, Pyro).
- **📋 MISSIONI**: una pagina per ogni mestiere (trasporto, consegne, cacciatore di taglie, mercenario, mining,
  recupero, indagini, servizi, prioritarie, raccolta, corse, Wikelo, altro) con il numero di missioni. Ricerca
  libera su titolo, compagnia, merce e sistema ("carbon pyro", "red wind"), filtro sistema e legali/illegali.
  Raggruppa per **raggio** (interstellare, stellare, planetaria, locale: dai file, o dedotto dai luoghi quando
  sono tutti attorno allo stesso pianeta), per sistema o per compagnia. Un tocco apre i dettagli (grado,
  reputazione, cassa massima, tempo limite, rischio, attesa).
- **⛏ MINING**: *Dove trovo un minerale* (luoghi, mezzo NAVE/ROC/A MANO, quante rocce lo contengono, % massima,
  tipo di roccia) e *Cosa trovo in un luogo* (rocce per mezzo con frequenza e composizione). Dati dai file di
  gioco (scunpacked resources/locations.json + resources.json, 62 luoghi, 33 minerali), scritti dal workflow in
  `data/atlas/mining.json`. Niente prezzi (nessuna fonte collegata) né coordinate delle rocce (le genera il gioco).
- **5.0**: il gioco è alla 5.0 (Nyx I) ma i file estratti pubblici sono ancora alla 4.10.3; le pagine lo dicono
  e il sito si aggiorna da solo appena escono.
- **Menu semplice**: in vista solo PIANO DI VOLO, MISSIONI, MINING, MAPPA. Il resto (anche MISSION CONTROL) sta in **☰ ALTRI STRUMENTI**
  (scelta ricordata). PUNTI PERSONALI e ROTTE SALVATE tolti dal menu: i dati restano salvati e nel backup.

## 3.4.0-web (2026-11-26): ESPLORA e RESET SCELTE
- **🔭 ESPLORA** (barra in alto): solo la mappa 3D a tutto schermo. Una ricerca ("Dove vuoi andare?") su
  pianeti, lune, stazioni, basi, POI e tuoi punti di tutti i sistemi; alla selezione la mappa vola sul luogo e si
  apre la scheda: ora locale (o durata del giorno per pianeti e lune), temperatura, aria respirabile, gravità,
  atmosfera, meteo e visibilità, poi ambiente, pericoli e sopravvivenza, sicurezza e giurisdizione, servizi,
  posizione (coordinate, lat/lon, raggio, rotazione, marker QT) e descrizione dei file di gioco. Niente missioni,
  contratti, filtri o linee. Esc o ✕ ESCI per tornare; la scelta è ricordata e `…/#esplora` apre direttamente lì.
- **Meteo e visibilità: N.D. dichiarato.** Nessuna fonte collegata li pubblica (file di gioco, starmap.space, UEX,
  Wiki): la scheda lo dice invece di inventare. Le voci senza dati sono raccolte in fondo a ogni sezione.
- **Gravità 1 g** mostrata "da verificare": è il valore predefinito di starmap.space per molti corpi.
- **⟲ RESET SCELTE** (barra in alto): finestra con cosa viene azzerato e cosa no. *Scelte di visualizzazione e
  filtri* (predefinito) e *Viaggio in corso* (facoltativo: dove sei, destinazione, ultima rotta, recenti). Mai
  toccati: DATABASE PUNTI, rotte, contratti, reputazione, flotta, note, preferiti, visite, copie offline.
  Prima di azzerare salva una copia: **↶ ANNULLA L'ULTIMO RESET** rimette tutto com'era.
- Layout HONOR V5: in ESPLORA ricerca e comandi su due righe a tutta larghezza, scheda a destra riducibile (▾).

## 3.3.0-web (2026-11-20): SITUAZIONE
- **SITUAZIONE** in cima alla scheda del luogo dell'ATLANTE: ora locale (giorno/notte, minuti all'alba o al
  tramonto), temperatura esterna min … max, aria respirabile, fazione che controlla la zona e **rapporto con te**
  (ALLEATO / NEUTRALE / A RISCHIO / OSTILE / NON NOTO). "⛶ SITUAZIONE COMPLETA" apre la schermata intera con
  armistizio, multa base, merce rubata tollerata, respawn, casco e il perché del rapporto.
- **La mia reputazione**: scegli il grado (scala dei file di gioco) o scrivi il numero letto nel mobiGlas, il
  CrimeStat e, se in gioco ti trattano diversamente, "come ti tratta in gioco" (vince sul calcolo). Il rapporto
  si ricalcola subito. È lo stesso profilo di MISSION CONTROL: quello che salvi da una parte vale anche nell'altra.
- Fazioni dai file di gioco (75: tipo, reazione predefinita, gradi con reputazione minima) aggiunte allo
  snapshot delle destinazioni. La soglia del grado ostile **non** è nei file: sotto il primo grado il rapporto è
  A RISCHIO, non OSTILE, finché non lo vedi in gioco. I rapporti fra fazioni non sono nei file e non sono mostrati.
- Layout HONOR V5: riquadri a due colonne e schermata SITUAZIONE a tutto schermo.

## 3.2.0-web (2026-11-20): ATLANTE 3D v2
- WebGL2 con profondità vera, rotazione reale dei pianeti (◷ Adesso), ora locale, layout HONOR V5. Dettagli in
  [docs/ATLAS.md](docs/ATLAS.md).

## 3.1.0-web (2026-11-18): FLOTTA
- **Nave di serie: Crusader C2 Hercules Starlifter** (696 SCU in due griglie, cassa massima 32 SCU, dai file di
  gioco 4.10.2). La Centaurus non è più predefinita: se era ancora quella di serie passa alla C2, una nave
  scelta da te resta. Anche LOGISTICS ha la C2 come nave di serie (stessa regola: solo se i valori non erano
  stati toccati).
- **LA MIA FLOTTA** nella PLANCIA (tasto FLOTTA accanto a "Nave attiva"): flotta iniziale C2 + MISC Prospector.
  Aggiungi mezzi dai file di gioco (navi e 38 veicoli di terra, tipo riconosciuto: veicolo a ruote, tank) o a
  mano con nome, tipo, stiva e cassa massima (solo se le conosci: un valore non valido resta "n.d."). USA rende
  attivo un mezzo; MISSION CONTROL e il piano cargo usano la sua stiva.
- Prospector, ROC e tank risultano **senza stiva cargo** nei file: il minerale non è cargo e NAVCOM non lo inventa.
- Corretto: l'avviso di sistema incoerente della plancia restava visibile come barra vuota.

## HERCULES · Piano di carico 1.0.0 (2026-11-18)
Programma separato in `web/hercules/` (sul sito: `/hercules/`, link dalla barra di NAVCOM). Dettagli in [docs/HERCULES.md](docs/HERCULES.md).
- Griglie reali C2 (480 + 216 SCU), M2 (360 + 162), A2 (216) e casse 1–32 SCU dai file di gioco 4.10.3.
- Inserisci tappe in ordine di consegna e casse per taglia: il programma mette l'ultima consegna in fondo e la
  prima vicino alla rampa, verificando che ogni cassa possa uscire senza spostare quelle delle tappe dopo.
- Vista 3D, piani dall'alto (dalla rampa), "mostra dopo la tappa N", sequenza di carico eseguibile, scarico
  tappa per tappa con eventuali spostamenti dichiarati, copia del piano come testo.

## 3.0.1-web (2026-11-13): PLANCIA coerente
Correzioni dopo la prova di Lorenzo: sistema, posizione e destinazione si contraddicevano.
- **DOVE SEI** e **DESTINAZIONE** in evidenza nella barra della PLANCIA; il luogo si cambia direttamente lì
  (stessa ricerca di MISSION CONTROL, XYZ del luogo nei dati). Tolti i chip "NAVCOM" e "Sistema".
- **Un solo sistema di lavoro**: impostando la posizione, il selettore SISTEMA in alto (PIANIFICATORE e ATLANTE)
  passa al suo sistema; all'avvio vale il sistema della posizione. Se in alto o nell'ATLANTE scegli un altro
  sistema, la plancia lo segnala e chiede: "sono in X: scelgo dove" oppure "sono ancora a Y".
- **Mappa**: si apre sempre su "dove sei" (la scelta manuale non viene più ricordata fra le sessioni), con
  "↺ torna a …" quando guardi un altro sistema.
- **Destinazione**: mostra da dove è stata impostata (ricerca, mappa, DESTINAZIONI) e quando, avvisa se è in un
  altro sistema; clic sul nome la mostra su mappa e pannello, ✕ la toglie.
- **Scheda missione** della plancia più leggibile: pool riassunti ("variabile — N località possibili",
  VISUALIZZA POSSIBILITÀ), offerta in N località, fonte e UUID in DATI TECNICI.

## 3.0.0-web (2026-11-13): MISSION CONTROL ripensato
Dettagli in [docs/MISSION_CONTROL.md](docs/MISSION_CONTROL.md). Stesso motore, stesso database, stessi dati personali.
- **Interfaccia in sei passi**: dove sono → tipo di missione → quali posso cercare → quali mi interessano →
  raggruppamento → percorso. Dettagli solo su richiesta.
- **Barra superiore** con località, regione, sistema, nave, missioni trovate, filtri avanzati, profilo e modalità.
  La posizione resta separata dal sistema dell'ATLANTE.
- **Sei categorie** (TRASPORTI, CONSEGNE, BOUNTY HUNTING, MERCENARY, INVESTIGAZIONI, ALTRE) e filtri di viaggio per i
  trasporti; le destinazioni dinamiche restano "da confermare".
- **Schede** POSSIBILI QUI / CATALOGO / VISTE / ACCETTATE / COMPLETATE / EVENTI al posto di "OFFERTE".
- **Righe compatte** con varianti raggruppate ed espandibili; pool riassunti ("ritiro variabile (17)").
- **Dettaglio laterale ridimensionabile**: VISUALIZZA POSSIBILITÀ per i pool, DATI TECNICI richiudibili.
- **LA MIA SPEDIZIONE** sempre visibile e **RAGGRUPPA E PIANIFICA** con risposta in sette punti.
- **Modalità SEMPLICE** (predefinita, ricordata) e **AVANZATA** con tutti i filtri e i dati della 2.1.
- Correzione: MASSIMO GUADAGNO non penalizza più le ricompense dinamiche.
- Test: 8 nuovi (MC-20..MC-26, MC-R2 sui dati reali), 237 in totale (227 superati, 10 todo, 0 falliti).

## 2.1.0-web (2026-11-13): MOBIGLAS MISSION CONTROL
Dettagli, fonti e campi reali/parziali/inconoscibili in [docs/MISSION_CONTROL.md](docs/MISSION_CONTROL.md).
- **Nuova scheda 📟 MISSION CONTROL**: posizione dalla PLANCIA o scelta a mano (luogo, corpo, sistema, punto XYZ),
  raggio *luogo / corpo / sistema*, relazione DA / VERSO, categorie stile mobiGlas calcolate da NAVCOM, schede
  OFFERTE / VISTE / ACCETTATE / STORICO / PRIORITY-EVENTI, dettaglio a destra, selezione e piano in basso.
- **Regione**: offerta "a New Babbage" distinta da "nella regione microTech"; il luogo d'offerta non diventa mai il ritiro.
- **Disponibilità**: CATALOGATA / COMPATIBILE CON LA REGIONE / POTENZIALMENTE ACCESSIBILE / NON ACCESSIBILE;
  VISIBILE, ACCETTATA, COMPLETATA, FALLITA solo per le tue registrazioni. Nessun "disponibile adesso".
- **Titoli**: stato verificato / risolto / dinamico / assente, nome interno separato, mai tradotti.
- **Mission Database**: requisiti completi dai file (grado minimo e massimo con reputazione, prerequisiti con i titoli
  delle missioni richieste, CrimeStat, cooldown) e luoghi degli obiettivi per bounty, mercenari e indagini.
- **PLAYER PROFILE** locale (fazioni, gradi, certificazioni, completate, CrimeStat): i gradi non registrati non sono presunti.
- **RAGGRUPPA MISSIONI** per partenza, ritiro, destinazione, destinazioni vicine, sistema, direzione interstellare;
  ottimizzazione MASSIMO GUADAGNO / MINIMO TEMPO / MIGLIORE EFFICIENZA col motore di stacking esistente;
  bounty e mercenari restano attività separate; ogni valore del riepilogo dichiara la sua origine.
- **Navigazione**: CALCOLA ROTTA (fra sistemi via gateway), MOSTRA SULLA MAPPA, AGGIUNGI AL PIANO; pulsanti
  MISSIONI DA QUESTA LOCALITÀ nella PLANCIA e Missioni da/verso qui nell'ATLANTE.
- **Registro**: offerte viste nel mobiGlas registrate dal modello, con contratto LOGISTICA se compili gli SCU.
  ACCETTATA aggiorna solo NAVCOM. OCR degli screenshot non implementato.
- **Dati personali**: nuove chiavi meta `mcRecords` e `playerProfile`, nessuna modifica dello schema; incluse nel
  BACKUP COMPLETO (ripristino per unione, il profilo locale già compilato non viene sovrascritto).
- **Correzione**: un grado massimo con grado minimo iniziale (reputazione 0) ora viene controllato.
- Test: 20 nuovi (MC-1..MC-19, MC-R sui dati reali), 229 in totale (219 superati, 10 todo già presenti, 0 falliti).

## 2.0.0-web (2026-11-12): COMMAND BRIDGE e MISSION DATABASE 2.0
Dettagli, fonti valutate, confronto dei conteggi e limiti in [docs/MISSIONS.md](docs/MISSIONS.md).
- **Command Bridge** (nuova home al posto della PLANCIA):
  - Striscia in alto con nave, sistema, posizione, destinazione, stato della rotta e versione dei dati; scheda nave espandibile.
  - Mappa centrale col motore dell'ATLANTE: corpi, stazioni, posizione, destinazione, tratta QT del pianificatore, missioni selezionate. La geometria reale è distinta da quella schematica, con legenda.
  - Pannello contestuale: prossimo salto, distanza, interruzione QT, avvisi; pulsanti CALCOLA ROTTA, APRI DESTINAZIONE, PREPARA SPEDIZIONE. Senza destinazione mostra ricerca e suggerimenti.
  - Barre MISSIONI / CARGO / ATTIVITÀ.
  - Navigazione raggruppata in OPERAZIONI / NAVIGAZIONE / ARCHIVI: tutte le 12 schede restano.
- **Mission Database 2.0**:
  - Fonti: Star Citizen Wiki API come primaria (versione LIVE, gruppi di varianti), scunpacked come secondaria.
  - Copertura: 4.197 modelli rilasciati di tutte le categorie, contro i 1.520 di solo trasporto di prima.
  - Pipeline giornaliera in GitHub Actions con catalogo versionato, validazione, diff, storico e fallback allo snapshot precedente, sempre dichiarato.
  - Nel browser: copia locale in IndexedDB e riga di provenienza sempre visibile (versione, build, fonte, data, numero di modelli).
  - Classi CATALOGATA / POTENZIALMENTE DISPONIBILE / OSSERVATA NEL MOBIGLAS / OSSERVAZIONE STORICA / ACCETTATA / COMPLETATA / FALLITA. Nessun "disponibile ora".
  - Ricerca missioni con DA / VERSO / TIPO / RICOMPENSA MINIMA / NAVE / CARICO / RISCHIO; tratte certe separate da quelle variabili; missioni interstellari attraverso la rete dei salti.
  - Stacking dal Command Bridge: le tratte fra sistemi passano dai gateway, con distanze reali e tempo nel tunnel lasciato vuoto.
  - Registrazione di un contratto visto nel MobiGlas partendo dal modello, con screenshot facoltativo e avvisi sulle incongruenze.
  - ATLANTE: nuova sezione "Compatibili con le missioni selezionate" nella scheda della stazione.
- **Correzioni**: le missioni interstellari assegnate a un solo sistema scendono da 32 a 2 (i due rimasti hanno pool davvero vuoti).
- **Dati personali**: nessuna migrazione dello schema. Punti, rotte, piani cargo, missioni personali, annotazioni e preferenze restano intatti.
- Test: 13 nuovi (MD-1..MD-12), 213 in totale (203 superati, 10 todo già presenti, 0 falliti).

## 1.0.0-web (2026-11-12): PLANCIA, mappe a livelli e ricerca universale
Nuova home **⌂ PLANCIA** (Command Dashboard). Dettagli, fonti valutate e lacune in [docs/DASHBOARD.md](docs/DASHBOARD.md).
- **Barra di stato**:
  - Mostra versione, sistema, nave, posizione, destinazione, ora locale e la data di ciascuna fonte dati.
  - Nessun indicatore di connessione o telemetria.
- **Posizione attuale**:
  - Si imposta con INCOLLA /SHOWLOCATION, rispettando il permesso degli appunti, oppure a mano.
  - Mostra corpo e marker QT più vicini, ora della lettura e origine; senza dati, POSIZIONE NON IMPOSTATA.
  - Pulsante per salvarla nel DATABASE PUNTI.
- **Mini mappa** con posizioni reali, in due viste: dintorni o intero sistema. Mostra posizione, destinazione e ultima rotta; la quota Z non è rappresentata ed è dichiarato. Un clic apre l'ATLANTE.
- **Nave**:
  - Predefinita: RSI Constellation Mk V Centaurus; si può scegliere tra tutte quelle dei file di gioco.
  - Mostra produttore, ruolo, cargo, serbatoi, autonomia e velocità QT, componenti di serie e dimensioni, più le tue note.
  - Nessuno stato di carburante, scudi o danni.
- **Rotta attiva e destinazione**:
  - Il riepilogo arriva dal PIANIFICATORE senza ricalcoli: percorso QT, salti, uscite, residuo, stato di verifica.
  - La distanza è in linea retta solo nello stesso sistema.
  - APRI PIANIFICATORE usa la posizione come partenza se il sistema è lo stesso.
- **Ricerca universale**: luoghi, punti personali, servizi, negozi, articoli, merci e minerali, ciascuno con il tipo indicato.
- **Accesso rapido**:
  - Città, stazioni, avamposti, negozi, ospedali, raffinerie, mining: solo luoghi documentati, con il motivo.
  - Collegamenti a pianificatore, ricerca inversa, database, mappe, rotte salvate e preferiti.
- **Attività recente**: destinazioni consultate, rotte salvate, punti modificati, preferiti e visite (solo quelle confermate da te).
- **DESTINATION INTELLIGENCE**:
  - Nuova sezione "Struttura e negozi" in vista **schematica** dichiarata: luoghi figli dalla starmap e negozi raggruppati per l'area scritta nel nome del terminale UEX.
  - Scheda negozio con POSIZIONE INTERNA NON DOCUMENTATA e MOSTRA SULLA MAPPA, che porta al luogo che contiene il negozio.
  - Nuovi pulsanti nella scheda: 🎯 Imposta destinazione, ☆ preferito, ✓ Segna come visitata.
- **Navi**: aggiunti produttore, dimensioni, velocità QT e componenti di serie dai file di gioco.
- **Dati personali**: lo stato della plancia sta in chiavi separate dello stesso archivio. Schema invariato, nessun punto toccato. Backup con "Esporta stato plancia (JSON)".
- La PLANCIA è la scheda iniziale; l'ATLANTE resta a un clic.
- Test: 16 nuovi test sintetici, 190 in totale.

## 0.9.2-web (2026-11-12): luoghi sovrapposti nell'ATLANTE
- Clic su un gruppo di luoghi praticamente nello stesso punto (es. Megumi Refueling e un tuo punto personale P6 L5, a pochi metri): prima la mappa zoomava all'infinito senza aprire nulla, ora compare l'elenco per scegliere quale aprire.

## 0.9.1-web (2026-11-12): ATLANTE e selettore SISTEMA allineati
- Il selettore SISTEMA in alto ora cambia anche l'ATLANTE, e viceversa (link Stanton · Pyro · Nyx o ricerca di un luogo in un altro sistema). All'avvio l'atlante si apre sul sistema del selettore.
- Colore della stella per sistema nella grafica 3D (solo resa: Pyro rossastra, Nyx violacea).

## 0.9.0-web (2026-11-09): ATLANTE in WebGL
- **Grafica 3D** nell'ATLANTE con WebGL scritto da zero (nessuna libreria, nessun CDN): cielo stellato, stella con corona, pianeti e lune come sfere illuminate dalla stella (lato notte, atmosfera, luci di ArcCorp), giganti gassosi a bande, orbite di pianeti e lune.
- Le superfici sono **illustrative** (procedurali): non sono texture del gioco né dati. Posizioni e raggi sono quelli reali; con la scala compressa le sfere non vengono disegnate.
- Marker ed etichette restano sopra, nel canvas 2D, e diventano discreti quando la sfera è abbastanza grande: selezione, gruppi, linee delle missioni e distanze invariati.
- Interruttore **Grafica 3D** nella barra (ricordato); se il browser non ha WebGL resta la mappa 2D completa.

## 0.8.1-web (2026-11-09): correzioni DESTINATION INTELLIGENCE
- Filtro dei negozi: il testo non si scrive più al contrario (il campo veniva ridisegnato a ogni tasto e il cursore tornava all'inizio).
- Ricerca articoli anche in italiano: "fucile" trova i Rifle, "casco" gli Helmet, "caricatore" i Magazine e così via (i nomi UEX sono in inglese).
- Il luogo scelto nell'ATLANTE è già aperto quando passi a DESTINATION INTELLIGENCE (se nel frattempo non ne hai aperto un altro lì).

## 0.8.0-web (2026-11-09): DESTINATION INTELLIGENCE
Nuova scheda **📚 DESTINATION INTELLIGENCE**, enciclopedia operativa delle destinazioni. Fonti, matrice campo → fonte, collaudo e lacune in [docs/DESTINATIONS.md](docs/DESTINATIONS.md).
- **Ricerca universale** su sistemi, corpi, stazioni, città, avamposti, POI, luoghi UEX e punti del DATABASE PUNTI (anche senza XYZ), con abbreviazioni (NB, A18, LV…), numeri romani, omonimi segnalati e sistema · corpo · tipo sempre visibili.
- **Scheda**: riepilogo a riquadri, poi ambiente e sopravvivenza (esterno solo in superficie, interno solo per strutture, punto XYZ classificato rispetto al corpo più vicino), sicurezza (armistizio mai dedotto dal livello di sicurezza, giurisdizione ereditata e dichiarata), hangar e servizi distinti per fonte e mai ereditati, negozi con filtri, merci, mining (aree di spawn, non giacimenti), preparazione spedizione per nave (documentato / consigli / dati mancanti), collegamento al pianificatore.
- **Strumenti**: CERCA ARTICOLO e DOVE POSSO VENDERE con distanze reali nello stesso sistema e RAGGIUNGI DESTINAZIONE; prezzi sempre come segnalazioni datate, mai in tempo reale.
- **Integrazione**: ATLANTE → Scheda destinazione; PIANIFICATORE → INFORMAZIONI DESTINAZIONE; scheda → CALCOLA ROTTA. Algoritmi di navigazione e punti salvati invariati; annotazioni e collegamenti confermati salvati a parte.
- **Snapshot** generato in GitHub Actions da file di gioco (scunpacked), UEX Corp API 2.0 e starmap.space, senza chiavi; una fonte giù riusa l'ultimo snapshot e lo dichiara. Ogni dato con fonte, data/versione e stato.
- 16 nuovi test sintetici (172 in totale).

## 0.7.2-web (2026-11-08): scheda della base più semplice
Solo interfaccia della scheda ATLANTE: nessun cambiamento a dati, motore delle evidenze o navigazione.
- **Riepilogo in alto**: quattro riquadri CERTE · POSSIBILI · REGIONALI · ALTRE BASI; un clic apre la sezione e ci scorre sopra.
- **Predefinita "Tutte, con etichetta"** (prima VERIFICATE, che a una base mostrava spesso solo 2-3 missioni). Ogni riga resta etichettata CERTO / POSSIBILE / REGIONALE. Una scelta esplicita viene ricordata.
- **Righe compatte**: titolo, ricompensa, ⬆ ritiro → ⬇ consegna; tappe identiche raggruppate (×N), "qui" / "(anche qui)" per il luogo scelto; motivo e dettagli completi in "dettagli e motivo".
- Avviso con pulsante **Mostrale** quando il filtro illegali nasconde missioni del luogo.
- VOGLIO ARRIVARE A spostato in alto; azioni rinominate (Combina dati certi / anche possibili, Perché questi numeri?); dati del luogo e azioni secondarie in un riquadro chiudibile.
- Pannello destro più largo (520 px, 440 sotto i 1400 px) e mappa più alta.

## 0.7.1-web (2026-11-08): LOCATION INTELLIGENCE estesa
Correzione della scheda ATLANTE: una base non mostrava le missioni che la riguardano se non erano legate al suo identificativo esatto. Dettagli in [docs/ATLAS.md](docs/ATLAS.md#location-intelligence-estesa-071).
- **Ricerca geografica estesa** (`MissionIndex.forPlaceExpanded`, `forPlace` invariato): CERTO, POSSIBILE (il gioco assegna il luogo), REGIONALE (luna, pianeta, sistema: base non confermata), SCONOSCIUTO, più ALTRE BASI NELLA REGIONE non contate come missioni del luogo. Otto sezioni con conteggi indipendenti e missioni uniche senza duplicati.
- **Modalità** VERIFICATE / MOSTRA ANCHE POSSIBILITÀ, salvata; **filtro di distanza** sulla gerarchia (stessa base, luna, pianeta, tra pianeti, tra sistemi).
- **VOGLIO ARRIVARE A**: luogo, luna, pianeta o sistema; solo collegamenti dentro lo stesso contratto, tratte intermedie dichiarate come due contratti; "NESSUN COLLEGAMENTO DOCUMENTATO NEI DATI DISPONIBILI" quando i dati non lo mostrano.
- **Mappa**: missioni trovate separate dalle linee disegnate; pool troppo grandi restano in elenco con nota e "Disegna comunque"; linee regionali distinte; mai linee fra sistemi.
- **EXECUTIVE STACK** (solo dati verificati, quantità assunte escluse) ed **EXPLORATORY STACK** (combinazione teorica, nessun manifesto, elenco di cosa verificare) con conversione in contratto dopo la conferma nel MobiGlas.
- **Diagnostica del catalogo** dalla scheda del luogo, con i motivi di uno zero.
- **Normalizzazione**: nomi qualificati dal gioco ("Checkmate at the L4 Lagrange of Pyro II") risolti solo se univoci: pool con luogo unico da 133 a 242, coda da 245 a 235. Un pool che nomina solo un corpo celeste non è più un punto fisso. Datori "<= UNINITIALIZED =>" ora "non indicato".
- Collaudo reale su ArcCorp Mining Area 061: 3 esatte (tutte storiche), 118 in pool, 228 offerte regionali, 0 certe verso microTech.
- 18 nuovi test sintetici. Service worker 0.7.1: ogni file rivalidato, cache vecchie cancellate (verificato con una pubblicazione simulata).

## 0.7.0-web (2026-11-08): 3D MISSION ATLAS & CARGO INTELLIGENCE
Nuova scheda **🌌 ATLANTE**, ora la prima. Documentazione in [docs/ATLAS.md](docs/ATLAS.md).
- **Mappa 3D** su canvas 2D (nessuna libreria, nessun WebGL): rotazione, zoom, pan, clic, ricerca, centra, reset, vista 2D dall'alto, scala visiva compressa opzionale (le distanze restano reali), raggruppamento dei punti vicini ed etichette senza sovrapposizioni. Mai distanze euclidee fra sistemi.
- **Globo** di pianeti e lune con raggio noto (Stanton e Pyro; Nyx resta schematico). I luoghi in superficie hanno lat/lon nel frame fisso del corpo, dichiarate come non coordinate di gioco.
- **Database geografico unificato** da scunpacked-data: 1.822 luoghi con id canonico, alias, tipo, genitore, frame, fonte, patch, servizi dei terminali. Risoluzione dei nomi esatta, compatta, per suffisso unico e con alias curati; i nomi ambigui o sconosciuti vanno in **coda di normalizzazione** (245).
- **Catalogo missioni** dai file di gioco: 1.520 modelli di trasporto (1.049 con ricompensa fissa), con offerta, ritiro e consegna separati e pool di alternative dichiarati. Unito allo storico SCHaulingPlanner e ai tuoi contratti, ognuno con la propria origine.
- **LOCATION INTELLIGENCE**: scheda del luogo con missioni in uscita, in arrivo, in transito e offerte; "Punto da confermare nel MobiGlas" dove il luogo non è certo.
- **Linee delle missioni** con stili distinti (confermata, ipotetica, percorso NAVCOM, geometria non verificata, offerta) e TUTTI I COLLEGAMENTI aggregati con filtri; clic su una linea = i suoi contratti.
- **Mission Stacking** (sette tipi) e **BEST STACK FINDER** (massimo guadagno, massima efficienza, minimo viaggio), riusando l'ottimizzatore di LOGISTICS: capacità e precedenze sempre verificate, classi ESEGUIBILE / POTENZIALMENTE ACCUMULABILE / DA VERIFICARE / INCOMPATIBILE.
- **Piani cargo** salvati in IndexedDB con manifest, grafico della stiva e riordino validato; modalità compatta per il secondo monitor.
- **Discovery**: punteggio deterministico e spiegato; visite alla bacheca registrate a mano, frequenze per patch, mai probabilità.
- **Inserimento manuale** con più ritiri e consegne, screenshot facoltativo (solo nel browser) e controllo dei duplicati.
- **Dati**: `web/tools/fetch_atlas.mjs` nel workflow Pages; se fallisce, si riusa l'ultimo snapshot pubblicato con la sua data. Copia offline in IndexedDB.
- **IndexedDB `navcom-logistics` v2**: nuovi store `plans` e `attachments`, migrazione automatica senza perdita di dati; backup completo v2.
- 25 nuovi test con dati sintetici. Pianificatore, Aaron Halo, DATABASE PUNTI e LOGISTICS invariati.

## 0.6.0-web (2026-11-08): NAVCOM LOGISTICS INTELLIGENCE
Nuova scheda **📦 LOGISTICS**, documentata in [docs/LOGISTICS.md](docs/LOGISTICS.md).
- **Modello dei contratti**: un contratto è fatto di movimenti (merce, SCU, cassa massima, un ritiro, una consegna, quantità caricate e consegnate). Gli stati sono Osservata, Confermata, Accettata, In esecuzione, Completata, Fallita e Non disponibile. Il catalogo non è uno stato: non diventa mai un'offerta senza un'azione tua con luogo e momento.
- **MISSION BOARD**: inserimento manuale ("Missione trovata"), import ed export JSON e CSV (una riga per movimento), cambi di stato espliciti, catalogo dei modelli con fonte, patch e copertura.
- **Ottimizzatore pickup-and-delivery**: capacità e precedenze sempre verificate. Metodo esatto fino a 10 operazioni, oltre euristico deterministico. Movimenti più grandi della stiva divisi in più viaggi. Confermati proposti "da accettare"; quelli con grado insufficiente, casse troppo grandi o luoghi ignoti vengono esclusi con il motivo. Priorità: profitto, profitto per ora (solo con tempi noti), pochi scali, rischio, utilizzo della stiva.
- **CARGO MANIFEST**: per scalo, operazioni, stiva dopo ogni operazione, capacità residua, ricompense maturate e da ottenere, avvisi sulle casse. Grafico SVG della stiva. La compatibilità fisica dichiarata come non verificata.
- **FLIGHT DISPATCH**: le azioni durante il viaggio ricalcolano senza perdere contratti accettati, merce a bordo e consegne dovute. "Salta questa stazione" non elimina le operazioni obbligatorie. Le stazioni alternative sono previsioni basate sul tuo storico.
- **Intelligence**: osservazioni (anche visite alla bacheca senza offerte) e variazioni rispetto all'osservazione precedente. "Dove conviene cercare?" mostra conteggi e numerosità del campione, mai probabilità. I dati di patch precedenti restano come storico obsoleto. Analisi per luogo, compagnia, rotta e patch.
- **FREIGHT RADAR**: luoghi lungo il percorso con deviazione, opportunità compatibili (grado, stiva, casse), livello di evidenza, fonti, patch e cose da verificare. Tre alternative: conservativa, equilibrata, esplorativa.
- **Fonti**: `web/tools/fetch_logistics.mjs` scrive cataloghi JSON statici in GitHub Actions, prendendo i modelli di missione dalla Star Citizen Wiki API e le 266 missioni osservate di SCHaulingPlanner. Nessuna chiave API.
- **Nave predefinita**: Constellation Mk V Centaurus, verificata sulla Wiki API (4.10.2): 240 SCU, griglia 7,5 × 5 × 12,5 m, cassa massima 32 SCU. La capienza operativa è impostabile.
- **Persistenza**: IndexedDB separato, `navcom-logistics`. Il backup completo comprende punti e logistica, e il ripristino unisce senza cancellare.
- Pianificatore QT, Aaron Halo, DATABASE PUNTI e import/export invariati.

## 0.5.6-web (2026-11-05): pianificatore, partenza planetaria e cause di scarto
Segnalazione di Lorenzo: Aaron Halo B5 (settore 043°), partenza microTech, modalità Operativa. Risultato: 435 marker e centinaia di candidati, ma nessun percorso.
- **Causa**: il marker "microTech" di CitizenHQ è il **centro del pianeta**, non una partenza reale. Ogni tratta che parte da lì è teorica, quindi in modalità operativa nessun marker era raggiungibile. Una partenza diversa (nessuna, oppure una stazione orbitale) dà piani operativi. Nessun criterio di sicurezza è stato abbassato.
- **Diagnosi della partenza**: se la partenza non permette tratte operative, NAVCOM spiega perché (centro o superficie di un corpo, ostacoli, dati) e propone fino a 5 marker vicini da cui partono tratte operative. Per ciascuno mostra distanza e numero di tratte, con l'avvertenza "non provati in gioco". La partenza cambia **solo** se premi "Usa come partenza e ricalcola".
- **Cause di scarto** quando non c'è alcuna rotta operativa: partenza non raggiungibile, tratta teorica (centro, superficie, ostacolo incerto), dati incompleti, ostacolo, collegamento non disponibile, altro (impostazioni). NAVCOM distingue "informazioni insufficienti" da "non raggiungibile con i dati attuali".
- **Nessuna "alternativa sicura"**: il marker più vicino viene indicato come tale, con raggiungibilità non verificata.
- **MOSTRA ALTERNATIVE GEOMETRICHE**: calcolo separato in modalità geometrica, in una sezione rossa "NON OPERATIVE" con i dettagli su richiesta. Non sostituisce il risultato operativo.
- **"Includi tratte bloccate"** è disattivata e spenta in modalità operativa.
- **CALCOLA ROTTA dal DATABASE PUNTI** riparte da "Nessuna: trova da dove partire", salvo che tu abbia spuntato "Mantieni questa partenza quando calcoli dal DATABASE PUNTI".
- **Prefiltro esatto**: in modalità operativa le combinazioni che sarebbero comunque scartate (tratte teoriche, bloccate, non disponibili, partenza non raggiungibile) si eliminano prima dei limiti di valutazione. Così combinazioni geometricamente migliori ma non operative non riempiono più i posti a scapito di quelle valide.
- **Correzione ostacoli**: una tratta da un marker al centro di un corpo risultava "bloccata" dal corpo stesso in circa metà delle direzioni, a causa di un artefatto numerico. Ora resta semplicemente teorica ("centro"). Una posizione XYZ libera dentro un pianeta è classificata come centro o superficie e non è mai operativa.
- **Modello ostacoli di Stanton**: per Calliope, Euterpe e Clio il seed di starmap.space riporta posizioni lontane da 130.000 a 215.000 km da quelle di CitizenHQ, il frame dei marker. Gli avamposti su quelle lune risultavano in spazio libero, quindi tratte "supportate". Ora il corpo si controlla nella posizione importata, e quella del seed resta come ostacolo incerto. Effetto: in modalità operativa i marker di Stanton utilizzabili passano da 93 a 47 su 435. È più restrittivo, non meno.

## 0.5.5-web (2026-11-05)
- Import Excel: il menu a tendina "Duplicati" è sostituito da due pulsanti espliciti. "📥 Importa solo i nuovi" lascia invariati i punti già presenti; "♻ Importa e aggiorna i già presenti" ne aggiorna solo i campi presenti nel file. "Controlla" indica quanti punti del file sono già nel database.

## 0.5.4-web (2026-11-05): correzione dei pulsanti dell'elenco e coordinate planetarie
- **Correzione** (segnalata da Lorenzo): `reload()` ricostruiva la mappa `byId` dopo aver disegnato la tabella. Così CALCOLA ROTTA, Modifica ed Elimina restavano inerti subito dopo un import e alla riapertura del database, finché non si toccava un filtro. Ora la mappa si ricostruisce prima della tabella, e ogni pulsante cerca il punto al momento del clic.
- **Coordinate planetarie**: si conservano corpo celeste, latitudine, longitudine, altitudine, X/Y/Z locali (km) e sistema di riferimento. Restano visibili in tabella, nel modulo, nell'export e nel backup. **Non vengono mai convertite** in XYZ di sistema: un punto che ha solo coordinate planetarie non ha CALCOLA ROTTA.
- **Metadati**: si conservano anche "Metodo di origine" e "Fonte risorse".
- **Import in modalità "aggiorna"**: cambia solo i campi presenti nel file e lascia invariati gli altri (classificazione, priorità, coordinate planetarie, note). Prima un file con meno colonne poteva cancellarli.
- Motore di navigazione invariato.

## 0.5.3-web (2026-11-05)
- DATABASE PUNTI vuoto: nell'area dell'elenco compaiono i pulsanti "Importa da Excel" e "Ripristina backup JSON", senza doverli cercare nella colonna di sinistra.

## 0.5.2-web (2026-11-05): import affidabile dopo gli aggiornamenti
- **Correzione**: subito dopo un aggiornamento il browser poteva tenere in cache per circa 10 minuti la pagina della versione precedente e caricare gli script nuovi. Il DATABASE PUNTI si fermava senza messaggi e l'import "non faceva nulla". Ora il service worker rivalida ogni file con il sito. Se le versioni sono comunque mescolate, compare un avviso che chiede Ctrl+F5, e il resto di NAVCOM continua a funzionare.
- **"Importa" funziona anche senza "Controlla"**: il controllo viene eseguito comunque. Se non c'è nulla da salvare, perché i punti sono tutti duplicati o le righe hanno errori, lo dice esplicitamente.
- Dopo l'import i filtri della tabella vengono azzerati, così si vedono subito i punti appena importati.

## 0.5.1-web (2026-11-05): classificazione e grandi archivi
- **Correzione**: l'import non leggeva i file .xlsx creati da programmi .NET/OpenXML SDK (elementi con prefisso `x:`), che finivano con "Nessun foglio leggibile".
- Nuovi campi facoltativi: **Classificazione**, **Priorità** (Alta/Media/Bassa), **Fonte dei dati**. Sono presenti nel modulo, nella tabella, nei filtri, nell'import, nell'export e nel backup.
- Import: "Risorsa cercata", "Gruppo" e "Fonte geometria" sono riconosciute in automatico; lo stato "Da georeferenziare" diventa "Da verificare" senza avviso.
- Prestazioni: duplicati e import passano da circa 5 s bloccanti a circa 40 ms su 3.355 punti grazie a un indice. La tabella mostra al massimo 400 righe alla volta.

## 0.5.0-web (2026-11-05): DATABASE PUNTI personale
- Nuova scheda **🗂 DATABASE PUNTI**: destinazioni inserite o importate dall'utente (NAVCOM non genera coordinate). Campi: ID, nome, sistema, X/Y/Z, unità km/m, categoria, materiale/risorsa, stato, note, data di inserimento, data dell'ultima verifica.
- **Inserimento**: manuale (anche incollando `/showlocation`), da Excel `.xlsx`, dal pianificatore ("Salva queste coordinate"), da backup JSON.
- **Import Excel guidato**: scelta del foglio e della riga di intestazione, anteprima, associazione delle colonne, unità e sistema di default, numeri in formato italiano o inglese, duplicati (ignora / aggiorna), schede incomplete conservate ma non inviabili al pianificatore, riepilogo con errori e avvisi per riga.
- **Gestione**: ricerca per nome, filtri per sistema, categoria, risorsa, stato e completezza; modifica di ogni campo; eliminazione singola e multipla; ricerca dei duplicati (stesso nome o coordinate entro 1 m nello stesso sistema).
- **Export** Excel e JSON, ripristino (unione o sostituzione).
- **🛰 CALCOLA ROTTA** su ogni punto: sistema e XYZ passano al pianificatore, che calcola subito con il motore 0.4.0 (algoritmi invariati); la scheda operativa mostra il nome del punto.
- **Persistenza** in IndexedDB con richiesta di archiviazione persistente, messaggi d'errore spiegati e ripiego in memoria dichiarato. Migrazione una tantum dei vecchi punti personali da localStorage.
- Lettore/scrittore `.xlsx` interno (nessuna libreria esterna, nessun CDN).
- Test: 14 nuovi (importazione, modifica, cancellazione, persistenza con IndexedDB simulato, export Excel/JSON); `fake-indexeddb` solo come dipendenza di sviluppo.

## 0.4.0-web (2026-11-05): Fasi 4 e 5, navigazione operativa e multi-tratta
- Nuova scheda **🛰 PIANIFICATORE**: inserisci XYZ arbitrarie (m o km, oppure incolla `/showlocation`) e la partenza, che è facoltativa. NAVCOM risponde a cinque domande: da dove partire, quali salti fare, quando interrompere, quanto resterai distante da P, quanto tempo serve.
- **Strategie**:
  - una interruzione, con salti completi di posizionamento calcolati con Dijkstra;
  - salto diretto dalla posizione attuale;
  - **avvicinamento in due fasi**: nuovo salto dopo la prima interruzione, con C1 in forma chiusa.
- **Modalità operativa e geometrica**, con livelli di evidenza:
  - gioco / dati / fonti / geometria;
  - tratte segnabili "provata" o "non disponibile", in modo direzionale;
  - nessuna promozione automatica.
- **Precisione HUD**:
  - uscita al cambio di lettura;
  - intervallo dovuto all'arrotondamento, separato dall'errore del tempo di reazione;
  - "non determinabile" se mancano i dati.
- **Tempi**: modello del QT a due stadi (starcitizen.tools 4.10), preparazione, volo convenzionale trapezoidale, transito nei jump point.
- **Tre criteri documentati**: minima distanza residua, minimo tempo, migliore raggiungibilità operativa.
- **Pyro e Nyx**:
  - ostacoli con posizioni CitizenHQ e raggi starmap.space;
  - stella con raggio prudenziale incerto;
  - **jump point** come archi logici fra le stazioni Gateway, senza mai mescolare le coordinate di sistemi diversi.
- **Controlli sulle coordinate**: punto dentro un corpo, fuori dai dati, unità sospette, punto lontano dai marker.
- **Grafico 3D**:
  - colori per stato (verificata, supportata, teorica, bloccata);
  - volo convenzionale tratteggiato;
  - tappe e alternative;
  - legenda cliccabile.
- **Correzione in volo** con due letture `/showlocation`.
- **Salvataggio dei piani**: input, parametri, versione e fonte dei dati, risultato originale. Puoi **ricalcolarli** con i dati aggiornati e vedere il confronto; export e import sono in JSON.
- **Web Worker**: l'interfaccia resta reattiva; gli ostacoli per coppia restano in cache.
- **Test**: 22 nuovi test matematici e funzionali, più 10 controlli "da collaudare in gioco" separati.
- **Documentazione**: `docs/NAVIGAZIONE_OPERATIVA.md`, `docs/COLLAUDO_IN_GIOCO.md`.

## 0.3.1-web
- Plotly inclusa nel repository, caricamento controllato, funzionamento offline.

## 0.3.0-web
- Ricerca inversa QT.

## 0.2.0-web
- Versione web statica su GitHub Pages.

## 0.1.0
- Fase 1, versione desktop Python/Streamlit.
