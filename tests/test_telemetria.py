"""PONTE TELEMETRIA: vista, registro dei salti, parola del telefono, ponte completo col simulatore."""
import json
import os
import sys
import threading
import time
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "telemetria"))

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


def test_accesso_parola_cookie_e_limite(tmp_path):
    salvati = []
    cfg = {"totp": "VECCHIO"}
    f = tmp_path / "parola.txt"
    a = Accesso(cfg, lambda c: salvati.append(dict(c)), file=str(f))
    assert "totp" not in cfg and f.read_text().strip()   # QR/Authenticator spariti, parola creata
    f.write_text("Astro Vento 42\n", encoding="utf-8")
    ora = 1_800_000_000
    esito, ck = a.entra("10.0.0.5", "sbagliata", ora)
    assert esito.startswith("Parola sbagliata") and ck is None
    esito, ck = a.entra("10.0.0.5", "  astro   vento 42 ", ora)     # maiuscole e spazi non contano
    assert esito == "ok" and "HttpOnly" in ck
    tok = ck.split(";")[0]
    assert a.valida(f"altro=1; {tok}", ora)
    assert not a.valida(f"{tok}x", ora)
    assert not a.valida(tok, ora + 31 * 86400)
    for _ in range(5):
        a.entra("10.0.0.9", "123", ora)
    assert a.entra("10.0.0.9", "astro vento 42", ora)[0].startswith("Troppi")
    assert "sessioni" in salvati[-1] and tok.split("=")[1] not in json.dumps(salvati[-1])  # solo l'impronta
    assert "astro" not in json.dumps(salvati[-1])                  # la parola non finisce in config.json
    f.write_text("nuova-parola\n", encoding="utf-8")                # parola cambiata: fuori tutti
    assert not a.valida(tok, ora)


def _scendi(v):
    """Stesso frame, ma sei sceso dalla nave (il gioco non manda piu' il veicolo)."""
    v = json.loads(json.dumps(v))
    v["nave"] = None
    return v


def test_parcheggio_quando_scendi():
    r = Registro()
    righe = giro(durata=1.0)
    for t, v in righe:
        r.registra(v, t)
    # a bordo: la nave c'e' come "a bordo", nessuna riga salvata ancora
    p = r.parcheggi()
    assert len(p) == 1 and p[0]["stato"] == "a bordo" and p[0]["id"] is None
    t, v = righe[-1]
    r.registra(_scendi(v), t + 250)
    p = r.parcheggi()
    assert len(p) == 1
    a = p[0]
    assert (a["nave"], a["classe"], a["luogo_nome"], a["fonte"]) == ("Anvil Liberator", "ANVL_Liberator", "Port Tressler", "gioco")
    assert a["catena"] == "Stanton › microTech › Port Tressler"
    assert a["stato"] == "in movimento"  # il simulatore va a 210 m/s anche da fermo
    # risali e riscendi nello stesso posto: niente riga nuova, solo l'ora
    r.registra(v, t + 500)
    r.registra(_scendi(v), t + 900)
    p = r.parcheggi()
    assert len(p) == 1 and p[0]["t_ms"] == t + 900


def test_parcheggio_a_terra_distrutta_e_gioco_chiuso():
    r = Registro()
    t, v = giro(durata=0.3)[0]
    v = json.loads(json.dumps(v))
    v["nave"]["volo"]["a_terra"], v["nave"]["volo"]["velocita"] = True, 0
    r.registra(v, t)
    r.registra(_scendi(v), t + 100)
    assert r.parcheggi()[0]["stato"] == "a terra"
    # seconda nave: crolla
    w = json.loads(json.dumps(v))
    w["nave"].update(nome="Drake Ironclad", classe="DRAK_Ironclad", scafo=0.0)
    r.registra(w, t + 200)
    r.registra(_scendi(w), t + 300)
    assert {x["nave"]: x["stato"] for x in r.parcheggi()} == {"Drake Ironclad": "distrutta", "Anvil Liberator": "a terra"}
    # sali sulla Liberator, il gioco si chiude (stream finito)
    r.registra(v, t + 400)
    r.flusso_chiuso(t + 500)
    assert r.parcheggi()[0]["stato"] == "gioco chiuso a bordo"
    # buco di oltre un minuto nei frame mentre sei a bordo = gioco chiuso a bordo, all'ora dell'ultimo frame
    r.registra(v, t + 600)
    r.registra(v, t + 600 + 120_000)
    assert [x["stato"] for x in r.parcheggi()][:2] == ["a bordo", "gioco chiuso a bordo"]


