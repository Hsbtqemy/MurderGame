// Parties sans cartes à cacher : l'app les confie une à une.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as jeu from '../serveur/partie.js';
import { verites } from '../serveur/scenario.js';

const T = 1_800_000_000_000, MIN = 60_000;
const lire = n => verites(JSON.parse(fs.readFileSync(new URL(`../scenarios/${n}/scenario.json`, import.meta.url))))[0];
const HISTOIRES = [lire('belvedere'), lire('refuge')];
const lancer = (histoire, n, reglages = { sansCartes: 120 }) => {
  const P = jeu.creer({ code: 'ABCDE', scenario: 'x', histoire, t: T });
  for (let i = 0; i < n; i++) jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: i === 0 }, T);
  jeu.agir(P, 'm0', { type: 'lancer', ...reglages }, T); return P;
};
const vue = (P, id, t = T) => jeu.vue(P, id, { t }), refuse = f => assert.throws(f, jeu.Refus);
const total = P => P.membres.reduce((n, m) => n + (m.cartes?.length ?? 0), 0);

test('les cartes arrivent une à une, équitablement, et seul celui qui la reçoit la lit', () => {
  for (const h of HISTOIRES) {
    const P = lancer(h, 6), pas = P.cartes.pas, N = h.indices.length;
    assert.equal(jeu.avancer(P, T + pas - 1), false); assert.equal(total(P), 0);
    for (let k = 1; k <= N; k++) {
      assert.equal(jeu.avancer(P, T + k * pas), true); assert.equal(jeu.avancer(P, T + k * pas + 1), false); assert.equal(total(P), k);
      const m = P.membres.find(m => m.id === P.cartes.dernier), i = h.indices[k - 1], recue = m.cartes.at(-1);
      assert.equal(recue.mot, i.mot);
      assert.ok(vue(P, m.id).moi.cartes.includes(i.mot));
      for (const x of P.membres) if (x !== m) assert.ok(!vue(P, x.id).moi.indices.some(y => y.mot === i.mot));
      jeu.agir(P, m.id, { type: 'carteLue', mot: i.mot }, T); assert.ok(!vue(P, m.id).moi.cartes.includes(i.mot));
    }
    const l = P.membres.map(m => m.cartes?.length ?? 0); assert.ok(Math.max(...l) - Math.min(...l) <= 1, l.join());
    // Le journal ne nomme personne, l'organisateur ne voit qu'un nombre.
    assert.ok(P.journal.filter(l => /trouvé une carte/.test(l.x)).every(l => !l.qui && l.x === "Quelqu'un a trouvé une carte."));
    assert.deepEqual(vue(P, 'm0', T + N * pas).orga.cartes, { donnees: N, total: N, suspendu: false, reste: pas });
  }
});

test('une carte gardée secrète arrive ensuite chez quelqu\'un d\'autre, et tout s\'arrête quand la table sait tout', () => {
  for (const h of HISTOIRES) {
    const P = lancer(h, 5); let t = T, n = 0;
    while (jeu.avancer(P, t += P.cartes.pas)) n++;
    assert.equal(n, 5 * h.indices.length);
    for (const m of P.membres) assert.equal(new Set(m.trouves).size, h.indices.length);
    refuse(() => jeu.agir(P, 'm0', { type: 'carte' }, t));
    const Q = lancer(h, 5); jeu.agir(Q, 'm0', { type: 'reveler', tout: true }, T); assert.equal(jeu.avancer(Q, T + 500 * MIN), false);
  }
});

test('ni les absents, ni la nuit, ni une pause ne font perdre de cartes', () => {
  const P = lancer(HISTOIRES[0], 5), pas = P.cartes.pas;
  for (const id of ['m1', 'm2', 'm3']) jeu.agir(P, 'm0', { type: 'absent', id, on: true }, T);
  // Un long silence ne provoque qu'une carte, pas un rattrapage.
  const t = T + 50 * pas; assert.equal(jeu.avancer(P, t), true); assert.equal(jeu.avancer(P, t + 1), false);
  jeu.avancer(P, t + pas); assert.deepEqual(P.membres.map(m => m.cartes?.length ?? 0), [1, 0, 0, 0, 1]);
  jeu.agir(P, 'm0', { type: 'suspendre', on: true }, t + pas + 1000); assert.equal(jeu.avancer(P, t + 9 * pas), false);
  jeu.agir(P, 'm0', { type: 'suspendre', on: false }, t + 9 * pas); assert.equal(jeu.avancer(P, t + 10 * pas - 1001), false); assert.equal(jeu.avancer(P, t + 10 * pas - 1000), true);
  refuse(() => jeu.agir(P, 'm1', { type: 'carte' }, t)); refuse(() => jeu.agir(P, 'm1', { type: 'suspendre', on: true }, t));
});

test('un entracte arrête la distribution, puis elle reprend où elle en était', () => {
  const P = lancer(HISTOIRES[1], 6, { sansCartes: 60, scenes: true }), pas = P.cartes.pas;
  jeu.agir(P, 'm0', { type: 'scene', on: false }, T + pas / 2);
  assert.equal(jeu.avancer(P, T + 9 * pas), false); refuse(() => jeu.agir(P, 'm0', { type: 'carte' }, T + 9 * pas));
  assert.equal(vue(P, 'm0', T + 9 * pas).orga.cartes.reste, pas / 2);
  jeu.agir(P, 'm0', { type: 'scene', on: true }, T + 9 * pas);
  assert.equal(jeu.avancer(P, T + 9.5 * pas - 1), false); assert.equal(jeu.avancer(P, T + 9.5 * pas), true);
});

test('les parties avec cartes ne changent pas, et sans cartes on ne peut pas entrer de mot', () => {
  for (const h of HISTOIRES) {
    const P = lancer(h, 5, {}); assert.equal(P.cartes, undefined); assert.equal(vue(P, 'm1').sansCartes, false); assert.equal(jeu.avancer(P, T + 999 * MIN), false);
    refuse(() => jeu.agir(P, 'm0', { type: 'carte' }, T)); jeu.agir(P, 'm1', { type: 'indice', mot: h.indices[0].mot }, T);
    const Q = lancer(h, 5); refuse(() => jeu.agir(Q, 'm1', { type: 'indice', mot: h.indices[0].mot }, T));
    assert.equal(lancer(h, 5, { sansCartes: 1 }).cartes, undefined);
    jeu.agir(Q, 'm0', { type: 'denouement', force: true }, T); assert.equal(jeu.avancer(Q, T + 999 * MIN), false);
  }
});
