import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { demarrer } from '../serveur/index.js';
import { sceller, nouvelleCle } from '../serveur/sceau.js';

const donnees = fs.mkdtempSync(path.join(os.tmpdir(), 'jeu-'));
const options = { port: 0, donnees, cleOrga: 'cle-de-test', dire: () => {} };

class Telephone {
  constructor(port) { this.base = `http://127.0.0.1:${port}`; this.cookie = ''; }
  async appel(url, corps) {
    const r = await fetch(this.base + url, { method: corps ? 'POST' : 'GET', headers: { cookie: this.cookie, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps && JSON.stringify(corps) });
    const c = r.headers.get('set-cookie'); if (c) this.cookie = c.split(';')[0];
    return { code: r.status, texte: await r.text().then(t => { try { return JSON.parse(t); } catch { return t; } }) };
  }
}

test('une partie passe par le réseau et survit à un redémarrage', async t => {
  let s = await demarrer(options); t.after(() => s.arreter());
  const orga = new Telephone(s.port);
  assert.equal((await orga.appel('/api/parties', { scenario: 'belvedere', nom: 'Hugo' })).code, 403);
  const { code } = (await orga.appel('/api/parties', { scenario: 'belvedere', nom: 'Hugo', cle: 'cle-de-test' })).texte;
  const amis = await Promise.all(['Ana', 'Bob', 'Cléo', 'Dan'].map(async nom => { const p = new Telephone(s.port); assert.equal((await p.appel(`/api/parties/${code}/rejoindre`, { nom })).code, 201); return p; }));
  assert.equal((await new Telephone(s.port).appel(`/api/parties/${code}/rejoindre`, { nom: 'ana' })).code, 409);
  assert.equal((await new Telephone(s.port).appel(`/api/parties/${code}/etat`)).code, 401);
  assert.equal((await amis[0].appel(`/api/parties/${code}/action`, { type: 'lancer' })).code, 409);
  assert.equal((await orga.appel(`/api/parties/${code}/action`, { type: 'lancer' })).code, 200);
  assert.equal((await amis[0].appel(`/p/${code}/cartes`)).code, 403);

  // Le téléphone reçoit les changements des autres sans rien demander.
  const flux = await fetch(`${amis[0].base}/api/parties/${code}/flux`, { headers: { cookie: amis[0].cookie } }), lecteur = flux.body.getReader();
  let recu = ''; const attendre = async re => { while (!re.test(recu)) recu += Buffer.from((await lecteur.read()).value).toString(); };
  await attendre(/"etape":"jeu"/);
  await amis[1].appel(`/api/parties/${code}/action`, { type: 'indice', mot: 'verglas' });
  await amis[1].appel(`/api/parties/${code}/action`, { type: 'partager', mot: 'VERGLAS' });
  await attendre(/La montre arrêtée/);
  await amis[0].appel(`/api/parties/${code}/action`, { type: 'carnet', carnet: { why: 'le regard' } });

  // Un joueur réel ne peut jamais être ouvert par l'organisateur.
  const { texte } = await orga.appel(`/api/parties/${code}/etat`), autre = texte.etat.orga.membres.find(m => m.nom === 'Ana');
  assert.equal((await orga.appel(`/api/parties/${code}/etat?comme=${autre.id}`)).code, 403);

  // Changement de téléphone : le nouveau marche, l'ancien ne marche plus.
  const { acces } = (await orga.appel(`/api/parties/${code}/action`, { type: 'acces', id: autre.id })).texte;
  const neuf = new Telephone(s.port);
  assert.equal((await neuf.appel(`/api/parties/${code}/acces`, { cle: acces.cle })).code, 200);
  assert.equal((await amis[0].appel(`/api/parties/${code}/etat`)).code, 401);

  await s.arreter(); s = await demarrer(options); neuf.base = `http://127.0.0.1:${s.port}`;
  const apres = (await neuf.appel(`/api/parties/${code}/etat`)).texte;
  assert.equal(apres.carnet.why, 'le regard');
  assert.ok(apres.etat.moi.indices.some(i => i.mot === 'VERGLAS'));
});

test('rien du scénario ni des parties n\'est servi en fichier', async t => {
  const s = await demarrer(options); t.after(() => s.arreter());
  const p = new Telephone(s.port);
  for (const u of ['/scenarios/belvedere/scenario.json', '/images/belvedere/scenario', '/images/belvedere/..%2Fscenario.json', '/images/belvedere/constructor', '/../package.json', '/serveur/index.js']) assert.equal((await p.appel(u)).code, 404, u);
  assert.equal((await p.appel('/images/belvedere/ada')).code, 200);
  const l = JSON.stringify((await p.appel('/api/scenarios')).texte); assert.ok(!l.includes('Basile'));
});

test('la vérité est tirée au sort, et rien ne la montre à l\'organisateur', async t => {
  const s = await demarrer({ ...options, cleOrga: '' }); t.after(() => s.arreter());
  const coupables = new Set(), reponses = new Set(), cartes = new Set();
  for (let i = 0; i < 20; i++) {
    const p = new Telephone(s.port), { code } = (await p.appel('/api/parties', { scenario: 'belvedere', nom: 'Hugo' })).texte;
    const etat = (await p.appel(`/api/parties/${code}/etat`)).texte, id = etat.etat.toi.id;
    reponses.add(JSON.stringify([etat, (await p.appel(`/api/parties/${code}`)).texte]).replaceAll(code, '').replaceAll(id, ''));
    cartes.add((await p.appel(`/p/${code}/cartes`)).texte);
    coupables.add(JSON.parse(fs.readFileSync(path.join(donnees, 'parties', `${code}.json`))).histoire.coupables.join());
  }
  assert.equal(coupables.size, 2); // une chance sur 500 000 de tirer vingt fois la même
  assert.equal(reponses.size, 1); assert.equal(cartes.size, 1);
});

test('une histoire scellée livrée avec le jeu apparaît seule, la plus récente gagne, et une clé changée se voit', async t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jeu-')), livrees = path.join(d, 'livrees'), donnees = path.join(d, 'donnees'), cle = nouvelleCle(), dits = [];
  fs.mkdirSync(livrees); fs.mkdirSync(donnees); fs.writeFileSync(path.join(donnees, 'sceau.json'), JSON.stringify(cle));
  const refuge = JSON.parse(fs.readFileSync(new URL('../scenarios/refuge/scenario.json', import.meta.url)));
  const version = (question, date, pour = cle) => { const s = JSON.parse(sceller(JSON.stringify({ ...refuge, titre: 'Secret', question }), [pour.publique])); if (date) s.date = date; else delete s.date; return JSON.stringify(s); };
  const lancer = async f => { const s = await demarrer({ port: 0, livrees, donnees, cleOrga: 'k', dire: x => dits.push(x) }); try { return await f(new Telephone(s.port)); } finally { await s.arreter(); } };
  const liste = () => lancer(async p => (await p.appel('/api/scenarios')).texte);
  const question = () => lancer(async p => { const r = await p.appel('/api/parties', { scenario: 's-secret', nom: 'Hugo', cle: 'k' }); return JSON.parse(fs.readFileSync(path.join(donnees, 'parties', `${r.texte.code}.json`))).histoire.question; });
  const poser = (ou, v) => { fs.mkdirSync(ou, { recursive: true }); fs.writeFileSync(path.join(ou, ou === livrees ? 'secret.scelle' : 's-secret.scelle'), v); };
  const installees = path.join(donnees, 'scenarios');
  poser(installees, version('à la main')); poser(livrees, version('livrée')); let l = await liste();
  assert.deepEqual(l.scenarios.map(x => x.id), ['s-secret']); assert.deepEqual(l.fermees, []); assert.equal(await question(), 'livrée');
  poser(livrees, version('nouvelle', 200)); assert.equal(await question(), 'nouvelle');
  poser(installees, version('main récente', 300)); assert.equal(await question(), 'main récente');
  await lancer(async p => { const r = await p.appel('/api/histoires', { contenu: version('vieille', 100), cle: 'k' }); assert.equal(r.code, 409); assert.equal((await p.appel('/api/histoires', { contenu: version('encore', 400), cle: 'k' })).code, 201); });
  assert.equal(await question(), 'encore');
  // Une autre clé, puis un fichier abîmé : la page le dit, sans rien montrer du contenu.
  fs.rmSync(installees, { recursive: true }); poser(livrees, version('x', 500, nouvelleCle())); l = await liste();
  assert.deepEqual(l, { cle: true, fermees: [{ nom: 'secret', cle: true }], scenarios: [] }); assert.match(dits.join(), /autre clé/);
  const casse = JSON.parse(version('x', 500)); casse.contenu = casse.contenu.slice(0, -8) + 'AAAAAAAA'; poser(livrees, JSON.stringify(casse)); assert.deepEqual((await liste()).fermees, [{ nom: 'secret', cle: false }]);
});
