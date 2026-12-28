import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as jeu from '../serveur/partie.js';
import { cleMot, liste, distribuer } from '../serveur/amnesie.js';
import { verifier, verites, chargerScenarios, lireScelle } from '../serveur/scenario.js';
import { nouvelleCle, sceller, ouvrir } from '../serveur/sceau.js';
import { demarrer } from '../serveur/index.js';

const refuge = JSON.parse(fs.readFileSync(new URL('../scenarios/refuge/scenario.json', import.meta.url)));
const T = 1_800_000_000_000, H = verites({ ...refuge, nomLibre: false });

/** Une histoire de n personnages, chacun relié à trois autres, avec un mot unique par souvenir et des voisins partagés. */
function synthese(n) {
  const L = i => String.fromCharCode(97 + i), ids = Array.from({ length: n }, (_, i) => `p${L(i)}`), nom = i => `Perso${L(i).repeat(3)} Nom`;
  const paires = new Map(); ids.forEach((_, i) => [1, n / 2].forEach(d => { const e = [i, (i + d) % n].sort((a, b) => a - b); paires.set(e.join(), e); }));
  const cote = (a, b) => ({ impression: `impression-${a}-${b}`, phrase: `phrase-${a}-${b}`, scene: `scene-${a}-${b}` });
  return { mode: 'amnesie', titre: 'Synthèse', intro: 'i', reveil: 'r', question: 'q', depot: 'd', questions: ['q1'], coupables: [ids[0]], denouement: ['fin-secrete'], missionCoupable: 'mission-coupable',
    corbeau: { fiche: 'fiche-corbeau', missions: ['mission-corbeau'], phrases: ['phrase-corbeau'], rumeurs: Object.fromEntries([...ids, 'mort', 'abs1', 'abs2'].map(i => [i, `rumeur-${i}`])) },
    personnages: ids.map((id, i) => ({ id, nom: nom(i), genre: i % 2 ? 'f' : 'm', ...(i < n - 2 ? { indispensable: true } : i === n - 1 ? { horsListe: true } : {}), image: `image-${id}`, bio: `bio-${id}`, secret: `secret-${id}`, missions: [`mission-${id}`],
      identite: [0, 1].map(k => ({ id: `${id}-${k}`, theme: 'theme', sensation: `sensation-${id}-${k}`, crans: [1, 2, 3].map(c => `cran-${id}-${k}-${c}`), fiche: [1, 2, 3].map(c => `trait-${id}-${k}-${c}`), coeur: [`coeur${L(i)}${L(k)}`], voisins: [0, 1, 2].map(v => `autour${L((i * 2 + k + v * 3) % (2 * n))}`), trouvaille: { objet: `trouve-${id}-${k}`, idee: `idee-${id}-${k}`, ...(k ? {} : { proprietaire: { id: ids[(i + 1) % n], texte: `mien-${id}` } }), ...(k ? { doute: `doute-${id}-${k}`, verite: { besoin: ['DEUX'], texte: `verite-${id}-${k}` } } : {}) }, trompeurs: [{ mot: `faux${L(i)}${L(k)}`, image: `leurre-${id}-${k}`, trait: `faux-trait-${id}-${k}` }] })),
      souvenirs: [{ id: `s-${id}`, titre: 't', texte: `enquete-${id}`, besoin: ['CARTE'], ...(i ? {} : { coupable: true }) }] })),
    mort: { id: 'mort', nom: 'Defunt Nom', genre: 'm' }, absents: [{ id: 'abs1', nom: 'Absent Un', genre: 'f' }, { id: 'abs2', nom: 'Absent Deux', genre: 'm' }],
    tics: ids.map((_, i) => ({ toi: `tic-toi-${i}`, autre: `tic-autre-${i}` })), objets: ids.map((_, i) => ({ toi: `objet-toi-${i}`, autre: `objet-autre-${i}` })), sabotage: { images: [0, 1, 2].map(i => ({ image: `souffle-${i}`, trait: `trait-souffle-${i}` })), objets: [0, 1, 2].map(i => ({ objet: `glisse-${i}`, idee: `idee-glisse-${i}` })) }, themes: { theme: ['improvise'] },
    liens: [...paires.values()].map(([a, b]) => ({ entre: [ids[a], ids[b]], [ids[a]]: cote(a, b), [ids[b]]: cote(b, a) })), indices: ['CARTE', 'DEUX', 'TROIS', 'QUATRE'].map((mot, i) => ({ mot, titre: `Titre ${mot}`, texte: `texte-${mot}`, ...(i === 1 ? { marge: ids[1] } : {}) })) };
}
const lancer = (h, n, attendus = 0) => {
  const P = jeu.creer({ code: 'ABCDE', scenario: 'x', histoire: h, t: T });
  for (let i = 0; i < n; i++) jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: i === 0 }, T);
  jeu.agir(P, 'm0', { type: 'lancer', attendus }, T); return P;
};
const fait = (P, m, a, t = T) => jeu.agir(P, m.id, a, t).msg;
const vue = (P, m, t = T) => jeu.vue(P, m.id, { t });
const refuse = (f, re) => assert.throws(f, e => e instanceof jeu.Refus && (!re || re.test(e.message)));
const perso = (P, m) => P.histoire.personnages.find(p => p.id === m.perso);
const leNom = (P, m) => perso(P, m).horsListe ? null : perso(P, m).nom;
const tour = P => { let n = 0; for (const m of P.membres) for (const x of P.membres) if (x !== m) for (const mot of [...x.mots]) { m.saisieApres = 0; if (/Un souvenir|Une image/.test(fait(P, m, { type: 'entendre', mot, qui: x.id }))) n++; } return n; };
const toutDire = P => { while (tour(P)); };

