// ☠ BASI NEMICHE: elenco dai file di gioco (scunpacked-data) + dati della community, scritto in
// web/data/enemy/bases.json. Uso: node web/tools/fetch_enemy.mjs [cartella-scunpacked]
// Senza cartella: clone superficiale e parziale (starmap.json, contracts/, factions/).
// Se la fonte non risponde si riusa l'ultimo file pubblicato sul sito, dichiarandolo.
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildEnemyBases } from '../js/enemy/build.js';
import { COMMUNITY } from '../js/enemy/community.js';
import { SOURCE_URL } from '../js/atlas/scunpacked.js';

const outDir = new URL('../data/enemy/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const PAGES_URL = process.env.PAGES_URL ?? 'https://lorenzino10.github.io/Starcitizen-/';
const fetchedAt = new Date().toISOString();
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const write = (obj) => writeFileSync(new URL('bases.json', outDir), JSON.stringify(obj));

function checkout() {
  if (process.argv[2]) return process.argv[2];
  const dir = join(tmpdir(), `scunpacked-enemy-${Date.now()}`);
  const git = (...a) => execFileSync('git', a, { stdio: ['ignore', 'inherit', 'inherit'], timeout: 900000 });
  git('clone', '--depth', '1', '--filter=blob:none', '--sparse', `${SOURCE_URL}.git`, dir);
  git('-C', dir, 'sparse-checkout', 'set', '--no-cone', '/starmap.json', '/starmap_positions.json', '/contracts/', '/factions/');
  return dir;
}

try {
  const dir = checkout();
  let patch = null;
  try { patch = execFileSync('git', ['-C', dir, 'log', '-1', '--format=%s'], { encoding: 'utf8' }).trim(); } catch { /* cartella non git */ }
  if (!/^\d+\.\d+/.test(patch ?? '')) patch = null;
  const starmap = readJson(join(dir, 'starmap.json'));
  const contracts = readdirSync(join(dir, 'contracts')).filter((f) => f.endsWith('.json')).map((f) => readJson(join(dir, 'contracts', f)));
  const factions = readdirSync(join(dir, 'factions')).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, json: readJson(join(dir, 'factions', f)) }));
  // sistema e presenza sulla mappa dalle stesse posizioni dell'ATLANTE
  const systems = Object.fromEntries((readJson(join(dir, 'starmap_positions.json')).entities ?? []).map((e) => [e.uuid, e.system]));
  const out = buildEnemyBases({ starmap, contracts, factions, names: null, community: COMMUNITY, systems, patch, fetchedAt });
  write(out);
  console.log(`basi nemiche: ${out.bases.length}, zone contese: ${out.zones.length} (${patch ?? 'versione ignota'})`);
} catch (e) {
  console.error(`scunpacked non disponibile (${e.message}): provo l'ultimo file pubblicato`);
  const r = await fetch(new URL('data/enemy/bases.json', PAGES_URL));
  if (!r.ok) throw new Error(`bases.json: HTTP ${r.status}`);
  const prev = await r.json();
  prev.meta.fallback = { at: fetchedAt, reason: e.message, note: 'file precedente riutilizzato: dati non aggiornati' };
  write(prev);
}
