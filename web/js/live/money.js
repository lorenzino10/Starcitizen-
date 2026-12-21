// CONTI VERI (telemetria LIVE): aUEC all'ora per giorno e per sessione, contratti pagati.
// Dati del ponte: saldo (movimenti con motivo) e sessioni (periodi in gioco). Funzioni pure.
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Ore di gioco e guadagno netto per giorno (ultimi `n` giorni con dati), aUEC/ora. */
export function perDay(saldi, sessioni, n = 7) {
  const out = new Map();
  const get = (k) => { if (!out.has(k)) out.set(k, { day: k, net: 0, in: 0, out: 0, hours: 0 }); return out.get(k); };
  for (const s of sessioni ?? []) if (s.fine_ms > s.inizio_ms) get(day(s.inizio_ms)).hours += (s.fine_ms - s.inizio_ms) / 3.6e6;
  for (const r of saldi ?? []) {
    if (r.delta == null) continue;
    const g = get(day(r.t_ms)); g.net += r.delta; if (r.delta > 0) g.in += r.delta; else g.out -= r.delta;
  }
  return [...out.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-n)
    .map((g) => ({ ...g, perHour: g.hours >= 0.05 ? g.net / g.hours : null }));
}

/** Sessione in corso (o l'ultima): durata, netto, aUEC/ora. */
export function lastSession(saldi, sessioni) {
  const s = [...(sessioni ?? [])].sort((a, b) => b.inizio_ms - a.inizio_ms)[0];
  if (!s) return null;
  const net = (saldi ?? []).filter((r) => r.delta != null && r.t_ms >= s.inizio_ms && r.t_ms <= s.fine_ms + 60000).reduce((n, r) => n + r.delta, 0);
  const hours = (s.fine_ms - s.inizio_ms) / 3.6e6;
  return { start: s.inizio_ms, hours, net, perHour: hours >= 0.05 ? net / hours : null };
}

/** Contratti pagati, raggruppati per titolo: volte, totale, media. */
export function paidContracts(saldi) {
  const m = new Map();
  for (const r of saldi ?? []) {
    const t = /^paga contratto: (.+)$/.exec(r.motivo ?? '')?.[1]; if (!t || !(r.delta > 0)) continue;
    const x = m.get(t) ?? { title: t, times: 0, total: 0, last: 0 }; x.times++; x.total += r.delta; x.last = Math.max(x.last, r.t_ms); m.set(t, x);
  }
  return [...m.values()].map((x) => ({ ...x, avg: x.total / x.times })).sort((a, b) => b.total - a.total);
}

/** Spese per motivo (rifornimento, riparazione, spesa) nel periodo. */
export function spendByReason(saldi, since = 0) {
  const m = new Map();
  for (const r of saldi ?? []) if (r.delta < 0 && r.t_ms >= since) { const k = r.motivo ?? 'spesa'; m.set(k, (m.get(k) ?? 0) - r.delta); }
  return [...m].map(([why, total]) => ({ why, total })).sort((a, b) => b.total - a.total);
}