/** Rien de ce que les autres savent, ni de quoi deviner qui est qui, ne doit sortir. */
function etanche(P, t = T) {
  for (const m of P.membres) {
    const v = vue(P, m, t), s = JSON.stringify(v), c = perso(P, m), k = new Set(v.moi.indices.map(i => i.mot)), non = ['"coupables"', '"perso"', '"trompeurs"', '"faux"', '"crans"', '"horsListe"', '"epicene"', '"nomPorte"', '"juste"', '"roles"', '"signes"', '"versions"', '"coeur"', '"voisins"'];
    if (v.fin) continue;
    for (const p of P.histoire.personnages) {
      if (p !== c) non.push(p.image, p.bio, p.secret, ...p.missions, ...p.identite.flatMap(i => [i.sensation, ...i.crans]), ...p.souvenirs.map(x => x.texte), P.histoire.tics[P.signes[p.id].tic].toi, P.histoire.objets[P.signes[p.id].objet].toi);
      else { if (!m.nomTrouve) non.push(p.bio, p.secret, ...p.missions); for (const i of p.identite) non.push(...i.crans.filter((_, n) => n !== m.identite[i.id].crans - 1), i.id); }
      if (!m.nomTrouve || p !== c) non.push(...p.souvenirs.map(x => x.texte)); else non.push(...p.souvenirs.filter(x => !x.besoin.every(b => k.has(b))).map(x => x.texte));
    }
    for (const l of P.histoire.liens) for (const id of l.entre) {
      const autre = P.membres.find(x => x.perso === l.entre.find(e => e !== id)), moi = id === m.perso;
      if (!moi || !m.impressions.includes(autre?.id)) non.push(l[id].impression);
      if (!moi || !m.nomTrouve || !autre) non.push(l[id].phrase);
      if (!moi || m.faces[autre?.id] !== 'lien') non.push(l[id].scene);
    }
    const K = P.histoire.corbeau; if (K && !(m.perso === P.corbeau && m.nomTrouve)) non.push(K.fiche, ...K.missions, ...K.phrases, ...Object.values(K.rumeurs), '"rumeur"', '"envoyees":[{');
    assert.equal(s.split('"genre"').length, 2, 'seul le genre du joueur est envoyé');
    for (const p of P.histoire.personnages) for (const i of p.identite) non.push(...(i.fiche ?? []).filter((_, n) => p !== c || n !== m.identite[i.id].crans - 1), ...(p === c ? [] : (i.trompeurs ?? []).map(t => t.trait)));
    const S = P.histoire.sabotage, tenus = new Set([...(v.moi.poche ?? []).map(x => x.objet), ...(v.moi.montres ?? []).map(x => x.objet), ...(v.moi.sabotage?.objets ?? []).map(x => x.texte)]);
    for (const p of P.histoire.personnages) for (const i of p.identite) if (i.trouvaille) { if (!tenus.has(i.trouvaille.objet)) non.push(i.trouvaille.objet, i.trouvaille.idee); const { doute, verite, proprietaire } = i.trouvaille; if (proprietaire && !(v.moi.montres.some(x => x.objet === i.trouvaille.objet) && proprietaire.id === c.id)) non.push(proprietaire.texte); if (doute && !(p === c && m.nomTrouve)) non.push(doute); if (verite && !(p === c && m.nomTrouve && verite.besoin.every(b => k.has(b)))) non.push(verite.texte); }
    if (S && !v.moi.sabotage) { non.push(...S.objets.filter(x => !tenus.has(x.objet)).map(x => x.objet), '"glisse"', '"coups"', '"file"', '"stades"'); const vues = v.moi.identite.map(x => x.texte); non.push(...S.images.filter(x => !vues.includes(x.image)).flatMap(x => [x.image, x.trait])); }
    non.push(...P.histoire.personnages.flatMap(p => [...p.souvenirs, ...p.identite].map(x => x.id)).filter(x => !P.membres.some(y => y.id === x)));
    non.push(...P.histoire.denouement, ...P.histoire.indices.filter(i => !k.has(i.mot)).map(i => i.texte));
    const dedans = x => s.includes(x.startsWith('"') ? x : `"${JSON.stringify(x).slice(1, -1)}"`);
    for (const x of non) assert.ok(!dedans(x), `${m.nom} reçoit : ${x}`);
    // Les autres n'apparaissent que sous leur prénom de joueur.
    assert.deepEqual(v.table.map(x => Object.keys(x).sort().join()), P.membres.map(() => 'etat,id,nom,pause'));
    assert.deepEqual(v.table.map(x => x.id), P.membres.map(x => x.id));
  }
}

test('les histoires d\'amnésie sont valides, les fautives refusées', () => {
  assert.deepEqual(verifier(refuge), { erreurs: [], avis: [] });
  for (const n of [10, 12]) assert.deepEqual(verifier(synthese(n)), { erreurs: [], avis: [] });
  for (const f of [s => { s.personnages[0].identite.pop(); }, s => { s.absents = []; }, s => { s.liens[0].entre = ['pa', 'zz']; }, s => { s.personnages[1].bio = 'voir {tic:zz}'; }, s => { s.tics.pop(); }, s => { s.personnages[0].identite[0].theme = 'x'; }, s => { s.personnages[0].nom = 'Defunt Nom'; }, s => { s.mode = 'autre'; }]) {
    const s = synthese(10); f(s); assert.ok(verifier(s).erreurs.length, String(f));
  }
  const s = synthese(10); s.personnages[0].bio = 'Tu es arrivé hier.'; delete s.personnages[0].genre; assert.match(verifier(s).avis.join(), /masculin ou au féminin/);
});

test('les mots se comparent sans article, accent ni pluriel', () => {
  for (const [a, b] of [["L'étoile", 'ETOILES'], ['la clé', 'cle'], ['Des cendres', 'cendre']]) assert.equal(cleMot(a), cleMot(b));
  assert.notEqual(cleMot('lac'), cleMot('lune')); assert.equal(cleMot('  '), '');
});

test('au lancement, chacun a trois mots qui ne le touchent pas et rien ne fuit', () => {
  for (const [h, n] of [[H[0], 4], [H[1], 6], [synthese(10), 8], [synthese(10), 10], [synthese(12), 12]]) {
    const P = lancer(h, n); etanche(P);
    assert.equal(liste(P).length, n + 2); assert.ok(liste(P).includes(h.mort.nom));
    for (const m of P.membres) {
      assert.ok(vue(P, m).moi.mots.length >= 3);
      const miens = perso(P, m).identite.flatMap(i => [...i.coeur, ...i.voisins, ...(i.trompeurs ?? []).map(t => t.mot)]).map(cleMot);
      assert.ok(![...m.mots, ...m.file].some(x => miens.includes(cleMot(x))));
    }
  }
});

test('voisin, cœur, trompeur, mauvais porteur, blocage', () => {
  const P = lancer(synthese(10), 10), [m] = P.membres, [i] = perso(P, m).identite;
  const porte = mot => { const x = P.membres.find(x => x !== m && !x.mots.includes(mot)); x.mots.push(mot); return x; };
  const lu = () => vue(P, m).moi.identite[0];
  const f = porte(i.trompeurs[0].mot);
  assert.equal(fait(P, m, { type: 'entendre', mot: i.trompeurs[0].mot, qui: f.id }), 'Une image change.');
  assert.deepEqual(lu(), { texte: i.trompeurs[0].image, etat: 'trouble' });
  const a = porte(i.voisins[0]);
  assert.match(fait(P, m, { type: 'entendre', mot: i.voisins[0], qui: a.id }), /Une image change/); assert.equal(lu().texte, i.crans[0]);
  assert.match(fait(P, m, { type: 'entendre', mot: i.voisins[0], qui: a.id }), /plus rien/);
  const b = porte(i.coeur[0]), faux = P.membres.find(x => x !== m && !x.mots.includes(i.coeur[0]));
  assert.equal(fait(P, m, { type: 'entendre', mot: i.coeur[0], qui: faux.id }), "C'est proche.");
  assert.equal(fait(P, m, { type: 'entendre', mot: 'improvisé', qui: b.id }), "C'est proche.");
  assert.equal(fait(P, m, { type: 'entendre', mot: 'girafe', qui: b.id }), 'Rien ne vient.');
  refuse(() => fait(P, m, { type: 'entendre', mot: i.coeur[0], qui: b.id }), /5 min/);
  assert.match(fait(P, m, { type: 'entendre', mot: i.coeur[0], qui: b.id }, T + 300_000), /Un souvenir devient net/);
  assert.deepEqual(lu(), { texte: i.crans[2], etat: 'net' });
  refuse(() => fait(P, m, { type: 'nommer', nom: leNom(P, m) }), /pas encore assez/);
});

