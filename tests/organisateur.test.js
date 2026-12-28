import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Organisateur, choisirPin, retirerPin, pinFacile } from '../serveur/organisateur.js';
import { demarrer } from '../serveur/index.js';

const dossier = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jeu-')), CLE = 'une-cle-longue-de-secours', PIN = '482915', T = 1_800_000_000_000, MIN = 60_000;

test('le PIN remplace la clé sans redémarrage, et la clé reste en secours', () => {
  const d = dossier(), o = new Organisateur(d, CLE); assert.equal(o.verifier(PIN, 'a', null, T).ok, false); assert.equal(o.verifier(CLE, 'a', null, T).ok, true);
  for (const p of ['000000', '123456', '987654', '121212', '123123', '12345', 'abcdef']) assert.throws(() => choisirPin(d, p)); assert.ok(!pinFacile(PIN));
  choisirPin(d, PIN); assert.ok(!fs.readFileSync(path.join(d, 'pin.json'), 'utf8').includes(PIN)); assert.equal(fs.statSync(path.join(d, 'pin.json')).mode & 0o777, 0o600);
  assert.equal(o.verifier(PIN, 'b', null, T).ok, true); assert.equal(o.verifier(CLE, 'b', null, T).ok, true);
  retirerPin(d); assert.equal(o.verifier(PIN, 'c', null, T).ok, false); assert.equal(o.verifier(CLE, 'c', null, T).ok, true);
  assert.equal(new Organisateur(dossier(), '').verifier('', 'a', null, T).ok, true);
});

test('cinq erreurs bloquent une adresse, même pour le bon PIN, puis elle peut réessayer', () => {
  const d = dossier(), o = new Organisateur(d, CLE); choisirPin(d, PIN);
  for (let i = 0; i < 9; i++) o.verifier('', 'a', null, T); // rien n'a été entré
  for (let i = 0; i < 5; i++) assert.deepEqual(o.verifier(`11111${i + 2}`, 'a', null, T), { ok: false });
  assert.deepEqual(o.verifier(PIN, 'a', null, T + 5 * MIN), { ok: false, bloque: 'adresse', attente: 10 }); assert.equal(o.verifier(PIN, 'b', null, T).ok, true);
  assert.equal(o.verifier(CLE, 'a', null, T).ok, true); assert.equal(o.verifier(PIN, 'a', null, T + 15 * MIN).ok, true);
});

test('un inconnu qui change d\'adresse n\'a que vingt essais par jour, et ne bloque pas l\'organisateur', () => {
  const d = dossier(); choisirPin(d, PIN); let o = new Organisateur(d, CLE); const { appareil } = o.verifier(PIN, 'maison', null, T); assert.ok(appareil);
  let essais = 0; for (let i = 0; i < 500; i++) if (!o.verifier(String(200_000 + i), `ip${i}`, `faux${i}`, T).bloque) essais++; assert.equal(essais, 20);
  // Le compteur survit à un redémarrage. Même le bon PIN est refusé à un téléphone inconnu.
  o = new Organisateur(d, CLE); assert.equal(o.verifier(PIN, 'x', null, T).bloque, 'jour'); assert.equal(o.verifier(PIN, 'x', appareil, T).ok, true); assert.ok(o.verifier(CLE, 'x', null, T).appareil);
  // Un téléphone reconnu garde sa propre limite, sans dépendre de ceux qui partagent son adresse.
  for (let i = 0; i < 5; i++) o.verifier('300000', 'maison', null, T + 24 * 60 * MIN); assert.equal(o.verifier(PIN, 'maison', null, T + 24 * 60 * MIN).bloque, 'adresse'); assert.equal(o.verifier(PIN, 'maison', appareil, T + 24 * 60 * MIN).ok, true);
  for (let i = 0; i < 5; i++) o.verifier('300000', 'z', appareil, T); assert.equal(o.verifier(PIN, 'autre', appareil, T).bloque, 'adresse');
  // Changer de PIN oublie les téléphones.
  choisirPin(d, '739204'); assert.ok(o.verifier('739204', 'y', appareil, T).appareil);
});

test('une clé courte est protégée comme un PIN', () => {
  const o = new Organisateur(dossier(), '4829'); for (let i = 0; i < 20; i++) o.verifier(`x${i}`, `ip${i}`, null, T); assert.equal(o.verifier('4829', 'neuf', null, T).bloque, 'jour');
});

test('par le réseau : créer, reprendre sa place, et les codes des joueurs malgré un blocage', async t => {
  const d = dossier(); choisirPin(d, PIN); const s = await demarrer({ port: 0, donnees: d, cleOrga: CLE, dire: () => {} }); t.after(() => s.arreter());
  const appel = async (url, corps, { cookie = '', ip = '9.9.9.9' } = {}) => { const r = await fetch(`http://127.0.0.1:${s.port}${url}`, { method: corps ? 'POST' : 'GET', headers: { cookie, 'x-real-ip': ip, ...(corps ? { 'content-type': 'application/json' } : {}) }, body: corps && JSON.stringify(corps) }); return { code: r.status, v: await r.json(), cookies: r.headers.getSetCookie().map(c => c.split(';')[0]) }; };
  assert.equal((await appel('/api/scenarios')).v.pin, true); assert.equal((await appel('/api/parties', { scenario: 'refuge', nom: 'Hugo', cle: '111112' })).v.erreur, "Ce n'est pas le bon PIN.");
  const c = await appel('/api/parties', { scenario: 'refuge', nom: 'Hugo', cle: PIN }), code = c.v.code; assert.equal(c.code, 201); assert.equal(c.cookies.length, 2); const orga = c.cookies.join('; ');
  const joueurs = []; for (const nom of ['Ana', 'Bob', 'Cléo']) joueurs.push(await appel(`/api/parties/${code}/rejoindre`, { nom }));
  const e = (await appel(`/api/parties/${code}/action`, { type: 'lancer' }, { cookie: orga })).v.etat, ana = e.orga.membres.find(x => x.nom === 'Ana').id;
  const { acces } = (await appel(`/api/parties/${code}/action`, { type: 'acces', id: ana }, { cookie: orga })).v;
  // Une même connexion IPv6 compte pour une seule adresse.
  for (let i = 0; i < 5; i++) assert.equal((await appel(`/api/parties/${code}/acces`, { cle: `22222${i}` }, { ip: `2001:db8::${i + 1}` })).code, 403);
  assert.equal((await appel(`/api/parties/${code}/acces`, { cle: PIN }, { ip: '2001:db8:0:0:ffff::1' })).code, 429); assert.equal((await appel(`/api/parties/${code}/acces`, { cle: acces.cle }, { ip: '2001:db8::1' })).code, 200);
  const r = await appel(`/api/parties/${code}/acces`, { cle: PIN }, { ip: '8.8.8.8' }); assert.equal(r.code, 200); assert.equal((await appel(`/api/parties/${code}/etat`, null, { cookie: r.cookies.join('; ') })).v.etat.toi.orga, true);
});
