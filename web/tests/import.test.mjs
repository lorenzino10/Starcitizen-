// 4.3.0: IMPORTA DA FOTO (flight/parse.js). Testi veri: l'OCR locale di uno screenshot del mobiGlas
// ricostruito a 1920x1080 e le trascrizioni delle foto di Lorenzo del 20/12 (contratti Red Wind).
// Luoghi SINTETICI con i nomi veri di Pyro/Stanton/Nyx (le coordinate qui non servono).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMissionText, mergeRaws, fromVision, buildProposals, matchPlace, matchCommodity, parseAmount, proposalToContract, signature, similarity } from '../js/flight/parse.js';

const P = (id, name, system, kind = 'station') => ({ id, name, system, kind });
const places = [
  P('ruin', 'Ruin Station', 'pyro'), P('ruinc', 'Ruin Clinic', 'pyro', 'outpost'), P('check', 'Checkmate', 'pyro'), P('orb', 'Orbituary', 'pyro'),
  P('dud', 'Dudley & Daughters', 'pyro'), P('gas', 'Gaslight', 'pyro'), P('patch', 'Patch City', 'pyro'), P('end', 'Endgame', 'pyro'),
  P('rat', "Rat's Nest", 'pyro'), P('meg', 'Megumi Refueling', 'pyro'), P('star', 'Starlight Service Station', 'pyro'),
  P('nyxgw-p', 'Nyx Gateway', 'pyro', 'gateway'), P('stgw-p', 'Stanton Gateway', 'pyro', 'gateway'),
  P('nyxgw-s', 'Nyx Gateway', 'stanton', 'gateway'), P('stgw-n', 'Stanton Gateway', 'nyx', 'gateway'),
  P('nb', 'New Babbage', 'stanton', 'city'), P('lor', 'Lorville', 'stanton', 'city'), P('hur-l1', 'HUR-L1 Green Glade Station', 'stanton'),
];

// uscita reale di Tesseract (ita+eng) sullo screenshot ricostruito, errori compresi
const OCR_SCREEN = `1 H n
Richiesto Trasportatore Esperto per Pagamento 958,250
S d a M E DI E Scadenza Contratto N/A

pe 1Zzione Proposto Da Red Wind Linehaul

DETTAGLI OBIETTIVI PRIMARI
RED WIND LINEHAUL
Ho appena finito una comunicazione con un cliente. Hanno cargo (8 SCU o piu . . .
piccolo) in alcune localita diverse pronto per essere portato a un montacarichi a è Consegna 0/170 SCU di Carbon a Ruin Station sopra Pyro VI.
LUOGHI DI RITIRO (QUALSIASI ORDINE) Ò Raccogli Carbon da Stanton Gateway (Pyro - Stanton).
- Montacarichi presso Starlight Service Station al Lagrange L1 di Pyro lll Ò Raccogli Carbon da Nyx Gateway (Pyro — Nyx)
- Montacarichi presso Stanton Gateway (Pyro — Stanton) o> R o Carb d oo &D y i Nya.
accogli Carbon da Dudley aughters.`;

// foto del 20/12: Potassium 174 (contratto non presente nell'esempio Red Wind)
const PHOTO_174 = `Richiesto Trasportatore Esperto per Spedizione MEDIE
Pagamento ¤ 958,250
Contratto Disponibile Per N / A
Proposto Da Red Wind Linehaul
OBIETTIVI PRIMARI
◇ Consegna 0/174 SCU di Potassium a Ruin Station sopra
Pyro VI.
◇ Raccogli Potassium da Orbituary.
◇ Raccogli Potassium da Dudley & Daughters.
◇ Raccogli Potassium da Checkmate.
◇ Raccogli Potassium da Megumi Refueling.`;

test('screenshot OCR: merce, SCU, consegna, paga e i 4 ritiri (anche quello letto male)', () => {
  const raw = parseMissionText(OCR_SCREEN);
  assert.equal(raw.reward, 958250);
  assert.equal(raw.company, 'Red Wind Linehaul');
  assert.equal(raw.deliveries.length, 1);
  assert.deepEqual([raw.deliveries[0].commodity, raw.deliveries[0].scu, raw.deliveries[0].dest], ['Carbon', 170, 'Ruin Station']);
  const [p] = buildProposals(raw, { places });
  assert.equal(p.dest.id, 'ruin');
  assert.deepEqual(p.pickups.map((x) => x.id).sort(), ['dud', 'nyxgw-p', 'star', 'stgw-p']);
  // "Dudley aughters": trovato ma da controllare, detto chiaramente
  assert.equal(p.pickups.find((x) => x.id === 'dud').sure, false);
  assert.ok(p.issues.some((t) => /Dudley/.test(t)));
  // la frase "montacarichi a è Consegna..." non diventa un ritiro
  assert.ok(!p.pickups.some((x) => /consegna/i.test(x.name)));
});