test('à tout effectif, les mots suffisent à retrouver son nom, puis fiche, liens et face-à-face', () => {
  for (const [h, n] of [[H[0], 4], [H[1], 5], [H[0], 6], [synthese(10), 10], [synthese(12), 12]]) for (let essai = 0; essai < 5; essai++) {
    const P = lancer(h, n); tour(P); etanche(P); toutDire(P);
    for (const m of P.membres) {
      assert.ok(Object.values(m.identite).every(i => i.crans === 3));
      const faux = liste(P).find(x => x !== leNom(P, m));
      assert.match(fait(P, m, { type: 'nommer', nom: faux }), /pas toi/); refuse(() => fait(P, m, { type: 'nommer', nom: leNom(P, m) }), /10 min/);
      assert.match(fait(P, m, { type: 'nommer', nom: leNom(P, m) }, T + 600_000), /Oui/);
      const v = vue(P, m).moi.fiche; assert.equal(v.nom, perso(P, m).nom); assert.equal(v.surListe, !perso(P, m).horsListe);
    }
    etanche(P);
    const l = P.histoire.liens.find(l => l.entre.every(id => P.roles.includes(id))), [a, b] = l.entre.map(id => P.membres.find(m => m.perso === id));
    fait(P, a, { type: 'face', qui: b.id }); assert.deepEqual(vue(P, b).moi.demandes, [a.id]);
    assert.match(fait(P, b, { type: 'face', qui: a.id }), /Une scène/); etanche(P);
    assert.equal(typeof vue(P, a).moi.faces[b.id], 'string');
    refuse(() => fait(P, a, { type: 'face', qui: P.membres.find(m => m !== a && m !== b).id }), /10 min/);
  }
});

test('un face-à-face sans lien ne donne rien, un refus se voit', () => {
  const P = lancer(synthese(10), 10), relies = (a, b) => P.histoire.liens.some(l => l.entre.includes(a.perso) && l.entre.includes(b.perso));
  const [a] = P.membres, b = P.membres.find(m => m !== a && !relies(a, m));
  fait(P, a, { type: 'face', qui: b.id }); fait(P, b, { type: 'refuserFace', qui: a.id }); assert.deepEqual(vue(P, a).moi.refus, [b.id]);
  fait(P, a, { type: 'face', qui: b.id }); assert.equal(fait(P, b, { type: 'face', qui: a.id }), 'Rien ne vient.'); assert.equal(vue(P, a).moi.faces[b.id], null);
});

test('pause, retardataires et aide de l\'organisateur', () => {
  const P = lancer(synthese(12), 8 + 2, 2), noms = liste(P); assert.equal(noms.length, 14);
  // Les places réservées gardent la liste identique quand les retardataires arrivent.
  for (const i of [10, 11]) jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: false }, T);
  assert.deepEqual(liste(P), noms); assert.equal(new Set(P.membres.map(m => m.perso)).size, 12); etanche(P);
  for (const m of P.membres.slice(1, 4)) fait(P, m, { type: 'pause', on: true });
  // Même sans jamais écouter ceux qui sont partis, leurs mots continuent de circuler.
  const dits = new Set(P.membres.filter(m => !m.pause).flatMap(m => [...m.mots, ...m.file]).map(cleMot));
  for (const m of P.membres.slice(1, 4)) for (const x of [...m.mots, ...m.file]) assert.ok(dits.has(cleMot(x)));
  fait(P, P.membres[1], { type: 'pause', on: false }); etanche(P);
  const x = P.membres[5]; refuse(() => fait(P, x, { type: 'aider', id: x.id }));
  for (let i = 0; i < 4; i++) assert.equal(fait(P, P.membres[0], { type: 'aider', id: x.id }), 'Souvenir envoyé');
  assert.match(fait(P, x, { type: 'nommer', nom: leNom(P, x) }), /Oui/);
  const o = JSON.stringify(vue(P, P.membres[0]).orga); assert.ok(!/nomTrouve|score|trouv/.test(o)); etanche(P);
});

test('un retardataire non prévu ne bloque personne', () => {
  let P;
  for (let essai = 0; essai < 300; essai++) {
    P = lancer(H[0], 4); for (const i of [4, 5]) place(P), jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: false }, T);
    toutDire(P); assert.ok(P.membres.every(m => Object.values(m.identite).every(i => i.crans === 3)), `essai ${essai}`);
  }
  refuse(() => jeu.rejoindre(P, { id: 'm6', nom: 'Joueur 6', orga: false }, T));
});

test('enquête, coupable, accusation et dénouement', () => {
  for (const h of H) {
    const P = lancer(h, 6); toutDire(P); const c = P.membres.find(m => h.coupables.includes(m.perso));
    for (const i of h.indices) for (const m of P.membres) fait(P, m, { type: 'indice', mot: i.mot });
    assert.equal(vue(P, c).moi.souvenirs.length, 0);
    for (const m of P.membres) fait(P, m, { type: 'nommer', nom: leNom(P, m) });
    const s = vue(P, c).moi.souvenirs; assert.ok(s[0].coupable); fait(P, c, { type: 'lu', id: s[0].id }); assert.ok(vue(P, c).moi.missions.some(x => x.texte === h.missionCoupable));
    etanche(P);
    for (const m of P.membres) fait(P, m, { type: 'accuser', qui: (m === c ? P.membres.find(x => x !== c) : c).id, mort: h.mort.nom });
    assert.equal(vue(P, c).fin, undefined); fait(P, P.membres[0], { type: 'denouement' });
    const f = vue(P, c).fin; assert.deepEqual(f.coupables, [c.id]); assert.equal(f.mort, h.mort.nom); assert.equal(f.voix[c.id], 5); assert.equal(f.identites.length, 6);
    assert.ok(!/\{(tic|objet):/.test(JSON.stringify(P.membres.map(m => vue(P, m)))));
  }
});

test('une histoire scellée ne s\'ouvre qu\'avec la bonne clé et ne se raconte pas', () => {
  const a = nouvelleCle(), b = nouvelleCle(), autre = nouvelleCle(), texte = JSON.stringify(refuge), s = sceller(texte, [a.publique, b.publique]);
  assert.equal(ouvrir(s, a.privee), texte); assert.equal(ouvrir(s, b.privee), texte); assert.throws(() => ouvrir(s, autre.privee));
  assert.ok(!s.includes('Dominique') && !Buffer.from(JSON.parse(s).contenu, 'base64url').includes('Dominique'));
  const o = JSON.parse(s); o.contenu = o.contenu.slice(0, -6) + 'AAAAAA'; assert.throws(() => ouvrir(JSON.stringify(o), a.privee));
  const fautif = structuredClone(refuge); fautif.personnages[0].secret = '';
  assert.throws(() => lireScelle(sceller(JSON.stringify(fautif), [a.publique]), a.privee), e => /1 erreur\b/.test(e.message) === false ? /erreurs?/.test(e.message) && !/Camille/.test(e.message) : !/Camille/.test(e.message));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'scelle-')), dits = []; fs.writeFileSync(path.join(d, 'x.scelle'), sceller(JSON.stringify(fautif), [a.publique])); fs.writeFileSync(path.join(d, 'y.scelle'), s);
  assert.deepEqual([...chargerScenarios([d], x => dits.push(x), a.privee).keys()], ['s-le-refuge-du-col-blanc']); assert.equal(dits.length, 1); assert.ok(!/Camille/.test(dits[0]));
});

