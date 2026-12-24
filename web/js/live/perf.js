// DIAGNOSTICA LAG (telemetria LIVE): campioni degli ultimi 2 minuti e chi e' il colpevole.
// I numeri arrivano solo con "Game Telemetry Debug Info" acceso nelle opzioni del gioco.
const KEEP_MS = 120000;
const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function pushPerf(buf, d, now) {
  if (!d) return buf;
  const last = buf.at(-1);
  if (last && now - last.t < 450) return buf;
  buf.push({ t: now, fps: d.fps, gpu: d.gpu_ms, main: d.main_ms, render: d.render_ms, ping: d.ping_ms, loss: d.perdita, sfps: d.server_fps, hitch: d.server_scatti, vram: d.vram });
  while (buf.length && now - buf[0].t > KEEP_MS) buf.shift();
  return buf;
}

/** Diagnosi sugli ultimi 30 s: { who: 'ok'|'server'|'rete'|'pc'|'dati', title, detail, m: medie } */
export function diagnose(buf, now = buf.at(-1)?.t ?? 0) {
  const w = buf.filter((s) => now - s.t <= 30000);
  if (w.length < 4) return { who: 'dati', title: 'Pochi dati', detail: 'Accendi "Game Telemetry Debug Info" nelle opzioni del gioco e aspetta qualche secondo.', m: {} };
  const g = (k) => med(w.map((s) => s[k]).filter((x) => x != null));
  const m = { fps: g('fps'), gpu: g('gpu'), main: g('main'), render: g('render'), ping: g('ping'), loss: g('loss'), sfps: g('sfps') };
  const hitch = w.length > 1 && w.at(-1).hitch != null && w[0].hitch != null ? w.at(-1).hitch - w[0].hitch : null;
  m.hitch = hitch;
  if (m.sfps != null && m.sfps < 10) return { who: 'server', title: 'È il server', detail: `Il server gira a ${m.sfps.toFixed(0)} fps (sotto 10 tutto va a scatti: NPC fermi, ascensori lenti, desync). Non dipende da te: cambiare shard aiuta.`, m };
  if ((m.loss != null && m.loss > 2) || (m.ping != null && m.ping > 180)) return { who: 'rete', title: 'È la rete', detail: `Ping ${m.ping?.toFixed(0) ?? '?'} ms, pacchetti persi ${m.loss?.toFixed(1) ?? '?'}%. Controlla Wi-Fi/cavo o scegli una regione più vicina.`, m };
  if (m.fps != null && m.fps < 30) {
    const gpuBound = m.gpu != null && m.main != null && m.gpu > m.main * 1.1;
    return { who: 'pc', title: 'È il PC', detail: gpuBound ? `Scheda video al limite (GPU ${m.gpu.toFixed(1)} ms per frame contro CPU ${m.main.toFixed(1)} ms): abbassa risoluzione o qualità.` : `Processore al limite (thread principale ${m.main?.toFixed(1) ?? '?'} ms per frame): nelle città è normale, nello spazio no.`, m };
  }
  if (hitch != null && hitch > 20) return { who: 'server', title: 'Il server scatta', detail: `${hitch} scatti del server negli ultimi 30 secondi, anche se la media è buona.`, m };
  return { who: 'ok', title: 'Tutto a posto', detail: `${m.fps?.toFixed(0) ?? '?'} fps, ping ${m.ping?.toFixed(0) ?? '?'} ms, server a ${m.sfps?.toFixed(0) ?? '?'} fps.`, m };
}
