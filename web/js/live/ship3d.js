// PLANCIA 3D: ologramma della nave con lo scafo colorato dalla salute e il guscio degli scudi diviso
// in 4 facce (davanti, dietro, sinistra, destra: l'ordine della telemetria). WebGL2, nessuna libreria.
// Il modello vero e' l'ologramma del sito RSI scaricato dal ponte SUL TUO PC (mai nel repository);
// senza ponte o senza modello si vede una sagoma generica fatta di scatole.
import { CTM } from '../../vendor/openctm-js/ctm.mjs';

// ------------------------------------------------------------------ funzioni pure (testate)
/** Colore dello scafo: verde sopra 70%, ambra fino a 35%, poi rosso. */
export function healthColor(h) {
  if (h == null) return [0.45, 0.75, 1.0];
  if (h >= 0.7) return [0.25, 0.85, 0.55];
  if (h >= 0.35) return [0.95, 0.68, 0.2];
  return [0.95, 0.27, 0.22];
}
/** Colore di una faccia scudo: ciano pieno, sbiadisce e diventa ambra/rossa quando cala. */
export function shieldColor(x) {
  if (x == null) return [0.3, 0.6, 1.0, 0.0];
  const a = 0.08 + 0.22 * Math.max(0, Math.min(1, x));
  if (x >= 0.7) return [0.25, 0.75, 1.0, a];
  if (x >= 0.35) return [0.98, 0.7, 0.2, a + 0.08];
  return [1.0, 0.25, 0.2, a + 0.25]; // faccia quasi vuota: rossa e piu' visibile
}
/** Faccia scudo di una direzione (x laterale, z lungo la nave, prua verso +z): 0 F, 1 B, 2 L, 3 R. */
export function faceOf(x, z) { return Math.abs(z) >= Math.abs(x) ? (z >= 0 ? 0 : 1) : (x < 0 ? 2 : 3); }

/** Scatola che contiene i vertici. */
export function bounds(pos) {
  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return { min, max, size: max.map((v, k) => v - min[k]), center: max.map((v, k) => (v + min[k]) / 2) };
}
/** Normali per vertice (media delle facce), se il file non le ha. */
export function computeNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3; const b = idx[t + 1] * 3; const c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a]; const uy = pos[b + 1] - pos[a + 1]; const uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a]; const vy = pos[c + 1] - pos[a + 1]; const vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
/**
 * Porta il modello nel sistema della PLANCIA: centrato, lato piu' lungo = 2, alto = +y, lungo = z.
 * L'asse piu' lungo fra i due orizzontali diventa z (la prua); `flip` gira la prua di 180 gradi.
 */
export function normalize(mesh, { upAxis = null, flip = false } = {}) {
  const b = bounds(mesh.positions);
  const up = upAxis ?? b.size.indexOf(Math.min(...b.size)); // le navi sono piu' basse che lunghe o larghe
  const hz = [0, 1, 2].filter((k) => k !== up);
  const long = b.size[hz[0]] >= b.size[hz[1]] ? hz[0] : hz[1];
  const side = hz[0] === long ? hz[1] : hz[0];
  const s = 2 / Math.max(...b.size);
  const map = (src) => {
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      out[i] = src[i + side] * (flip ? -1 : 1); out[i + 1] = src[i + up]; out[i + 2] = src[i + long] * (flip ? -1 : 1);
    }
    return out;
  };
  const p = new Float32Array(mesh.positions.length);
  for (let i = 0; i < p.length; i++) p[i] = (mesh.positions[i] - b.center[i % 3]) * s;
  return { positions: map(p), normals: map(mesh.normals ?? computeNormals(mesh.positions, mesh.indices)), indices: mesh.indices, size: [b.size[side] * s, b.size[up] * s, b.size[long] * s] };
}

/** Decodifica un file OpenCTM (ologramma RSI). */
export function decodeCTM(bytes) {
  const f = new CTM.File(new CTM.Stream(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)));
  return { positions: f.body.vertices, normals: f.body.normals ?? null, indices: f.body.indices, triangles: f.header.triangleCount };
}

