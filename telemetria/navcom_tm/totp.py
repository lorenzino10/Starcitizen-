"""Codici a 6 cifre come Google Authenticator (TOTP, RFC 6238: SHA-1, 30 s, 6 cifre).
Servono solo per aprire il ponte dal telefono sulla rete di casa."""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote


def nuovo_segreto() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def codice(segreto: str, t: float | None = None, passo: int = 30) -> str:
    k = base64.b32decode(segreto + "=" * (-len(segreto) % 8), casefold=True)
    n = int((time.time() if t is None else t) // passo)
    h = hmac.new(k, struct.pack(">Q", n), hashlib.sha1).digest()
    o = h[-1] & 0x0F
    v = (struct.unpack(">I", h[o:o + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{v:06d}"


def verifica(segreto: str, inserito: str, t: float | None = None, finestra: int = 1) -> bool:
    inserito = "".join(ch for ch in str(inserito) if ch.isdigit())
    if len(inserito) != 6:
        return False
    t = time.time() if t is None else t
    return any(hmac.compare_digest(codice(segreto, t + d * 30), inserito) for d in range(-finestra, finestra + 1))


def uri(segreto: str, nome="Ponte NAVCOM", emittente="NAVCOM") -> str:
    return f"otpauth://totp/{quote(emittente)}:{quote(nome)}?secret={segreto}&issuer={quote(emittente)}&algorithm=SHA1&digits=6&period=30"
