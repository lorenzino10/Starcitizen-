// ☠ BASI NEMICHE: elenco delle basi dove ti sparano, con difficoltà, nemici, cosa c'è dentro.
// Funzioni pure (nessuna rete, nessun DOM): le usa web/tools/fetch_enemy.mjs e i test.
//
// Da dove viene ogni dato (ogni campo porta la sua fonte):
//  - 'gioco'      file di gioco (scunpacked-data): chi comanda la base (Jurisdiction della starmap),
//                 reazione predefinita della fazione, servizi, descrizione, e le MISSIONI che ti mandano
//                 ad attaccarla: difficoltà ufficiale CIG (4 assi, scala 1-7), quanti nemici e di che
//                 tipo, navi che arrivano, grado richiesto, tempo, ricompense (progetti di crafting);
//  - 'community'  guida della community (sito e data nel campo), solo dove i file non dicono nulla
//                 (zone contese: porte, tessere, bottino);
//  - 'stima'      giudizio di NAVCOM per chi gioca da solo, sempre ricavato dai numeri sopra e
//                 dichiarato come stima;
//  - mancante     difese fisse (torrette, contraerea) e bottino sparso a terra NON sono nei file
//                 esportati: si dice "non nei file", mai un numero inventato.
//
// Regola "missione che attacca la base": tipo Mercenary o Bounty Hunter, la base compare in un gruppo
// di luoghi che e' l'OBIETTIVO (non ritiro, consegna, "vicino a", scorta), il gruppo ha al massimo
// MAX_POOL luoghi (altrimenti e' una missione regionale che puo' capitare ovunque) e chi la offre non
// e' la fazione che comanda la base.
import { normName } from '../logistics/model.js';

