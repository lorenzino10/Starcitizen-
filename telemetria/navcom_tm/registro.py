"""REGISTRO: salva sul tuo PC (SQLite) quello che serve dopo, frame dopo frame.
 - salti quantum: da dove, verso dove, distanza, durata, carburante quantum usato, nave;
 - luoghi visitati (ogni volta che cambia il luogo piu' interno);
 - saldo aUEC quando cambia;
 - SCATOLA NERA: gli ultimi 2 minuti (2 campioni al secondo) quando muori, finisci a terra o la nave crolla;
 - PARCHEGGI: dove hai lasciato ogni nave (quando scendi, chiudi il gioco a bordo o la nave crolla);
 - PERICOLI: le zone pericolose che segni nel PIANO DI VOLO (rotte, posti, punti dove ti hanno fermato).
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
CREATE TABLE IF NOT EXISTS scatole (id INTEGER PRIMARY KEY, t_ms INTEGER, motivo TEXT, nave TEXT, luogo TEXT, campioni TEXT);
CREATE TABLE IF NOT EXISTS sessioni (id INTEGER PRIMARY KEY, inizio_ms INTEGER, fine_ms INTEGER, saldo_inizio INTEGER, saldo_fine INTEGER);
CREATE TABLE IF NOT EXISTS parcheggi (id INTEGER PRIMARY KEY, t_ms INTEGER, nave TEXT, classe TEXT, costruttore TEXT, tipo TEXT,
  luogo_id TEXT, luogo_nome TEXT, catena TEXT, stato TEXT, fonte TEXT, nota TEXT, tolta INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS pericoli (id TEXT PRIMARY KEY, t_ms INTEGER, dati TEXT, tolta INTEGER DEFAULT 0);
"""
PAUSA_SESSIONE_MS = 10 * 60_000   # piu' di 10 minuti senza frame in gioco = sessione nuova
SCATOLA_MS = 120_000             # la scatola nera tiene gli ultimi 2 minuti
SCATOLA_PASSO_MS = 500            # un campione ogni mezzo secondo
SCATOLA_PAUSA_MS = 60_000         # dopo un salvataggio, il successivo solo fra un minuto
FINESTRA_MS = 120_000             # carburante/scafo saliti entro 2 minuti dal pagamento = rifornimento/riparazione
BUCO_MS = 60_000                  # piu' di un minuto senza frame mentre eri a bordo = gioco chiuso a bordo
STATI_PARCHEGGIO = ("a terra", "nello spazio", "nell'hangar", "distrutta", "gioco chiuso a bordo", "in movimento")


def _piu_interno(io):
    """Luogo piu' interno con nome. Solo il sistema (sei nello spazio aperto) non conta come luogo."""
    luogo = (io or {}).get("luogo") or []
    return luogo[-1] if len(luogo) >= 2 else None


