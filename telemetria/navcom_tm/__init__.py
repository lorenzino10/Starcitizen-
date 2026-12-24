"""PONTE TELEMETRIA di NAVCOM: legge l'API Telemetry ufficiale di Star Citizen (solo lettura)
e la passa alla pagina di NAVCOM sul tuo PC. Progetto indipendente, non affiliato a CIG/RSI."""
import os
import sys

# il codice generato dai .proto CIG vive in telemetria/gen (pacchetto sc.game.telemetry.v1)
_GEN = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "gen")
if _GEN not in sys.path:
    sys.path.insert(0, _GEN)

VERSIONE = "1.0.0"
SCHEMA = "sc.game.telemetry.v1 (Star Citizen SDK 5.0.0)"