export const MAX_POOL = 12;
// missioni che NON sono un attacco alla base (difesa, scorta, caccia alle navi, animali, satelliti) o non rilasciate
const NOT_ATTACK = /\(NFR\)|defend|escort|shipwave|shipambush|3way|drawout|killship|killanimals|destroysatellite|protect/i;
const CLEAR_OUT = /eliminat|sabotage|derelict/i;
const TARGET_POOL_SKIP = /dropoff|pickup|nearby|parent|goto|escort|support|invisible|randomchild|sublocation/i;
const COMBAT_TYPES = new Set(['Mercenary', 'Bounty Hunter']);
const PH = /^<=.*=>$|^\[PH\]/;
const clean = (s) => (s == null || PH.test(String(s).trim()) || !String(s).trim() ? null : String(s).trim());
const fkey = (s) => normName(String(s ?? '').replace(/&/g, ' and ').replace(/['’]/g, ''));

/** Scala ufficiale della difficoltà (DifficultyProfile dei contratti): etichette CIG -> italiano. */
export const AXES = {
  skill: { label: 'Combattimento', src: 'MechanicalSkill', steps: ['', 'nessuna azione', 'quasi nessun rischio di scontro', 'scontri facili (solo PNG)', 'scontri normali (solo PNG)', 'scontri duri contro PNG o facili contro giocatori', 'PNG da gruppo o giocatori esperti', 'zona di guerra, gruppi grandi'] },
  mental: { label: 'Carico mentale', src: 'MentalLoad', steps: ['', 'niente', 'minimo', 'lavoro di routine', 'serve concentrazione a tratti', 'tante cose insieme', 'difficilissima da gestire da solo', 'NON fattibile da solo'] },
  risk: { label: 'Rischio', src: 'RiskOfLoss', steps: ['', 'nessuno', 'quasi nessuno', 'poco, solo a piedi', 'nave danneggiata, carico perso', 'puoi morire, la nave può esplodere', 'probabile morte, anche della nave', 'senza aiuto muori tu e la nave'] },
  know: { label: 'Esperienza', src: 'GameKnowledge', steps: ['', 'tutorial', 'base a piedi', 'base di volo', 'normale', 'esperto', 'tattiche ottimali', 'livello sviluppatore'] },
};
const axisVal = (s) => { const m = /_(\d)$/.exec(String(s ?? '')); return m ? +m[1] : null; };

/** Ruoli dei PNG dal nome del gruppo nei file (Soldier x 2, CQC x 3, Sniper, Juggernaut...). */
export const ROLES = [
  { id: 'jugg', rx: /juggernaut/i, label: 'corazzati pesanti', hint: 'armatura pesante, tanti colpi: armi grosse o granate' },
  { id: 'sniper', rx: /sniper/i, label: 'cecchini', hint: 'tirano da lontano: avvicinati al coperto' },
  { id: 'cqc', rx: /cqc/i, label: 'assalto ravvicinato', hint: 'ti corrono addosso: fucile a pompa o SMG' },
  { id: 'tech', rx: /tech/i, label: 'tecnici', hint: 'deboli, a volte con torrette o droni' },
  { id: 'soldier', rx: /soldier/i, label: 'soldati', hint: '' },
];
const roleOf = (g) => ROLES.find((r) => r.rx.test(g))?.id ?? 'other';

/** Parole del titolo della missione -> cosa c'e' dentro la base (bersagli nei file di gioco). */
const OBJECTIVES = [
  { rx: /data servers?|servers/i, label: 'server dati da distruggere o hackerare' },
  { rx: /fuel reserves?/i, label: 'riserve di carburante (bombardamento)' },
  { rx: /comm towers?/i, label: 'torri di comunicazione' },
  { rx: /stolen data/i, label: 'dati rubati' },
  { rx: /hideout|turf|warpath|wipe out|eliminat/i, label: 'presidio armato da eliminare' },
  { rx: /lieutenant|wanted|target|green light|drop a/i, label: 'un capo da eliminare' },
  { rx: /contraband|ship/i, label: 'navi nemiche in arrivo nella zona' },
  { rx: /heist|bombing/i, label: 'bombardamento dall\'alto' },
];

const titleOf = (d) => {
  const t = clean(d.Title) ?? clean(d.DebugName) ?? 'missione';
  return t.replace(/~mission\(([^)|]+)(\|[^)]*)?\)/g, (_, k) => ({ Location: 'la base', TargetName: '(bersaglio)', Contractor: '' }[k] ?? '…')).replace(/\s+/g, ' ').trim();
};

function combatOf(d) {
  const roles = {}; let min = 0, max = 0; const ships = new Set();
  for (const c of d.Combat ?? []) {
    if (c.SpawnKind === 'Npc') {
      const n = Number.isFinite(+c.MaxSpawns) && +c.MaxSpawns > 0 ? +c.MaxSpawns : (+c.MaxGroupSize || 1);
      const lo = Math.min(n, +c.MinGroupSize || 1);
      max += n; min += lo;
      const r = roleOf(c.GroupName ?? ''); roles[r] = (roles[r] ?? 0) + n;
    } else if (c.SpawnKind === 'Ship') for (const s of c.Ships ?? []) if (clean(s.Name)) ships.add(s.Name);
  }
  return { npcMin: max ? min : null, npcMax: max || null, roles, ships: [...ships].sort() };
}

function missionRow(d, poolSize) {
  const df = d.Difficulty ?? {};
  const axes = Object.fromEntries(Object.entries(AXES).map(([k, a]) => [k, axisVal(df[a.src])]));
  const c = combatOf(d);
  const rewards = [...new Set((d.Blueprints ?? []).flatMap((b) => (b.PoolContents ?? []).map((x) => clean(x.ItemName)).filter(Boolean)))];
  return {
    id: d.UUID, title: titleOf(d), giver: clean(d.MissionGiver), type: d.MissionType?.Name ?? null, debug: d.DebugName ?? null,
    axes, ...c, rank: clean(d.MinStanding?.Name), minutes: Number.isFinite(+d.TimeToComplete) ? +d.TimeToComplete : null,
    rewards: rewards.slice(0, 12), rewardsMore: Math.max(0, rewards.length - 12), shared: !!d.Shareable, poolSize,
  };
}

/** Giudizio per chi gioca da solo, solo dai numeri ufficiali delle missioni (stima, dichiarata). */
export function soloVerdict(axes) {
  const m = axes?.mental ?? null, r = axes?.risk ?? null, s = axes?.skill ?? null;
  if (m === null && r === null && s === null) return null;
  const top = Math.max(m ?? 0, r ?? 0, s ?? 0);
  if ((m ?? 0) >= 7 || (r ?? 0) >= 7) return { level: 5, label: 'NON DA SOLO', cls: 'bad', why: 'il gioco stesso la indica non fattibile da solo (7 su 7)' };
  if (top >= 6) return { level: 4, label: 'DURA DA SOLO', cls: 'bad', why: 'livello 6 su 7: pensata per un gruppo' };
  if (top >= 5) return { level: 3, label: 'IMPEGNATIVA', cls: 'warn', why: 'livello 5 su 7: puoi morire, porta medikit e armatura media o pesante' };
  if (top >= 4) return { level: 2, label: 'FATTIBILE', cls: 'mid', why: 'livello 4 su 7: scontri normali' };
  return { level: 1, label: 'TRANQUILLA', cls: 'good', why: 'livello 3 o meno su 7' };
}

/** Fazione dei file per nome: preferisce il record con la scala di reputazione, poi quello PNG. */
function factionOf(files, name) {
  if (!name) return null;
  const k = fkey(name);
  const all = (files ?? []).filter((f) => f.json?.Name && fkey(f.json.Name) === k);
  if (!all.length) return null;
  const rep = all.find((f) => f.json.Reputation) ?? null;
  const npc = all.find((f) => f.json.DefaultReaction === 'Hostile') ?? null;
  const base = rep ?? all[0];
  return {
    name: base.json.Name, type: base.json.FactionType ?? null,
    reaction: base.json.DefaultReaction ?? null, npcReaction: npc ? 'Hostile' : (all.find((f) => !f.json.Reputation)?.json.DefaultReaction ?? null),
    description: clean(base.json.Description), files: all.map((f) => String(f.file).replace(/\.json$/, '')),
  };
}

/**
 * Stato della base per te: OSTILE (i PNG della fazione sono ostili di serie), DIPENDE (gang neutrale:
 * diventa ostile con reputazione bassa o se attacchi), ZONA CONTESA (community).
 */
function statusOf(fac, community, occupied = false) {
  if (community?.contested) return { id: 'contesa', label: 'ZONA CONTESA', cls: 'bad', why: 'PNG armati che ricompaiono e altri giocatori: si spara sempre', src: 'community' };
  if (fac?.npcReaction === 'Hostile' || fac?.reaction === 'Hostile') return { id: 'ostile', label: 'OSTILE', cls: 'bad', why: fac.reaction === 'Hostile' ? `i PNG di ${fac.name} sono ostili di serie nei file di gioco` : `nei file di gioco i PNG armati di ${fac.name} sono ostili di serie (la loro scala di reputazione parte da neutrale, ma chi trovi alla base ti spara)`, src: 'gioco' };
  if (!fac && occupied) return { id: 'occupata', label: 'NEMICI IN MISSIONE', cls: 'bad', why: 'nei file nessuna fazione la comanda: i nemici armati ci sono quando una missione ti manda a ripulirla (senza missione quanti PNG trovi non è nei file)', src: 'gioco' };
  if (fac?.type === 'Unlawful') return { id: 'dipende', label: 'DIPENDE DA TE', cls: 'warn', why: `${fac.name} di serie è neutrale: diventa ostile se hai reputazione bassa con loro o se spari per primo`, src: 'gioco' };
  return { id: 'ignoto', label: 'NON NOTO', cls: 'unk', why: 'i file non dicono chi comanda la base', src: null };
}

const maxAxes = (rows) => Object.fromEntries(Object.keys(AXES).map((k) => [k, rows.reduce((m, r) => (r.axes[k] != null && r.axes[k] > (m ?? 0) ? r.axes[k] : m), null)]));
const minAxes = (rows) => Object.fromEntries(Object.keys(AXES).map((k) => [k, rows.reduce((m, r) => (r.axes[k] != null && (m == null || r.axes[k] < m) ? r.axes[k] : m), null)]));

/**
 * @param starmap   scunpacked starmap.json (array)
 * @param contracts scunpacked contracts/*.json (array di oggetti)
 * @param factions  [{file, json}] da scunpacked factions/
 * @param names     basi da includere (nomi della starmap); null = tutte quelle trovate dalla regola
 * @param community overlay della community per nome (community.js)
 */
export function buildEnemyBases({ starmap, contracts, factions, names = null, community = {}, systems = null, patch = null, fetchedAt = null }) {
  const byId = new Map((starmap ?? []).map((x) => [x.UUID, x]));
  const want = names ? new Set(names.map(fkey)) : null;
  const sys = (x) => { if (systems?.[x.UUID]) return systems[x.UUID]; let p = x; for (let i = 0; i < 8 && p; i++) { if (p.Type?.Name === 'SolarSystem' || p.Type?.Name === 'Star') return String(p.Name).replace(/ system$/i, '').trim().toLowerCase(); p = byId.get(p.ParentUUID); } return null; };

  // missioni che attaccano ogni luogo
  const hits = new Map();
  for (const d of contracts ?? []) {
    if (!COMBAT_TYPES.has(d?.MissionType?.Name)) continue;
    if (d.NotForRelease || d.WorkInProgress || NOT_ATTACK.test(d.DebugName ?? '')) continue;
    for (const [pk, pool] of Object.entries(d.LocationPools ?? {})) {
      if (TARGET_POOL_SKIP.test(pk)) continue;
      const res = pool?.ResolvedLocations ?? [];
      if (!res.length || res.length > MAX_POOL) continue;
      for (const r of res) {
        if (!r.StarmapUUID || !byId.has(r.StarmapUUID)) continue;
        if (!hits.has(r.StarmapUUID)) hits.set(r.StarmapUUID, new Map());
        hits.get(r.StarmapUUID).set(d.UUID, missionRow(d, res.length));
      }
    }
  }

  const bases = [];
  for (const x of starmap ?? []) {
    const name = clean(x.Name); if (!name) continue;
    if (want && !want.has(fkey(name))) continue;
    const jur = clean(x.Jurisdiction?.Name);
    const fac = factionOf(factions, jur);
    const com = community[name] ?? null;
    const own = fac ? fkey(fac.name) : null;
    const unlawful = fac?.type === 'Unlawful';
    // bombardare una base senza fuorilegge vuol dire attaccare civili: non la rende nemica
    const missions = [...(hits.get(x.UUID)?.values() ?? [])].filter((m) => (!own || fkey(m.giver) !== own) && (unlawful || !/bombing/i.test(m.debug ?? '')))
      .sort((a, b) => (Math.max(...Object.values(b.axes).map((v) => v ?? 0)) - Math.max(...Object.values(a.axes).map((v) => v ?? 0))) || a.title.localeCompare(b.title));
    const occupied = !fac && missions.some((m) => CLEAR_OUT.test(m.debug ?? ''));
    if (!want) {
      const station = /^manmade/i.test(x.Type?.Name ?? '');
      if (!com && (station || !(unlawful || occupied))) continue; // le stazioni non sono basi nemiche (tranne le zone contese, a parte)
    }
    const parent = byId.get(x.ParentUUID);
    const roles = {}; const ships = new Set(); let npcMax = null, npcMin = null;
    for (const m of missions) {
      for (const [k, v] of Object.entries(m.roles)) roles[k] = Math.max(roles[k] ?? 0, v);
      for (const s of m.ships) ships.add(s);
      if (m.npcMax != null) { npcMax = Math.max(npcMax ?? 0, m.npcMax); npcMin = Math.min(npcMin ?? Infinity, m.npcMin ?? m.npcMax); }
    }
    const objectives = [...new Set(missions.flatMap((m) => OBJECTIVES.filter((o) => o.rx.test(m.title)).map((o) => o.label)))];
    const hi = maxAxes(missions), lo = minAxes(missions);
    const status = statusOf(fac, com, occupied);
    const solo = missions.length ? soloVerdict(hi) : com?.solo ?? null;
    bases.push({
      id: x.UUID, name, system: sys(x), onMap: systems ? !!systems[x.UUID] : true, type: x.Type?.Name ?? null, parent: clean(parent?.Name), parentId: parent?.UUID ?? null,
      description: clean(x.Description), services: (x.Amenities ?? []).map((a) => (typeof a === 'string' ? a : a?.Name)).filter(Boolean),
      jurisdiction: jur, faction: fac, status,
      difficulty: missions.length ? { src: 'gioco', max: hi, min: lo, top: Math.max(...Object.values(hi).map((v) => v ?? 0)) } : com?.difficulty ? { src: 'community', ...com.difficulty } : null,
      solo: solo ? { ...solo, src: missions.length ? 'stima' : 'community' } : null,
      enemies: { npcMin: npcMin === Infinity ? null : npcMin, npcMax, roles, ships: [...ships].sort(), src: missions.length ? 'gioco' : null },
      objectives, missions, community: com,
      defences: { src: null, text: 'torrette, contraerea e bottino a terra: non nei file di gioco esportati' },
    });
  }
  // basi gemelle (Farro Data Center I…X): stesso corpo, stesse missioni -> una scheda con l'elenco
  const grouped = []; const groups = new Map();
  for (const b of bases) {
    const stem = b.name.replace(/[\s-]+[IVX]+$/, '');
    const key = stem !== b.name ? `${stem}|${b.parentId}|${b.missions.map((m) => m.id).sort().join(',')}` : null;
    if (key && groups.has(key)) { groups.get(key).members.push({ id: b.id, name: b.name, onMap: b.onMap }); continue; }
    if (key) { b.members = [{ id: b.id, name: b.name, onMap: b.onMap }]; b.stem = stem; groups.set(key, b); }
    grouped.push(b);
  }
  const ROM = { I: 1, V: 5, X: 10 }; const rom = (n) => { const m = /([IVX]+)$/.exec(n); if (!m) return 0; let t = 0; const r = m[1]; for (let i = 0; i < r.length; i++) { const v = ROM[r[i]], w = ROM[r[i + 1]] ?? 0; t += v < w ? -v : v; } return t; };
  for (const b of grouped) if (b.members) b.members.sort((a, c) => rom(a.name) - rom(c.name));
  for (const b of grouped) if (b.members?.length > 1) b.name = `${b.stem} (${b.members.length})`; else { delete b.members; delete b.stem; }
  bases.length = 0; bases.push(...grouped);
  const order = { contesa: 0, ostile: 1, occupata: 2, dipende: 3, ignoto: 4 };
  const lvl = (b) => b.solo?.level ?? 0;
  bases.sort((a, b) => (order[a.status.id] - order[b.status.id]) || (lvl(b) - lvl(a)) || a.name.localeCompare(b.name));
  // le zone contese (dentro stazioni dove si commercia) stanno a parte: non sono basi nemiche
  const zones = bases.filter((b) => b.status.id === 'contesa');
  const enemy = bases.filter((b) => b.status.id !== 'contesa');
  return { meta: { source: 'scunpacked-data', patch, fetchedAt, count: enemy.length, zones: zones.length, rule: `basi a terra (niente stazioni) comandate da fuorilegge, oppure senza padrone ma con missioni per ripulirle; difficoltà dalle missioni Mercenary/Bounty Hunter con la base come obiettivo (gruppi fino a ${MAX_POOL} luoghi), offerte da fazioni diverse da quella che la comanda` }, bases: enemy, zones };
}