class Registro:
    def __init__(self, percorso=":memory:"):
        self._db = sqlite3.connect(percorso, check_same_thread=False)
        self._db.executescript(SCHEMA)
        cols = {r[1] for r in self._db.execute("PRAGMA table_info(saldo)")}
        for c, tipo in (("delta", "INTEGER"), ("motivo", "TEXT")):
            if c not in cols:
                self._db.execute(f"ALTER TABLE saldo ADD COLUMN {c} {tipo}")
        self._db.commit()
        self._lock = threading.Lock()
        self._qt_prima = None      # stato qt del frame precedente
        self._aperto = None        # salto in corso
        self._fuori = None         # ultimo luogo con nome visto fuori dal quantum
        self._qt_fermo = None      # carburante quantum prima di partire
        self._ultimo_luogo = None
        self._ultimo_saldo = None
        self._attesa_arrivo = None  # id salto chiuso che aspetta il nome del luogo d'arrivo
        self._sessione = None       # [id, ultimo_ms]
        self._contratto = None      # (titolo, ultimo_ms visto)
        self._contratto_finito = None  # (titolo, ms) contratto sparito o completato
        self._serbatoi = []         # [(ms, quantum, idrogeno, scafo)] ultimi 2 minuti
        self._da_capire = None      # (id riga saldo, ms, valori al pagamento) spesa senza motivo ancora
        self._nastro = []           # campioni della scatola nera (ultimi 2 minuti)
        self._nastro_ultimo = 0
        self._scatola_ultima = -SCATOLA_PAUSA_MS
        self._scafo_prima = None
        self._ultima_nave = None
        self._a_bordo = None        # ultima nave in cui eri, con il luogo: diventa un parcheggio quando scendi
        self._ultimo_frame = None

    # ------------------------------------------------------------------ ingresso
    def registra(self, v: dict, ora_ms: int):
        with self._lock:
            self._luoghi(v, ora_ms)
            self._sessioni(v, ora_ms)
            self._indizi(v, ora_ms)
            self._saldo(v, ora_ms)
            self._scatola(v, ora_ms)
            self._salti(v, ora_ms)
            self._parcheggi(v, ora_ms)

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

    def _sessioni(self, v, t):
        if v.get("gioco") != "in_gioco":
            return
        saldo = (v.get("io") or {}).get("saldo")
        if self._sessione and t - self._sessione[1] <= PAUSA_SESSIONE_MS:
            if t - self._sessione[1] >= 15_000:   # aggiorna la fine ogni 15 s, non a ogni frame
                self._db.execute("UPDATE sessioni SET fine_ms=?, saldo_fine=? WHERE id=?", (t, saldo, self._sessione[0]))
                self._db.commit()
                self._sessione[1] = t
            return
        cur = self._db.execute("INSERT INTO sessioni (inizio_ms, fine_ms, saldo_inizio, saldo_fine) VALUES (?,?,?,?)", (t, t, saldo, saldo))
        self._db.commit()
        self._sessione = [cur.lastrowid, t]

    def _indizi(self, v, t):
        """Ricorda cosa e' appena successo, per capire il motivo di un cambio di saldo."""
        c = v.get("contratto")
        if c and c.get("titolo"):
            if c.get("totale") and c.get("fatti") == c.get("totale"):
                self._contratto_finito = (c["titolo"], t)
            self._contratto = (c["titolo"], t)
        elif self._contratto and t - self._contratto[1] < 5_000:
            self._contratto_finito = (self._contratto[0], t)   # non lo tracci piu': consegnato o abbandonato
            self._contratto = None
        n = v.get("nave") or {}
        volo = n.get("volo") or {}
        self._serbatoi = [x for x in self._serbatoi if t - x[0] <= FINESTRA_MS] + [(t, volo.get("quantum"), volo.get("idrogeno"), n.get("scafo"))]
        if self._da_capire and t - self._da_capire[1] <= FINESTRA_MS:
            motivo = self._motivo_spesa(self._da_capire[2])
            if motivo:
                self._db.execute("UPDATE saldo SET motivo=? WHERE id=?", (motivo, self._da_capire[0]))
                self._db.commit()
                self._da_capire = None
        elif self._da_capire:
            self._da_capire = None

    def _motivo_spesa(self, prima):
        """Rifornimento o riparazione se, rispetto al momento `prima`, carburante o scafo sono saliti."""
        q0, h0, s0 = prima
        _, q, h, s = self._serbatoi[-1]
        if (q is not None and q0 is not None and q - q0 > 0.02) or (h is not None and h0 is not None and h - h0 > 0.02):
            return "rifornimento"
        if s is not None and s0 is not None and s - s0 > 0.01:
            return "riparazione"
        return None

    def _saldo(self, v, t):
        io = v.get("io")
        if not io or v.get("gioco") != "in_gioco":
            return
        s = io.get("saldo")
        if s is None or s == self._ultimo_saldo:
            return
        if self._ultimo_saldo is None and s == 0:
            return  # al caricamento il saldo arriva a 0 prima di quello vero
        delta = None if self._ultimo_saldo is None else s - self._ultimo_saldo
        self._ultimo_saldo = s
        p = _piu_interno(io)
        motivo = None
        if delta is not None and delta > 0:
            f = self._contratto_finito
            motivo = f"paga contratto: {f[0]}" if f and t - f[1] <= FINESTRA_MS else "entrata"
            if f and motivo != "entrata":
                self._contratto_finito = None
        elif delta is not None and delta < 0:
            # confronta con i valori piu' bassi degli ultimi 2 minuti: il pieno puo' essere gia' cominciato
            vals = self._serbatoi
            prima = (min((x[1] for x in vals if x[1] is not None), default=None),
                     min((x[2] for x in vals if x[2] is not None), default=None),
                     min((x[3] for x in vals if x[3] is not None), default=None))
            motivo = self._motivo_spesa(prima) or "spesa"
        cur = self._db.execute("INSERT INTO saldo (t_ms, valore, luogo, delta, motivo) VALUES (?,?,?,?,?)", (t, s, p["nome"] if p else None, delta, motivo))
        self._db.commit()
        if motivo == "spesa":
            self._da_capire = (cur.lastrowid, t, prima)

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

    # ------------------------------------------------------------------ parcheggi
    def _parcheggi(self, v, t):
        if self._a_bordo and self._ultimo_frame is not None and t - self._ultimo_frame > BUCO_MS:
            self._lascia(self._a_bordo, self._ultimo_frame, "gioco chiuso a bordo")   # buco nei frame: il gioco si e' chiuso
        self._ultimo_frame = t
        nave = v.get("nave")
        in_gioco = v.get("gioco") == "in_gioco"
        if nave and in_gioco and (nave.get("nome") or nave.get("classe")):
            io = v.get("io") or {}
            prima = self._a_bordo
            if prima and prima["classe"] != nave.get("classe"):
                self._lascia(prima, t)   # passato da una nave all'altra senza frame vuoti
            volo = nave.get("volo") or {}
            luogo = io.get("luogo") or (prima or {}).get("luogo") or []
            self._a_bordo = {"nome": nave.get("nome") or nave.get("classe"), "classe": nave.get("classe") or nave.get("nome"),
                             "costruttore": nave.get("costruttore"), "tipo": nave.get("tipo"), "luogo": luogo,
                             "a_terra": volo.get("a_terra"), "velocita": volo.get("velocita"), "scafo": nave.get("scafo"),
                             "quota": volo.get("quota_radar"), "t": t}
            return
        if self._a_bordo:
            if not in_gioco:
                self._lascia(self._a_bordo, t, "gioco chiuso a bordo")
            else:
                self._lascia(self._a_bordo, t)

    def flusso_chiuso(self, ora_ms):
        """Il gioco ha chiuso lo stream (gioco chiuso o caduto): la nave resta dove eri."""
        with self._lock:
            if self._a_bordo:
                self._lascia(self._a_bordo, ora_ms, "gioco chiuso a bordo")

    @staticmethod
    def _stato_nave(b):
        if b.get("scafo") is not None and b["scafo"] <= 0.05:
            return "distrutta"
        vel = b.get("velocita")
        if b.get("a_terra"):
            return "a terra"
        if vel is not None and vel > 5:
            return "in movimento"
        return "nello spazio" if len(b.get("luogo") or []) < 2 else "a terra"

    def _lascia(self, b, t, stato=None):
        self._a_bordo = None
        stato = "distrutta" if self._stato_nave(b) == "distrutta" else (stato or self._stato_nave(b))
        luogo = b.get("luogo") or []
        dove = luogo[-1] if luogo else {"id": None, "nome": None}
        catena = " › ".join(x["nome"] for x in luogo) or None
        ultimo = self._db.execute("SELECT id, luogo_id, stato, fonte FROM parcheggi WHERE classe=? AND tolta=0 ORDER BY t_ms DESC, id DESC LIMIT 1", (b["classe"],)).fetchone()
        if ultimo and ultimo[1] == dove["id"] and ultimo[2] == stato and ultimo[3] == "gioco":
            # risalito e sceso nello stesso posto: aggiorno l'ora, niente riga nuova (la nota resta)
            self._db.execute("UPDATE parcheggi SET t_ms=? WHERE id=?", (t, ultimo[0]))
        else:
            self._db.execute("INSERT INTO parcheggi (t_ms, nave, classe, costruttore, tipo, luogo_id, luogo_nome, catena, stato, fonte) VALUES (?,?,?,?,?,?,?,?,?, 'gioco')",
                             (t, b["nome"], b["classe"], b.get("costruttore"), b.get("tipo"), dove["id"], dove["nome"], catena, stato))
        self._db.commit()

    def parcheggio_a_mano(self, dati, ora_ms):
        """Dalla scheda NAVI: aggiungi a mano, cambia la nota, togli. Torna la riga (o None)."""
        azione = dati.get("azione")
        testo = lambda k, n=120: (str(dati.get(k) or "").strip()[:n] or None)  # noqa: E731
        with self._lock:
            if azione == "aggiungi":
                nave = testo("nave", 80)
                if not nave:
                    return None
                stato = dati.get("stato") if dati.get("stato") in STATI_PARCHEGGIO else "a terra"
                try:
                    t = int(dati.get("t_ms") or ora_ms)
                except (TypeError, ValueError):
                    t = ora_ms
                cur = self._db.execute("INSERT INTO parcheggi (t_ms, nave, classe, luogo_id, luogo_nome, catena, stato, fonte, nota) VALUES (?,?,?,?,?,?,?, 'a mano', ?)",
                                       (min(t, ora_ms), nave, testo("classe", 80) or nave, testo("luogo_id", 80), testo("luogo"), testo("catena", 200) or testo("luogo"), stato, testo("nota", 200)))
                self._db.commit()
                return self._riga(cur.lastrowid)
            try:
                ident = int(dati.get("id"))
            except (TypeError, ValueError):
                return None
            if azione == "nota":
                self._db.execute("UPDATE parcheggi SET nota=? WHERE id=?", (testo("nota", 200), ident))
            elif azione == "togli":
                self._db.execute("UPDATE parcheggi SET tolta=1 WHERE id=?", (ident,))
            else:
                return None
            self._db.commit()
            return self._riga(ident)

    def _riga(self, ident):
        cur = self._db.execute("SELECT * FROM parcheggi WHERE id=?", (ident,))
        cols = [c[0] for c in cur.description]
        r = cur.fetchone()
        return dict(zip(cols, r)) if r else None

    def parcheggi(self, n=500):
        with self._lock:
            cur = self._db.execute("SELECT * FROM parcheggi WHERE tolta=0 ORDER BY t_ms DESC, id DESC LIMIT ?", (n,))
            cols = [c[0] for c in cur.description]
            righe = [dict(zip(cols, r)) for r in cur.fetchall()]
            if self._a_bordo:   # la nave in cui sei adesso, non ancora parcheggiata
                b = self._a_bordo
                dove = (b.get("luogo") or [{}])[-1]
                righe.insert(0, {"id": None, "t_ms": b["t"], "nave": b["nome"], "classe": b["classe"], "costruttore": b.get("costruttore"),
                                 "tipo": b.get("tipo"), "luogo_id": dove.get("id"), "luogo_nome": dove.get("nome"),
                                 "catena": " › ".join(x["nome"] for x in b.get("luogo") or []) or None, "stato": "a bordo", "fonte": "gioco", "nota": None, "tolta": 0})
            return righe

    # ------------------------------------------------------------------ pericoli
    def pericolo(self, dati, ora_ms):
        """Dal PIANO DI VOLO: salva una zona pericolosa (anche "tolta"). Vince la versione piu' recente.
        La zona e' un oggetto JSON del browser (id, kind, ...): qui si controlla solo forma e misura."""
        z = dati.get("zona") if isinstance(dati, dict) else None
        if not isinstance(z, dict):
            return None
        ident = str(z.get("id") or "").strip()[:60]
        if not ident or z.get("kind") not in ("rotta", "posto", "punto"):
            return None
        try:
            t = min(int(z.get("t_ms") or ora_ms), ora_ms)
        except (TypeError, ValueError):
            t = ora_ms
        testo = json.dumps({**z, "id": ident, "t_ms": t}, ensure_ascii=False)
        if len(testo) > 4000:
            return None
        with self._lock:
            prima = self._db.execute("SELECT t_ms FROM pericoli WHERE id=?", (ident,)).fetchone()
            if not prima or prima[0] <= t:
                self._db.execute("INSERT OR REPLACE INTO pericoli (id, t_ms, dati, tolta) VALUES (?,?,?,?)", (ident, t, testo, 1 if z.get("tolta") else 0))
                self._db.commit()
            r = self._db.execute("SELECT dati FROM pericoli WHERE id=?", (ident,)).fetchone()
        return json.loads(r[0])

    def pericoli(self, n=2000):
        """Tutte le zone, anche quelle tolte (servono agli altri schermi per toglierle)."""
        with self._lock:
            righe = self._db.execute("SELECT dati FROM pericoli ORDER BY t_ms DESC LIMIT ?", (n,)).fetchall()
        return [json.loads(r[0]) for r in righe]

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

    # ------------------------------------------------------------------ scatola nera
    @staticmethod
    def campione(v: dict, ora_ms: int) -> dict:
        nave = v.get("nave") or {}
        volo = nave.get("volo") or {}
        sc = nave.get("scudi") or {}
        dbg = v.get("debug") or {}
        io = v.get("io") or {}
        luogo = _piu_interno(io)
        return {"t": ora_ms, "scafo": nave.get("scafo"), "scudi": sc.get("livello"), "facce": sc.get("facce"),
                "vel": volo.get("velocita"), "quota": volo.get("quota_radar"), "g": volo.get("g"),
                "qt": (nave.get("qt") or {}).get("stato"), "modo": nave.get("modo"),
                "spie": {k: x for k, x in (nave.get("spie") or {}).items() if x not in ("ok", "spenta")} or None,
                "salute": ((io.get("vitali") or {}).get("salute")), "luogo": luogo["nome"] if luogo else None,
                "eventi": v.get("eventi") or None, "fps": dbg.get("fps"), "ping": dbg.get("ping_ms")}

    def _scatola(self, v, ora_ms):
        if v.get("gioco") != "in_gioco":
            return
        eventi = v.get("eventi") or []
        if ora_ms - self._nastro_ultimo >= SCATOLA_PASSO_MS or eventi:
            self._nastro.append(self.campione(v, ora_ms))
            self._nastro_ultimo = ora_ms
            while self._nastro and ora_ms - self._nastro[0]["t"] > SCATOLA_MS:
                self._nastro.pop(0)
        nave = v.get("nave")
        scafo = (nave or {}).get("scafo")
        motivo = None
        if "morto" in eventi:
            motivo = "morte"
        elif "a_terra" in eventi:
            motivo = "a terra (ferito)"
        elif scafo is not None and self._scafo_prima is not None and self._scafo_prima > 0.05 >= scafo:
            motivo = "nave distrutta"
        elif self._scafo_prima is not None and self._scafo_prima < 0.3 and nave is None:
            motivo = "nave persa (scafo sotto il 30%)"
        if nave is not None:
            self._scafo_prima = scafo
            self._ultima_nave = nave.get("nome") or self._ultima_nave
        elif motivo is None:
            self._scafo_prima = None
        if motivo and ora_ms - self._scatola_ultima >= SCATOLA_PAUSA_MS and self._nastro:
            if self._nastro[-1]["t"] != ora_ms:
                self._nastro.append(self.campione(v, ora_ms))  # il frame dell'incidente c'e' sempre
            self.salva_scatola(motivo, ora_ms)

    def salva_scatola(self, motivo, ora_ms):
        luogo = next((c["luogo"] for c in reversed(self._nastro) if c.get("luogo")), None)
        self._db.execute("INSERT INTO scatole(t_ms, motivo, nave, luogo, campioni) VALUES (?,?,?,?,?)",
                         (ora_ms, motivo, self._ultima_nave, luogo, json.dumps(self._nastro, ensure_ascii=False)))
        self._db.commit()
        self._scatola_ultima = ora_ms

    def salva_ora(self, ora_ms):
        """Scatola nera salvata a mano (tasto in LIVE)."""
        with self._lock:
            if not self._nastro:
                return False
            self.salva_scatola("salvata a mano", ora_ms)
            return True

    def scatole(self, n=50):
        with self._lock:
            cur = self._db.execute("SELECT id, t_ms, motivo, nave, luogo, length(campioni) FROM scatole ORDER BY t_ms DESC LIMIT ?", (n,))
            return [{"id": i, "t_ms": t, "motivo": m, "nave": nv, "luogo": lg, "byte": b} for i, t, m, nv, lg, b in cur.fetchall()]

    def scatola(self, ident):
        with self._lock:
            r = self._db.execute("SELECT id, t_ms, motivo, nave, luogo, campioni FROM scatole WHERE id=?", (ident,)).fetchone()
        if not r:
            return None
        return {"id": r[0], "t_ms": r[1], "motivo": r[2], "nave": r[3], "luogo": r[4], "campioni": json.loads(r[5])}

    def saldi(self, n=500):
        with self._lock:
            cur = self._db.execute("SELECT id, t_ms, valore, luogo, delta, motivo FROM saldo ORDER BY t_ms DESC, id DESC LIMIT ?", (n,))
            return [{"id": i, "t_ms": a, "valore": b, "luogo": c, "delta": d, "motivo": m} for i, a, b, c, d, m in cur.fetchall()]

    def sessioni(self, n=200):
        with self._lock:
            cur = self._db.execute("SELECT id, inizio_ms, fine_ms, saldo_inizio, saldo_fine FROM sessioni ORDER BY inizio_ms DESC LIMIT ?", (n,))
            return [{"id": i, "inizio_ms": a, "fine_ms": b, "saldo_inizio": c, "saldo_fine": d} for i, a, b, c, d in cur.fetchall()]

    def json(self, cosa, n):
        return json.dumps(getattr(self, cosa)(n), ensure_ascii=False)
