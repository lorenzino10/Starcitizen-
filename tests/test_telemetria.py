"""PONTE TELEMETRIA: vista, registro dei salti, codici Authenticator, ponte completo col simulatore."""
import json
import os
import sys
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "telemetria"))

from navcom_tm import totp  # noqa: E402
from navcom_tm.ponte import Accesso, Stato, gestore, lettore  # noqa: E402
from navcom_tm.registro import Registro  # noqa: E402
from navcom_tm.simulatore import Copione, avvia  # noqa: E402
from navcom_tm.vista import Vista  # noqa: E402
from sc.game.telemetry.v1 import api_pb2  # noqa: E402


def giro(viaggio_s=4.0, fermo_s=2.0, passo=0.25, durata=None):
    c, v = Copione(viaggio_s=viaggio_s, fermo_s=fermo_s), Vista()
    t0 = c.t0
    durata = durata or 2 * (fermo_s + 3 + viaggio_s + 2) + 1
    out, t = [], 0.0
    while t < durata:
        out.append((int(t * 1000), v.converti(c.frame(t0 + t))))
        t += passo
    return out


def test_vista_campi_principali():
    _, v = giro(durata=0.3)[0]
    assert v["gioco"] == "in_gioco"
    assert v["io"]["saldo"] == 4_218_630
    assert [x["nome"] for x in v["io"]["luogo"]] == ["Stanton", "microTech", "Port Tressler"]
    assert v["nave"]["nome"] == "Anvil Liberator"
    assert v["nave"]["scudi"]["facce"] == [0.92, 0.61, 0.88, 0.97]
    assert v["nave"]["qt"]["stato"] == "pronto"
    assert v["contratto"]["titolo"].startswith("Consegna a")


def test_contratto_tenuto_fra_le_revisioni():
    conv = Vista()
    f = api_pb2.TelemetryStreamResponse()
    f.actor.state.tracked_contract.revision = 3
    d = f.actor.state.tracked_contract.details
    d.title, d.objectives_total = "Trasporto", 2
    assert conv.converti(f)["contratto"]["titolo"] == "Trasporto"
    g = api_pb2.TelemetryStreamResponse()
    g.actor.state.tracked_contract.revision = 3          # stessa revisione, senza dettagli
    assert conv.converti(g)["contratto"]["titolo"] == "Trasporto"
    g.actor.state.tracked_contract.revision = 4          # revisione nuova, dettagli non ancora arrivati
    assert conv.converti(g)["contratto"] is None
    h = api_pb2.TelemetryStreamResponse()                # non tracci piu' nulla
    assert conv.converti(h)["contratto"] is None


def test_registro_salti_completi():
    r = Registro()
    for t, v in giro():
        r.registra(v, t)
    s = list(reversed(r.salti()))
    assert len(s) == 2
    a = s[0]
    assert (a["da_nome"], a["a_nome"], a["arrivo_nome"]) == ("Port Tressler", "ARC-L1 Wide Forest Station", "ARC-L1 Wide Forest Station")
    assert a["completo"] == 1 and a["nave"] == "Anvil Liberator"
    assert a["distanza_m"] == pytest.approx(26.4e9, rel=0.02)
    assert a["durata_s"] == pytest.approx(4.0, abs=0.6)
    assert a["qt_inizio"] - a["qt_fine"] == pytest.approx(0.004 * 26.4, rel=0.1)  # 0.4% per Gm (simulatore)
    assert s[1]["da_nome"] == "ARC-L1 Wide Forest Station" and s[1]["a_nome"] == "Area18"
    # luoghi: niente "Stanton" da solo (spazio aperto) fra le visite
    assert [x["luogo_nome"] for x in reversed(r.visite())] == ["Port Tressler", "ARC-L1 Wide Forest Station", "Area18"]
    assert [x["valore"] for x in reversed(r.saldi())] == [4_218_630, 4_368_630, 4_518_630]


def test_registro_salto_interrotto():
    r = Registro()
    righe = giro(viaggio_s=8.0, fermo_s=2.0, durata=13)
    for t, v in righe:
        if 9000 < t < 12000 and v["nave"]["qt"]["stato"] == "in_viaggio":
            v = json.loads(json.dumps(v))
            v["nave"]["qt"] = {"stato": "pronto"}          # esci dal quantum a meta' strada
        r.registra(v, t)
    s = r.salti()
    assert len(s) == 1 and s[0]["completo"] == 0
    assert 0 < s[0]["distanza_m"] < 26.4e9


def test_totp_rfc6238():
    import base64
    s = base64.b32encode(b"12345678901234567890").decode().rstrip("=")
    assert totp.codice(s, 59) == "287082"
    assert totp.codice(s, 1111111109) == "081804"
    assert totp.verifica(s, "287 082", 59 + 25)      # finestra di 30 s
    assert not totp.verifica(s, "287082", 59 + 120)
    assert totp.uri(s).startswith("otpauth://totp/NAVCOM:")


def test_accesso_cookie_e_limite():
    salvati = []
    cfg = {}
    a = Accesso(cfg, lambda c: salvati.append(dict(c)))
    ora = 1_800_000_000
    esito, ck = a.entra("10.0.0.5", "000000" if totp.codice(cfg["totp"], ora) != "000000" else "111111", ora)
    assert esito.startswith("Codice sbagliato") and ck is None
    esito, ck = a.entra("10.0.0.5", totp.codice(cfg["totp"], ora), ora)
    assert esito == "ok" and "HttpOnly" in ck
    tok = ck.split(";")[0]
    assert a.valida(f"altro=1; {tok}", ora)
    assert not a.valida(f"{tok}x", ora)
    assert not a.valida(tok, ora + 31 * 86400)
    for _ in range(5):
        a.entra("10.0.0.9", "123", ora)
    assert a.entra("10.0.0.9", totp.codice(cfg["totp"], ora), ora)[0].startswith("Troppi")
    assert "sessioni" in salvati[-1] and tok.split("=")[1] not in json.dumps(salvati[-1])  # solo l'impronta


