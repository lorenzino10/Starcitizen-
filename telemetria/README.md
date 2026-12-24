# Ponte telemetria NAVCOM

Legge l'API Telemetry ufficiale di Star Citizen 5.0 (solo lettura) e la serve a NAVCOM.
Avvio: `avvia_telemetria.bat` nella cartella principale. Guida completa: [../docs/TELEMETRIA.md](../docs/TELEMETRIA.md).

- `navcom_tm/` codice del ponte (`ponte.py`, `vista.py`, `registro.py`, `totp.py`, `simulatore.py`)
- `proto/` schemi `.proto` dello Star Citizen SDK 5.0.0, con la licenza CIG (`LICENSE-CIG.txt`, `NOTICE-CIG.txt`)
- `gen/` codice Python generato dagli schemi (`python -m grpc_tools.protoc -I proto --python_out=gen --grpc_python_out=gen ...`)
- `static/` libreria QR per la pagina di abbinamento (MIT)
- `dati/` (creata al primo avvio, mai su GitHub): passphrase, segreto Authenticator, registro SQLite

Progetto indipendente e non ufficiale, non approvato né supportato da RSI o Cloud Imperium Games.
Modifica rispetto all'SDK: nessuna ai `.proto`; aggiunto solo il codice Python generato.
