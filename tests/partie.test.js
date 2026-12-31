import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as jeu from '../serveur/partie.js';
import { verifier, verites } from '../serveur/scenario.js';

const scenario = JSON.parse(fs.readFileSync(new URL('../scenarios/belvedere/scenario.json', import.meta.url)));
const VERITES = verites(scenario);
// Les règles se testent sur la première vérité, les fuites sur toutes.
const histoire = VERITES[0];
const T = 1_800_000_000_000;
const lancer = (n, histoire = VERITES[0]) => {
  const P = jeu.creer({ code: 'ABCDE', scenario: 'belvedere', histoire, t: T });
  for (let i = 0; i < n; i++) jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: i === 0 }, T);
  jeu.agir(P, 'm0', { type: 'lancer' }, T);
  return P;
};
const de = (P, perso) => P.membres.find(m => m.perso === perso).id;
const fait = (P, perso, a, t = T) => jeu.agir(P, de(P, perso), a, t);
const vue = (P, perso, t = T) => jeu.vue(P, de(P, perso), { t });
const refuse = f => assert.throws(f, jeu.Refus);

/** Tous les textes que ce joueur ne doit pas recevoir à cet instant. */
function interdits(P, m) {
  const { histoire } = P;
  const v = jeu.vue(P, m.id, { t: T }), k = new Set((v.moi?.indices ?? []).map(i => i.mot)), out = [];
  for (const c of histoire.personnages) {
    if (c.id !== m.perso) out.push(c.secret, c.nuit, c.bio, c.jeu, c.montrer, ...Object.values(c.relations), ...c.missions, ...c.souvenirs.map(s => s.texte), JSON.stringify(c.motDePasse), JSON.stringify(c.mot));
    else out.push(...c.souvenirs.filter(s => !s.besoin.every(b => k.has(b))).map(s => s.texte));
    if (c.relais && !c.relais.besoin.every(b => k.has(b))) out.push(c.relais.texte);
  }
  for (const i of histoire.indices) if (!k.has(i.mot)) out.push(i.texte, JSON.stringify(i.mot));
  if (!v.fin) out.push(...histoire.denouement, '"coupables"');
  // Ni l'existence des autres vérités, ni leur contenu propre.
  out.push('"versions"', ...VERITES.filter(h => h.denouement !== histoire.denouement).flatMap(h => [...h.denouement, ...h.personnages.flatMap(c => c.souvenirs.map(s => s.texte)), ...h.indices.map(i => i.texte)]).filter(x => !JSON.stringify(histoire).includes(JSON.stringify(x))));
  // Une phrase voulue identique chez deux personnages (la main gauche d'Ada et de Basile) n'est pas une fuite.
  const mien = Object.values(histoire.personnages.find(c => c.id === m.perso) ?? {});
  return out.filter(x => !mien.includes(x));
}
const etanche = P => { for (const m of P.membres) { const s = JSON.stringify(jeu.vue(P, m.id, { t: T })); for (const x of interdits(P, m)) assert.ok(!s.includes(x.startsWith('"') ? x : JSON.stringify(x).slice(1, -1)), `${m.perso ?? 'organisateur'} reçoit : ${x}`); } };

test('le scénario d\'exemple est valide, un scénario fautif est refusé', () => {
  assert.deepEqual(verifier(scenario), { erreurs: [], avis: [] });
  assert.equal(VERITES.length, 2);
  // Une histoire à une seule vérité s'écrit sans « versions ».
  assert.deepEqual(verifier(histoire), { erreurs: [], avis: [] });
  assert.deepEqual(verites(histoire), [histoire]);
  const s = structuredClone(histoire); s.coupables = ['personne']; s.personnages[0].souvenirs[0].besoin = ['RIEN'];
  assert.equal(verifier(s).erreurs.length, 2);
});

test('une version qui trahirait le tirage est refusée', () => {
  const avec = f => { const s = structuredClone(scenario); f(s); return verifier(s).erreurs; };
  for (const f of [
    s => { s.versions.pop(); }, s => { s.versions = {}; }, s => { s.versions[1].id = s.versions[0].id; }, s => { s.coupables = ['basile']; },
    s => { s.versions[1].intro = 'Autre'; }, s => { s.versions[1].personnages.basile.secret = 'Autre'; }, s => { s.versions[1].indices.SONATE.mot = 'AUTRE'; },
    s => { s.versions[1].indices.INCONNU = { titre: 'a', texte: 'b' }; }, s => { s.versions[1].personnages.marius.souvenirs = []; },
    s => { s.versions[1].personnages.theo = { relais: { besoin: [], texte: 'x' } }; }, s => { delete s.versions[1].indices.SONATE; }, s => { s.versions[1].coupables = ['theo']; },
  ]) assert.ok(avec(f).length, String(f));
  const s = structuredClone(scenario); s.versions[1].personnages.solene.souvenirs[1].besoin = [];
  assert.match(verifier(s).avis.join(), /dès le lancement.*même moment/);
});