def test_parcheggio_a_mano():
    r = Registro()
    a = r.parcheggio_a_mano({"azione": "aggiungi", "nave": "Crusader Hercules C2", "luogo": "Lorville", "nota": "hangar 07", "stato": "nell'hangar"}, 1000)
    assert a["fonte"] == "a mano" and a["stato"] == "nell'hangar" and a["nota"] == "hangar 07"
    assert r.parcheggio_a_mano({"azione": "nota", "id": a["id"], "nota": "pad 3"}, 2000)["nota"] == "pad 3"
    assert r.parcheggio_a_mano({"azione": "aggiungi", "nave": ""}, 1) is None
    assert r.parcheggio_a_mano({"azione": "boh", "id": a["id"]}, 1) is None
    r.parcheggio_a_mano({"azione": "togli", "id": a["id"]}, 3000)
    assert r.parcheggi() == []


def test_pericoli_vince_il_piu_recente():
    r = Registro()
    z = {"id": "z-1", "kind": "posto", "place": {"id": "p", "name": "Ruin Station"}, "what": "pirati", "t_ms": 2000}
    assert r.pericolo({"zona": z}, 5000)["what"] == "pirati"
    assert r.pericolo({"zona": {**z, "what": "altro", "t_ms": 1000}}, 5000)["what"] == "pirati"   # piu' vecchia: ignorata
    assert r.pericolo({"zona": {**z, "tolta": True, "t_ms": 3000}}, 5000)["tolta"] is True
    assert r.pericoli()[0]["tolta"] is True          # le tolte restano: gli altri schermi le tolgono
    assert r.pericolo({"zona": {**z, "t_ms": 99999}}, 5000)["t_ms"] == 5000   # niente orari nel futuro
    assert r.pericolo({"zona": {"id": "", "kind": "posto"}}, 1) is None
    assert r.pericolo({"zona": {"id": "x", "kind": "boh"}}, 1) is None
    assert r.pericolo({"zona": {"id": "x", "kind": "posto", "nota": "a" * 5000}}, 1) is None
    assert r.pericolo({}, 1) is None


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
        assert json.load(urllib.request.urlopen(base + "/api/parcheggi"))[0]["stato"] == "a bordo"
        req = urllib.request.Request(base + "/api/parcheggio", method="POST", data=json.dumps({"azione": "aggiungi", "nave": "Ursa", "luogo": "Lorville"}).encode(),
                                     headers={"Content-Type": "application/json", "X-NAVCOM": "1"})
        assert json.load(urllib.request.urlopen(req))["riga"]["nave"] == "Ursa"
        zona = {"id": "z-1", "kind": "rotta", "a": {"id": "a", "name": "Levski"}, "b": {"id": "b", "name": "Nyx I"}, "what": "interdizione", "t_ms": 1000}
        req = urllib.request.Request(base + "/api/pericolo", method="POST", data=json.dumps({"zona": zona}).encode(),
                                     headers={"Content-Type": "application/json", "X-NAVCOM": "1"})
        assert json.load(urllib.request.urlopen(req))["zona"]["b"]["name"] == "Nyx I"
        assert [z["id"] for z in json.load(urllib.request.urlopen(base + "/api/pericoli"))] == ["z-1"]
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