test('installer une histoire scellée depuis la page d\'accueil, puis y jouer après un redémarrage', async t => {
  const donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'amnesie-')), options = { port: 0, donnees, cleOrga: 'cle-de-test', dire: () => {} };
  let s = await demarrer(options); t.after(() => s.arreter());
  const url = () => `http://127.0.0.1:${s.port}`, post = (u, c, h = {}) => fetch(url() + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(c) });
  const cle = await (await fetch(`${url()}/sceau`)).text(), contenu = sceller(JSON.stringify({ ...refuge, titre: 'Secret' }), [cle]);
  assert.equal((await post('/api/histoires', { contenu })).status, 403);
  assert.equal((await post('/api/histoires', { contenu: '{}', cle: 'cle-de-test' })).status, 400);
  assert.equal((await post('/api/histoires', { contenu, cle: 'cle-de-test' })).status, 201);
  await s.arreter(); s = await demarrer(options);
  assert.equal(await (await fetch(`${url()}/sceau`)).text(), cle);
  assert.ok((await (await fetch(`${url()}/api/scenarios`)).json()).scenarios.some(x => x.id === 's-secret'));
  const r = await post('/api/parties', { scenario: 's-secret', nom: 'Ana', cle: 'cle-de-test', essai: true, joue: true }); assert.equal(r.status, 201);
  const cookie = r.headers.get('set-cookie').split(';')[0], { code } = await r.json(), agir = a => post(`/api/parties/${code}/action`, a, { cookie });
  for (let i = 0; i < 3; i++) assert.equal((await agir({ type: 'fictif' })).status, 200);
  const e = (await (await agir({ type: 'lancer', attendus: 1 })).json()).etat; assert.equal(e.mode, 'amnesie'); assert.equal(e.liste.length, 7);
});

test('avec des places réservées, tout le monde peut encore retrouver son nom', () => {
  for (const [h, n, plus] of [[H[0], 5, 1], [H[1], 4, 2], [synthese(10), 9, 1], [synthese(12), 10, 2]]) for (let essai = 0; essai < 20; essai++) {
    const P = lancer(h, n, plus); for (let i = n; i < n + plus; i++) jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: false }, T);
    toutDire(P); for (const m of P.membres) assert.ok(Object.values(m.identite).every(i => i.crans === 3), `${m.perso} ${JSON.stringify(m.identite)}`);
  }
});

test('le corbeau écrit à un nom sans rien apprendre, et personne ne sait qui écrit', () => {
  const s = synthese(10); delete s.corbeau.rumeurs.mort; assert.ok(verifier(s).erreurs.length);
  for (const h of [synthese(10), H[0]]) {
    const n = h.personnages.length, P = lancer(h, n), c = P.membres.find(m => m.perso === P.corbeau), ecrire = (nom, texte, t = T) => fait(P, c, { type: 'corbeau', nom, texte }, t);
    refuse(() => ecrire(h.mort.nom, 'x')); assert.equal(vue(P, c).moi.corbeau, null); etanche(P);
    toutDire(P); fait(P, c, { type: 'nommer', nom: leNom(P, c) }); etanche(P);
    const v = vue(P, c).moi.corbeau; assert.ok(v.noms.every(x => x.rumeur)); assert.equal(v.noms.length, liste(P).filter(x => x !== leNom(P, c)).length);
    assert.ok(vue(P, c).moi.missions.some(x => x.corbeau));
    const cible = P.membres.find(m => m !== c && leNom(P, m)), avant = P.membres.map(m => JSON.stringify(vue(P, m)));
    const r1 = ecrire(leNom(P, cible), 'je te vois');
    // Seuls le corbeau et sa cible voient une différence, et la cible n'apprend ni l'auteur ni le nom visé.
    P.membres.forEach((m, i) => { if (m !== c && m !== cible) assert.equal(JSON.stringify(vue(P, m)), avant[i]); });
    assert.deepEqual(vue(P, cible).moi.lettres, [{ texte: 'je te vois', t: T, lu: false }]);
    fait(P, cible, { type: 'lettreLue', i: 0 }); assert.equal(vue(P, cible).moi.lettres[0].lu, true); etanche(P);
    refuse(() => ecrire(h.mort.nom, 'x'), /10 min/); const T2 = T + 600_000;
    refuse(() => ecrire(leNom(P, cible), 'encore', T2), /deux fois/); refuse(() => ecrire(leNom(P, c), 'x', T2)); refuse(() => ecrire(h.mort.nom, 'x'.repeat(141), T2));
    assert.equal(ecrire(h.mort.nom, 'x', T2), r1); assert.equal(ecrire(h.absents[0].nom, 'x', T2 + 600_000), r1);
    refuse(() => fait(P, cible, { type: 'corbeau', nom: h.mort.nom, texte: 'x' }, T2), /inconnue/);
    assert.ok(P.journal.every(l => !/corbeau|lettre/i.test(l.x)));
    for (const m of P.membres) fait(P, m, { type: 'accuser', qui: P.membres.find(x => x !== m).id, corbeau: m === c ? cible.id : c.id });
    fait(P, P.membres[0], { type: 'denouement' }); assert.deepEqual(vue(P, cible).fin.corbeau, { id: c.id, voix: n - 1, votants: n - 1, demasque: true, envoyees: 3 });
  }
});

test('un objet glissé et une trouvaille ordinaire ont la même forme', () => {
  const s = synthese(10); s.sabotage.objets[0].doute = 'x'; assert.ok(verifier(s).erreurs.length);
  const P = lancer(synthese(10), 10), c = P.membres.find(m => m.perso === 'pa'), jouer = (a, t = T) => fait(P, c, { type: 'saboter', ...a }, t);
  const x = P.membres.find(m => m !== c), y = P.membres.find(m => m !== c && m !== x), min = n => T + n * 60_000;
  refuse(() => jouer({ coup: 'image', qui: x.id, n: 0 }), /inconnue/); assert.equal(vue(P, c).moi.sabotage, null);
  // Le coupable sait : il souffle une image à quelqu'un qui cherche encore son nom.
  for (const i of Object.values(c.identite)) i.crans = 3; fait(P, c, { type: 'nommer', nom: leNom(P, c) }); fait(P, c, { type: 'indice', mot: 'CARTE' });
  assert.equal(vue(P, c).moi.sabotage, null); fait(P, c, { type: 'lu', id: vue(P, c).moi.souvenirs.find(x => x.coupable).id }); etanche(P);
  assert.deepEqual(vue(P, c).moi.sabotage.stades, { image: true, objet: false, note: false }); refuse(() => jouer({ coup: 'objet', qui: x.id, n: 0 }), /tôt/);
  const avant = P.membres.map(m => JSON.stringify(vue(P, m))); assert.equal(jouer({ coup: 'image', qui: x.id, n: 0 }), "C'est fait.");
  P.membres.forEach((m, i) => { if (m !== c) assert.equal(JSON.stringify(vue(P, m)), avant[i]); });
  refuse(() => jouer({ coup: 'image', qui: y.id, n: 1 }, min(9)), /1 min|60 s/); refuse(() => jouer({ coup: 'image', qui: x.id, n: 1 }, min(15)), /même personne/); refuse(() => jouer({ coup: 'image', qui: y.id, n: 0 }, min(15)));
  // Elle arrive au prochain vrai mot qui ne touche pas la cible, comme un mot trompeur.
  y.mots.push('neutre'); assert.equal(fait(P, x, { type: 'entendre', mot: 'neutre', qui: y.id }), 'Une image change.');
  assert.ok(vue(P, x).moi.identite.some(i => i.texte === 'souffle-0' && i.etat === 'trouble')); etanche(P);
  assert.match(fait(P, x, { type: 'entendre', mot: 'neutre', qui: y.id }), /plus rien/);
  // Une cible qui a déjà son nom donne la même réponse.
  for (const i of Object.values(y.identite)) i.crans = 3; fait(P, y, { type: 'nommer', nom: leNom(P, y) }); assert.equal(jouer({ coup: 'image', qui: y.id, n: 1 }, min(15)), "C'est fait.");
  // Deuxième carte : la moitié. L'objet glissé attend le prochain événement de la cible.
  for (const mot of ['CARTE', 'DEUX']) { if (mot === 'DEUX') fait(P, c, { type: 'indice', mot }); fait(P, c, { type: 'partager', mot }); } P.membres.forEach(m => { m.poche.objets = []; m.poche.file = []; }); assert.deepEqual(vue(P, y).moi.poche, []); jouer({ coup: 'objet', qui: x.id, n: 0 }, min(30)); assert.deepEqual(vue(P, x).moi.poche, []);
  fait(P, x, { type: 'indice', mot: 'QUATRE' }); const [o] = vue(P, x).moi.poche; assert.deepEqual(o, { objet: 'glisse-0', idee: 'idee-glisse-0', doute: null, verite: null, lu: false }); etanche(P);
  toutDire(P); const nat = vue(P, x).moi.poche.find(z => z.objet.startsWith('trouve-')); assert.deepEqual(Object.keys(nat), Object.keys(o));
  // Montrer un objet ne donne pas l'idée.
  fait(P, x, { type: 'montrer', i: 0, qui: y.id }); assert.deepEqual(vue(P, y).moi.montres, [{ de: x.id, objet: 'glisse-0', texte: null, lu: false }]); etanche(P);
  // Trois quarts : la note de l'histoire et celle du coupable arrivent sous la même forme.
  assert.deepEqual(vue(P, c).moi.indices[1].notes, []); fait(P, c, { type: 'indice', mot: 'TROIS' }); fait(P, c, { type: 'partager', mot: 'TROIS' }); assert.deepEqual(vue(P, c).moi.indices[1].notes, [P.histoire.personnages[1].nom]);
  jouer({ coup: 'note', mot: 'CARTE', nom: 'Defunt Nom' }, min(45)); assert.deepEqual(vue(P, x).moi.indices[0].notes, ['Defunt Nom']); assert.equal(vue(P, x).moi.indices[0].texte, 'texte-CARTE');
  assert.ok(P.journal.every(l => !/coup|glisse|note/i.test(l.x)));
  for (const m of P.membres) fait(P, m, { type: 'accuser', qui: m === c ? x.id : c.id }); fait(P, P.membres[0], { type: 'denouement' });
  assert.deepEqual(vue(P, x).fin.coups.map(k => k.type), ['image', 'image', 'objet', 'note']);
});

