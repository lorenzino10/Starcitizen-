"""APPUNTI: prende da solo il risultato di /showlocation dagli appunti del PC.

Scrivi /showlocation nella chat di Star Citizen: il gioco copia negli appunti una riga tipo
    Coordinates: x:-18930539540.392610 y:-2610158765.943073 z:0.000000
(metri, rispetto al centro del sistema). Il ponte guarda gli appunti una volta al secondo e tiene SOLO
le righe con le tre coordinate: tutto il resto che copi (testi, password) non viene letto oltre il
controllo e non viene mai salvato ne' mandato a nessuno.

Solo Windows (le API degli appunti di user32 via ctypes, niente librerie in piu'). Su altri sistemi o
se gli appunti non si aprono, resta spento e NAVCOM ti fa incollare a mano.
"""
from __future__ import annotations

import re
import sys
import threading
import time

_NUM = r"([-+]?\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?)"
_XYZ = re.compile(rf"x\s*[:=]\s*{_NUM}[\s,;]*y\s*[:=]\s*{_NUM}[\s,;]*z\s*[:=]\s*{_NUM}", re.I)


def estrai(testo):
    """{'x','y','z'} in metri dalla riga di /showlocation, o None se il testo non e' una posizione."""
    if not testo or len(testo) > 2000:
        return None
    m = _XYZ.search(testo)
    if not m:
        return None
    try:
        x, y, z = (float(g.replace(",", ".")) for g in m.groups())
    except ValueError:
        return None
    return {"x": x, "y": y, "z": z}


def leggi_windows():
    """Testo degli appunti (o None). Prima controlla il numero di sequenza: legge solo se e' cambiato."""
    import ctypes
    from ctypes import wintypes
    u, k = ctypes.windll.user32, ctypes.windll.kernel32
    u.GetClipboardData.restype = wintypes.HANDLE
    k.GlobalLock.argtypes = [wintypes.HGLOBAL]
    k.GlobalLock.restype = wintypes.LPVOID
    k.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
    if not u.IsClipboardFormatAvailable(13):  # CF_UNICODETEXT
        return None
    if not u.OpenClipboard(None):
        return None
    try:
        h = u.GetClipboardData(13)
        if not h:
            return None
        p = k.GlobalLock(h)
        if not p:
            return None
        try:
            return ctypes.wstring_at(p)[:2000]
        finally:
            k.GlobalUnlock(h)
    finally:
        u.CloseClipboard()


def sequenza_windows():
    import ctypes
    return int(ctypes.windll.user32.GetClipboardSequenceNumber())


class Appunti:
    """Ultima posizione presa dagli appunti, con il luogo che il gioco diceva in quel momento."""

    def __init__(self, leggi=None, sequenza=None, luogo=None, ogni_s=1.0):
        win = sys.platform == "win32"
        self.leggi = leggi or (leggi_windows if win else None)
        self.sequenza = sequenza or (sequenza_windows if win and not leggi else None)
        self.luogo = luogo or (lambda: None)  # -> {"sistema", "catena": [nomi], "nave"} dal gioco
        self.ogni_s = ogni_s
        self.attivo = self.leggi is not None
        self.ultima = None
        self.n = 0
        self._seq = None
        self._testo = None
        self._lock = threading.Lock()

    def controlla(self, ora_ms=None):
        """Un giro: True se ha trovato una posizione NUOVA."""
        if not self.leggi:
            return False
        try:
            if self.sequenza:
                s = self.sequenza()
                if s == self._seq:
                    return False
                self._seq = s
            t = self.leggi()
        except Exception:  # noqa: BLE001  - appunti occupati da un altro programma: riprovo dopo
            return False
        if not t or t == self._testo:
            return False
        self._testo = t
        p = estrai(t)
        if not p:
            return False
        with self._lock:
            self.n += 1
            self.ultima = {**p, "t_ms": int(ora_ms if ora_ms is not None else time.time() * 1000), "n": self.n,
                           "fonte": "appunti del PC", **(self.luogo() or {})}
        return True

    def pacchetto(self):
        with self._lock:
            return {"attivo": self.attivo, "ultima": self.ultima}

    def gira(self, ferma: threading.Event):
        while not ferma.is_set():
            self.controlla()
            ferma.wait(self.ogni_s)


def luogo_da_vista(stato):
    """Sistema, catena dei luoghi e nave dalla vista del gioco in questo momento (o None)."""
    v = getattr(stato, "vista", None) or {}
    if v.get("gioco") != "in_gioco":
        return None
    nomi = [x.get("nome") for x in (v.get("io") or {}).get("luogo") or [] if x.get("nome")]
    nave = v.get("nave") or {}
    return {"sistema": nomi[0] if nomi else None, "catena": nomi, "nave": nave.get("nome") or nave.get("classe")}