def test_scatola_nera_salva_gli_ultimi_due_minuti():
    from navcom_tm.registro import Registro
    r = Registro()
    t0 = 1_000_000

    def vista(scafo, eventi=()):
        return {"gioco": "in_gioco", "eventi": list(eventi),
                "io": {"luogo": [{"id": "Stanton", "nome": "Stanton"}, {"id": "a18", "nome": "Area18"}], "vitali": {"salute": 0.9}},
                "nave": {"nome": "Anvil Liberator", "scafo": scafo, "scudi": {"livello": 0.5, "facce": [0.5] * 4},
                         "volo": {"velocita": 100}, "qt": {"stato": "spento"}, "spie": {"hit": "grave"}}}
    for i in range(300):  # 150 s a 2 Hz
        r.registra(vista(0.8 - i * 0.0015), t0 + i * 500)
    assert r.scatole() == []
    r.registra(vista(0.03), t0 + 300 * 500)
    sc = r.scatole()
    assert len(sc) == 1 and sc[0]["motivo"] == "nave distrutta" and sc[0]["nave"] == "Anvil Liberator" and sc[0]["luogo"] == "Area18"
    dati = r.scatola(sc[0]["id"])
    assert 235 <= len(dati["campioni"]) <= 242
    assert dati["campioni"][-1]["scafo"] == 0.03
    assert dati["campioni"][-1]["t"] - dati["campioni"][0]["t"] <= 120_000
    r.registra(vista(0.03, ["morto"]), t0 + 301 * 500)  # entro un minuto: niente doppione
    assert len(r.scatole()) == 1
    assert r.salva_ora(t0 + 400 * 500) is True
    assert r.scatole()[0]["motivo"] == "salvata a mano"


def test_comandi_un_tasto_una_azione_col_simulatore():
    from navcom_tm.ponte import Comandi
    from navcom_tm.simulatore import Copione, avvia
    cop = Copione()
    srv, porta = avvia(porta=0, passphrase="pp", copione=cop)
    try:
        c = Comandi(f"127.0.0.1:{porta}", "pp")
        lista = c.azioni()
        assert any(a["azione"] == "v_lights" for a in lista)
        assert c.premi("v_lights")["esito"] == "ok"
        assert cop.tasti["v_lights"] is False
        assert c.premi("v_lights")["esito"] == "troppo_veloce"  # un tasto alla volta
        import time as _t
        _t.sleep(0.45)
        assert c.premi("v_self_destruct")["esito"] == "vietato"  # mai, nemmeno se il gioco lo offre
        sbagliato = Comandi(f"127.0.0.1:{porta}", "no")
        assert "errore" in sbagliato.azioni()
    finally:
        srv.stop(0)


def test_cors_e_post_protetti():
    import http.client
    import json as _j
    import threading
    from http.server import ThreadingHTTPServer
    from navcom_tm.ponte import Stato, gestore
    from navcom_tm.registro import Registro
    srv = ThreadingHTTPServer(("127.0.0.1", 0), gestore(Stato(), Registro(), None, web=False, sito=None))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        def chiedi(metodo, percorso, corpo=None, intest=None):
            c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=5)
            c.request(metodo, percorso, body=corpo, headers=intest or {})
            r = c.getresponse()
            return r.status, dict(r.getheaders()), r.read()
        st, h, _ = chiedi("GET", "/api/stato", intest={"Origin": "https://lorenzino10.github.io"})
        assert st == 200 and h["Access-Control-Allow-Credentials"] == "true"
        st, h, _ = chiedi("GET", "/api/stato", intest={"Origin": "http://127.0.0.1.evil.com"})
        assert "Access-Control-Allow-Origin" not in h
        st, _, _ = chiedi("POST", "/api/comando", _j.dumps({"azione": "v_lights"}), {"Content-Type": "application/json"})
        assert st == 403  # senza X-NAVCOM
        st, _, b = chiedi("POST", "/api/comando", _j.dumps({"azione": "v_lights"}), {"Content-Type": "application/json", "X-NAVCOM": "1"})
        assert st == 403 and _j.loads(b)["esito"] == "spento"  # ponte senza --comandi
        st, _, b = chiedi("GET", "/api/azioni")
        assert _j.loads(b) == {"attivi": False, "azioni": []}
    finally:
        srv.shutdown()