test('chaque trouvaille finit par apparaître, et une partie d\'avant la mise à jour continue', () => {
  const P = lancer(synthese(10), 10); toutDire(P); for (const m of P.membres) { fait(P, m, { type: 'nommer', nom: leNom(P, m) }); for (const mot of ['CARTE', 'DEUX']) fait(P, m, { type: 'indice', mot }); }
  for (const m of P.membres) { const l = vue(P, m).moi.poche; assert.equal(l.length, 2); assert.equal(l.filter(x => x.verite).length, 1); assert.ok(l.every(x => x.doute)); } etanche(P);
  const s = synthese(10); delete s.sabotage; delete s.corbeau; for (const p of s.personnages) for (const i of p.identite) delete i.trouvaille;
  const V = lancer(s, 10); delete V.coups; delete V.lettres; for (const m of V.membres) { delete m.poche; delete m.lettreApres; delete m.derniereCible; }
  toutDire(V); etanche(V); assert.deepEqual(vue(V, V.membres[0]).moi.poche, []);
});

test('seul le propriétaire reconnaît un objet qu\'on lui montre', () => {
  const h = synthese(10); h.personnages[0].identite[0].trouvaille.proprietaire.id = 'pa'; assert.ok(verifier(h).erreurs.length);
  const P = lancer(synthese(10), 10); toutDire(P); for (const m of P.membres) fait(P, m, { type: 'indice', mot: 'CARTE' });
  const a = P.membres.find(m => m.perso === 'pa'), b = P.membres.find(m => m.perso === 'pb'), i = vue(P, a).moi.poche.findIndex(x => x.objet === 'trouve-pa-0'), autre = P.membres.find(m => m !== a && m !== b);
  const r = fait(P, a, { type: 'montrer', i, qui: b.id }); assert.equal(fait(P, a, { type: 'montrer', i, qui: autre.id }), r);
  assert.equal(vue(P, b).moi.montres[0].texte, 'mien-pa'); assert.equal(vue(P, autre).moi.montres[0].texte, null); etanche(P);
});

test('en scènes, l\'entracte fige les attentes et bloque lettres et coups', () => {
  const P = jeu.creer({ code: 'ABCDE', scenario: 'x', histoire: synthese(10), t: T }), min = n => T + n * 60_000;
  for (let i = 0; i < 10; i++) jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: i === 0 }, T);
  const [o] = P.membres; jeu.agir(P, 'm0', { type: 'lancer', scenes: true }, T);
  const c = P.membres.find(m => m.perso === P.corbeau), k = P.membres.find(m => m.perso === 'pa'), x = P.membres.find(m => m !== c && m !== k);
  for (const m of new Set([c, k])) { for (const i of Object.values(m.identite)) i.crans = 3; fait(P, m, { type: 'nommer', nom: leNom(P, m) }); }
  fait(P, k, { type: 'indice', mot: 'CARTE' }); fait(P, k, { type: 'lu', id: vue(P, k).moi.souvenirs.find(x => x.coupable).id });
  for (let i = 0; i < 3; i++) fait(P, x, { type: 'entendre', mot: 'girafe' + i, qui: c.id });
  assert.equal(vue(P, x, min(2)).moi.saisie, 180_000);
  refuse(() => fait(P, P.membres[1], { type: 'scene', on: false }, min(2))); fait(P, o, { type: 'scene', on: false }, min(2));
  assert.deepEqual(vue(P, x, min(30)).scene, { n: 1, active: false, depuis: min(2) }); assert.equal(vue(P, x, min(30)).moi.saisie, 180_000);
  refuse(() => fait(P, x, { type: 'entendre', mot: 'girafe', qui: c.id }, min(30)), /3 min/);
  refuse(() => fait(P, c, { type: 'corbeau', nom: 'Defunt Nom', texte: 'x' }, min(30)), /entracte/); refuse(() => fait(P, k, { type: 'saboter', coup: 'image', qui: x.id, n: 0 }, min(30)), /entracte/);
  refuse(() => fait(P, x, { type: 'corbeau', nom: 'Defunt Nom', texte: 'x' }, min(30)), /inconnue/);
  // Un mot entendu compte aussi pendant l'entracte, et une attente née là commence avec la scène suivante.
  const y = P.membres.find(m => ![c, k, x].includes(m)); for (let i = 0; i < 3; i++) assert.equal(fait(P, y, { type: 'entendre', mot: 'girafe' + i, qui: x.id }, min(30)), 'Rien ne vient.');
  fait(P, o, { type: 'scene', on: true }, min(32)); fait(P, o, { type: 'scene', on: true }, min(33)); assert.equal(vue(P, x, min(32)).scene.n, 2);
  assert.equal(vue(P, x, min(33)).moi.saisie, 120_000); assert.equal(vue(P, y, min(33)).moi.saisie, 240_000);
  assert.equal(fait(P, x, { type: 'entendre', mot: 'girafe', qui: c.id }, min(35)), 'Rien ne vient.'); fait(P, c, { type: 'corbeau', nom: 'Defunt Nom', texte: 'x' }, min(35)); etanche(P);
  const Q = lancer(synthese(10), 10); assert.equal(vue(Q, Q.membres[0]).scene, null); refuse(() => fait(Q, Q.membres[0], { type: 'scene', on: false }), /continu/);
});