/** Sagoma generica (scatole): un cargo lungo con ponte, stiva e motori. Non e' la nave vera. */
export function genericShip() {
  const P = []; const N = []; const I = [];
  const box = (cx, cy, cz, sx, sy, sz) => {
    const F = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
      [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
    for (const [n, u, v] of F) {
      const base = P.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        P.push(cx + (n[0] + u[0] * a + v[0] * b) * sx / 2, cy + (n[1] + u[1] * a + v[1] * b) * sy / 2, cz + (n[2] + u[2] * a + v[2] * b) * sz / 2);
        N.push(...n);
      }
      I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  box(0, 0, 0.1, 0.9, 0.5, 1.4);       // stiva
  box(0, 0.12, 0.95, 0.55, 0.32, 0.4); // ponte
  box(0, 0.22, 1.12, 0.4, 0.12, 0.15); // vetrata
  box(-0.62, -0.05, -0.45, 0.32, 0.3, 0.7); box(0.62, -0.05, -0.45, 0.32, 0.3, 0.7); // gondole motori
  box(-0.62, -0.05, -0.85, 0.24, 0.22, 0.12); box(0.62, -0.05, -0.85, 0.24, 0.22, 0.12); // ugelli
  box(0, 0.32, -0.2, 0.16, 0.18, 0.6); // dorsale
  return { positions: new Float32Array(P), normals: new Float32Array(N), indices: new Uint32Array(I), size: [1.8, 0.7, 2.2], generic: true };
}

// ------------------------------------------------------------------ WebGL2
const VS = `#version 300 es
in vec3 p; in vec3 n; uniform mat4 mvp; uniform mat4 m; uniform vec3 sc; out vec3 vn; out vec3 vp;
void main(){ vec3 q = p * sc; vp = (m * vec4(q,1.)).xyz; vn = mat3(m) * n; gl_Position = mvp * vec4(q,1.); }`;
const FS_HULL = `#version 300 es
precision mediump float; in vec3 vn; in vec3 vp; uniform vec3 col; uniform float flash; uniform vec3 eye; out vec4 o;
void main(){ vec3 N = normalize(vn); vec3 V = normalize(eye - vp); float rim = pow(1. - abs(dot(N,V)), 2.2);
  float l = .35 + .65 * max(dot(N, normalize(vec3(.4,.8,.5))), 0.);
  vec3 c = col * (.25 + .55*l) + col * rim * .9 + vec3(1.,.2,.15) * flash;
  o = vec4(c, .55 + .4*rim); }`;
const FS_SHIELD = `#version 300 es
precision mediump float; in vec3 vn; in vec3 vp; uniform vec4 fc[4]; uniform vec3 eye; uniform float t; out vec4 o;
void main(){ vec3 d = normalize(vp); int f = abs(d.z) >= abs(d.x) ? (d.z >= 0. ? 0 : 1) : (d.x < 0. ? 2 : 3);
  vec4 c = fc[f]; vec3 N = normalize(vn); float rim = pow(1. - abs(dot(N, normalize(eye - vp))), 3.);
  float hex = .5 + .5 * sin(vp.y*40. + t*2.) * sin(vp.z*40.) * sin(vp.x*40.);
  o = vec4(c.rgb, c.a * (.35 + 1.6*rim) * (.8 + .2*hex)); }`;

function prog(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function upload(gl, mesh) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  for (const [loc, data] of [[0, mesh.positions], [1, mesh.normals]]) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
  }
  const e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
  const idx = mesh.indices instanceof Uint32Array ? mesh.indices : new Uint32Array(mesh.indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: idx.length };
}
function sphere(seg = 40) {
  const P = []; const I = [];
  for (let i = 0; i <= seg; i++) for (let j = 0; j <= seg; j++) {
    const th = (i / seg) * Math.PI; const ph = (j / seg) * 2 * Math.PI;
    P.push(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j; const b = a + seg + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const p = new Float32Array(P); return { positions: p, normals: p, indices: new Uint32Array(I) };
}
const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
function persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); }
function view(yaw, pitch, dist) {
  const eye = [dist * Math.cos(pitch) * Math.sin(yaw), dist * Math.sin(pitch), dist * Math.cos(pitch) * Math.cos(yaw)];
  const f = eye.map((v) => -v / dist); const r = [f[2], 0, -f[0]]; const rl = Math.hypot(...r) || 1; r[0] /= rl; r[2] /= rl;
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { eye, m: new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]) };
}
const ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/**
 * Crea la vista 3D in un <canvas>. `state()` restituisce { scafo, facce } a ogni frame.
 * @returns {{ setMesh(mesh): void, destroy(): void, ok: boolean }}
 */
