# NAVCOM P50 (app Android)

App solo per il tablet TECLAST P50. Dentro c'è tutto NAVCOM (pagina + dati dell'ultima pubblicazione),
servito da un server interno su `http://127.0.0.1:8766`: funziona anche a PC spento.

- **PC acceso** (NAVCOM avviato dall'icona del desktop, stesso Wi-Fi): l'app trova da sola il ponte
  sulla porta 8765 (prima l'ultimo indirizzo buono, poi tutta la rete di casa). `/api/*`, `/accedi`,
  `/esci` passano al ponte; `/data/*` viene dal ponte se risponde, altrimenti dall'app.
- La prima volta chiede la **parola** di `telemetria\dati\parola.txt` (cookie 30 giorni, come il telefono).
- Pallino in alto a destra: `● PC` verde, `● PC: ENTRA` ambra (manca la parola), `○ SENZA PC`. Toccalo
  per cercare il PC, scrivere l'indirizzo a mano, entrare, ricaricare.
- La voce degli allarmi usa la sintesi vocale del tablet; i backup JSON finiscono in `Download/NAVCOM`;
  incolla `/showlocation` usa gli appunti del tablet.

Build: workflow `.github/workflows/android.yml` (GitHub Actions) → Release `p50-app-<n>` con l'APK.
La chiave di firma in `firma/` è nel repo apposta: serve solo perché ogni APK nuovo si installi sopra il vecchio
senza perdere i dati. Non è una protezione: chiunque legga il repo potrebbe firmare un APK con lo stesso nome,
quindi installa solo APK presi dalle Release di questo repo.