test('la fiche se remplit avec les souvenirs, et une fausse ligne ressemble à une ligne incertaine', () => {
  for (const f of [s => { delete s.personnages[0].identite[0].fiche; }, s => { delete s.personnages[2].identite[1].trompeurs[0].trait; }, s => { delete s.sabotage.images[0].trait; }, s => { s.personnages[0].genre = 'x'; }]) { const s = synthese(10); f(s); assert.ok(verifier(s).erreurs.length, String(f)); }
  const accord = synthese(10); accord.personnages[0].bio = 'Tu es arrivé hier.'; assert.deepEqual(verifier(accord).avis, []); accord.personnages.forEach(p => delete p.genre); assert.equal(verifier(accord).avis.length, 1);
  const peu = structuredClone(refuge); peu.mort.genre = 'f'; assert.match(verifier(peu).avis.join(), /À 4 joueurs, la liste compte 2 nom\(s\) d/); delete peu.mort.genre; assert.match(verifier(peu).avis.join(), /jamais montré/);
  const P = lancer(synthese(10), 10), [m, x] = P.membres, [a] = perso(P, m).identite, traits = () => vue(P, m).moi.traits;
  assert.deepEqual(traits(), [{ texte: null, sur: false }, { texte: null, sur: false }]); assert.equal(vue(P, m).moi.genre, perso(P, m).genre);
  const dit = mot => { x.mots.push(mot); fait(P, m, { type: 'entendre', mot, qui: x.id }); };
  dit(a.trompeurs[0].mot); assert.deepEqual(traits()[0], { texte: a.trompeurs[0].trait, sur: false });
  dit(a.voisins[0]); assert.deepEqual(traits()[0], { texte: a.fiche[0], sur: false }); dit(a.coeur[0]); assert.deepEqual(traits()[0], { texte: a.fiche[2], sur: true });
  poserLeurre(P, m); x.mots.push('neutre'); fait(P, m, { type: 'entendre', mot: 'neutre', qui: x.id }); assert.deepEqual(traits()[1], { texte: 'trait-souffle-0', sur: false }); etanche(P);
});
const poserLeurre = (P, m) => { vue(P, m); m.poche.leurre = 0; };

test('s\'allier à quelqu\'un de son passé réveille une impression, des deux côtés', () => {
  const P = lancer(synthese(10), 10), relies = (a, b) => P.histoire.liens.find(l => l.entre.includes(a.perso) && l.entre.includes(b.perso));
  const [a] = P.membres, b = P.membres.find(m => m !== a && relies(a, m)), [c, d] = P.membres.filter(m => m !== a && m !== b).flatMap((m, _, r) => r.filter(x => x !== m && !relies(m, x)).map(x => [m, x]))[0];
  for (const [p, q] of [[a, b], [c, d]]) { fait(P, p, { type: 'proposer', qui: q.id }); assert.deepEqual(vue(P, q).moi.impressions, {}); assert.equal(fait(P, q, { type: 'accepter', qui: p.id }), undefined); }
  const l = relies(a, b); assert.deepEqual(vue(P, a).moi.impressions, { [b.id]: l[a.perso].impression }); assert.deepEqual(vue(P, b).moi.impressions, { [a.id]: l[b.perso].impression });
  assert.deepEqual(vue(P, c).moi.impressions, {}); assert.deepEqual(vue(P, d).moi.impressions, {}); etanche(P);
});

const libre = n => { const s = synthese(n); s.nomLibre = true; s.bioHorsListe = 'bio-hors'; s.mort.bio = 'bio-mort'; s.absents.forEach(a => { a.bio = `bio-${a.id}`; a.epicene = true; }); return s; };

test('avec un nom libre, rien ne dit si le nom est juste avant le dénouement', () => {
  for (const f of [s => { delete s.mort.bio; }, s => { delete s.bioHorsListe; }, s => { s.personnages[0].secret = 'On te dit Persoaaa.'; }, s => { s.liens[0].pa.phrase = 'Persoaaa, viens.'; }, s => { s.personnages[9].identite[0].trouvaille.proprietaire.texte = 'À Persoaaa'; }]) { const s = libre(10); f(s); assert.ok(verifier(s).erreurs.length, String(f)); }
  assert.deepEqual(verifier(libre(10)), { erreurs: [], avis: [] }); const g = libre(10); g.personnages[0].bio = 'Tu es arrivé hier.'; assert.equal(verifier(g).avis.length, 1);
  const P = lancer(libre(10), 10); toutDire(P); const m = P.membres.find(m => m.perso === 'pb'), nommer = (Q, nom, t = T) => fait(Q, Q.membres.find(x => x.id === m.id), { type: 'nommer', nom }, t);
  const juste = leNom(P, m), faux = 'Persoccc Nom', tirages = [juste, faux, null, 'Defunt Nom'].map(nom => { const Q = structuredClone(P); assert.equal(nommer(Q, nom), "C'est noté."); return Q; });
  const sansNom = Q => { const v = vue(Q, Q.membres.find(x => x.id === m.id)); v.moi.fiche = { ...v.moi.fiche, nom: 0, bio: 0, surListe: 0 }; if (v.moi.corbeau) v.moi.corbeau.noms = 0; return v; };
  tirages.forEach(Q => assert.deepEqual(sansNom(Q), sansNom(tirages[0])));
  // Personne d'autre, organisateur compris, ne voit de différence.
  tirages.forEach(Q => P.membres.filter(x => x.id !== m.id).forEach((x, i) => assert.deepEqual(jeu.vue(Q, x.id, { t: T }), jeu.vue(tirages[0], x.id, { t: T }))));
  assert.deepEqual(tirages.map(Q => vue(Q, Q.membres.find(x => x.id === m.id)).moi.fiche.bio), ['bio-pb', 'bio-pc', 'bio-hors', 'bio-mort']);
  // Trois changements, puis plus rien ; l'accusation fige le choix.
  const Q = tirages[1], q = Q.membres.find(x => x.id === m.id), min = n => T + n * 600_000;
  refuse(() => nommer(Q, juste), /10 min/); refuse(() => nommer(Q, faux, min(1)), /déjà/);
  for (const [k, nom] of [juste, null, faux].entries()) assert.equal(nommer(Q, nom, min(k + 1)), "C'est noté."); refuse(() => nommer(Q, juste, min(9)), /plus changer/);
  assert.equal(vue(Q, q).moi.fiche.changements, 0); assert.equal(vue(Q, q).moi.fiche.secret, 'secret-pb');
  const R = tirages[0], x = R.membres.find(x => x.id === m.id); for (const y of R.membres) fait(R, y, { type: 'accuser', qui: (y === x ? R.membres.find(z => z !== x) : x).id });
  refuse(() => nommer(R, faux, min(5)), /scellée/); assert.ok(!JSON.stringify(vue(R, x)).includes('"juste"'));
  fait(Q, q, { type: 'accuser', qui: Q.membres.find(z => z !== q).id }); fait(Q, Q.membres[0], { type: 'accuser', qui: Q.membres[1].id }); fait(Q, Q.membres[0], { type: 'denouement' });
  assert.deepEqual(vue(Q, q).fin.identites.find(i => i.id === q.id), { id: q.id, nom: juste, juste: false, porte: faux });
});