def test_programma_dal_repo_dati_dal_sito(tmp_path, monkeypatch):
    """Il ponte mostra il programma del ramo scaricato (con LIVE) e prende dal sito solo data/."""
    import navcom_tm.ponte as P
    chiesti = []
    monkeypatch.setattr(P, "scarica_sito", lambda base, rel, timeout=6: chiesti.append(rel) or b"{}")
    srv = ThreadingHTTPServer(("127.0.0.1", 0), gestore(Stato(), Registro(), None, web=True, sito="http://x/"))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    try:
        locale = open(os.path.join(P.WEB, "js", "ui-live.js"), "rb").read()
        assert urllib.request.urlopen(base + "/js/ui-live.js").read() == locale
        assert urllib.request.urlopen(base + "/data/destinations/market.json").read() == b"{}"
        assert chiesti == ["data/destinations/market.json"]
    finally:
        srv.shutdown()


def test_appunti_prende_solo_showlocation():
    from navcom_tm.appunti import Appunti, estrai, luogo_da_vista
    assert estrai("Coordinates: x:-18930539540.392610 y:-2610158765.943073 z:0.000000") == {"x": -18930539540.39261, "y": -2610158765.943073, "z": 0.0}
    assert estrai("la mia password segreta") is None
    testi = iter(["ciao", "Coordinates: x:1 y:2 z:3", "Coordinates: x:1 y:2 z:3", "password123", "Coordinates: x:4 y:5 z:6"])
    a = Appunti(leggi=lambda: next(testi), luogo=lambda: {"sistema": "Pyro", "catena": ["Pyro", "Ruin Station"], "nave": "Ironclad"})
    assert a.attivo
    assert a.controlla(1000) is False  # "ciao": non e' una posizione
    assert a.controlla(2000) is True
    assert a.controlla(3000) is False  # stesso testo
    assert a.controlla(4000) is False  # altro testo: non tenuto
    p = a.pacchetto()["ultima"]
    assert p["x"] == 1 and p["t_ms"] == 2000 and p["sistema"] == "Pyro" and "password" not in json.dumps(a.pacchetto())
    assert a.controlla(5000) is True and a.pacchetto()["ultima"]["n"] == 2
    st = Stato()
    st.vista = {"gioco": "in_gioco", "io": {"luogo": [{"id": "1", "nome": "Pyro"}, {"id": "2", "nome": "Ruin Station"}]}, "nave": {"nome": "Ironclad"}}
    assert luogo_da_vista(st) == {"sistema": "Pyro", "catena": ["Pyro", "Ruin Station"], "nave": "Ironclad"}
    st.appunti = a
    assert st.pacchetto()["posizione"]["ultima"]["x"] == 4


def test_guida_salvata_sul_pc(tmp_path):
    import http.client
    file = str(tmp_path / "guida.json")
    srv = ThreadingHTTPServer(("127.0.0.1", 0), gestore(Stato(), Registro(), None, web=False, sito=None, guida=file))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        def chiedi(metodo, percorso, corpo=None, intest=None):
            c = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=5)
            c.request(metodo, percorso, body=corpo, headers=intest or {})
            r = c.getresponse()
            return r.status, json.loads(r.read() or b"null")
        h = {"Content-Type": "application/json", "X-NAVCOM": "1"}
        assert chiedi("GET", "/api/guida") == (200, {})
        assert chiedi("POST", "/api/guida", json.dumps({"at": 5}), {"Content-Type": "application/json"})[0] == 403
        assert chiedi("POST", "/api/guida", json.dumps({"at": 10, "ships": [{"name": "Ironclad"}]}), h) == (200, {"salvato": True})
        st, r = chiedi("POST", "/api/guida", json.dumps({"at": 5, "ships": []}), h)  # piu' vecchia: non sovrascrive
        assert r["salvato"] is False and r["guida"]["ships"][0]["name"] == "Ironclad"
        assert chiedi("GET", "/api/guida")[1]["at"] == 10
        assert chiedi("POST", "/api/guida", "x" * 300_001, h)[0] == 413
    finally:
        srv.shutdown()