test('au lancement, toutes les vérités envoient exactement la même chose', () => {
  const vues = VERITES.map(h => {
    const P = lancer(10, h); P.membres.forEach((m, i) => { m.perso = h.personnages[i].id; });
    jeu.agir(P, 'm3', { type: 'pause', on: true }, T);
    return P.membres.map(m => JSON.stringify(jeu.vue(P, m.id, { t: T })));
  });
  for (const v of vues) assert.deepEqual(v, vues[0]);
});

for (const [n, h] of VERITES.entries()) test(`vérité ${n + 1} : aucun secret ne sort, et l'enquête se résout`, () => {
  const P = lancer(h.personnages.length, h), coupable = h.coupables[0]; etanche(P);
  fait(P, 'ada', { type: 'indice', mot: 'verglas' });
  fait(P, 'victor', { type: 'pause', on: true }); etanche(P);
  fait(P, 'ada', { type: 'proposer', qui: 'irene' }); fait(P, 'irene', { type: 'accepter', qui: 'ada' }); etanche(P);
  fait(P, 'irene', { type: 'indice', mot: 'SONATE' }); fait(P, 'irene', { type: 'partager', mot: 'SONATE' }); etanche(P);
  for (const i of h.indices) { jeu.agir(P, 'm0', { type: 'reveler' }, T); etanche(P); if (P.partages.length === h.indices.length) break; }
  for (const c of h.personnages) assert.equal(vue(P, c.id).moi.manque, false);
  assert.deepEqual(h.personnages.filter(c => vue(P, c.id).moi.souvenirs.some(s => s.coupable)).map(c => c.id), h.coupables);
  fait(P, 'ada', { type: 'accuser', qui: coupable }); jeu.agir(P, 'm0', { type: 'denouement' }); etanche(P);
  assert.deepEqual(vue(P, 'ada').fin.coupables, h.coupables); assert.equal(vue(P, 'irene').fin, undefined);
});

