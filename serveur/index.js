// Serveur HTTP sans dépendance : pages, actions en POST, et mises à jour poussées aux téléphones (Server-Sent Events).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chargerScenarios, lireScelle, verites } from './scenario.js';
import { Stockage, CODE } from './stockage.js';
import * as jeu from './partie.js';
import { cleDuServeur } from './sceau.js';
import { Organisateur } from './organisateur.js';

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const empreinte = v => createHash('sha256').update(v).digest('hex');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
class Http extends Error { constructor(code, m) { super(m); this.code = code; } }

export function demarrer({ port = 3000, hote = '127.0.0.1', livrees = path.join(RACINE, 'scenarios'), donnees = path.join(RACINE, 'donnees'), cleOrga = '', dire = console.log } = {}) {
  const stock = new Stockage(donnees), sceau = cleDuServeur(path.join(donnees, 'sceau.json')), installees = path.join(donnees, 'scenarios');
  const fermees = [], scenarios = chargerScenarios([livrees, installees], dire, sceau.privee, fermees);
  const pages = new Map();
  for (const f of fs.readdirSync(path.join(RACINE, 'public'), { recursive: true })) {
    const p = path.join(RACINE, 'public', f), type = TYPES[path.extname(f).slice(1)];
    if (type && fs.statSync(p).isFile()) { const corps = fs.readFileSync(p); pages.set('/' + f.split(path.sep).join('/'), { corps, type, etag: `"${empreinte(corps).slice(0, 20)}"` }); }
  }

  /* ---------- Limites d'essais ---------- */
  const essais = new Map();
  const limiter = (cle, max, duree) => {
    const t = Date.now(); let e = essais.get(cle);
    if (!e || e.fin < t) essais.set(cle, e = { n: 0, fin: t + duree });
    if (++e.n > max) throw new Http(429, 'Trop d\'essais. Attends une minute.');
  };

  /* ---------- Téléphones connectés ---------- */
  const flux = new Map(); // code -> Set de { res, id, dernier }
  const enLigne = code => new Set([...flux.get(code) ?? []].map(c => c.id));
  const voir = (P, id, ligne = enLigne(P.code)) => jeu.vue(P, id, { enLigne: ligne,
    portrait: perso => scenarios.get(P.scenario)?.portraits[perso] ? `/images/${P.scenario}/${perso}` : null });
  const exclure = (code, c) => { flux.get(code)?.delete(c); c.res.end('event: exclu\ndata: {}\n\n'); };
  const diffuser = P => {
    const ligne = enLigne(P.code);
    // Un téléphone dont la vue échoue ne doit priver personne d'autre de la partie.
    for (const c of [...flux.get(P.code) ?? []]) try {
      const v = voir(P, c.id, ligne);
      if (!v) { exclure(P.code, c); continue; }
      const s = JSON.stringify(v);
      if (s !== c.dernier) { c.dernier = s; c.res.write(`data: ${s}\n\n`); }
    } catch (e) { console.error(e); }
  };
  // Les téléphones se mettent en veille sans arrêt : on attend un peu avant de signaler une connexion ou un départ.
  const presence = new Map();
  const signalerPresence = code => {
    if (presence.has(code)) return;
    presence.set(code, setTimeout(() => { presence.delete(code); try { const P = stock.lire(code); if (P) diffuser(P); } catch (e) { console.error(e); } }, 1500));
  };
  const enregistrer = P => {
    P.rev++;
    // Si le disque refuse, on oublie la version en mémoire : l'état affiché reste celui qui est enregistré.
    try { stock.ecrire(P); } catch (e) { stock.memoire.delete(P.code); throw e; }
  };

  /* ---------- Requêtes ---------- */
  // En IPv6, une seule connexion dispose de tout un bloc /64 : on compte par bloc.
  const ip = req => {
    const a = String(req.headers['x-real-ip'] || req.socket.remoteAddress).toLowerCase(); if (!a.includes(':') || a.startsWith('::ffff:')) return a;
    const [g, d] = a.split('::'), debut = g ? g.split(':') : [], suite = d ? d.split(':') : [];
    return (d === undefined ? debut : [...debut, ...Array(Math.max(0, 8 - debut.length - suite.length)).fill('0'), ...suite]).slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
  };
  const cookies = req => Object.fromEntries((req.headers.cookie ?? '').split(';').map(c => c.trim().split('=')).filter(c => c.length === 2));
  const json = (res, code, v, entetes = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...entetes }); res.end(JSON.stringify(v)); };
  const corps = (req, max = 100_000) => new Promise((ok, non) => {
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return non(new Http(415, 'Format refusé.'));
    let n = 0; const morceaux = [];
    req.on('data', d => { n += d.length; if (n > max) { non(new Http(413, 'Message trop long.')); req.destroy(); } else morceaux.push(d); });
    req.on('end', () => { try { const v = JSON.parse(Buffer.concat(morceaux).toString('utf8')); if (!v || typeof v !== 'object') throw 0; ok(v); } catch { non(new Http(400, 'Message illisible.')); } });
    req.on('error', non);
  });
  const jeton = () => randomBytes(24).toString('base64url');
  const cookie = (req, nom, j) => `${nom}=${j}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
  const poser = (req, code, j, autres = []) => ({ 'Set-Cookie': [cookie(req, `mg_${code}`, j), ...autres] });
  const partie = code => stock.lire(code) ?? (() => { throw new Http(404, 'Aucune partie avec ce code.'); })();
  const quiEst = (req, P, url) => {
    const j = cookies(req)[`mg_${P.code}`], h = j && empreinte(j), m = h && P.membres.find(m => m.jeton === h);
    if (!m) throw new Http(401, 'Rejoins d\'abord la partie.');
    const comme = url.searchParams.get('comme');
    if (!comme) return m;
    // Partie d'essai seulement : l'organisateur peut ouvrir le téléphone des joueurs fictifs.
    const autre = jeu.membre(P, comme);
    if (!P.essai || !m.orga || !autre?.fictif) throw new Http(403, 'Accès refusé.');
    return autre;
  };
  const organisateur = new Organisateur(donnees, cleOrga);
  /** PIN ou clé. Refuse, ou renvoie le cookie qui fera reconnaître ce téléphone. */
  const verifierOrga = (req, a, refus) => {
    const r = organisateur.verifier(a.cle, ip(req), cookies(req).mg_orga), pin = !!organisateur.pin;
    if (r.bloque === 'adresse') throw new Http(429, `Trop d'erreurs. Réessaie dans ${r.attente} min${pin ? ', ou entre la clé longue' : ''}.`);
    if (r.bloque) throw new Http(429, `Trop d'erreurs aujourd'hui. ${pin ? 'Utilise un téléphone où tu as déjà entré le PIN, ou la clé longue.' : 'Réessaie demain.'}`);
    if (!r.ok) throw new Http(403, refus ?? (pin ? "Ce n'est pas le bon PIN." : "Ce n'est pas la clé d'organisateur."));
    return r.appareil ? [cookie(req, 'mg_orga', r.appareil)] : [];
  };
  const nouvelId = () => randomBytes(6).toString('hex');

  async function api(req, res, url, morceaux) {
    const [, , quoi, code, verbe] = morceaux, get = req.method === 'GET', post = req.method === 'POST';
    // Le corps est lu en premier : ensuite tout est synchrone, deux actions ne peuvent pas se marcher dessus.
    const a = post ? await corps(req, quoi === 'histoires' ? 3_000_000 : undefined) : null;
    if (quoi === 'scenarios' && get) return json(res, 200, { cle: organisateur.protege, pin: !!organisateur.pin, fermees,
      scenarios: [...scenarios.values()].map(({ id, histoire: h }) => ({ id, titre: h.titre, min: h.personnages.filter(p => p.indispensable).length, max: h.personnages.length })) });
    if (quoi === 'histoires' && post) {
      if (!organisateur.protege) throw new Http(403, "Ce serveur n'a pas de clé d'organisateur : ajoute CLE_ORGA dans .env.");
      limiter(`histoire ${ip(req)}`, 10, 600_000); const reconnu = verifierOrga(req, a);
      let s; try { s = lireScelle(String(a.contenu ?? ''), sceau.privee); } catch (e) { throw new Http(400, e.message); }
      if (scenarios.get(s.id)?.date > s.date) throw new Http(409, 'Le site a déjà une version plus récente de cette histoire.');
      fs.mkdirSync(installees, { recursive: true });
      const f = path.join(installees, `${s.id}.scelle`); fs.writeFileSync(`${f}.tmp`, String(a.contenu), { mode: 0o600 }); fs.renameSync(`${f}.tmp`, f);
      scenarios.set(s.id, s);
      return json(res, 201, { titre: s.histoire.titre }, { 'Set-Cookie': reconnu });
    }
    if (quoi !== 'parties') throw new Http(404, 'Introuvable.');

    if (!code && post) {
      limiter(`creer ${ip(req)}`, 20, 600_000);
      const reconnu = verifierOrga(req, a);
      const s = scenarios.get(String(a.scenario)); if (!s) throw new Http(400, 'Choisis une histoire.');
      // La vérité est tirée ici. Elle n'est ni affichée, ni journalisée, ni envoyée.
      const possibles = verites(s.histoire), histoire = possibles[randomInt(possibles.length)];
      const P = jeu.creer({ code: stock.codeLibre(randomInt), scenario: s.id, histoire, essai: a.essai }), j = jeton();
      jeu.rejoindre(P, { id: nouvelId(), nom: a.nom, jeton: empreinte(j), orga: true, joue: a.joue !== false });
      enregistrer(P);
      return json(res, 201, { code: P.code }, poser(req, P.code, j, reconnu));
    }
    if (!code || !CODE.test(code)) throw new Http(404, 'Aucune partie avec ce code.');
    if (!stock.lire(code)) limiter(`code ${ip(req)}`, 30, 60_000);
    const P = partie(code);

    if (!verbe && get) {
      const s = scenarios.get(P.scenario);
      return json(res, 200, { code, titre: P.histoire.titre, intro: P.histoire.intro, etape: P.etape, pin: !!organisateur.pin, couverture: s?.couverture ? `/images/${s.id}/couverture` : null });
    }
    if (verbe === 'rejoindre' && post) {
      const j = jeton();
      limiter(`rejoindre ${ip(req)}`, 60, 60_000);
      if (cookies(req)[`mg_${code}`] && P.membres.some(m => m.jeton === empreinte(cookies(req)[`mg_${code}`]))) return json(res, 200, { code });
      jeu.rejoindre(P, { id: nouvelId(), nom: a.nom, jeton: empreinte(j) });
      enregistrer(P); json(res, 201, { code }, poser(req, code, j)); return diffuser(P);
    }
    if (verbe === 'acces' && post) {
      const cle = String(a.cle ?? '').trim();
      limiter(`acces ${ip(req)}`, 10, 60_000);
      // Le PIN ou la clé rend sa place à un organisateur qui a perdu son téléphone. Le code d'un joueur passe d'abord : il n'est pas concerné par les blocages.
      let m = jeu.membreDuCode(P, cle), reconnu = [];
      if (!m) {
        if (!cle || !organisateur.protege) throw new Http(403, "Ce code d'accès n'est pas valable.");
        reconnu = verifierOrga(req, a, "Ce code d'accès n'est pas valable."); m = P.membres.find(m => m.orga);
      }
      const j = jeton(); jeu.reprendre(P, m, empreinte(j)); enregistrer(P);
      for (const c of flux.get(code) ?? []) if (c.id === m.id) exclure(code, c);
      json(res, 200, { code }, poser(req, code, j, reconnu)); return diffuser(P);
    }
    const m = quiEst(req, P, url);
    if (verbe === 'etat' && get) return json(res, 200, { etat: voir(P, m.id), carnet: m.carnet ?? null, version: m.carnetVersion ?? 0 });
    if (verbe === 'flux' && get) {
      const premier = JSON.stringify(voir(P, m.id));
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      const c = { res, id: m.id, dernier: premier };
      if (!flux.has(code)) flux.set(code, new Set());
      flux.get(code).add(c);
      res.write(`retry: 3000\ndata: ${c.dernier}\n\n`);
      signalerPresence(code);
      res.on('close', () => { flux.get(code)?.delete(c); if (!flux.get(code)?.size) flux.delete(code); signalerPresence(code); });
      return;
    }
    if (verbe === 'action' && post) {
      if (['indice', 'signe', 'denoncer', 'entendre', 'corbeau', 'montrer'].includes(a.type)) limiter(`mot ${m.id}`, 20, 60_000);
      if (a.type === 'fictif') {
        if (!P.essai || !m.orga) throw new Http(403, 'Accès refusé.');
        const noms = ['Lina', 'Karim', 'Jeanne', 'Tom', 'Inès', 'Paul', 'Mei', 'Nour', 'Sacha', 'Rose', 'Ali'];
        jeu.rejoindre(P, { id: nouvelId(), nom: noms.find(n => !P.membres.some(x => x.nom === n)) ?? `Joueur ${P.membres.length + 1}`, fictif: true });
        enregistrer(P); json(res, 200, { etat: voir(P, m.id) }); return diffuser(P);
      }
      const r = jeu.agir(P, m.id, a);
      if (r.perime) return json(res, 200, r);
      enregistrer(P);
      if (a.type === 'carnet') return json(res, 200, r);
      json(res, 200, { ...r, etat: voir(P, m.id) });
      return diffuser(P);
    }
    throw new Http(404, 'Introuvable.');
  }

  /** Cartes à imprimer : à l'écran les mots sont masqués, ils n'apparaissent que sur le papier. */
  function cartes(req, res, url, code) {
    const P = partie(code); if (!quiEst(req, P, url).orga) throw new Http(403, "Réservé à l'organisateur.");
    res.writeHead(200, { 'Content-Type': TYPES.html, 'Cache-Control': 'no-store' });
    res.end(`<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cartes à cacher</title><link rel="stylesheet" href="/cartes.css">
<header><h1>Cartes à cacher</h1><p>Les mots sont masqués ici et lisibles sur le papier. Découpe, plie sur les pointillés, cache.</p><button id="imprimer">Imprimer</button></header>
<main>${P.histoire.indices.map((i, n) => `<section><div>Enveloppe ${n + 1}</div><div class="mot">${esc(i.mot)}</div></section>`).join('')}</main><script src="/cartes.js"></script></html>`);
  }

  const serveur = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const url = new URL(req.url, 'http://jeu'), m = url.pathname.split('/');
      if (m[1] === 'api') return await api(req, res, url, m);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Http(405, 'Refusé.');
      if (url.pathname === '/sante') return json(res, 200, { ok: true });
      if (url.pathname === '/sceau') { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(sceau.publique); }
      if (m[1] === 'images' && m.length === 4) {
        const s = scenarios.get(m[2]), f = s && (m[3] === 'couverture' ? s.couverture : Object.hasOwn(s.portraits, m[3]) && s.portraits[m[3]]);
        if (!f) throw new Http(404, 'Introuvable.');
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).slice(1)], 'Cache-Control': 'public, max-age=3600' });
        return res.end(fs.readFileSync(path.join(s.dossier, f)));
      }
      if (m[1] === 'p' && m[3] === 'cartes' && m.length === 4) return cartes(req, res, url, m[2]);
      const p = pages.get(url.pathname === '/' || (m[1] === 'p' && m.length === 3) ? '/index.html' : url.pathname);
      if (!p) throw new Http(404, 'Page introuvable.');
      if (req.headers['if-none-match'] === p.etag) { res.writeHead(304); return res.end(); }
      res.writeHead(200, { 'Content-Type': p.type, ETag: p.etag, 'Cache-Control': url.pathname.endsWith('.woff2') ? 'public, max-age=31536000' : 'no-cache' });
      res.end(p.corps);
    } catch (e) {
      const code = e instanceof jeu.Refus ? 409 : e instanceof Http ? e.code : 500;
      if (code === 500) {
        console.error(e);
        // Une action interrompue a pu modifier la partie à moitié : on repart de la version enregistrée.
        const p = req.url.split('/'); if (p[1] === 'api' && p[2] === 'parties' && p[3]) stock.memoire.delete(p[3].split('?')[0]);
      }
      if (!res.headersSent) json(res, code, { erreur: code === 500 ? 'Le serveur a eu un problème. Réessaie.' : e.message }); else res.end();
    }
  });

  // Un battement régulier garde la connexion ouverte et permet au téléphone de voir qu'elle est morte.
  const pouls = setInterval(() => { for (const s of flux.values()) for (const c of s) c.res.write('event: pouls\ndata: {}\n\n'); }, 20_000);
  // Sans cartes : la distribution n'avance que si un téléphone est connecté. Une nuit sans personne ne distribue rien.
  const donne = setInterval(() => { for (const code of [...flux.keys()]) try { const P = stock.lire(code); if (P && jeu.avancer(P)) { enregistrer(P); diffuser(P); } } catch (e) { stock.memoire.delete(code); console.error(e); } }, 5000);
  const menage = setInterval(() => {
    const t = Date.now(); for (const [k, e] of essais) if (e.fin < t) essais.delete(k); organisateur.menage(t);
    stock.liberer(code => flux.has(code));
  }, 600_000);
  const arreter = () => new Promise(ok => { clearInterval(pouls); clearInterval(menage); clearInterval(donne); presence.forEach(clearTimeout); serveur.close(ok); serveur.closeAllConnections(); });
  return new Promise((ok, non) => { serveur.once('error', non); serveur.listen(port, hote, () => ok({ port: serveur.address().port, arreter, scenarios })); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const { PORT, HOTE, DONNEES, CLE_ORGA } = process.env;
  const s = await demarrer({ port: +(PORT || 3000), hote: HOTE || '127.0.0.1', ...(DONNEES ? { donnees: DONNEES } : {}), cleOrga: CLE_ORGA || '' });
  console.log(`Jeu prêt sur le port ${s.port}, ${s.scenarios.size} histoire(s).`);
  if (!CLE_ORGA && !fs.existsSync(path.join(DONNEES || path.join(RACINE, 'donnees'), 'pin.json'))) console.warn('CLE_ORGA est vide : toute personne qui a l\'adresse peut créer une partie.');
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => s.arreter().then(() => process.exit(0)));
}
