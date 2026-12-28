// Dati della COMMUNITY per le basi dove i file di gioco non dicono cosa c'e' dentro (zone contese di Pyro).
// Fonte unica, scritta per esteso: la guida non indica la versione del gioco, quindi tutto e' "da verificare".
// La Wiki starcitizen.tools vieta la lettura automatica (robots.txt): non usata.
export const CZ_SOURCE = { label: 'citadelsc.com, guida "Contested zones"', url: 'https://www.citadelsc.com/en/guides/contested-zones', read: '2026-12-27', version: 'non indicata dalla guida' };

const CZ_KIT = 'armatura media o pesante, arma a corto raggio, medikit, fusibili di scorta, zaino';
const CZ_ORDER = 'ordine consigliato: tessere rosse (Supervisor, Bloom L4/L5) → Checkmate → Orbituary → Ruin → hangar executive';

export const COMMUNITY = {
  'Ruin Station': {
    contested: true, src: CZ_SOURCE,
    inside: ['porta del caveau a tempo: si apre 1 minuto ogni 20 e non si forza', 'porta a fusibile nella Ghost Arena', 'tessera Crypt (qui esistono Crypt, Wasteland e Last Resort)'],
    loot: ['schede madri 5 e 6 (servono per l\'hangar executive)'],
    dangers: ['PNG che ricompaiono', 'PNG duri', 'altri giocatori (PvP)'],
    kit: CZ_KIT, order: CZ_ORDER,
    difficulty: { label: 'la più dura delle zone contese secondo la guida (nessun numero)' },
    solo: { level: 5, label: 'NON DA SOLO', cls: 'bad', why: 'PNG che ricompaiono e giocatori: con la Ironclad parcheggiata fuori sei un bersaglio' },
  },
  Checkmate: {
    contested: true, src: CZ_SOURCE,
    inside: ['porte a fusibile', 'porte rosse e blu', 'stampanti di tessere blu, quattro porte a fusibile dopo l\'ingresso'],
    loot: ['schede madri 1, 2 e 3 (la 1 chiede una tessera rossa)', 'tessere blu (fai scorta qui)'],
    dangers: ['PvP ovunque', 'PNG duri'],
    kit: CZ_KIT, order: CZ_ORDER,
    difficulty: { label: 'la guida non dà un livello' },
    solo: { level: 4, label: 'DURA DA SOLO', cls: 'bad', why: 'stima NAVCOM: porte e stampanti ti tengono fermo a lungo, chi arriva ti trova' },
  },
  Orbituary: {
    contested: true, src: CZ_SOURCE,
    inside: ['porta rossa al centro che chiude tutto', 'seconda porta a fusibile, due porte blu', 'stampanti di tessere blu dietro la porta rossa: porta le blu da Checkmate'],
    loot: ['schede madri 4 e 7'],
    dangers: ['PvP ovunque', 'PNG duri'],
    kit: CZ_KIT, order: CZ_ORDER,
    difficulty: { label: 'la guida non dà un livello' },
    solo: { level: 4, label: 'DURA DA SOLO', cls: 'bad', why: 'stima NAVCOM: come Checkmate, serve la tessera rossa prima' },
  },
};

/** Basi della PROVA: poche, scelte per mostrare i tre casi (ostile, dipende da te, zona contesa). */
export const TRIAL = ['Shadowfall', 'Last Ditch', 'Stonetree', "Scarper's Turn", 'Rustville', 'Ruin Station', 'Checkmate', 'Orbituary'];