test('un organisateur qui ne joue pas ne voit aucun secret', () => {
  const P = jeu.creer({ code: 'ABCDE', scenario: 'belvedere', histoire });
  jeu.rejoindre(P, { id: 'o', nom: 'Orga', orga: true, joue: false });
  for (let i = 0; i < 5; i++) jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}` });
  jeu.agir(P, 'o', { type: 'lancer' }); etanche(P);
  refuse(() => jeu.agir(P, 'o', { type: 'indice', mot: 'VERGLAS' }));
});

test('le noyau est toujours distribué et il faut assez de joueurs', () => {
  for (let i = 0; i < 20; i++) { const P = lancer(6); for (const c of histoire.personnages.filter(p => p.indispensable)) assert.ok(de(P, c.id)); }
  refuse(() => lancer(4));
});

test('un retardataire prend un personnage libre, jusqu\'à la limite', () => {
  const P = lancer(5);
  for (let n = 5; n < histoire.personnages.length; n++) assert.ok(jeu.rejoindre(P, { id: `t${n}`, nom: `Tard ${n}` }).perso);
  refuse(() => jeu.rejoindre(P, { id: 'trop', nom: 'Trop' }));
});

test('le mot placé tient cinq minutes, sauf dénonciation', () => {
  const P = lancer(5), mot = histoire.personnages.find(p => p.id === 'ada').mot;
  fait(P, 'ada', { type: 'motPlace' });
  assert.equal(vue(P, 'ada', T + 60_000).moi.mot.etat, 'encours');
  assert.equal(vue(P, 'ada', T + jeu.DELAI_MOT).moi.mot.etat, 'reussi');
  refuse(() => fait(P, 'irene', { type: 'denoncer', qui: 'ada', mot }, T + jeu.DELAI_MOT));
  fait(P, 'irene', { type: 'denoncer', qui: 'ada', mot: mot.toUpperCase() }, T + 60_000);
  assert.equal(vue(P, 'ada', T + jeu.DELAI_MOT).moi.mot.etat, 'repere');
  refuse(() => fait(P, 'irene', { type: 'denoncer', qui: 'ada', mot }));
});

test('une trahison reste invisible pour l\'allié trahi', () => {
  const P = lancer(5);
  fait(P, 'ada', { type: 'indice', mot: 'PAVOT' });
  fait(P, 'ada', { type: 'proposer', qui: 'irene' }); fait(P, 'irene', { type: 'accepter', qui: 'ada' });
  const avant = JSON.stringify({ ...vue(P, 'irene'), rev: 0 });
  assert.ok(avant.includes('PAVOT'));
  fait(P, 'ada', { type: 'trahir', qui: 'irene' }); fait(P, 'ada', { type: 'indice', mot: 'CORBEAU' });
  assert.equal(JSON.stringify({ ...vue(P, 'irene'), rev: 0 }), avant);
  fait(P, 'irene', { type: 'indice', mot: 'SONATE' });
  assert.ok(vue(P, 'ada').moi.indices.some(i => i.mot === 'SONATE'));
  // Le traître voit encore à qui sa carte est allée, et que la suivante n'est allée nulle part.
  assert.deepEqual(vue(P, 'ada').moi.indices.filter(i => i.trouve).map(i => [i.mot, i.donne]).sort(), [['CORBEAU', []], ['PAVOT', ['irene']]]);
});

test('le coupable apprend son rôle par ses souvenirs, puis reçoit sa mission', () => {
  const P = lancer(5), n = vue(P, 'basile').moi.missions.length;
  fait(P, 'ada', { type: 'indice', mot: 'VERGLAS' }); fait(P, 'ada', { type: 'partager', mot: 'VERGLAS' });
  jeu.agir(P, 'm0', { type: 'reveler' }); fait(P, 'ada', { type: 'indice', mot: 'SONATE' }); fait(P, 'ada', { type: 'partager', mot: 'SONATE' });
  const s = vue(P, 'basile').moi.souvenirs.find(s => s.coupable); assert.ok(s);
  fait(P, 'basile', { type: 'lu', id: s.id });
  assert.equal(vue(P, 'basile').moi.missions.length, n + 1);
});

test('le signe ne marche que dans le même cercle', () => {
  const P = lancer(5);
  assert.match(fait(P, 'ada', { type: 'signe', mot: 'fumee' }).msg, /Irène/);
  refuse(() => fait(P, 'ada', { type: 'signe', mot: 'GLACE' }));
});

test('actions réservées et noms piégés', () => {
  const P = lancer(5);
  refuse(() => jeu.agir(P, 'm1', { type: 'denouement' }));
  for (const type of ['constructor', '__proto__', 'toString', undefined]) refuse(() => jeu.agir(P, 'm0', { type }));
  for (const qui of ['__proto__', 'theo', null, {}]) refuse(() => fait(P, 'ada', { type: 'accuser', qui }));
  refuse(() => fait(P, 'ada', { type: 'trahir', qui: 'irene' }));
});

test('un code d\'accès ne sert qu\'une fois et laisse une trace', () => {
  const P = lancer(5), { acces } = jeu.agir(P, 'm0', { type: 'acces', id: 'm1' }, T);
  assert.equal(jeu.membreDuCode(P, acces.cle, T + 31 * 60_000), null);
  const m = jeu.membreDuCode(P, acces.cle, T); assert.equal(m.id, 'm1'); jeu.reprendre(P, m, 'x', T);
  assert.equal(jeu.membreDuCode(P, acces.cle, T), null);
  assert.match(P.journal.at(-1).x, /changé de téléphone/);
});

test('en urgence, l\'organisateur montre toutes les cartes puis donne la solution à tous', () => {
  const P = lancer(5); assert.throws(() => jeu.agir(P, 'm1', { type: 'denouement', force: true }, T), jeu.Refus);
  jeu.agir(P, 'm0', { type: 'reveler', tout: true }, T); assert.equal(jeu.vue(P, 'm1', { t: T }).moi.indices.length, P.histoire.indices.length); assert.equal(jeu.vue(P, 'm1', { t: T }).fin, undefined);
  jeu.agir(P, 'm0', { type: 'denouement', force: true }, T); assert.ok(jeu.vue(P, 'm1', { t: T }).fin); assert.throws(() => jeu.agir(P, 'm1', { type: 'accuser', qui: P.membres[2].perso }, T), jeu.Refus);
});

test('un prénom ne peut pas en imiter un autre avec des caractères invisibles', () => {
  const P = jeu.creer({ code: 'ABCDE', scenario: 'x', histoire: lancer(5).histoire, t: T }); jeu.rejoindre(P, { id: 'a', nom: 'Ana' }, T);
  for (const nom of ['A\u200Bna', '\u202EAna', 'An\u0000a']) assert.throws(() => jeu.rejoindre(P, { id: 'b', nom }, T), jeu.Refus);
});

test('abandonner ferme la partie pour tous sans rien dévoiler', () => {
  const refuge = verites(JSON.parse(fs.readFileSync(new URL('../scenarios/refuge/scenario.json', import.meta.url))))[0];
  for (const P of [lancer(6), lancer(6, refuge)]) {
    refuse(() => jeu.agir(P, 'm1', { type: 'abandonner' }, T));
    jeu.agir(P, 'm0', { type: 'abandonner' }, T);
    for (const m of P.membres) assert.deepEqual(Object.keys(jeu.vue(P, m.id, { t: T })).sort(), ['code', 'essai', 'etape', 'mode', 'ouvert', 'pourTous', 'question', 'rev', 'titre', 'toi']);
    // Ni solution, ni reprise, ni nouvel arrivant ensuite.
    refuse(() => jeu.agir(P, 'm0', { type: 'denouement', force: true }, T)); refuse(() => jeu.agir(P, 'm1', { type: 'pause', on: true }, T));
    refuse(() => jeu.rejoindre(P, { id: 'z', nom: 'Zoé' }, T));
  }
  const fini = lancer(5); jeu.agir(fini, 'm0', { type: 'denouement', force: true }, T); refuse(() => jeu.agir(fini, 'm0', { type: 'abandonner' }, T));
});