test('gateway: "(Pyro→Nyx)" sceglie il Nyx Gateway che sta in Pyro, non quello di Stanton', () => {
  const raw = parseMissionText('Consegna 0/233 SCU di Carbon a Ruin Station sopra Pyro VI.\nRaccogli Carbon da Gaslight.\nRaccogli Carbon da Endgame.\nRaccogli Carbon da Nyx Gateway (Pyro→Nyx).\nPagamento ¤ 745,250');
  const [p] = buildProposals(raw, { places });
  assert.deepEqual(p.pickups.map((x) => x.id), ['gas', 'end', 'nyxgw-p']);
  assert.equal(p.reward, 745250);
  assert.deepEqual(p.issues, []);
});

test('foto del 20/12 trascritta: Potassium 174 con Megumi Refueling, pronta per il piano', () => {
  const [p] = buildProposals(parseMissionText(PHOTO_174), { places });
  assert.equal(p.totalScu, 174); assert.equal(p.commodity, 'Potassium');
  assert.deepEqual(p.pickups.map((x) => x.id), ['orb', 'dud', 'check', 'meg']);
  const c = proposalToContract(p, 'x1');
  assert.equal(c.label, 'Potassium 174'); assert.equal(c.dest.id, 'ruin'); assert.equal(c.reward, 958250);
  assert.ok(c.pickups.every((x) => x.scu === null)); // il gioco non dice gli SCU per ritiro: li stima il piano
});

test('client in inglese: Deliver/Collect/Reward', () => {
  const raw = parseMissionText('Reward ¤ 120,500\nContractor Covalex Shipping\nDeliver 0/48 SCU of Medical Supplies to Checkmate at the L4 Lagrange of Pyro II.\nCollect Medical Supplies from Patch City.');
  const [p] = buildProposals(raw, { places });
  assert.deepEqual([p.commodity, p.totalScu, p.dest.id, p.pickups[0].id, p.reward], ['Medical Supplies', 48, 'check', 'patch', 120500]);
});

test('consegna già iniziata: nel piano restano solo gli SCU mancanti', () => {
  const [p] = buildProposals(parseMissionText('Consegna 40/223 SCU di Potassium a Ruin Station.\nRaccogli Potassium da Gaslight.'), { places });
  assert.equal(p.totalScu, 183); assert.equal(p.readTotal, 223);
  assert.ok(p.issues.some((t) => /già consegnati 40/.test(t)));
});

test('un ritiro, più consegne: ogni consegna prende il suo carico dallo stesso posto', () => {
  const raw = parseMissionText('Pagamento 88.000\nConsegna 0/16 SCU di Scrap a Checkmate.\nConsegna 0/24 SCU di Scrap a Gaslight.\nRaccogli Scrap da Ruin Station.');
  const ps = buildProposals(raw, { places });
  assert.equal(ps.length, 2);
  assert.deepEqual(ps.map((p) => [p.dest.id, p.pickups[0].id, p.pickups[0].scu]), [['check', 'ruin', 16], ['gas', 'ruin', 24]]);
  assert.equal(ps[0].reward, 88000); assert.equal(ps[1].reward, null);
  assert.match(ps[0].rewardNote, /intero contratto/);
});

test('luogo non riconosciuto: resta da completare, niente contratto inventato', () => {
  const [p] = buildProposals(parseMissionText('Consegna 0/10 SCU di Waste a Pippo Station.\nRaccogli Waste da Gaslight.'), { places });
  assert.equal(p.dest.id, null);
  assert.ok(p.issues.some((t) => /non trovata/.test(t)));
  assert.equal(proposalToContract(p, 'x'), null);
});