def test_ponte_completo_col_simulatore(tmp_path):
    sim, porta_g = avvia(porta=0, passphrase="segreta", copione=Copione(viaggio_s=2, fermo_s=1))
    stato, reg, ferma = Stato(), Registro(str(tmp_path / "r.sqlite3")), threading.Event()
    th = threading.Thread(target=lettore, args=(stato, reg, f"127.0.0.1:{porta_g}", "segreta", ferma), daemon=True)
    th.start()
    srv = ThreadingHTTPServer(("127.0.0.1", 0), gestore(stato, reg, None, web=True, sito=None))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    try:
        for _ in range(50):
            p = json.load(urllib.request.urlopen(base + "/api/stato"))
            if p["vista"]:
                break
            time.sleep(0.1)
        assert p["collegamento"] == "collegato" and p["fresco"]
        assert p["vista"]["nave"]["nome"] == "Anvil Liberator"
        with urllib.request.urlopen(base + "/api/flusso?hz=10") as r:
            riga = r.readline()
            assert riga.startswith(b"data: ") and b'"vista"' in riga
        req = urllib.request.Request(base + "/api/stato", headers={"Origin": "https://lorenzino10.github.io"})
        assert urllib.request.urlopen(req).headers["Access-Control-Allow-Origin"] == "https://lorenzino10.github.io"
        assert b"NAVCOM" in urllib.request.urlopen(base + "/").read()
        with pytest.raises(urllib.error.HTTPError):
            urllib.request.urlopen(base + "/../telemetria/dati/config.json")
    finally:
        ferma.set()
        srv.shutdown()
        sim.stop(0)


def test_ponte_passphrase_sbagliata():
    sim, porta_g = avvia(porta=0, passphrase="giusta")
    stato, ferma = Stato(), threading.Event()
    threading.Thread(target=lettore, args=(stato, Registro(), f"127.0.0.1:{porta_g}", "sbagliata", ferma), daemon=True).start()
    try:
        for _ in range(50):
            if stato.collegamento == "passphrase":
                break
            time.sleep(0.1)
        assert stato.collegamento == "passphrase" and stato.vista is None
    finally:
        ferma.set()
        sim.stop(0)


def test_pagina_dal_sito_con_cache(tmp_path, monkeypatch):
    import navcom_tm.ponte as P
    from http.server import SimpleHTTPRequestHandler
    import functools
    (tmp_path / "su").mkdir()
    (tmp_path / "su" / "index.html").write_text("<title>NAVCOM sito</title>")
    up = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(SimpleHTTPRequestHandler, directory=str(tmp_path / "su")))
    threading.Thread(target=up.serve_forever, daemon=True).start()
    monkeypatch.setattr(P, "CACHE_SITO", str(tmp_path / "cache"))
    base = f"http://127.0.0.1:{up.server_address[1]}/"
    assert P.scarica_sito(base, "index.html") == b"<title>NAVCOM sito</title>"
    up.shutdown(); up.server_close()
    assert P.scarica_sito(base, "index.html", timeout=1) == b"<title>NAVCOM sito</title>"  # offline: dalla cache
    assert P.scarica_sito(base, "../../segreto", timeout=1) is None


def _v(saldo, contratto=None, quantum=0.5, idrogeno=0.5, scafo=0.9, luogo=("Stanton", "Hurston", "Lorville")):
    return {"gioco": "in_gioco", "io": {"saldo": saldo, "luogo": [{"id": x, "nome": x} for x in luogo]},
            "contratto": contratto, "nave": {"nome": "Anvil Liberator", "scafo": scafo, "volo": {"quantum": quantum, "idrogeno": idrogeno}, "qt": {"stato": "pronto"}}}


def test_saldo_motivi_e_sessioni():
    r = Registro()
    c = {"titolo": "Consegna a Lorville", "fatti": 2, "totale": 3}
    r.registra(_v(1000, c), 0)
    r.registra(_v(1000, c), 1000)
    r.registra(_v(1000, None), 2000)                 # non lo tracci piu': consegnato
    r.registra(_v(51000, None), 4000)                # paga
    r.registra(_v(49000, None, quantum=0.5), 60000)  # spesa: il pieno comincia dopo
    r.registra(_v(49000, None, quantum=0.9), 70000)
    r.registra(_v(47000, None, scafo=0.9), 80000)
    r.registra(_v(47000, None, scafo=1.0), 90000)    # riparazione
    r.registra(_v(46000, None), 300000)              # spesa qualsiasi
    r.registra(_v(46000, None), 300000 + 11 * 60000)  # dopo 11 minuti fermo: sessione nuova
    righe = list(reversed(r.saldi()))
    assert [(x["delta"], x["motivo"]) for x in righe] == [
        (None, None), (50000, "paga contratto: Consegna a Lorville"), (-2000, "rifornimento"), (-2000, "riparazione"), (-1000, "spesa")]
    ss = list(reversed(r.sessioni()))
    assert len(ss) == 2 and ss[0]["saldo_inizio"] == 1000 and ss[0]["saldo_fine"] == 46000