export function createShipView(canvas, state) {
  const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: false });
  if (!gl) return { ok: false, setMesh() {}, destroy() {} };
  const hullP = prog(gl, VS, FS_HULL); const shP = prog(gl, VS, FS_SHIELD);
  const U = (p, n) => gl.getUniformLocation(p, n);
  const shell = upload(gl, sphere());
  let hull = null; let size = [1, 0.5, 2];
  let yaw = 0.7; let pitch = 0.35; let dist = 4.2; let drag = null; let spin = true; let raf = 0; let lastH = null; let flash = 0;
  const t0 = performance.now();
  const touches = new Map(); let pinch = null; // due dita = zoom (tablet, Honor)
  const gap = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener('pointerdown', (e) => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); spin = false;
    if (touches.size === 2) { pinch = [gap(), dist]; drag = null; } else drag = [e.clientX, e.clientY, yaw, pitch];
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size === 2) { dist = Math.max(2.2, Math.min(9, pinch[1] * pinch[0] / Math.max(1, gap()))); return; }
    if (!drag) return; yaw = drag[2] - (e.clientX - drag[0]) * 0.01; pitch = Math.max(-1.3, Math.min(1.3, drag[3] + (e.clientY - drag[1]) * 0.01));
  });
  const up = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; if (!touches.size) drag = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); dist = Math.max(2.2, Math.min(9, dist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });
  canvas.addEventListener('dblclick', () => { spin = !spin; });

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!canvas.isConnected) return;
    const w = canvas.clientWidth; const h = canvas.clientHeight; const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    if (!w || !h) return;
    const s = state() ?? {};
    if (lastH != null && s.scafo != null && s.scafo < lastH - 0.005) flash = 1; // colpo: lampo rosso
    lastH = s.scafo ?? lastH; flash *= 0.93;
    if (spin) yaw += 0.003;
    const { eye, m: v } = view(yaw, pitch, dist * Math.max(1, 1.3 / (w / h))); // schermo stretto (Honor, tablet in piedi): allontana
    const mvp = mul(persp(0.75, w / h, 0.1, 50), v);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (hull) {
      gl.useProgram(hullP);
      gl.uniformMatrix4fv(U(hullP, 'mvp'), false, mvp); gl.uniformMatrix4fv(U(hullP, 'm'), false, ID);
      gl.uniform3fv(U(hullP, 'sc'), [1, 1, 1]); gl.uniform3fv(U(hullP, 'col'), healthColor(s.scafo));
      gl.uniform1f(U(hullP, 'flash'), flash); gl.uniform3fv(U(hullP, 'eye'), eye);
      gl.bindVertexArray(hull.vao); gl.drawElements(gl.TRIANGLES, hull.count, gl.UNSIGNED_INT, 0);
    }
    const facce = s.facce ?? [];
    if (facce.length) {
      const all = facce.length === 4 ? facce : facce.length === 2 ? [facce[0], facce[1], facce[0], facce[1]] : [facce[0], facce[0], facce[0], facce[0]];
      gl.useProgram(shP); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniformMatrix4fv(U(shP, 'mvp'), false, mvp);
      gl.uniform3fv(U(shP, 'sc'), [size[0] * 0.62 + 0.08, size[1] * 0.62 + 0.15, size[2] * 0.6 + 0.08]);
      gl.uniformMatrix4fv(U(shP, 'm'), false, ID);
      gl.uniform4fv(U(shP, 'fc'), all.flatMap(shieldColor)); gl.uniform3fv(U(shP, 'eye'), eye); gl.uniform1f(U(shP, 't'), (now - t0) / 1000);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
      gl.bindVertexArray(shell.vao); gl.drawElements(gl.TRIANGLES, shell.count, gl.UNSIGNED_INT, 0);
      gl.cullFace(gl.BACK); gl.drawElements(gl.TRIANGLES, shell.count, gl.UNSIGNED_INT, 0);
      gl.disable(gl.CULL_FACE); gl.depthMask(true);
    }
    gl.bindVertexArray(null);
  }
  raf = requestAnimationFrame(frame);
  return {
    ok: true,
    setMesh(mesh) { hull = upload(gl, mesh); size = mesh.size ?? size; },
    destroy() { cancelAnimationFrame(raf); },
  };
}
