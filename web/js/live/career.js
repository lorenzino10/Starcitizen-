// CARRIERA (telemetria LIVE): i numeri della tua vita da trasportatore, dal registro del ponte.
const day = (t) => new Date(t).toISOString().slice(0, 10);

export function career({ salti = [], visite = [], saldi = [], sessioni = [] } = {}) {
  const ok = salti.filter((s) => s.completo);
  const hours = sessioni.reduce((n, s) => n + Math.max(0, s.fine_ms - s.inizio_ms) / 3.6e6, 0);
  const qtHours = salti.reduce((n, s) => n + (s.durata_s ?? 0) / 3600, 0);
  const gm = ok.reduce((n, s) => n + (s.distanza_m ?? 0) / 1e9, 0);
  const earned = saldi.reduce((n, r) => n + (r.delta > 0 ? r.delta : 0), 0);
  const spent = saldi.reduce((n, r) => n + (r.delta < 0 ? -r.delta : 0), 0);
  const paid = saldi.filter((r) => r.delta > 0 && /^paga contratto/.test(r.motivo ?? '')).length;
  const places = new Map();
  for (const v of visite) { const k = v.luogo_nome ?? v.luogo_id; if (k) places.set(k, (places.get(k) ?? 0) + 1); }
  const routes = new Map();
  for (const s of ok) { const k = `${s.da_nome ?? '?'} → ${s.arrivo_nome ?? s.a_nome ?? '?'}`; const r = routes.get(k) ?? { route: k, n: 0, gm: 0 }; r.n++; r.gm += (s.distanza_m ?? 0) / 1e9; routes.set(k, r); }
  const ships = new Map();
  for (const s of salti) if (s.nave) ships.set(s.nave, (ships.get(s.nave) ?? 0) + 1);
  const days = new Map();
  for (const r of saldi) if (r.delta != null) days.set(day(r.t_ms), (days.get(day(r.t_ms)) ?? 0) + r.delta);
  const best = [...days].sort((a, b) => b[1] - a[1])[0];
  const longest = ok.reduce((b, s) => ((s.distanza_m ?? 0) > (b?.distanza_m ?? 0) ? s : b), null);
  const first = Math.min(...[...salti.map((s) => s.inizio_ms), ...sessioni.map((s) => s.inizio_ms)].filter(Boolean));
  return {
    since: Number.isFinite(first) ? first : null,
    hours, qtHours, jumps: ok.length, broken: salti.length - ok.length, gm, earned, spent, net: earned - spent, paid,
    perHour: hours >= 0.1 ? (earned - spent) / hours : null,
    places: [...places].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    routes: [...routes.values()].sort((a, b) => b.n - a.n),
    ships: [...ships].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    bestDay: best ? { day: best[0], net: best[1] } : null,
    longest: longest ? { from: longest.da_nome, to: longest.arrivo_nome ?? longest.a_nome, gm: longest.distanza_m / 1e9 } : null,
  };
}