test('lettura AI: lo schema strutturato passa dallo stesso abbinamento', () => {
  const v = { screen: 'contract', wallet_auec: null, contracts: [{ title: 'Richiesto Trasportatore', company: 'Red Wind Linehaul', reward_auec: 958250,
    deliveries: [{ commodity: 'Potassium', scu_total: 224, scu_delivered: 0, destination: 'Ruin Station', destination_detail: 'sopra Pyro VI', destination_system: 'Pyro' }],
    pickups: ['Checkmate', 'Dudley & Daughters', "Rat's Nest", 'Nyx Gateway'].map((l) => ({ commodity: 'Potassium', location: l, location_detail: null, location_system: l === 'Nyx Gateway' ? 'Pyro' : null, scu: null })) }] };
  const r = fromVision(v);
  const [p] = buildProposals(r.contracts[0], { places });
  assert.deepEqual(p.pickups.map((x) => x.id), ['check', 'dud', 'rat', 'nyxgw-p']);
  assert.deepEqual(p.issues, []);
  assert.equal(fromVision({ screen: 'wallet', wallet_auec: 2450300, contracts: [] }).wallet, 2450300);
});

test('importi e nomi: formati del gioco e errori tipici', () => {
  assert.equal(parseAmount('958,250'), 958250); assert.equal(parseAmount('1.245.000'), 1245000); assert.equal(parseAmount('745 250'), 745250);
  assert.equal(matchCommodity('Potasslum').name, 'Potassium');
  assert.equal(matchCommodity('Carbon').sure, true);
  assert.equal(matchPlace('Ruin Statlon', places).place.id, 'ruin');
  assert.equal(matchPlace('Orbltuary', places).place.id, 'orb');
  assert.ok(similarity("Rat's Nest", 'Rats Nest') > 0.95);
  assert.equal(matchPlace('xx', places), null);
});

test('portafoglio: il saldo si legge solo se la schermata non è un contratto', () => {
  assert.equal(parseMissionText('PORTAFOGLIO\nSaldo 2,450,300 aUEC').wallet, 2450300);
  assert.equal(parseMissionText(PHOTO_174).wallet, null);
});

test('doppione: stessa firma per lo stesso contratto letto due volte', () => {
  const a = proposalToContract(buildProposals(parseMissionText(PHOTO_174), { places })[0], 'a');
  const b = proposalToContract(buildProposals(parseMissionText(PHOTO_174), { places })[0], 'b');
  assert.equal(signature(a), signature(b));
});

// OCR locale (due passate con soglia adattiva) di due FOTO del monitor fatte col telefono il 20/12
const FOTO_280 = [`ci = ———— i i
‘Fori CC) vonco raororan
. IMIR § + ————— ee ——————————————————— —
\\ Pagamento N SER2
Richiesto Trasportatore Esperto per | Scadenza Contratta hen
Spedizione MEDIE I Prev
DETTAGLI “= OBIETTIVI PRIMARI
RED WIND UNEHALR. Consegna 0/7280 SCU di Carden e Ruin Stetica capre Pre
TUCK GEN IN BUONE MANI ° vi. |
© Raccogli Carbon de Patch City.
Ho appena finito una comunicazione cente. H {8 :
SOU o più piccola) in alcune località diverte pronto por essa © Raccogli Carbon da Checkmete.
portato a un montacarichi a Ruin Station sopra Pyro Vi. © Raccogli Carbon da Endgems.
1UDGH DI RITIRO (QUALSIASI ORDINE) A
- Montacarichi presso Patch City al Lagrange L3 di Pyro HI © Racconti Carbon de Gealight
- Montacarichi presso Checkmate al Lagrange Ld di Pyro ll
- Montacarichl presso Endgame al Lagrange L3 di Pyra VI
«= Montacarichi preseo Gaslight al Lagrange L2 di Pyra V
Consigiiersi di dedicare qualche minuto a planificars la rotta prime
di partire. Potrabbe farti risparmiare un po’ di cai-ourante. E non
dimanticars di mettere in valigia un raggio i se: .. manuale da
portare con te.
pe “+ — Cat, — . e me i
) | ABBANDONA | * "N CONDIVIDI TRACK
EE ———————— e ® -
NEY WHT PUA J oii Ning Nii Enna, ARORTAEO9UO, Re SERVIZI |... 3

`, `om € ) rome raven
1 EEE ——— pe
3
Pagamento nN SSR2Z
Richiesto Trasportatore Esperto per | Scadenza Contratto ws
oo Proposto Os Sod Wind Linshe:
Spedizione MEDIE Co
DETTAGLI “OBIETTIVI PRIMARI
RED WIND ULINEHALIL Consegne 0/7280 SCU di Carben a Aula Stetica spre Pre
1 TUO! BENI IN BUONE MANI ° vi.
© Raccogli Carbon de Patrà City.
Ho appena finito una comunicazione con un cliente. H {8
SCU a più piccolo) in alcune focallth diverse pronto por sasore © Raccogli Carbon da Checkmate.
portato a un montacarichi a Ruin Station sopra Pyro Vi. © Raccogli Carbon de Endgame.
" UOGH! DI RITIRO (QUALSIASI ORDINE)
. ....itacarichi presso Patch City al Lagrange L3 di Pyro Ill © Rarcsgli Carbon de Geelight.
- Montacarich! presso Checkmate alla; - L* all
- Montacarich! presso Endgame al Lagr N avi
- Montacarichi preseo Gaslight al Lagrange L2 di Fyro V
Consigliersi di dedicare quelche minuto a plenifi--~1 la retta prim
di partire. Potrebbe farti risparmiera un’ oT
dimenticara di mettere in valigia un raggic ood
portsre con te.
Lam J
y | ABBANDONA | A = CONDIVIDI TRACI
—_— ®
- : 4  ———————— n
8 " "a PS a Yo Lana E ai a Xa WS = ok A
STUN WUT TO Gl) QUI Wy QS (AO, potion, save

`];
const FOTO_156 = [`ADIOFARI x)
ES A tei — SEE
Pagamento Hi 745253
Contratto Disponibile Per
N/A
Proposto Da Red Wind Linshaul
OBIETTIVI PRIMARI
O Consegna 0/153 SCU di Carbon a Ruin Station sopra Pyre
VL.
è Raccogll Carbon da Megumi Refueling.
© Raccogli Carbon da Checkmate.
© Raccogli Carbon da Endgame. |
EE ALE Sv) oo
XN Yella) niennee  mretratiane © BARTAEARLIG i SERVIZI 4 VEICOLI a :

`, `ADIOFARI x)
Ce ———————— Ee am—— pe
Pagamento ti 745.250
Contratto Disponibile Per
N/A
Proposto De Red Wind Linsheu!
OBIETTIVI PRIMARI
© Consegne 0/158 SCU di Carbon a Ruin Station sopra Pye
è Reccogli Carbon da Megumi Refueling.
© Raccogli Carbon da Checkmate.
© Raccogli Carbon da Endgame.
i
raf eine nee areTATIANME  BARTACOGINA ‘ SERVIZI VEICOLI . è

`];
places.push(P('patch2', 'Patch City', 'pyro'));