test('avec un nom libre, une lettre va à ceux qui portent le nom, ou attend quelqu\'un', () => {
  const P = lancer(libre(10), 10); toutDire(P); const c = P.membres.find(m => m.perso === P.corbeau), [a, b, d] = P.membres.filter(m => m !== c), min = n => T + n * 600_000;
  const nommer = (m, nom, t = T) => fait(P, m, { type: 'nommer', nom }, t), ecrire = (nom, texte, t) => fait(P, c, { type: 'corbeau', nom, texte }, t), lettres = m => vue(P, m).moi.lettres.map(l => l.texte);
  nommer(c, 'Defunt Nom'); refuse(() => ecrire('Defunt Nom', 'x', T)); assert.ok(vue(P, c).moi.corbeau.noms.every(n => n.nom !== 'Defunt Nom'));
  assert.equal(ecrire('Absent Un', 'une', min(1)), 'Message parti.'); assert.deepEqual([a, b, d].flatMap(lettres), []);
  nommer(a, 'Absent Un'); assert.deepEqual(lettres(a), ['une']); nommer(b, 'Absent Un'); assert.deepEqual(lettres(b), []);
  nommer(d, 'Persoaaa Nom'); assert.equal(ecrire('Persobbb Nom', 'deux', min(2)), 'Message parti.'); assert.equal(ecrire('Absent Un', 'trois', min(3)), 'Message parti.');
  assert.deepEqual(lettres(a), ['une', 'trois']); assert.deepEqual(lettres(b), ['trois']); assert.deepEqual(lettres(d), []);
  fait(P, a, { type: 'lettreLue', i: 1 }); assert.equal(vue(P, a).moi.lettres[1].lu, true); assert.equal(vue(P, b).moi.lettres[0].lu, false);
  // Une lettre reçue reste, même après un changement de nom.
  nommer(a, 'Persobbb Nom', min(4)); assert.deepEqual(lettres(a), ['une', 'trois', 'deux']);
});

test('une partie entière en nom libre, sans fuite, au refuge', () => {
  for (const h of verites(refuge)) { const P = lancer(h, 6); toutDire(P); for (const m of P.membres) fait(P, m, { type: 'nommer', nom: leNom(P, m) }); etanche(P);
    for (const i of h.indices) for (const m of P.membres) fait(P, m, { type: 'indice', mot: i.mot }); etanche(P); const c = P.membres.find(m => h.coupables.includes(m.perso)); assert.ok(vue(P, c).moi.souvenirs.some(s => s.coupable)); }
});

test('se dévoiler : trois tours, lancés par l\'organisateur, sans rien dire du vrai', () => {
  const P = lancer(libre(10), 10), [a, b, c] = P.membres.slice(1).filter(m => leNom(P, m)), o = P.membres[0], H = P.histoire, on = x => fait(P, o, { type: 'tour', on: x }), dire = (m, nom) => fait(P, m, { type: 'devoiler', nom }), noms = vue(P, o).liste;
  const verser = part => { for (const i of H.indices.slice(0, Math.ceil(H.indices.length * part))) if (!P.partages.some(x => x.mot === i.mot)) { if (!vue(P, o).moi.indices.some(x => x.mot === i.mot)) fait(P, o, { type: 'indice', mot: i.mot }); fait(P, o, { type: 'partager', mot: i.mot }); } };
  refuse(() => on(true), /Trop tôt/); refuse(() => dire(a, noms[0]), /pas le moment/); refuse(() => fait(P, a, { type: 'tour', on: true }), /organisateur/);
  assert.deepEqual(vue(P, o).orga.tour, { n: 1, possible: false }); verser(0.5); assert.deepEqual(vue(P, o).orga.tour, { n: 1, possible: true }); on(true); on(true); assert.equal(P.tours.n, 1);
  refuse(() => dire(a, 'Personne'), /Choisis/); const juste = leNom(P, a), faux = noms.find(n => n !== juste);
  // Vrai ou faux, tout le monde lit la même chose, au nom près.
  const vues = [juste, faux].map(nom => { const Q = structuredClone(P); assert.equal(fait(Q, Q.membres.find(x => x.id === a.id), { type: 'devoiler', nom }), "C'est annoncé."); return Q.membres.map(m => JSON.stringify(vue(Q, m).tours).replaceAll(nom, '?')); }); assert.deepEqual(vues[0], vues[1]);
  const fiches = P.membres.map(m => vue(P, m).moi); dire(a, faux); refuse(() => dire(a, juste), /déjà/); dire(b, faux); refuse(() => dire(c, null), /Deux personnes/); assert.deepEqual(P.membres.map(m => vue(P, m).moi), fiches);
  assert.equal(vue(P, c).tours.complet, true); on(false); refuse(() => dire(c, null), /pas le moment/); refuse(() => on(true), /Trop tôt/);
  verser(0.75); on(true); for (const m of P.membres) dire(m, null); on(false); refuse(() => on(true), /Trop tôt/);
  // Une accusation scellée suffit pour le dernier tour, et n'empêche pas d'y parler. Le dénouement le ferme.
  fait(P, a, { type: 'accuser', qui: b.id }); on(true); assert.equal(vue(P, a).tours.dernier, true); dire(a, juste); on(false); refuse(() => on(true), /trois tours/); assert.equal(vue(P, o).orga.tour, null);
  assert.deepEqual(vue(P, c).tours.annonces.filter(x => x.id === a.id).map(x => x.nom), [faux, null, juste]);
  // Une partie commencée avant cette règle continue.
  const V = lancer(libre(10), 10); delete V.tours; assert.equal(vue(V, V.membres[1]).tours.n, 0);
  const D = lancer(libre(10), 10); fait(D, D.membres[0], { type: 'accuser', qui: 'm1' }); D.tours = { n: 2, active: true, annonces: [] }; fait(D, D.membres[0], { type: 'denouement' }); assert.equal(vue(D, D.membres[1]).tours.active, false); refuse(() => fait(D, D.membres[1], { type: 'devoiler', nom: null }), /pas le moment/);
});

test('urgence : chaque blocage se lève, et rien ne fuit avant la fin', () => {
  const P = lancer(libre(10), 10), [o, a, b] = P.membres, orga = (type, x = {}) => fait(P, o, { type, ...x });
  for (const type of ['lever', 'reveilTotal']) refuse(() => fait(P, a, { type }), /organisateur/); refuse(() => fait(P, a, { type: 'denouement', force: true }), /organisateur/);
  for (let i = 0; i < 3; i++) fait(P, a, { type: 'entendre', mot: 'girafe' + i, qui: b.id }); refuse(() => fait(P, a, { type: 'entendre', mot: 'zebre', qui: b.id }), /Réessaie/);
  orga('lever'); fait(P, a, { type: 'entendre', mot: 'zebre', qui: b.id }); assert.equal(vue(P, a).moi.saisie, 0); etanche(P);
  orga('reveilTotal'); orga('reveilTotal'); etanche(P); for (const m of P.membres) { assert.equal(vue(P, m).moi.peutNommer, true); assert.equal(m.file.length, 0); fait(P, m, { type: 'nommer', nom: null }); }
  orga('lever'); fait(P, a, { type: 'nommer', nom: 'Defunt Nom' });
  orga('tour', { on: true, force: true }); assert.equal(vue(P, a).tours.active, true); orga('tour', { on: false }); etanche(P);
  assert.equal(orga('reveler', { tout: true }), 'Tous les indices sont révélés'); assert.equal(vue(P, a).moi.indices.length, P.histoire.indices.length); etanche(P);
  for (let i = 0; i < 2; i++) { orga('tour', { on: true, force: true }); orga('tour', { on: false }); } refuse(() => orga('tour', { on: true, force: true }), /trois tours/);
  refuse(() => orga('denouement'), /accusé/); orga('denouement', { force: true });
  for (const m of P.membres) { const f = vue(P, m).fin; assert.equal(f.total, 0); assert.equal(f.enAttente, 0); assert.deepEqual(f.voix, {}); }
  refuse(() => fait(P, a, { type: 'accuser', qui: b.id }), /ouvert/); refuse(() => fait(P, a, { type: 'nommer', nom: 'Absent Un' }), /ouvert/);
});
test('urgence : la solution peut suivre un dénouement déjà ouvert', () => {
  const P = lancer(libre(10), 10), [o, a, b] = P.membres; fait(P, a, { type: 'accuser', qui: b.id }); fait(P, o, { type: 'denouement' });
  assert.equal(vue(P, b).fin, undefined); fait(P, o, { type: 'denouement', force: true }); assert.ok(vue(P, b).fin);
});

