"""REGISTRO: salva sul tuo PC (SQLite) quello che serve dopo, frame dopo frame.
 - salti quantum: da dove, verso dove, distanza, durata, carburante quantum usato, nave;
 - luoghi visitati (ogni volta che cambia il luogo piu' interno);
 - saldo aUEC quando cambia.
Niente esce dal PC. I tempi sono quelli dell'orologio del PC (ms)."""
from __future__ import annotations

import json
import sqlite3
import threading

SCHEMA = """
CREATE TABLE IF NOT EXISTS salti (
  id INTEGER PRIMARY KEY, inizio_ms INTEGER, fine_ms INTEGER, durata_s REAL, nave TEXT,
  da_id TEXT, da_nome TEXT, a_id TEXT, a_nome TEXT, arrivo_id TEXT, arrivo_nome TEXT,
  distanza_m REAL, eta_iniziale_s REAL, qt_inizio REAL, qt_fine REAL, completo INTEGER);
CREATE TABLE IF NOT EXISTS visite (id INTEGER PRIMARY KEY, t_ms INTEGER, luogo_id TEXT, luogo_nome TEXT, catena TEXT, nave TEXT);
CREATE TABLE IF NOT EXISTS saldo (id INTEGER PRIMARY KEY, t_ms INTEGER, valore INTEGER, luogo TEXT);
"""


def _piu_interno(io):
    """Luogo piu' interno con nome. Solo il sistema (sei nello spazio aperto) non conta come luogo."""
    luogo = (io or {}).get("luogo") or []
    return luogo[-1] if len(luogo) >= 2 else None


class Registro:
    def __init__(self, percorso=":memory:"):
        self._db = sqlite3.connect(percorso, check_same_thread=False)
        self._db.executescript(SCHEMA)
        self._lock = threading.Lock()
        self._qt_prima = None      # stato qt del frame precedente
        self._aperto = None        # salto in corso
        self._fuori = None         # ultimo luogo con nome visto fuori dal quantum
        self._qt_fermo = None      # carburante quantum prima di partire
        self._ultimo_luogo = None
        self._ultimo_saldo = None
        self._attesa_arrivo = None  # id salto chiuso che aspetta il nome del luogo d'arrivo

    # ------------------------------------------------------------------ ingresso
    def registra(self, v: dict, ora_ms: int):
        with self._lock:
            self._luoghi(v, ora_ms)
            self._saldo(v, ora_ms)
            self._salti(v, ora_ms)

    def _luoghi(self, v, t):
        p = _piu_interno(v.get("io"))
        if not p:
            return
        if self._attesa_arrivo and t - self._attesa_arrivo[1] < 120_000:
            # primo luogo con nome dopo un salto: e' il punto d'arrivo vero
            self._db.execute("UPDATE salti SET arrivo_id=?, arrivo_nome=? WHERE id=?", (p["id"], p["nome"], self._attesa_arrivo[0]))
            self._db.commit()
            self._attesa_arrivo = None
        if self._ultimo_luogo != p["id"]:
            self._ultimo_luogo = p["id"]
            catena = " › ".join(x["nome"] for x in v["io"]["luogo"])
            nave = (v.get("nave") or {}).get("nome")
            self._db.execute("INSERT INTO visite (t_ms, luogo_id, luogo_nome, catena, nave) VALUES (?,?,?,?,?)", (t, p["id"], p["nome"], catena, nave))
            self._db.commit()

    def _saldo(self, v, t):
        io = v.get("io")
        if not io or v.get("gioco") != "in_gioco":
            return
        s = io.get("saldo")
        if s is None or s == self._ultimo_saldo:
            return
        if self._ultimo_saldo is None and s == 0:
            return  # al caricamento il saldo arriva a 0 prima di quello vero
        self._ultimo_saldo = s
        p = _piu_interno(io)
        self._db.execute("INSERT INTO saldo (t_ms, valore, luogo) VALUES (?,?,?)", (t, s, p["nome"] if p else None))
        self._db.commit()

    def _salti(self, v, t):
        nave = v.get("nave") or {}
        qt = nave.get("qt") or {}
        stato = qt.get("stato")
        volo = nave.get("volo") or {}
        if stato != "in_viaggio":
            p = _piu_interno(v.get("io"))
            if p and stato not in ("allineamento",):
                self._fuori = p
            if volo.get("quantum") is not None and stato in ("pronto", "spento", "allineamento", None):
                self._qt_fermo = volo["quantum"]
        if stato == "in_viaggio" and self._qt_prima != "in_viaggio" and not self._aperto:
            self._aperto = {"inizio": t, "nave": nave.get("nome"), "da": self._fuori, "a": qt.get("destinazione"),
                            "dist": qt.get("distanza_m"), "eta0": qt.get("eta_s"), "qt0": self._qt_fermo,
                            "ultima_eta": qt.get("eta_s"), "ultima_dist": qt.get("distanza_m")}
        elif stato == "in_viaggio" and self._aperto:
            a = self._aperto
            a["a"] = a["a"] or qt.get("destinazione")
            if a["dist"] is None:
                a["dist"], a["eta0"] = qt.get("distanza_m"), qt.get("eta_s")
            if qt.get("eta_s") is not None:
                a["ultima_eta"] = qt["eta_s"]
            if qt.get("distanza_m") is not None:
                a["ultima_dist"] = qt["distanza_m"]
        elif stato != "in_viaggio" and self._aperto:
            self._chiudi(t, volo.get("quantum"))
        self._qt_prima = stato

    def _chiudi(self, t, qt_fine):
        a, self._aperto = self._aperto, None
        dist, rest = a["dist"], a["ultima_dist"]
        # completo se a fine viaggio mancava poco (ETA ~0 o < 2% della distanza): altrimenti interrotto a mano
        completo = (a["ultima_eta"] is not None and a["ultima_eta"] <= 3) or (dist and rest is not None and rest <= 0.02 * dist)
        da, verso = a["da"] or {}, a["a"] or {}
        cur = self._db.execute(
            "INSERT INTO salti (inizio_ms, fine_ms, durata_s, nave, da_id, da_nome, a_id, a_nome, distanza_m, eta_iniziale_s, qt_inizio, qt_fine, completo)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (a["inizio"], t, (t - a["inizio"]) / 1000, a["nave"], da.get("id"), da.get("nome"), verso.get("id"), verso.get("nome"),
             (dist - (rest or 0)) if (dist and not completo) else dist, a["eta0"], a["qt0"], qt_fine, 1 if completo else 0))
        self._db.commit()
        self._attesa_arrivo = (cur.lastrowid, t)

    # ------------------------------------------------------------------ uscita
    def salti(self, n=200):
        with self._lock:
            cur = self._db.execute("SELECT * FROM salti ORDER BY inizio_ms DESC LIMIT ?", (n,))
            cols = [c[0] for c in cur.description]
            return [dict(zip(cols, r)) for r in cur.fetchall()]

    def visite(self, n=200):
        with self._lock:
            cur = self._db.execute("SELECT * FROM visite ORDER BY t_ms DESC LIMIT ?", (n,))
            cols = [c[0] for c in cur.description]
            return [dict(zip(cols, r)) for r in cur.fetchall()]

    def saldi(self, n=500):
        with self._lock:
            cur = self._db.execute("SELECT t_ms, valore, luogo FROM saldo ORDER BY t_ms DESC LIMIT ?", (n,))
            return [{"t_ms": a, "valore": b, "luogo": c} for a, b, c in cur.fetchall()]

    def json(self, cosa, n):
        return json.dumps(getattr(self, cosa)(n), ensure_ascii=False)
