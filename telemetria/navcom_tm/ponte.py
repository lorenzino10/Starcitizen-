"""PONTE TELEMETRIA: collega NAVCOM all'API Telemetry ufficiale di Star Citizen.

  gioco (gRPC 127.0.0.1:2942, passphrase)  ->  ponte  ->  http://127.0.0.1:8765  ->  NAVCOM

Solo lettura: il ponte non chiama mai TriggerGameAction e non tocca il gioco.
Il registro (salti, luoghi, saldo) resta in telemetria/dati/ sul tuo PC.
Progetto indipendente, non affiliato a Cloud Imperium Games / RSI.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import os
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import grpc

from . import SCHEMA, VERSIONE, _GEN  # noqa: F401
from . import totp
from .registro import Registro
from .vista import Vista
from sc.game.telemetry.v1 import api_pb2, api_pb2_grpc

QUI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # telemetria/
WEB = os.path.join(os.path.dirname(QUI), "web")
STATIC = os.path.join(QUI, "static")
SESSIONE_GIORNI = 30
SITO = "https://lorenzino10.github.io/Starcitizen-/"
CACHE_SITO = os.path.join(QUI, "cache", "sito")
DATI = os.path.join(QUI, "dati")
CACHE_MODELLI = os.path.join(QUI, "cache", "modelli")
# Ologrammi 3D ufficiali del sito RSI (holoviewer, formato OpenCTM). Si scaricano SOLO sul tuo PC, la
# prima volta che apri la PLANCIA, e restano in telemetria/cache/modelli: mai nel repository (licenza CIG).
# Il link della Liberator viene da un indice di terzi dei file del holoviewer: se RSI lo cambia, metti tu
# un file <nome>.ctm in telemetria/cache/modelli/ (stesso nome della chiave qui sotto).
MODELLI = {"anvil_liberator": "https://media.robertsspaceindustries.com/p05ngl04o8ezx/source.ctm"}
CONFIG = os.path.join(DATI, "config.json")
ORIGINI = {"https://lorenzino10.github.io"}
TIPI = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
        ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".wasm": "application/wasm", ".gz": "application/gzip",
        ".traineddata": "application/octet-stream", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2"}


class Stato:
    """Ultima vista + stato del collegamento, condiviso fra il filo gRPC e il server HTTP."""

    def __init__(self):
        self.cond = threading.Condition()
        self.vista = None
        self.collegamento = "avvio"   # avvio | in_attesa | collegato | passphrase | errore
        self.messaggio = "Avvio del ponte…"
        self.ultimo_ms = None
        self.frame_s = 0.0

    def aggiorna(self, vista=None, collegamento=None, messaggio=None):
        with self.cond:
            if vista is not None:
                self.vista = vista
                ora = time.time()
                if self.ultimo_ms:
                    self.frame_s = 0.9 * self.frame_s + 0.1 * (1 / max(1e-3, ora - self.ultimo_ms / 1000))
                self.ultimo_ms = int(ora * 1000)
            if collegamento is not None:
                self.collegamento = collegamento
            if messaggio is not None:
                self.messaggio = messaggio
            self.cond.notify_all()

    def pacchetto(self):
        vecchio = self.ultimo_ms is None or time.time() * 1000 - self.ultimo_ms > 3000
        return {"ponte": VERSIONE, "schema": SCHEMA, "collegamento": self.collegamento, "messaggio": self.messaggio,
                "fresco": not vecchio, "hz": round(self.frame_s, 1), "vista": self.vista}


def lettore(stato: Stato, registro: Registro, indirizzo: str, passphrase: str, ferma: threading.Event):
    """Legge lo stream del gioco per sempre, riconnettendosi da solo (2 s, poi fino a 15 s)."""
    attesa = 2.0
    while not ferma.is_set():
        try:
            with grpc.insecure_channel(indirizzo) as canale:
                stub = api_pb2_grpc.GameTelemetryServiceStub(canale)
                flusso = stub.TelemetryStream(api_pb2.TelemetryStreamRequest(), metadata=[("authorization", f"Bearer {passphrase}")])
                conv = Vista()
                stato.aggiorna(collegamento="collegato", messaggio="Collegato a Star Citizen")
                for f in flusso:
                    if ferma.is_set():
                        flusso.cancel()
                        break
                    v = conv.converti(f)
                    registro.registra(v, int(time.time() * 1000))
                    stato.aggiorna(vista=v)
                    attesa = 2.0
        except grpc.RpcError as e:
            c = e.code()
            if c == grpc.StatusCode.UNAUTHENTICATED:
                stato.aggiorna(collegamento="passphrase", messaggio="Passphrase sbagliata: ricopiala dal gioco (Opzioni > Comms, FOIP, VR & Head Tracking) e riavvia il ponte.")
                attesa = 15.0
            elif c == grpc.StatusCode.RESOURCE_EXHAUSTED:
                stato.aggiorna(collegamento="passphrase", messaggio="Troppi tentativi con la passphrase sbagliata: aspetto.")
                attesa = 5.0
            elif c == grpc.StatusCode.UNAVAILABLE:
                stato.aggiorna(collegamento="in_attesa", messaggio="Star Citizen non risponde: gioco chiuso, Game Telemetry spenta o passphrase non ancora creata.")
            elif c == grpc.StatusCode.CANCELLED and ferma.is_set():
                break
            else:
                stato.aggiorna(collegamento="errore", messaggio=f"Errore dal gioco: {c.name}")
        except Exception as e:  # noqa: BLE001  - il ponte non deve morire
            stato.aggiorna(collegamento="errore", messaggio=f"Errore del ponte: {e}")
        ferma.wait(attesa)
        attesa = min(15.0, attesa * 1.5)


class Comandi:
    """TASTI COMANDO della PLANCIA (spenti se il ponte non parte con --comandi).
    Un tasto premuto da te = un'azione mandata al gioco. Mai da soli, mai in sequenza, mai da un allarme.
    Il gioco li accetta solo con 'Game Telemetry Actions' acceso nelle sue opzioni."""
    PAUSA_S = 0.4

    def __init__(self, indirizzo, passphrase):
        self.indirizzo, self.passphrase = indirizzo, passphrase
        self._lock = threading.Lock()
        self._ultimo = 0.0
        self._lista = (0.0, None)

    def _stub(self, canale):
        return api_pb2_grpc.GameTelemetryServiceStub(canale), [("authorization", f"Bearer {self.passphrase}")]

    def azioni(self):
        t, lista = self._lista
        if lista is not None and time.time() - t < 30:
            return lista
        try:
            with grpc.insecure_channel(self.indirizzo) as c:
                stub, md = self._stub(c)
                r = stub.ListTriggerableActions(api_pb2.ListTriggerableActionsRequest(), metadata=md, timeout=3)
            lista = [{"azione": a.action_name, "categoria": a.category, "tenibile": a.holdable} for a in r.actions]
            self._lista = (time.time(), lista)
            return lista
        except grpc.RpcError as e:
            return {"errore": f"il gioco non da' la lista dei comandi ({e.code().name}): accendi Game Telemetry Actions nelle opzioni"}

    def premi(self, azione, tenuta_ms=0):
        r = self._premi(azione, tenuta_ms)
        self.scrivi(azione, r.get("esito"), r.get("messaggio") or "")
        return r

    def scrivi(self, azione, esito, messaggio):
        # diario dei tasti (solo su questo PC, telemetria/dati/tasti.log): se un tasto arriva al gioco e cosa risponde
        try:
            os.makedirs(DATI, exist_ok=True)
            with open(os.path.join(DATI, "tasti.log"), "a", encoding="utf-8") as f:
                f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')}\t{azione}\t{esito}\t{messaggio}\n")
        except OSError:
            pass

    def _premi(self, azione, tenuta_ms=0):
        if "self_destruct" in str(azione).lower() or "selfdestruct" in str(azione).lower():
            return {"esito": "vietato", "messaggio": "Autodistruzione: bloccata in NAVCOM."}
        with self._lock:
            if time.time() - self._ultimo < self.PAUSA_S:
                return {"esito": "troppo_veloce", "messaggio": "Un tasto alla volta."}
            self._ultimo = time.time()
        lista = self.azioni()
        if isinstance(lista, dict):
            return {"esito": "spento", "messaggio": lista["errore"]}
        voce = next((a for a in lista if a["azione"] == azione), None)
        if not voce:
            return {"esito": "sconosciuto", "messaggio": f"Il gioco non offre '{azione}'."}
        tenuta = max(0, min(3000, int(tenuta_ms or 0))) if voce.get("tenibile") else 0
        try:
            with grpc.insecure_channel(self.indirizzo) as c:
                stub, md = self._stub(c)
                r = stub.TriggerGameAction(api_pb2.TriggerGameActionRequest(action_name=azione, hold_ms=tenuta or None), metadata=md, timeout=3)
            nome = api_pb2.TriggerGameActionStatus.Name(r.status).replace("TRIGGER_GAME_ACTION_STATUS_", "").lower()
            return {"esito": nome, "messaggio": r.message}
        except grpc.RpcError as e:
            return {"esito": "errore", "messaggio": e.code().name}


def gestore(stato: Stato, registro: Registro, accesso: "Accesso | None", web: bool, sito: str | None = SITO, comandi: "Comandi | None" = None):
    class G(BaseHTTPRequestHandler):
        server_version = "NAVCOM-ponte"

        def log_message(self, *a):  # silenzioso
            pass

        def _locale(self):
            return self.client_address[0] in ("127.0.0.1", "::1")

        def _cors(self):
            o = self.headers.get("Origin")
            if o and (o in ORIGINI or re.fullmatch(r"http://(127\.0\.0\.1|localhost)(:\d+)?", o)):
                self.send_header("Access-Control-Allow-Origin", o)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Credentials", "true")  # fetch/EventSource con credenziali
                self.send_header("Access-Control-Allow-Private-Network", "true")
                self.send_header("Access-Control-Allow-Methods", "GET, POST")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, X-NAVCOM")  # '*' non vale con le credenziali

        def _permesso(self, q=None):
            if self._locale():
                return True
            return bool(accesso) and accesso.valida(self.headers.get("Cookie"))

        def _html(self, corpo, codice=200, extra=()):
            b = PAGINA.format(corpo=corpo).encode()
            self.send_response(codice)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            for k, v in extra:
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def do_POST(self):
            u = urlparse(self.path)
            if u.path in ("/api/comando", "/api/scatola"):
                return self._post_api(u.path)
            if u.path != "/accedi" or not accesso:
                return self._json({"errore": "sconosciuto"}, 404)
            n = int(self.headers.get("Content-Length") or 0)
            dati = parse_qs(self.rfile.read(min(n, 1000)).decode(errors="ignore"))
            esito, cookie = accesso.entra(self.client_address[0], (dati.get("codice") or [""])[0])
            if esito == "ok":
                self.send_response(303)
                self.send_header("Set-Cookie", cookie)
                self.send_header("Location", "/")
                self.end_headers()
                return
            return self._html(MODULO.format(msg=html.escape(esito)), 403 if esito != "ok" else 200)

        def _post_api(self, percorso):
            # intestazione X-NAVCOM obbligatoria: un altro sito non puo' mandarla senza il permesso CORS del ponte
            if self.headers.get("X-NAVCOM") != "1" or not self._permesso():
                if comandi:
                    comandi.scrivi(percorso, "non_permesso", f"da {self.client_address[0]}: telefono non abbinato o codice scaduto")
                return self._json({"errore": "non permesso", "messaggio": "Questo telefono non è abbinato (o il codice è scaduto): rifai l'accesso."}, 403)
            n = int(self.headers.get("Content-Length") or 0)
            try:
                dati = json.loads(self.rfile.read(min(n, 2000)) or b"{}")
            except ValueError:
                return self._json({"errore": "json"}, 400)
            if percorso == "/api/scatola":
                return self._json({"salvata": registro.salva_ora(int(time.time() * 1000))})
            if not comandi:
                return self._json({"esito": "spento", "messaggio": "Tasti comando spenti: avvia il ponte con 'comandi'."}, 403)
            try:
                tenuta = int(dati.get("tenuta_ms") or 0)
            except (TypeError, ValueError):
                tenuta = 0
            return self._json(comandi.premi(str(dati.get("azione") or "")[:80], tenuta))

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def _json(self, dati, codice=200):
            b = (dati if isinstance(dati, str) else json.dumps(dati, ensure_ascii=False)).encode()
            self.send_response(codice)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            u = urlparse(self.path)
            q = parse_qs(u.query)
            if u.path == "/accedi":
                return self._html(MODULO.format(msg="") if accesso else "<p>Il ponte è aperto solo a questo PC.</p>")
            if u.path in ("/abbina", "/ponte/qrcode.js"):
                if not self._locale() or not accesso:
                    return self._html("<p>Il collegamento del telefono si fa solo dal PC dove gira il ponte, avviato dall'icona NAVCOM (modo LAN). Chiudi il ponte e riaprilo dall'icona.</p>", 403)
                if u.path == "/ponte/qrcode.js":
                    return self._statico("qrcode-generator-1.4.4.js", radice=STATIC)
                if (q.get("nuovo") or [""])[0] == "1":
                    accesso.rinnova()
                tel = f"http://{ip_lan() or '127.0.0.1'}:{self.server.server_address[1]}/"
                return self._html(ABBINA.format(uri=html.escape(accesso.uri()), segreto=html.escape(accesso.segreto_leggibile()), telefono=html.escape(tel)))
            if not self._permesso():
                if u.path.startswith("/api/"):
                    return self._json({"errore": "accesso: apri /accedi e inserisci il codice di Google Authenticator"}, 401)
                self.send_response(303)
                self.send_header("Location", "/accedi")
                self.end_headers()
                return
            if u.path.startswith("/api/"):
                n = max(1, min(2000, int((q.get("n") or ["200"])[0] or 200)))
                if u.path == "/api/stato":
                    return self._json(stato.pacchetto())
                if u.path == "/api/salti":
                    return self._json(registro.json("salti", n))
                if u.path == "/api/visite":
                    return self._json(registro.json("visite", n))
                if u.path == "/api/saldo":
                    return self._json(registro.json("saldi", n))
                if u.path == "/api/sessioni":
                    return self._json(registro.json("sessioni", n))
                if u.path == "/api/scatole":
                    return self._json(registro.json("scatole", n))
                if u.path == "/api/scatola":
                    try:
                        sc = registro.scatola(int((q.get("id") or ["0"])[0]))
                    except ValueError:
                        sc = None
                    return self._json(sc or {"errore": "non trovata"}, 200 if sc else 404)
                if u.path == "/api/modello":
                    b, esito = modello((q.get("nave") or [""])[0])
                    if b is None:
                        return self._json({"errore": esito}, 404)
                    self.send_response(200)
                    self.send_header("Content-Type", "application/octet-stream")
                    self.send_header("Cache-Control", "private, max-age=86400")
                    self.send_header("X-Esito", esito)
                    self._cors()
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                    return
                if u.path == "/api/azioni":
                    if not comandi:
                        return self._json({"attivi": False, "azioni": []})
                    a = comandi.azioni()
                    return self._json({"attivi": True, "azioni": a} if isinstance(a, list) else {"attivi": True, "azioni": [], "errore": a["errore"]})
                if u.path == "/api/flusso":
                    return self._flusso(float((q.get("hz") or ["5"])[0] or 5))
                return self._json({"errore": "sconosciuto"}, 404)
            if not web:
                return self._json({"ponte": VERSIONE}, 200)
            return self._pagina(u.path)

        def _pagina(self, percorso):
            """Il programma (HTML, JS, CSS) dal repo locale, cosi' il ponte mostra sempre la versione
            del ramo scaricato (con LIVE) anche se il sito pubblicato e' piu' vecchio. I dati del
            giorno (data/, generati ogni notte e non nel repo) dal sito pubblicato, con cache offline."""
            rel = percorso.lstrip("/") or "index.html"
            locale = os.path.realpath(os.path.join(WEB, rel))
            if not rel.startswith("data/") and locale.startswith(os.path.realpath(WEB) + os.sep) and os.path.isfile(locale):
                return self._statico(percorso)
            if sito and ".." not in rel.split("/"):
                b = scarica_sito(sito, rel)
                if b is not None:
                    self.send_response(200)
                    self.send_header("Content-Type", TIPI.get(os.path.splitext(rel)[1].lower(), "application/octet-stream"))
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Content-Length", str(len(b)))
                    self.end_headers()
                    self.wfile.write(b)
                    return
            return self._statico(percorso)

        def _flusso(self, hz):
            hz = max(1.0, min(20.0, hz))
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            ultimo = None
            try:
                while True:
                    with stato.cond:
                        stato.cond.wait(timeout=1.0)
                    p = stato.pacchetto()
                    chiave = ((p["vista"] or {}).get("seq"), p["collegamento"], p["fresco"])
                    if chiave != ultimo:
                        ultimo = chiave
                        self.wfile.write(b"data: " + json.dumps(p, ensure_ascii=False).encode() + b"\n\n")
                        self.wfile.flush()
                    else:
                        self.wfile.write(b": .\n\n")
                        self.wfile.flush()
                    time.sleep(1 / hz)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                return

        def _statico(self, percorso, radice=WEB):
            rel = percorso.lstrip("/") or "index.html"
            pieno = os.path.realpath(os.path.join(radice, rel))
            if not pieno.startswith(os.path.realpath(radice) + os.sep) or not os.path.isfile(pieno):
                self.send_response(404)
                self.end_headers()
                return
            with open(pieno, "rb") as fh:
                b = fh.read()
            self.send_response(200)
            self.send_header("Content-Type", TIPI.get(os.path.splitext(pieno)[1].lower(), "application/octet-stream"))
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

    return G


class Accesso:
    """Accesso dal telefono: codice Google Authenticator una volta, poi cookie per 30 giorni.
    Segreto e impronte delle sessioni stanno in telemetria/dati/config.json (mai su GitHub)."""

    def __init__(self, cfg, salva):
        self.cfg, self._salva = cfg, salva
        self._errori = {}
        self._lock = threading.Lock()
        if not cfg.get("totp"):
            self.rinnova()

    def rinnova(self):
        with self._lock:
            self.cfg["totp"] = totp.nuovo_segreto()
            self.cfg["sessioni"] = {}
            self._salva(self.cfg)

    def uri(self):
        return totp.uri(self.cfg["totp"])

    def segreto_leggibile(self):
        s = self.cfg["totp"]
        return " ".join(s[i:i + 4] for i in range(0, len(s), 4))

    def entra(self, ip, codice, ora=None):
        ora = time.time() if ora is None else ora
        with self._lock:
            recenti = [t for t in self._errori.get(ip, []) if ora - t < 60]
            if len(recenti) >= 5:
                self._errori[ip] = recenti
                return "Troppi codici sbagliati: aspetta un minuto.", None
            if not totp.verifica(self.cfg["totp"], codice, ora):
                self._errori[ip] = recenti + [ora]
                return "Codice sbagliato o scaduto: riprova con quello nuovo.", None
            tok = secrets.token_urlsafe(32)
            ses = {k: v for k, v in self.cfg.get("sessioni", {}).items() if v > ora}
            ses[hashlib.sha256(tok.encode()).hexdigest()] = ora + SESSIONE_GIORNI * 86400
            self.cfg["sessioni"] = ses
            self._salva(self.cfg)
        return "ok", f"navcom_ponte={tok}; Max-Age={SESSIONE_GIORNI * 86400}; Path=/; HttpOnly; SameSite=Strict"

    def valida(self, intestazione, ora=None):
        if not intestazione:
            return False
        ora = time.time() if ora is None else ora
        for pezzo in intestazione.split(";"):
            k, _, v = pezzo.strip().partition("=")
            if k == "navcom_ponte" and v:
                scade = self.cfg.get("sessioni", {}).get(hashlib.sha256(v.encode()).hexdigest())
                return bool(scade and scade > ora)
        return False


PAGINA = """<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ponte NAVCOM</title><style>body{{margin:0;background:#070C16;color:#D4DFEE;font:16px system-ui,sans-serif;display:flex;justify-content:center}}
main{{max-width:440px;padding:32px 20px}}h1{{font-size:22px;color:#fff}}input{{font:28px monospace;letter-spacing:.3em;width:100%;box-sizing:border-box;padding:12px;border-radius:10px;border:1px solid #2A3A56;background:#121D31;color:#fff;text-align:center}}
button,a.b{{display:block;width:100%;margin-top:14px;padding:14px;border-radius:10px;border:0;background:#5CC8FF;color:#070C16;font-weight:700;font-size:16px;text-align:center;text-decoration:none}}
.err{{color:#FFB4A0}}.n{{color:#8FA3BF;font-size:14px}}code{{font-size:15px;color:#9FDCFF;word-break:break-all}}#qr svg{{background:#fff;padding:10px;border-radius:8px}}</style></head>
<body><main>{corpo}</main></body></html>"""

MODULO = """<h1>Ponte NAVCOM</h1><p>Apri Google Authenticator e scrivi il codice di <b>NAVCOM</b>.</p>
<form method="post" action="/accedi"><input name="codice" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{{6,7}}" maxlength="7" required autofocus>
<button type="submit">Entra</button></form><p class="err">{msg}</p><p class="n">Il telefono resta abbinato per 30 giorni.</p>"""

ABBINA = """<p><a class="b" href="/" style="display:inline-block;margin-bottom:6px">← TORNA A NAVCOM</a></p><h1>📱 Collega il telefono</h1>
<p class="n">Telefono e PC sullo stesso Wi-Fi di casa. Si fa una volta sola (il telefono resta ricordato 30 giorni).</p>
<div class="due"><div><h2>1 · Google Authenticator</h2><p>Apri Authenticator, tocca <b>+</b> › <b>Scansiona un codice QR</b> e inquadra questo:</p>
<div id="qr1"></div><p class="n">Se non riesci: "Inserisci una chiave" e scrivi <code>{segreto}</code></p></div>
<div><h2>2 · Apri NAVCOM</h2><p>Inquadra questo con la <b>fotocamera</b> del telefono e apri il link:</p>
<div id="qr2"></div><p><code>{telefono}</code></p><p>Scrivi il codice a 6 cifre di Authenticator e sei dentro.</p></div></div>
<p><a class="b" href="/">Fatto: vai a NAVCOM su questo PC</a> &nbsp; <a class="n" href="/abbina?nuovo=1">Nuovo segreto (scollega tutti i telefoni)</a></p>
<style>.due{{display:flex;flex-wrap:wrap;gap:30px}}.due>div{{flex:1 1 280px}}h2{{font-size:1rem;color:#3fd0ff}}#qr1 svg,#qr2 svg{{background:#fff;padding:8px}}</style>
<script src="/ponte/qrcode.js"></script><script>
function qr(id,t){{var q=qrcode(0,'M');q.addData(t);q.make();document.getElementById(id).innerHTML=q.createSvgTag(6,0);}}
qr('qr1',"{uri}".replace(/&amp;/g,'&'));qr('qr2',"{telefono}");</script>"""


def scarica_sito(base, rel, timeout=6):
    """Prende un file dal sito NAVCOM e lo tiene in cache; offline usa la copia in cache."""
    import urllib.error
    import urllib.request
    dest = os.path.realpath(os.path.join(CACHE_SITO, rel))
    if not dest.startswith(os.path.realpath(CACHE_SITO) + os.sep):
        return None
    try:
        with urllib.request.urlopen(urllib.request.Request(base + rel, headers={"User-Agent": "NAVCOM-ponte"}), timeout=timeout) as r:
            b = r.read()
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest + ".tmp", "wb") as fh:
            fh.write(b)
        os.replace(dest + ".tmp", dest)
        return b
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
    except (OSError, ValueError):
        pass
    try:
        with open(dest, "rb") as fh:
            return fh.read()
    except OSError:
        return None


def chiave_modello(nome):
    return re.sub(r"[^a-z0-9]+", "_", (nome or "").lower()).strip("_")


def modello(nome, timeout=30, limite=40 * 1024 * 1024):
    """(byte, esito): l'ologramma della nave dalla cache, oppure scaricato ora dal sito RSI."""
    import urllib.request
    k = chiave_modello(nome)
    dest = os.path.join(CACHE_MODELLI, k + ".ctm")
    if os.path.exists(dest):
        with open(dest, "rb") as fh:
            return fh.read(), "cache"
    url = MODELLI.get(k)
    if not url:
        return None, "nessun ologramma conosciuto per questa nave"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "NAVCOM-ponte"}), timeout=timeout) as r:
            b = r.read(limite + 1)
        if len(b) > limite or not b.startswith(b"OCTM"):
            return None, "il file scaricato non e' un modello OpenCTM"
        os.makedirs(CACHE_MODELLI, exist_ok=True)
        with open(dest + ".tmp", "wb") as fh:
            fh.write(b)
        os.replace(dest + ".tmp", dest)
        return b, "scaricato"
    except (OSError, ValueError) as e:
        return None, f"download non riuscito: {e}"


def carica_config():
    os.makedirs(DATI, exist_ok=True)
    try:
        with open(CONFIG, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def salva_config(c):
    os.makedirs(DATI, exist_ok=True)
    with open(CONFIG, "w", encoding="utf-8") as fh:
        json.dump(c, fh, ensure_ascii=False, indent=2)


def ip_lan():
    import socket
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # nessun pacchetto parte: serve solo a scegliere l'interfaccia
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


def main(argv=None):
    ap = argparse.ArgumentParser(description="Ponte telemetria NAVCOM (solo lettura)")
    ap.add_argument("--porta", type=int, default=8765, help="porta della pagina NAVCOM (8765)")
    ap.add_argument("--gioco", default="127.0.0.1:2942", help="indirizzo della telemetria del gioco")
    ap.add_argument("--passphrase", help="passphrase del gioco (altrimenti quella salvata o chiesta)")
    ap.add_argument("--lan", action="store_true", help="apre il ponte alla rete di casa (telefono), con chiave")
    ap.add_argument("--prova", action="store_true", help="usa il simulatore al posto del gioco")
    ap.add_argument("--db", default=None, help="file SQLite del registro")
    ap.add_argument("--comandi", action="store_true", help="accende i TASTI COMANDO della PLANCIA (un tasto = un'azione, mai automatici)")
    ap.add_argument("--no-browser", action="store_true", help="non aprire il browser all'avvio")
    ap.add_argument("--sito", default=SITO, help="da dove prendere la pagina NAVCOM ('' = solo file locali)")
    a = ap.parse_args(argv)

    cfg = carica_config()
    sim = None
    if a.prova:
        from .simulatore import avvia
        sim, p = avvia(porta=0, passphrase="prova")
        indirizzo, pp = f"127.0.0.1:{p}", "prova"
        db = a.db or os.path.join(DATI, "registro_prova.sqlite3")
        print(" MODALITÀ PROVA: dati finti dal simulatore, il registro va in registro_prova.sqlite3")
    else:
        indirizzo = a.gioco
        pp = a.passphrase or cfg.get("passphrase")
        if not pp:
            print("\n Serve la passphrase della telemetria.")
            print(" In Star Citizen: Opzioni > Comms, FOIP, VR & Head Tracking > Game Telemetry = Sì,")
            print(" poi clicca 'Game Telemetry Passphrase' per copiarla e incollala qui sotto.\n")
            pp = input(" Passphrase: ").strip()
        if pp and pp != cfg.get("passphrase"):
            cfg["passphrase"] = pp
            salva_config(cfg)
        db = a.db or os.path.join(DATI, "registro.sqlite3")
    accesso = Accesso(cfg, salva_config) if a.lan else None

    stato, registro, ferma = Stato(), Registro(db), threading.Event()
    threading.Thread(target=lettore, args=(stato, registro, indirizzo, pp, ferma), daemon=True).start()
    host = "0.0.0.0" if a.lan else "127.0.0.1"
    srv = ThreadingHTTPServer((host, a.porta), gestore(stato, registro, accesso, web=True, sito=a.sito or None,
                                                         comandi=Comandi(indirizzo, pp) if a.comandi else None))
    srv.daemon_threads = True
    print(f"\n PONTE TELEMETRIA NAVCOM {VERSIONE} — " + ("TASTI COMANDO ACCESI: un tuo tasto = un'azione, niente di automatico" if a.comandi else "solo lettura, nessun comando al gioco"))
    print(f" Gioco: {indirizzo}")
    print(f" NAVCOM su questo PC:  http://127.0.0.1:{a.porta}/")
    if a.lan:
        print(f" NAVCOM sul telefono:  http://{ip_lan() or 'IP-DEL-PC'}:{a.porta}/   (solo Wi-Fi di casa, codice Google Authenticator)")
        print(f" Abbina il telefono:   apri http://127.0.0.1:{a.porta}/abbina su QUESTO PC e scansiona il QR")
    print(" Per chiudere: chiudi questa finestra o premi Ctrl+C.\n")
    if not a.no_browser:  # la prima volta col telefono si apre la pagina con i QR, poi NAVCOM
        import webbrowser
        primo = a.lan and not cfg.get("sessioni")
        threading.Timer(1.5, webbrowser.open, args=(f"http://127.0.0.1:{a.porta}/{'abbina' if primo else ''}",)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        ferma.set()
        srv.shutdown()
        if sim:
            sim.stop(0)


if __name__ == "__main__":
    main()