const place = P => fait(P, P.membres[0], { type: 'place' });
test('un retardataire non prévu attend que l\'organisateur ouvre une place', () => {
  const h = synthese(10), P = lancer(h, 8, 1), venir = i => jeu.rejoindre(P, { id: `m${i}`, nom: `Joueur ${i}`, orga: false }, T), avant = liste(P);
  assert.equal(vue(P, P.membres[0]).orga.places, 1); refuse(() => place(P), /déjà libre/);
  venir(8); assert.deepEqual(liste(P), avant); refuse(() => venir(9), /places prévues/); assert.equal(P.membres.length, 9); assert.deepEqual(liste(P), avant);
  refuse(() => fait(P, P.membres[1], { type: 'place' }), /organisateur/); place(P); const apres = liste(P); assert.equal(apres.length, avant.length + 1);
  venir(9); assert.deepEqual(liste(P), apres); refuse(() => place(P), /complète/); assert.equal(vue(P, P.membres[0]).orga.placeAOuvrir, false); etanche(P);
});
test('après une pause générale, les mots d\'un absent repartent vers ceux qui reviennent', () => {
  for (const [h, n] of [[H[0], 5], [H[1], 6], [synthese(10), 10]]) for (let k = 0; k < 60; k++) {
    const P = lancer(h, n), absent = P.membres[k % n]; for (const m of P.membres) fait(P, m, { type: 'pause', on: true });
    for (const m of P.membres) if (m !== absent) fait(P, m, { type: 'pause', on: false });
    const muets = [absent.mots, absent.file]; absent.mots = []; absent.file = []; toutDire(P); [absent.mots, absent.file] = muets;
    for (const m of P.membres) if (m !== absent) assert.ok(Object.values(m.identite).every(i => i.crans === 3), `${n} joueurs, essai ${k}, ${m.perso}`);
  }
});
test('le rang d\'un souvenir ne bouge pas quand un autre revient', () => {
  const h = synthese(10); h.personnages[1].souvenirs = [{ id: 'x-1', titre: 'Un', texte: 'texte un', besoin: ['CARTE'] }, { id: 'x-2', titre: 'Deux', texte: 'texte deux', besoin: [] }];
  const P = lancer(h, 10); toutDire(P); const m = P.membres.find(x => x.perso === 'pb'); fait(P, m, { type: 'nommer', nom: leNom(P, m) });
  const lire = () => vue(P, m).moi.souvenirs.map(x => [x.id, x.titre, x.lu]);
  assert.deepEqual(lire(), [[0, 'Deux', false]]); fait(P, m, { type: 'lu', id: 0 });
  // Une partie enregistrée avant cette règle n'a pas encore retenu l'ordre.
  delete m.revenus; fait(P, m, { type: 'indice', mot: 'CARTE' }); assert.deepEqual(lire().map(x => x[0]).sort(), [0, 1]); fait(P, m, { type: 'lu', id: 'x-1' }); fait(P, m, { type: 'lu', id: 7 }); fait(P, m, { type: 'lu', id: '__proto__' });
  assert.deepEqual(lire().filter(x => x[2]).map(x => x[1]), ['Deux']); etanche(P);
});
test('un mot déjà essayé pour rien ne réveille jamais un faux souvenir', () => {
  const P = lancer(synthese(10), 10), [a, b, c] = P.membres, cles = x => perso(P, x).identite.flatMap(s => [...s.coeur, ...s.voisins, ...(s.trompeurs ?? []).map(t => t.mot)]);
  b.mots.push('girafe', 'zebre'); assert.ok(!cles(a).includes('girafe'));
  const dire = (mot, x) => { a.saisieApres = 0; return fait(P, a, { type: 'entendre', mot, qui: x.id }); };
  // Même entendu d'abord chez la mauvaise personne : un vrai mot trompeur aurait répondu « C'est proche. »
  dire('girafe', c); a.poche ??= { objets: [], file: [], faits: [], montres: [], leurre: null }; a.poche.leurre = 0;
  assert.notEqual(dire('girafe', b), 'Une image change.'); assert.equal(a.poche.leurre, 0); assert.equal(dire('zebre', b), 'Une image change.'); assert.equal(a.poche.leurre, null);
});
test('la même saisie renvoyée ne compte qu\'une fois', () => {
  const P = lancer(synthese(10), 10), [a, b] = P.membres; for (let i = 0; i < 5; i++) fait(P, a, { type: 'entendre', mot: 'girafe', qui: b.id }); assert.equal(vue(P, a).moi.saisie, 0);
});
test('le nom d\'un personnage hors liste ne s\'affiche chez personne', () => {
  const h = structuredClone(refuge), P = lancer(verites({ ...h, nomLibre: false })[0], 6), intrus = P.membres.find(m => perso(P, m).horsListe), nom = perso(P, intrus).nom; toutDire(P); let vus = 0;
  for (const m of P.membres) { fait(P, m, { type: 'nommer', nom: leNom(P, m) }); const l = vue(P, m).moi.fiche.liens; if (m !== intrus) { assert.ok(!JSON.stringify(vue(P, m)).includes(nom.split(' ')[0]), m.perso); vus += l.filter(x => x.avec === "Quelqu'un").length; } }
  assert.equal(vus, 3);
  h.liens[0][h.liens[0].entre[0]].phrase = `${nom} te doit une réponse.`; if (!h.liens[0].entre.includes(perso(P, intrus).id)) assert.ok(verifier(h).avis.some(x => x.includes(nom)));
});
test('œ et oe sont le même mot', () => { assert.equal(cleMot('Sœur'), cleMot('soeur')); assert.equal(cleMot('le nœud'), cleMot('noeuds')); assert.equal(cleMot('Ægée'), 'AEGEE'); });
test('une histoire mal formée est refusée sans rien arrêter', () => {
  for (const f of [s => { s.personnages[0].autresLiens = { avec: 'mort', phrase: 'x' }; }, s => { s.personnages[0].identite[0].coeur = ['!!!']; }, s => { s.personnages[0].souvenirs = [null]; }, s => { s.absents[0] = { nom: 'X' }; }, s => { s.liens[0].entre = null; }, s => { s.personnages[0].nom = null; }, s => { s.themes = { a: null }; }, s => { s.indices[0].mot = null; }]) { const s = synthese(10); f(s); assert.ok(verifier(s).erreurs.length, String(f)); }
  for (const s of [null, [], 3, { personnages: [null] }, { mode: 'amnesie', personnages: null }, { versions: [null, null] }]) assert.ok(verifier(s).erreurs.length);
});