test('foto dal telefono, due letture unite: Carbon 280 con tutti e 4 i ritiri nonostante gli errori', () => {
  const raw = mergeRaws(FOTO_280.map(parseMissionText));
  const [p, extra] = buildProposals(raw, { places });
  assert.equal(extra, undefined); // le due grafie della consegna ("Ruin Stetica", "Aula Stetica") sono la stessa
  assert.equal(p.commodity, 'Carbon');
  assert.equal(p.totalScu, 280); // "0/7280": la barra letta come 7
  assert.equal(p.dest.name, 'Ruin Station');
  assert.deepEqual(p.pickups.map((x) => x.name).sort(), ['Checkmate', 'Endgame', 'Gaslight', 'Patch City']);
  assert.ok(p.issues.some((t) => /7280/.test(t)));
});

test('foto ravvicinata: numeri letti diversi restano da controllare, mai scelti in silenzio', () => {
  const [p] = buildProposals(mergeRaws(FOTO_156.map(parseMissionText)), { places });
  assert.deepEqual(p.pickups.map((x) => x.name), ['Megumi Refueling', 'Checkmate', 'Endgame']);
  assert.ok(p.issues.some((t) => /SCU letti in modi diversi/.test(t)));
  assert.ok(p.issues.some((t) => /paga letta in modi diversi/.test(t)));
});

test('più foto della stessa missione: una aggiunge i ritiri che mancano all\'altra', () => {
  const a = parseMissionText('Pagamento ¤ 958,250\nConsegna 0/224 SCU di Potassium a Ruin Station sopra Pyro VI.\nRaccogli Potassium da Checkmate.\nRaccogli Potassium da Dudley & Daughters.');
  const b = parseMissionText("Raccogli Potassium da Rat's Nest.\nRaccogli Potassium da Nyx Gateway (Pyro→Nyx).");
  const ps = buildProposals(mergeRaws([a, b]), { places });
  assert.equal(ps.length, 1);
  assert.deepEqual(ps[0].pickups.map((x) => x.id), ['check', 'dud', 'rat', 'nyxgw-p']);
  assert.equal(ps[0].reward, 958250);
});
