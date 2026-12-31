// Interface d'un joueur. E = ce que le serveur nous envoie (jamais les secrets des autres), K = le carnet, qui n'appartient qu'à nous.
import { amnesie } from './amnesie.js';
import { qr } from './qr.js';
import { guideJoueur, guideOrga } from './guide.js';
const $ = q => document.querySelector(q);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const CODE = location.pathname.match(/^\/p\/([^/]+)$/)?.[1]?.toUpperCase() ?? null;
const COMME = new URLSearchParams(location.search).get('comme');

/** « Cacher » survit à un rechargement : sinon, il suffirait de recharger pour lire la fiche d'un autre. */
function cacheGarde(on) { try { if (on === undefined) return sessionStorage.getItem('mg-cache') === '1'; sessionStorage.setItem('mg-cache', on ? '1' : ''); } catch {} return !!on; }

/* ---------- État local ---------- */
let E = null, K = null, accueil = null, infos = null, ecran = CODE ? 'charge' : 'accueil';
let tab = 'moi', sub = 'ind', view = 'gens', from = null, to = null, open1 = null, comp = false, help = null, pick = null;
let wiz = null, decouverte = false, cache = cacheGarde(), msg = '', sur = null, horsLigne = false, finMot = 0, cles = {}, creer = false, installer = false;

const KINDS = ['Entendu', 'Vu', 'Doute', 'Preuve'], TAGS = ['A menti', 'A un mobile', 'A un alibi', 'Cache quelque chose', 'Se contredit', 'Coopère'];
const LINKS = { protege: ['protège', '#a8d5e2'], veut: ['en veut à', '#ff7657'], ment: ['ment à', '#ffd9a8'], allie: ['est de mèche avec', '#f1f6f7'] };
const blank = () => ({ x: '', k: 'Entendu', who: [], q: '', c: '' });
const carnetVide = () => ({ notes: [], ans: {}, links: [], tags: {}, mark: {}, goal: {}, wrong: {}, noms: {}, marges: {}, scene: '', tour: 0, annonces: 0, fin: 0, offresVues: [], cartesVues: null, why: '', draft: blank() });
const RULES = {
  devoiler: "Chacun annonce le nom de son choix, vrai ou faux. L'app ne corrige personne. La table peut poser une question.",
  corbeau: "N'importe qui peut être le corbeau, même le coupable. Ses menaces ne prouvent rien.",
  poche: "Tout ce que tu trouves n'est pas vrai. Montrer un objet ne montre pas ce que tu en penses.",
  pacte: 'Un seul allié à la fois. Vous partagez les indices que vous trouvez, et chacun peut trahir en secret. Si vos passés se croisent, une impression revient.',
  dire: "Place-les plusieurs fois, dans des phrases différentes. Ils réveillent peut-être la mémoire de quelqu'un.",
  entendre: "Un mot t'intrigue, ou revient souvent ? Essaie-le. Il compte seulement s'il vient de la bonne personne. Trois essais sans effet, et il faut attendre.",
  mot: "Glisse ce mot dans une conversation. Cinq minutes sans être dénoncé, c'est gagné.",
  signe: 'Fais le signe discrètement. Si quelqu\'un y répond, échangez vos mots de passe et entre le sien ici.',
  ally: 'Un seul allié à la fois. Vous partagez les indices que vous trouvez. Si tu trahis, tu reçois encore les siens, mais les tiens ne partent plus.',
  ruse: "À réussir en vrai, sans dire que c'est une mission. Coche quand c'est fait.",
  deno: "Chacun a un mot secret à glisser dans la conversation. Un mot sonne faux ? Choisis qui l'a dit, et écris-le. Fais vite : au bout de cinq minutes, c'est trop tard.",
  face: "Isole-toi avec quelqu'un. Si vos passés se croisent, une scène revient, et chacun n'en lit que la moitié. Comparez, ou mentez. Un seul par personne, puis il faut attendre." };

/* ---------- Guide ---------- */
/** Les règles s'affichent une fois, avant le personnage. Lues dans la salle d'attente, elles ne reviennent pas au lancement. */
let guide = null; // { orga, n }
const ecransGuide = () => (guide.orga ? guideOrga : guideJoueur)({ amnesie: estAmnesie(), sansCartes: E.sansCartes }).map(x => x.replaceAll('« ', '«\u00a0').replaceAll(' »', '\u00a0»'));
const ouvrirGuide = (orga = false) => { guide = { orga, n: 0 }; };
const cleGuide = () => `mg-guide-${CODE}-${E.toi.id}`;
const guideLu = () => { try { return !!localStorage.getItem(cleGuide()); } catch { return false; } };
const fermerGuide = () => { if (!guide.orga) try { localStorage.setItem(cleGuide(), '1'); } catch {} guide = null; };

/* ---------- Réseau ---------- */
const adresse = v => `/api/parties/${CODE}${v ? '/' + v : ''}${COMME ? `?comme=${encodeURIComponent(COMME)}` : ''}`;
async function requete(url, corps, options = {}) {
  let r; const { delai = 9000, ...reste } = options, coupe = new AbortController(), fin = setTimeout(() => coupe.abort(), delai); options = { ...reste, signal: coupe.signal };
  try { r = await fetch(url, corps ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), ...options } : { cache: 'no-store', signal: coupe.signal }); }
  catch { clearTimeout(fin); throw Object.assign(new Error('Pas de réseau. Réessaie.'), { code: 0 }); }
  const v = await r.json().catch(() => ({ erreur: 'Le serveur ne répond pas. Réessaie.' })); clearTimeout(fin);
  if (coupe.signal.aborted) throw Object.assign(new Error('Pas de réseau. Réessaie.'), { code: 0 });
  if (!r.ok) throw Object.assign(new Error(v.erreur), { code: r.status });
  return v;
}
function recevoir(v) {
  if (!v || (E && v.rev < E.rev)) return false; // une réponse plus ancienne que ce qu'on affiche déjà
  if (E?.etape === 'salle' && v.etape === 'jeu') { tab = v.moi ? 'moi' : 'orga'; scrollTo(0, 0); }
  E = v; ecran = v.etape;
  if (!v.moi && v.etape === 'jeu') tab = 'orga';
  if (v.moi && !v.moi.decouvert) {
    // Une mise à jour peut arriver avant que le serveur sache qu'on a fini : on ne relance pas la découverte, on le lui redit.
    if (decouverte) { v.moi.decouvert = true; setTimeout(() => agir('decouvert'), 500); } else if (wiz === null) { wiz = 0; if (!guideLu() && (!guide || guide.orga)) ouvrirGuide(); }
  }
  clearTimeout(finMot);
  v.recu = Date.now();
  if (v.moi && v.mode === 'amnesie') {
    // Le serveur donne des durées : on les change en heures de fin, puis on redemande l'état à la première échéance.
    const attentes = ['saisie', 'nomApres', 'faceApres'].filter(k => v.moi[k] > 0).map(k => { const d = v.moi[k]; v.moi[k] = Date.now() + d; return d; });
    for (const x of [v.moi.corbeau, v.moi.sabotage]) if (x?.reste > 0) { const d = x.reste; x.reste = Date.now() + d; attentes.push(d); }
    if (attentes.length && !(v.scene && !v.scene.active)) finMot = setTimeout(charger, Math.min(...attentes) + 500);
  }
  if (v.moi?.mot?.etat === 'encours') { v.moi.mot.fin = Date.now() + v.moi.mot.reste; finMot = setTimeout(charger, v.moi.mot.reste + 500); }
  return true;
}
const enCours = new Set();
/** Envoie une action. Renvoie la réponse, ou null si elle est refusée (le message s'affiche). */
async function agir(type, donnees = {}) {
  if (enCours.has(type)) return null;
  enCours.add(type);
  try { const r = await requete(adresse('action'), { type, ...donnees }); recevoir(r.etat); msg = r.msg ?? ''; return r; }
  catch (e) { if (e.code === 401) return perdu(), null; msg = e.message; return null; }
  finally { enCours.delete(type); }
}
async function charger() {
  try {
    const r = await requete(adresse('etat'));
    if (!K) ouvrirCarnet(r.carnet, r.version, r.etat.toi.id);
    recevoir(r.etat); horsLigne = false; pousse();
    if (!source || source.readyState === 2) ecouter();
  } catch (e) {
    if (e.code === 401) return perdu();
    if (e.code === 404) { ecran = 'absente'; return draw(); }
    horsLigne = true; pousse(); setTimeout(() => { if (horsLigne) charger(); }, 4000);
  }
}
async function perdu() {
  source?.close(); source = null; ecran = 'charge'; E = null; K = null; wiz = null; guide = null; decouverte = false; draw(1);
  try { infos = await requete(adresse('')); ecran = infos.etape === 'abandon' ? 'abandon' : 'rejoindre'; } catch (e) { if (e.code === 404) ecran = 'absente'; else setTimeout(() => { if (ecran === 'charge') perdu(); }, 4000); }
  draw(1);
}

/* Le serveur pousse chaque changement. Le téléphone se met en veille souvent : on se reconnecte au retour. */
let pickMort = null, pickCorbeau = null;
let source = null, dernier = 0;
function ecouter() {
  source?.close();
  const f = source = new EventSource(adresse('flux')); dernier = Date.now();
  f.onmessage = e => { dernier = Date.now(); const avant = horsLigne; horsLigne = false; if (recevoir(JSON.parse(e.data)) || avant) pousse(); if (carnetSale) envoyerCarnet(); };
  f.addEventListener('pouls', () => { dernier = Date.now(); });
  f.addEventListener('exclu', () => { f.close(); perdu(); });
  f.onerror = () => { if (f !== source) return; horsLigne = true; pousse(); if (f.readyState === 2) setTimeout(() => { if (f === source) charger(); }, 3000); };
}
setInterval(() => { if (source && !document.hidden && Date.now() - dernier > 50_000) { source.close(); charger(); } }, 10_000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (carnetSale) envoyerCarnet(true); } else if (E) { if (Date.now() - dernier > 25_000) source?.close(); charger(); }
});

/* ---------- Carnet : enregistré sur le téléphone tout de suite, puis sur le serveur ---------- */
// carnetBase : la dernière version que ce téléphone et le serveur ont eue en commun. Elle permet de fusionner deux carnets modifiés chacun de leur côté.
let carnetSale = false, minuteur = 0, carnetBase = {}, carnetVersion = 0, envoi = null;
const copie = v => JSON.parse(JSON.stringify(v ?? null)), egal = (a, b) => JSON.stringify(a) === JSON.stringify(b), estObjet = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** Fusionne ce qui a changé ici et ailleurs depuis la base. Ce qu'un des deux a effacé reste effacé. */
function fusion(base, ici, la) {
  if (la === undefined || egal(la, base)) return ici;
  if (ici === undefined || egal(ici, base)) return la;
  if (Array.isArray(ici) && Array.isArray(la)) {
    const cle = x => String(x?.id ?? JSON.stringify(x)), par = l => new Map((Array.isArray(l) ? l : []).map(x => [cle(x), x])), b = par(base), i = par(ici), l = par(la);
    return [...new Set([...l.keys(), ...i.keys()])].filter(k => (i.has(k) && l.has(k)) || !b.has(k)).map(k => !i.has(k) ? l.get(k) : !l.has(k) || !egal(i.get(k), b.get(k)) ? i.get(k) : l.get(k));
  }
  if (estObjet(ici) && estObjet(la)) return Object.fromEntries([...new Set([...Object.keys(la), ...Object.keys(ici)])].map(k => [k, k === 'draft' ? (egal(ici[k], base?.[k]) ? la[k] : ici[k]) : fusion(base?.[k], ici[k], la[k])]));
  return ici;
}
const cleCarnet = () => `mg-carnet-${CODE}-${E?.toi.id ?? COMME ?? ''}`;
function ouvrirCarnet(distant, version, id) {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(`mg-carnet-${CODE}-${id}`)); } catch {}
  // Avant les versions, le téléphone gardait le carnet seul, sans sa base.
  if (local && !local.carnet) local = { carnet: local, base: {} };
  K = { ...carnetVide(), ...(local ? fusion(local.base, local.carnet, distant ?? {}) : distant ?? {}) }; carnetBase = copie(distant ?? {}); carnetVersion = version;
  carnetSale = !!local; if (local) setTimeout(envoyerCarnet, 500);
}
function noterCarnet() {
  carnetSale = true;
  try { localStorage.setItem(cleCarnet(), JSON.stringify({ carnet: K, base: carnetBase })); } catch {}
  clearTimeout(minuteur); minuteur = setTimeout(envoyerCarnet, 900);
}
async function envoyerCarnet(depart = false) {
  if (!E?.moi || !K) return;
  // Un seul envoi à la fois, sauf quand la page se ferme.
  if (envoi && !depart) { clearTimeout(minuteur); minuteur = setTimeout(envoyerCarnet, 900); return; }
  clearTimeout(minuteur); carnetSale = false; const parti = copie(K), moi = envoi = {};
  try {
    const r = await requete(adresse('action'), { type: 'carnet', carnet: parti, version: carnetVersion }, { keepalive: depart === true });
    if (!K) return;
    if (r.perime) {
      // Un autre onglet ou un autre téléphone a écrit entre-temps.
      K = { ...carnetVide(), ...fusion(carnetBase, K, r.carnet) }; carnetBase = copie(r.carnet); carnetVersion = r.version; noterCarnet(); return pousse();
    }
    carnetBase = parti; carnetVersion = r.version;
    if (!carnetSale) try { localStorage.removeItem(cleCarnet()); } catch {}
  } catch (e) { carnetSale = true; if (e.code === 409) { msg = e.message; pousse(); } }
  finally { if (envoi === moi) envoi = null; }
}

/* ---------- Petits morceaux ---------- */
const P = id => E.table.find(p => p.id === id), nom = id => esc(P(id)?.nom), prenom = id => esc(P(id)?.nom.split(' ')[0]);
/** Dans les histoires où chacun joue un personnage, on choisit d'après un nom que personne ne porte à la table : le prénom du joueur le suit partout. */
const joue = id => { const j = P(id)?.joueur; return j ? `joué par ${esc(j)}` : ''; }, nomJoue = id => [nom(id), joue(id)].filter(Boolean).join(', ');
const prenoms = id => [prenom(id), esc(P(id)?.joueur)].filter(Boolean).join('<br>');
const autres = () => E.table.filter(p => p.id !== E.moi?.id);
const face = id => { const p = P(id); return p.portrait ? `<img class="face" src="${esc(p.portrait)}" alt="">` : `<span class="face" aria-hidden="true">${esc(p.nom[0])}</span>`; };
const heure = t => {
  const d = new Date(t), h = `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`, jour = x => new Date(x).setHours(0, 0, 0, 0), n = Math.round((jour(Date.now()) - jour(t)) / 864e5);
  return n === 0 ? h : n === 1 ? `Hier, ${h}` : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, ${h}`;
};
/** nouveau : la règle reste affichée tant que le joueur n'a pas encore essayé. */
const hd = (tag, k, t, nouveau = false) => nouveau ? `<${tag} class="hd"><span>${esc(t)}</span></${tag}><p class="rule">${RULES[k]}</p>` : `<${tag} class="hd"><span>${esc(t)}</span><button type="button" class="q" data-help="${k}" aria-expanded="${help === k}" aria-label="Règle : ${esc(t)}"><span>?</span></button></${tag}>${help === k ? `<p class="rule">${RULES[k]}</p>` : ''}`;
/* ---------- Alliances ---------- */
const lie = m => Object.values(m.allies).includes(1);
/** Déjà lié à quelqu'un, on ne peut plus accepter : le bouton n'y est donc pas. */
const offres = m => m.offres.map(i => `<div class="paper"><h3>${nomJoue(i)}${P(i).joueur ? ',' : ''} te propose une alliance</h3>${lie(m) ? '<p>Tu as déjà un allié.</p>' : ''}<div class="row">${lie(m) ? '' : `<button class="go" style="flex:1" data-yes="${i}">Accepter</button>`}<button class="line" style="flex:1" data-no="${i}">Refuser</button></div></div>`).join('');
/** Une proposition remise à plus tard ne revient pas à l'écran, sauf si elle est retirée puis refaite. */
const offreNouvelle = m => lie(m) || E.fin ? undefined : m.offres.find(i => !K?.offresVues.includes(i));
/** Les cartes venues d'un allié et pas encore vues. Une carte versée au dossier commun n'est plus une nouvelle. */
const venues = m => m.indices.filter(i => i.recu && !i.trouve && !i.partage);
const cartesNouvelles = m => K?.cartesVues && !E.fin ? venues(m).filter(i => !K.cartesVues.includes(i.mot)).filter((i, _, l) => i.recu === l[0].recu) : [];
function suivreAlliances() {
  const m = E.moi; if (!K || !m) return;
  const l = K.offresVues.filter(i => m.offres.includes(i));
  // Au premier passage, rien n'est nouveau : une partie commencée avant cet écran ne redonne pas toutes ses cartes.
  if (l.length === K.offresVues.length && K.cartesVues) return;
  K.offresVues = l; K.cartesVues ??= venues(m).map(i => i.mot); noterCarnet();
}

/** Un message reste quelques secondes, même si l'action d'un autre redessine l'écran. */
let reponse = { texte: '', fin: 0 };
const erreur = () => `<p class="err" role="status">${esc(msg || (Date.now() < reponse.fin ? reponse.texte : ''))}</p>`;
const oublierReponse = () => { msg = ''; reponse.fin = 0; };
const chk = (g, i, t, on) => `<li><label class="chk"><input type="checkbox" id="${g}-${i}" data-chk="${g}|${i}" ${on ? 'checked' : ''}><span>${esc(t)}</span></label></li>`;
const relations = () => autres().filter(p => E.moi.relations[p.id]).map(p => `<div class="pers">${face(p.id)}<div><h3>${esc(p.nom)}</h3><p>${esc(E.moi.relations[p.id])}</p></div></div>`).join('');
const journal = l => `<ul>${l.map(l => `<li style="padding:6px 0"><span class="stat">${heure(l.t)}</span><br>${esc(l.x)}</li>`).join('')}</ul>`;
const avis = i => `<div class="seg full" role="group" aria-label="Ton avis sur ${nom(i)}">${[['sus', 'Suspect'], ['', 'Sans avis'], ['ok', 'Innocent']].map(([v, t]) => `<button data-mark="${i}|${v}" aria-pressed="${(K.mark[i] || '') === v}">${t}</button>`).join('')}</div>`;
const indice = mot => E.moi.indices.find(i => i.mot === mot);
const relire = () => '<button class="line" data-guide="joueur" style="width:100%;margin-top:12px">Revoir les règles</button>';
const confirmer = (cle, t, oui) => sur === cle ? oui : t;

const WIZ = [
  () => `<h1>Ton personnage t'attend</h1><p>À lire seul.</p>`,
  m => `<div class="big-face">${face(m.id)}</div><h1>${nom(m.id)}</h1><p><b>${esc(P(m.id).metier)}</b></p><p>${esc(m.bio)}</p>`,
  m => { const p = P(m.id); return `<h1>Présente-toi aux autres</h1><div class="paper"><p>« Je suis ${esc(p.nom)}, ${esc(p.metier[0].toLowerCase() + p.metier.slice(1))}. »</p></div><p>Ton nom et ton métier ne sont pas secrets. Retiens aussi qui joue qui : l'onglet Table te le rappelle.</p>`; },
  m => `<h1>Comment le jouer</h1><p>${esc(m.jeu)}</p><h3>À montrer aux autres</h3><p>${esc(m.montrer)}</p>`,
  m => `<h1>Ton secret</h1><p>${esc(m.secret)}</p><h3>Ta nuit</h3><p>${esc(m.nuit)}</p>`,
  () => `<h1>Tes relations</h1>${relations()}`,
  m => `<h1>Ton mot à placer</h1><p class="big">${esc(m.mot.mot)}</p><p>${RULES.mot}</p>`,
  m => `<h1>Ton signe secret</h1><p>${esc(m.signe.signe)}</p><p>Quelqu'un y répond ? Échangez vos mots de passe. Le tien :</p><p class="big">${esc(m.signe.motDePasse)}</p>`,
  () => `<h1>Ton allié</h1><p>Un seul à la fois. Vous partagez vos indices, et chacun peut trahir l'autre en secret.</p>`,
  () => `<h1>${esc(E.consigne)}</h1><p>${E.sansCartes ? "Des cartes t'arriveront au fil de la soirée. Montre-les à tous, ou garde-les pour toi." : 'Cherche les cartes cachées et entre leur mot.'} Certains indices te rendront la mémoire.</p>`];

/* ---------- Inviter ---------- */
/** Le lien ne porte que le code : il ne donne aucun droit et ne dit rien de l'histoire. */
const lien = () => `${location.origin}/p/${E.code}`;
let lienVisible = false;
const invitation = () => `${lienVisible ? `<p>${esc(lien())}</p>` : ''}<div class="row">${navigator.share ? '<button class="go" id="b-inviter">Envoyer le lien</button>' : ''}<button class="${navigator.share ? 'line' : 'go'}" id="b-copier">Copier le lien</button></div>`;
/** En amnésie, chaque place compte dans la liste des invités : au-delà de celles prévues, l'organisateur décide. */
const place = () => {
  const o = E.orga; if (!o || !estAmnesie()) return '';
  if (o.places > 0) return `<p>${s(o.places, 'place')} encore libre${o.places > 1 ? 's' : ''}.</p>`;
  return o.placeAOuvrir ? `<p>Toutes les places prévues sont prises. Si tu en ouvres une, un nom peut s'ajouter à la liste des invités, sous les yeux de tous.</p><button class="line" id="b-place">${confirmer('place', 'Ouvrir une place', 'Confirmer')}</button>` : '<p>La partie est complète.</p>';
};
const retardataire = () => E.ouvert ? '' : `<details id="d-inviter" class="inviter"><summary>Inviter un retardataire</summary><p class="code">${E.code}</p>${invitation()}${code()}${place()}</details>`;
const code = () => { const q = qr(lien()); return q ? `<div class="scan">${q}<p>À scanner avec l'appareil photo</p></div>` : ''; };

/** Le PIN s'entre avec le clavier numérique. La clé longue reste possible, si le PIN est bloqué ou oublié. */
const champOrga = (id, pin) => pin ? `<label for="${id}">Code PIN</label><input type="text" id="${id}" class="pin" inputmode="numeric" autocomplete="off" autocapitalize="off" spellcheck="false">${cleLongue(id)}`
  : `<label for="${id}">Clé d'organisateur</label><input type="text" id="${id}" autocomplete="off" autocapitalize="off" spellcheck="false">`;
const cleLongue = id => `<button type="button" class="secours" data-cle="${id}">Utiliser la clé longue</button>`;

/* ---------- Écrans ---------- */
const V = {
  charge: () => `<p class="soft" style="margin-top:40vh;text-align:center">Connexion…</p>`,
  absente: () => `<h1 style="margin:32px 0 16px">Partie introuvable</h1><a class="btn" href="/">Retour</a>`,
  abandon: () => `<h1 style="margin:32px 0 16px">Partie abandonnée</h1><p>L'organisation a arrêté la partie. La solution reste secrète.</p><p style="margin-top:20px"><a class="btn" href="/">Retour à l'accueil</a></p>`,
  accueil: () => {
    const a = accueil, l = a?.scenarios ?? [];
    return `<h1 style="margin:40px 0 24px">Rejoindre une partie</h1>
    <form id="f-code-partie" class="pile"><label for="i-partie">Code</label><input type="text" id="i-partie" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="go">Rejoindre</button></form>
    ${creer ? `<h2>Créer une partie</h2><form id="f-creer" class="pile"><label for="i-hist">Histoire</label><select id="i-hist">${l.map(s => `<option value="${esc(s.id)}">${esc(s.titre)}, ${s.min} à ${s.max} joueurs</option>`).join('')}</select>${(a?.fermees ?? []).map(f => `<p class="err">L'histoire « ${esc(f.nom)} » ne s'ouvre pas. ${f.cle ? 'Elle est scellée pour une autre clé que celle de ce serveur : <a href="/sceau">envoie la clé actuelle</a> à son auteur.' : 'Son fichier est abîmé, ou contient une erreur : demande-en un autre à son auteur.'}</p>`).join('')}
    <label for="i-nom">Ton prénom</label><input type="text" id="i-nom" maxlength="20" autocomplete="given-name">
    ${a?.cle ? champOrga('i-cle', a.pin) : ''}
    <label class="chk"><input type="checkbox" id="i-joue" checked><span>Je joue aussi</span></label>
    <label class="chk"><input type="checkbox" id="i-essai"><span>Partie d'essai, avec des joueurs fictifs</span></label>
    ${erreur()}<button class="go">Créer</button></form>
    ${!a?.cle ? '' : installer ? `<h2>Installer une histoire</h2><form id="f-histoire" class="pile"><label for="i-fichier">Fichier scellé</label><input type="file" id="i-fichier">${champOrga('i-cle2', a.pin)}<p class="err" role="status"></p><button class="ice">Installer</button></form>` : '<button class="line" id="b-installer" style="width:100%;margin-top:24px">Installer une histoire</button>'}` : `${erreur()}<button class="line" id="b-creer" style="width:100%;margin-top:24px">Créer une partie</button>`}`;
  },
  rejoindre: () => `${infos.couverture ? `<img class="hero" src="${esc(infos.couverture)}" alt="">` : ''}<h1 style="margin-top:22px">${esc(infos.titre)}</h1><p style="margin-top:12px">${esc(infos.intro)}</p>
    <form id="f-join"><label for="i-name">Ton prénom</label><input type="text" id="i-name" maxlength="20" autocomplete="given-name">${erreur()}<button class="go">Rejoindre la partie</button></form>
    <h2>Tu as changé de téléphone ?</h2><form id="f-acces"><label for="i-acces">${infos.pin ? "Code d'accès, ou PIN de l'organisateur" : "Code d'accès"}</label><div class="row"><input type="text" id="i-acces" autocomplete="off"${infos.pin ? ' inputmode="numeric"' : ''}><button class="ice">Reprendre</button></div>${infos.pin ? cleLongue('i-acces') : ''}</form>`,
  salle: () => {
    const n = E.salle.filter(m => m.joue).length;
    return `<h1 style="margin:24px 0 8px">Salle d'attente</h1>${E.toi.orga ? '<button class="ice" data-guide="orga" style="width:100%;margin-bottom:12px">Préparer la soirée</button>' : ''}${E.toi.joue ? '<button class="line" data-guide="joueur" style="width:100%;margin-bottom:16px">Comment on joue</button>' : ''}${E.toi.orga ? '<p>Invite les autres avec le lien, le QR code ou ce code.</p>' : ''}<p class="code">${E.code}</p><div class="inviter">${invitation()}${E.toi.orga ? code() : `<details id="d-qr"><summary>QR code</summary>${code()}</details>`}</div><p class="soft">Sans le lien : ${esc(location.host)}, puis le code.</p><p class="stat" style="margin-top:20px">${s(n, 'joueur')}, de ${E.min} à ${E.max}</p>
    <ul>${E.salle.map(m => `<li class="lk"><i class="${m.enLigne ? 'on' : 'off'}"></i><span>${esc(m.nom)}${m.orga ? ' <span class="soft">organise</span>' : ''}${m.enLigne ? '' : ' <span class="soft">déconnecté</span>'}</span>${E.toi.orga && m.id !== E.toi.id ? `<button data-retirer="${m.id}">${confirmer('r' + m.id, 'Retirer', 'Confirmer')}</button>` : ''}</li>`).join('')}</ul>${erreur()}
    ${E.toi.orga ? `${E.essai && n < E.max ? '<button class="line" id="b-fictif" style="width:100%;margin-bottom:12px">Ajouter un joueur fictif</button>' : ''}${E.mode === 'amnesie' && n < E.max ? `<label for="i-attendus">Retardataires attendus</label><p class="soft">Leurs noms seront dans la liste des invités dès le début.</p><select id="i-attendus" data-garde style="margin-bottom:12px">${Array.from({ length: E.max - n + 1 }, (_, i) => `<option value="${i}">${i || 'Aucun'}</option>`).join('')}</select>` : ''}${E.mode === 'amnesie' ? '<label for="i-deroule">Déroulé</label><select id="i-deroule" data-garde style="margin-bottom:12px"><option value="continu">En continu</option><option value="scenes">En scènes, avec des entractes</option></select>' : ''}<label for="i-cartes">Indices</label><select id="i-cartes" data-garde style="margin-bottom:12px"><option value="">Cartes à imprimer et à cacher</option>${[[60, '1 h'], [120, '2 h'], [180, '3 h']].map(([n, t]) => `<option value="${n}">Sans cartes, donnés par l'app en ${t}</option>`).join('')}</select><button class="go" id="b-launch" ${n < E.min ? 'disabled' : ''}>Lancer la partie</button><p style="margin-top:12px"><a class="btn" href="/p/${E.code}/cartes" target="_blank">Cartes à imprimer</a></p><p style="margin-top:12px"><button class="line" data-urgence="abandon" style="width:100%">${confirmer('uabandon', URGENCES.abandon[1], 'Confirmer, la fermer pour tous')}</button></p>` : `<p class="soft">En attente du lancement</p>`}`;
  },
  moi: () => {
    const m = E.moi, c = P(m.id);
    return `<div class="who">${face(m.id)}<div><h1 style="font-size:34px">${esc(c.nom)}</h1><p>${esc(c.metier)}, joué par ${esc(E.toi.nom)}</p></div></div>
    <p>${esc(m.bio)}</p>
    <div class="paper"><h3>Comment jouer ce rôle</h3><p>${esc(m.jeu)}</p><p><b>À montrer aux autres :</b> ${esc(m.montrer)}</p></div>
    <div class="paper"><h3>Ton secret</h3><p>${esc(m.secret)}</p></div>
    <h2>Tes souvenirs</h2><div class="hole">${esc(m.nuit)}</div>
    ${m.souvenirs.map(x => `<div class="paper ice-p"><h3>${esc(x.titre)}</h3><p>${esc(x.texte)}</p></div>`).join('')}
    ${m.manque ? '<div class="hole">Souvenir manquant</div>' : ''}
    <h2>Ce que tu sais des autres</h2><div>${relations()}</div><button class="line" id="w-again" style="width:100%;margin-top:24px">Revoir la présentation</button>${relire()}`;
  },
  mis: () => {
    const m = E.moi, g = m.signe, al = Object.keys(m.allies), loyal = al.some(i => m.allies[i] === 1), libres = autres().filter(p => !m.denonces.includes(p.id)), possibles = autres().filter(p => !m.allies[p.id]);
    const mot = { '': '<button class="go" id="w-ok">Je l\'ai placé</button>', encours: `<p><b>Placé, encore ${Math.max(1, Math.ceil((m.mot.fin - Date.now()) / 60000))} min à tenir</b></p>`, reussi: '<p><b>Placé</b></p>', repere: '<p><b>Repéré</b></p>' }[m.mot.etat];
    return `<h1 style="margin:24px 0 8px">Tes missions</h1><p class="stat">${s(m.score, 'réussie')}</p>${erreur()}
    <div class="paper">${hd('h3', 'mot', 'Le mot à placer')}<p class="big">${esc(m.mot.mot)}</p>${mot}</div>
    <div class="paper ice-p">${hd('h3', 'signe', g.titre)}<p><b>Votre signe :</b> ${esc(g.signe)}</p><p><b>Ton mot de passe :</b> ${esc(g.motDePasse)}</p>
    ${g.reconnus.length ? `<p><b>Reconnu : ${g.reconnus.map(nom).join(', ')}.</b> ${esc(g.secret)}</p>` : ''}
    <form id="f-sign"><label for="i-sign">Mot de passe reçu</label><div class="row"><input type="text" id="i-sign" data-garde autocomplete="off" autocapitalize="characters" spellcheck="false"><button>Vérifier</button></div></form></div>
    ${hd('h2', 'ally', 'Alliance', !al.length && !m.envoyees.length)}
    ${offres(m)}
    ${al.map(i => `<div class="pers">${face(i)}<div><h3>${nom(i)}</h3><p>${m.allies[i] === 2 ? 'Trahison secrète' : 'Indices partagés'}</p></div>${m.allies[i] === 1 ? `<button class="line full" data-bet="${i}">${confirmer('t' + i, 'Trahir en secret', 'Confirmer la trahison')}</button>` : ''}</div>`).join('')}
    ${loyal ? '' : m.envoyees.length ? `<div class="row"><p style="flex:1;margin:0">Proposition envoyée à ${m.envoyees.map(nom).join(', ')}</p><button id="a-annuler">Annuler</button></div>` : possibles.length ? `<label for="i-ally">Proposer à</label><div class="row"><select id="i-ally" data-garde style="flex:1 1 100%">${possibles.map(p => `<option value="${p.id}">${nomJoue(p.id)}</option>`).join('')}</select><button class="ice" id="a-send">Proposer</button></div>` : ''}
    ${hd('h2', 'ruse', 'Tromperies et défis')}<ul>${m.missions.map((x, i) => chk('miss', i, x.texte, x.fait)).join('')}</ul>
    ${hd('h2', 'deno', 'Dénoncer un mot', !m.denonces.length)}
    ${libres.length ? `<form id="f-deno"><label for="i-dw">Un seul essai par personne</label><div class="row"><select id="i-dw" data-garde style="flex:1 1 100%">${libres.map(p => `<option value="${p.id}">${nomJoue(p.id)}</option>`).join('')}</select><input type="text" id="i-dm" data-garde aria-label="Le mot entendu" autocomplete="off" placeholder="Le mot entendu"><button class="ice">Dénoncer</button></div></form>` : '<p>Tous les essais sont faits</p>'}`;
  },
  enq: () => {
    const tete = `<h1 style="margin:24px 0 16px">L'enquête</h1><div class="seg two" role="group" aria-label="Partie de l'enquête">${[['ind', 'Indices'], ['car', 'Carnet']].map(([v, t]) => `<button data-sub="${v}" aria-pressed="${sub === v}">${t}</button>`).join('')}</div>`;
    if (sub === 'car') return tete + carnet();
    const m = E.moi, allie = Object.keys(m.allies).find(i => m.allies[i] === 1);
    const origine = i => i.partage ? `Versé au dossier par ${i.par ? nom(i.par) : "l'organisation"}` : i.trouve ? (allie || i.donne.length ? `Partagé avec ${[...new Set([...i.donne, ...(allie ? [allie] : [])])].map(nom).join(' et ')}` : "Tu ne l'as montré à personne") : `Reçu grâce à ton alliance avec ${nom(i.recu)}`;
    return `${tete}${E.sansCartes ? `<p>Des cartes t'arrivent au fil de la soirée. Celles des autres, il faut les leur demander.</p>${erreur()}` : `<form id="f-code"><label for="i-code">Mot de la carte</label><div class="row"><input type="text" id="i-code" data-garde autocapitalize="characters" autocomplete="off" spellcheck="false"><button class="ice">Entrer</button></div>${erreur()}</form>`}
    <h2>Indices</h2>${m.indices.length ? m.indices.map(i => `<div class="paper"><h3>${esc(i.titre)}</h3><p>${esc(i.texte)}</p>${(i.notes ?? []).map(n => `<p class="crayon">${K.marges[i.mot]?.includes(n) ? '' : '<b>Nouveau</b> '}Au crayon : « Demandez à ${esc(n)} »</p>`).join('')}<p class="dim">${origine(i)}${K.wrong[i.mot] ? '. Fausse piste.' : '.'}</p><div class="row">${i.partage ? '' : `<button class="go" style="flex:1 1 100%" data-share="${esc(i.mot)}">Montrer à tous</button>`}<button class="line" style="flex:1" data-wrong="${esc(i.mot)}">${K.wrong[i.mot] ? 'À garder' : 'Fausse piste ?'}</button><button class="line" style="flex:1" data-note="c|${esc(i.mot)}">Noter</button></div></div>`).join('') : '<div class="hole">Aucun indice</div>'}`;
  },
  table: () => `<h1 style="margin:24px 0 8px">Autour de la table</h1>
    ${autres().map(p => { const r = E.moi.relais[p.id]; return `<div class="pers">${face(p.id)}<div class="row"><div><h3>${esc(p.nom)}</h3><p>${esc(p.metier)}, ${esc(p.joueur)}. <span class="stat">${p.etat}</span></p></div><button data-note="who|${p.id}" aria-label="Noter sur ${esc(p.nom)}">Noter</button></div>
    ${r === undefined ? '' : `<div class="full ${r ? 'paper ice-p' : 'hole'}" style="margin-bottom:4px"><h3>${esc(E.depot)}</h3><p style="margin:0">${r ? esc(r) : 'Enveloppe scellée'}</p></div>`}
    ${avis(p.id)}</div>`; }).join('')}
    <h2>Pause</h2><button class="line" id="b-pause" style="width:100%">Faire une pause</button>
    <h2>Journal de la partie</h2>${journal(E.journal.slice().reverse())}`,
  acc: () => {
    if (E.fin) return V.fin();
    const m = E.moi, choix = pick ?? m.accuse;
    return `<h1 style="margin:24px 0 8px">${esc(E.question)}</h1>${E.ouvert ? '<p class="stat">Accuse pour lire le dénouement</p>' : ''}
    <div class="pick" role="group" aria-label="Suspects">${autres().map(p => `<button data-acc="${p.id}" aria-pressed="${choix === p.id}">${face(p.id)}${nom(p.id)}<small>${joue(p.id)}</small></button>`).join('')}</div>
    ${dossier(choix)}<label for="i-why">Ce qui t'a convaincu</label><textarea id="i-why" rows="3" placeholder="Un indice, un mensonge, un regard">${esc(K.why)}</textarea>${erreur()}
    <button class="go" id="b-seal">${m.accuse ? 'Modifier mon accusation' : 'Sceller mon accusation'}</button>${m.accuse ? `<p style="margin-top:14px">Accusation scellée : <b>${nom(m.accuse)}</b></p>` : ''}`;
  },
  fin: () => {
    const f = E.fin, k = f.coupables, bon = k.reduce((n, i) => n + (f.voix[i] ?? 0), 0), moi = E.moi, coupable = moi && k.includes(moi.id), ok = moi && k.includes(moi.accuse);
    return `${k.map((i, n) => `<div class="who" style="margin-top:28px">${face(i)}<div><h1 style="font-size:34px">${n ? 'Et' : "C'était"} ${nom(i)}</h1></div></div>`).join('')}
    <div class="paper ${coupable || ok ? 'ice-p' : ''}">${moi ? `<h3>${coupable ? (bon * 2 > f.total ? 'Tu as été démasqué' : "Tu t'en sors") : ok ? 'Tu avais raison' : moi.accuse ? `Tu accusais ${nom(moi.accuse)}` : "Tu n'as accusé personne"}</h3>` : ''}<p>${f.total ? `${s(bon, 'accusation')} sur ${f.total} ${bon > 1 ? 'visaient' : 'visait'} juste.` : "Personne n'a accusé."}${f.enAttente ? ` ${f.enAttente > 1 ? `${f.enAttente} joueurs n'ont` : "1 joueur n'a"} pas encore accusé : pas de spoiler.` : ''}</p></div>
    ${f.identites ? `<h2>Qui était qui</h2>${f.identites.map(identite).join('')}<p>Dans la liste, la victime était <b>${esc(f.mort)}</b>.${moi?.accuseMort ? (moi.accuseMort === f.mort ? ' Tu avais trouvé.' : ` Tu pensais à ${esc(moi.accuseMort)}.`) : ''}</p>` : ''}
    ${f.corbeau ? `<h2>Le corbeau</h2><p>C'était <b>${nom(f.corbeau.id)}</b>, avec ${s(f.corbeau.envoyees, 'message')}. ${f.corbeau.demasque ? 'La table a trouvé.' : 'La table ne l\'a pas démasqué.'}</p>` : ''}
    ${f.coups?.length ? `<h2>Les coups du coupable</h2>${f.coups.map(c => `<p>${c.qui ? `<b>${nom(c.qui)}</b>, ${c.type === 'image' ? 'faux souvenir' : 'objet glissé'}` : `<b>${esc(c.carte)}</b>, note au crayon`} : ${esc(c.texte)}</p>`).join('')}` : ''}
    <h2>Ce qui s'est passé</h2>${f.texte.map(t => `<p>${esc(t)}</p>`).join('')}
    <h2>Côté missions</h2>${f.scores.map(x => `<p><b>${nom(x.id)}</b> : ${s(x.n, 'réussie')}</p>`).join('')}${f.trahisons.map(x => `<p><b>${nom(x.de)}</b> a trahi son alliance avec <b>${nom(x.a)}</b>.</p>`).join('')}
    ${f.total ? `<h2>Les accusations</h2>${Object.entries(f.voix).sort((a, b) => b[1] - a[1]).map(([i, n]) => `<div class="pers">${face(i)}<div><h3>${nom(i)}</h3><p>${n} voix</p></div></div>`).join('')}` : ''}`;
  },
  orga: () => {
    const o = E.orga;
    return `<h1 style="margin:24px 0 8px">Organisation</h1>${guideOrganiser()}${retardataire()}
    <h2>Les joueurs</h2>${o.membres.filter(m => m.perso || m.id !== E.toi.id).map(m => `<div class="pers">${m.perso ? face(m.perso) : '<span class="face"></span>'}<div><h3>${esc(m.nom)}</h3><p>${m.perso ? `${nom(m.perso)}. ` : ''}${m.etat}${m.accuse ? ', a accusé' : ''}${m.enLigne ? '' : ', déconnecté'}</p></div>
      ${m.id === E.toi.id ? '' : `<div class="full row">${m.perso ? `<button style="flex:1" data-abs="${m.id}">${m.pause ? 'De retour' : 'Absent'}</button>` : ''}${E.essai && m.enLigne && m.perso ? `<a class="btn" style="flex:1" href="/p/${E.code}?comme=${m.id}" target="_blank">Son téléphone</a>` : `<button class="line" style="flex:1" data-acces="${m.id}">Nouveau téléphone</button>`}</div>`}${cles[m.id] ? `<div class="full paper"><p>Code d'accès, valable 30 min</p><p class="big">${cles[m.id]}</p></div>` : ''}</div>`).join('')}
    ${orgaCartes()}
    <h2>Table bloquée</h2><button class="ice" id="b-help" style="width:100%" ${o.reste ? '' : 'disabled'}>Révéler un indice à tous</button>${erreur()}
    <h2>Dénouement</h2><p>${s(o.scelles, 'accusation')} scellée${o.scelles > 1 ? 's' : ''} sur ${E.table.length}</p><button class="go" id="b-open" ${E.ouvert || !o.scelles ? 'disabled' : ''}>${E.ouvert ? 'Dénouement ouvert' : confirmer('fin', 'Ouvrir le dénouement', 'Confirmer, plus de retour possible')}</button>
    ${urgence()}
    ${E.moi ? '<p style="margin-top:20px"><button class="line" id="b-back" style="width:100%">Revenir à ma fiche</button></p>' : E.fin ? V.fin() : ''}`;
  },
};

const guideOrganiser = () => '<button class="line" data-guide="orga" style="width:100%;margin-bottom:12px">Mener la soirée</button>';

/* ---------- Cartes, côté organisateur ---------- */
/** À cacher dans la maison, ou données par l'app. Rien n'indique à qui elles vont. */
const orgaCartes = () => {
  const o = E.orga, c = o.cartes;
  if (!c) return `<h2>Enveloppes à cacher</h2><p class="soft">Sans les ouvrir</p><ul>${o.enveloppes.map((on, i) => chk('env', i, `Enveloppe ${i + 1}`, on)).join('')}</ul><a class="btn" href="/p/${E.code}/cartes" target="_blank">Cartes à imprimer</a>`;
  const n = Math.ceil(c.reste / 60000), quand = E.ouvert || !o.reste ? '' : c.suspendu ? 'Distribution en pause.' : E.scene && !E.scene.active ? 'La suite à la prochaine scène.' : `La suivante dans ${n > 1 ? `${n} min` : 'moins d\'une minute'}.`;
  return `<h2>Les cartes</h2><p>${c.donnees ? `${s(c.donnees, 'carte')} sur ${c.total} ${c.donnees > 1 ? 'sont arrivées' : 'est arrivée'} chez les joueurs` : `${c.total} cartes à donner`}. ${quand}</p>${quand ? `<div class="row"><button class="ice" style="flex:1" id="b-carte">En donner une</button><button class="line" style="flex:1" id="b-suspendre">${c.suspendu ? 'Reprendre' : 'Mettre en pause'}</button></div>` : ''}`;
};

/* ---------- Urgence ----------
   Des gestes pour débloquer la partie. Avant la fin, aucun n'apprend quoi que ce soit à un organisateur qui joue. */
const URGENCES = {
  lever: ["Trop d'attente", 'Lever toutes les attentes', 'lever', {}],
  reveil: ["Personne ne retrouve qui il est", 'Rendre tous leurs souvenirs', 'reveilTotal', {}],
  cartes: ['Des cartes sont perdues', 'Montrer toutes les cartes à tous', 'reveler', { tout: true }],
  tour: ['Il est temps de se dévoiler', 'Lancer le tour maintenant', 'tour', { on: true, force: true }],
  fin: ['Il faut terminer', 'Donner la solution à tous', 'denouement', { force: true }],
  abandon: ['Vous arrêtez là', 'Abandonner la partie', 'abandonner', {}] };
const ABANDON = 'Confirmer, la fermer pour tous sans la solution';
const urgence = () => {
  const o = E.orga, amn = estAmnesie(), oui = { lever: amn && !E.ouvert, reveil: amn && !E.ouvert, cartes: o.reste > 0 && !E.ouvert, tour: amn && o.tour && !o.tour.possible, fin: !E.pourTous, abandon: !E.ouvert };
  return `<details id="d-urgence" class="urgence"><summary>Urgence</summary>${Object.keys(URGENCES).filter(k => oui[k]).map(k => `<p>${k === 'cartes' && E.sansCartes ? "L'enquête n'avance pas" : URGENCES[k][0]}</p><button class="line" data-urgence="${k}">${confirmer('u' + k, URGENCES[k][1], k === 'fin' ? 'Confirmer, la partie sera finie' : k === 'abandon' ? ABANDON : 'Confirmer')}</button>`).join('')}
    <p><b>Un joueur est coincé ?</b> ${amn ? '« Envoyer un souvenir », à côté de son prénom.' : 'Révèle un indice à tous.'}</p><p><b>Un joueur est parti ?</b> « Absent », à côté de son prénom.</p><p><b>Un téléphone est perdu ?</b> « Nouveau téléphone », à côté du prénom. Si c'est le tien, ouvre la partie ailleurs et entre ton PIN, ou ta clé d'organisateur, comme code d'accès.</p></details>`;
};

/* ---------- Carnet ---------- */
const note = n => `<div class="note"><div class="row"><b>${esc(n.k)}</b><small>${heure(n.t)}</small></div><p>${esc(n.x)}</p>${n.who.length || n.q !== '' || n.c ? `<div class="refs">${n.who.filter(P).map(i => `<span>${face(i)}${prenom(i)}</span>`).join('')}${n.q !== '' ? `<span>${esc(E.questions[n.q])}</span>` : ''}${n.c && indice(n.c) ? `<span>${esc(indice(n.c).titre)}</span>` : ''}</div>` : ''}<div class="row"><button data-edit="${n.id}">Modifier</button><button data-del="${n.id}">${confirmer('n' + n.id, 'Effacer', 'Effacer pour de bon')}</button></div></div>`;
const { V: VA, WIZ: WIZA, hypothese, annonce } = amnesie({ E: () => E, K: () => K, choix: () => pick, choixMort: () => pickMort, choixCorbeau: () => pickCorbeau, cles: () => cles, esc, s, nom, face, autres, avis, chk, erreur, journal, dossier: i => dossier(i), confirmer, hd, heure, retardataire, offres, relire, guideOrganiser: () => guideOrganiser(), orgaCartes: () => orgaCartes(), fin: () => V.fin(), urgence: () => urgence(), P });
/** Au dénouement : le nom annoncé à la table, le nom adopté en secret, le vrai. */
const identite = x => {
  const dits = E.tours.annonces.filter(a => a.id === x.id).map(a => a.nom ?? 'Hors liste').filter((n, i, l) => n !== l[i - 1]);
  if (x.juste === undefined && !E.tours.annonces.length) return `<p><b>${nom(x.id)}</b> était ${esc(x.nom)}</p>`;
  const cases = [['Disait être', dits.map(esc).join(', puis ') || 'Rien dit'], ...(x.juste === undefined ? [] : [['Pensait être', esc(x.porte ?? 'Ne savait pas')]]), ['Était', `<b>${esc(x.nom)}</b>`]];
  return `<div class="qui"><h3>${nom(x.id)}</h3><dl>${cases.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
};
const estAmnesie = () => E?.mode === 'amnesie', etapes = () => estAmnesie() ? WIZA : WIZ;
const liste = (l, vide) => l.length ? l.slice().reverse().map(note).join('') : vide ? `<p class="soft">${vide}</p>` : '';
const tagsDe = i => TAGS.filter(t => K.tags[i]?.[t]);
const dossier = i => {
  if (!i) return '';
  const l = K.notes.filter(n => n.who.includes(i)), t = tagsDe(i);
  return `<div class="paper"><h3>Ton dossier sur ${nom(i)}</h3>${t.length ? `<p><b>${t.join(', ')}</b></p>` : ''}${l.length ? l.map(n => `<p>${esc(n.k)} : ${esc(n.x)}${n.c && indice(n.c) ? ` <small>(${esc(indice(n.c).titre)})</small>` : ''}</p>`).join('') : t.length ? '' : '<p>Aucune note</p>'}</div>`;
};
const CV = {
  gens: () => autres().map(({ id: i }) => {
    const l = K.notes.filter(n => n.who.includes(i)), o = open1 === i;
    return `<div class="pers">${face(i)}<div class="row"><div><h3>${nom(i)}</h3><p>${[joue(i), l.length ? s(l.length, 'note') : '', ...tagsDe(i)].filter(Boolean).join(', ')}</p></div><button data-open="${i}" aria-expanded="${o}" aria-label="${o ? 'Fermer' : 'Ouvrir'} la page de ${nom(i)}">${o ? 'Fermer' : 'Ouvrir'}</button></div>${o ? `<div class="full">${estAmnesie() ? hypothese(i) : ''}${avis(i)}<div class="chips" role="group" aria-label="Ce que tu as remarqué">${TAGS.map(t => `<button data-tag="${i}|${t}" aria-pressed="${!!K.tags[i]?.[t]}">${t}</button>`).join('')}</div>${liste(l, '')}<button class="line" style="width:100%" data-note="who|${i}">Noter</button></div>` : ''}</div>`;
  }).join(''),
  quest: () => `<p class="stat">${E.questions.filter((_, i) => K.goal[i]).length} sur ${E.questions.length} questions résolues</p>` + E.questions.map((t, i) => `<div class="step"><ul>${chk('goal', i, t, K.goal[i])}</ul><input type="text" id="ans-${i}" data-ans="${i}" aria-label="Ta réponse" placeholder="Ta réponse" autocomplete="off" value="${esc(K.ans[i] || '')}">${liste(K.notes.filter(n => n.q === i))}<button class="line" style="width:100%;margin-top:10px" data-note="q|${i}">Noter</button></div>`).join(''),
  liens: () => {
    // Au-delà de 8, le cercle devient un ovale en hauteur pour que les portraits ne se touchent pas.
    const c = E.table.map(p => p.id), grand = c.length > 8, H = grand ? 133 : 100, pos = Object.fromEntries(c.map((i, n) => { const a = n / c.length * 2 * Math.PI - Math.PI / 2; return [i, grand ? [50 + 41 * Math.cos(a), 65 + 54 * Math.sin(a)] : [50 + 39 * Math.cos(a), 48 + 38 * Math.sin(a)]]; })), L = K.links.filter(l => pos[l.a] && pos[l.b]);
    return `${from || L.length ? '' : '<p class="soft">Touche deux personnes</p>'}<div id="web" class="${grand ? 'dense' : ''}${c.length > 10 ? ' plein' : ''}"><svg viewBox="0 0 100 ${H}" aria-hidden="true"><defs>${Object.entries(LINKS).map(([k, [, f]]) => `<marker id="m-${k}" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0l6 3-6 3z" fill="${f}"/></marker>`).join('')}</defs>${L.map(l => { const [x, y] = pos[l.a], [u, v] = pos[l.b], d = Math.hypot(u - x, v - y), g = Math.min(11, d / 3) / d, dx = (u - x) * g, dy = (v - y) * g, ox = -(v - y) / d * 1.6, oy = (u - x) / d * 1.6; return `<path d="M${x + dx + ox} ${y + dy + oy}L${u - dx + ox} ${v - dy + oy}" stroke="${LINKS[l.k][1]}" stroke-width="1" marker-end="url(#m-${l.k})"/>`; }).join('')}</svg>${c.map(i => `<button data-web="${i}" aria-pressed="${from === i || to === i}" style="left:${pos[i][0]}%;top:${pos[i][1] / H * 100}%">${face(i)}<span>${prenoms(i)}</span></button>`).join('')}</div>
    ${from && to ? `<h3>${nom(from)}…</h3><div class="chips">${Object.entries(LINKS).map(([k, [t]]) => `<button data-link="${k}">${t}</button>`).join('')}</div><p>…${nom(to)}</p>` : from ? `<p><b>${nom(from)}</b>, et qui d'autre ?</p>` : ''}
    <ul>${K.links.map((l, n) => pos[l.a] && pos[l.b] ? `<li class="lk"><i style="background:${LINKS[l.k][1]}"></i><span>${nom(l.a)} <b>${LINKS[l.k][0]}</b> ${nom(l.b)}</span><button data-unlink="${n}" aria-label="Retirer ce lien">Retirer</button></li>` : '').join('')}</ul>`;
  },
  tout: () => liste(K.notes, 'Aucune note') };
const carnet = () => {
  const d = K.draft, k = E.moi.indices;
  return `${!comp && !d.x ? `<button class="go" id="n-new">Nouvelle note</button>${erreur()}` : `<form id="f-note" class="paper"><h3>${d.id ? 'Modifier la note' : 'Nouvelle note'}</h3><div class="chips" role="group" aria-label="Type de note">${KINDS.map(t => `<button type="button" data-kind="${t}" aria-pressed="${d.k === t}">${t}</button>`).join('')}</div>
  <textarea id="i-note" rows="2" aria-label="Ta note" placeholder="Ta note" maxlength="1000">${esc(d.x)}</textarea>
  <p class="lab">À propos de</p><div class="faces" role="group" aria-label="Personnes concernées">${autres().map(({ id: i }) => `<button type="button" data-who="${i}" aria-pressed="${d.who.includes(i)}">${face(i)}<span>${prenoms(i)}</span></button>`).join('')}</div>
  <label for="i-nq">Question</label><select id="i-nq"><option value="">Aucune</option>${E.questions.map((t, i) => `<option value="${i}" ${d.q === i ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
  ${k.length ? `<label for="i-nc" style="margin-top:12px">Indice</label><select id="i-nc"><option value="">Aucun</option>${k.map(i => `<option value="${esc(i.mot)}" ${d.c === i.mot ? 'selected' : ''}>${esc(i.titre)}</option>`).join('')}</select>` : ''}
  ${erreur()}<button class="go">${d.id ? 'Enregistrer' : 'Ajouter au carnet'}</button><button type="button" class="line" id="n-cancel" style="width:100%;margin-top:8px">Annuler</button></form>`}
  <div class="seg four" role="group" aria-label="Classer le carnet">${[['gens', 'Personnes'], ['quest', 'Questions'], ['liens', 'Liens'], ['tout', 'Tout']].map(([v, t]) => `<button data-view="${v}" aria-pressed="${view === v}">${t}</button>`).join('')}</div><section style="margin-top:16px">${CV[view]()}</section>`;
};

/* ---------- Affichage ---------- */
const TABS = [['moi', 'Moi', '<circle cx="12" cy="8" r="4"/><path d="M4 21q0-7 8-7t8 7"/>'], ['mis', 'Missions', '<path d="M3 6q9-4 18 0-1 13-9 14T3 6zM8 10h2M14 10h2M9 15q3-2 6 0"/>'], ['enq', 'Enquête', '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>'], ['table', 'Table', '<circle cx="8" cy="9" r="3"/><circle cx="17" cy="9" r="3"/><path d="M2 20q0-6 6-6t6 6M15 14q7-1 7 6"/>'], ['acc', 'Accuser', '<path d="M5 21V4h13l-3 4 3 4H5"/>']];
const poses = {};
/** Remplace le contenu seulement s'il a changé, en gardant la saisie et le focus. */
function poserHtml(el, html) {
  if (poses[el.id] === html) return;
  poses[el.id] = html;
  const ouverts = [...el.querySelectorAll('details[open]')].map(x => x.id);
  const gardes = [...el.querySelectorAll('[data-garde]')].map(x => [x.id, x.value]), a = document.activeElement;
  const cle = el.contains(a) && (a.id ? '#' + CSS.escape(a.id) : [...a.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}="${CSS.escape(x.value)}"]`)[0]);
  el.innerHTML = html;
  for (const id of ouverts) { const x = id && document.getElementById(id); if (x) x.open = true; }
  for (const [id, v] of gardes) { const x = document.getElementById(id); if (x && v && (x.tagName !== 'SELECT' || [...x.options].some(o => o.value === v))) x.value = v; }
  if (cle) el.querySelector(cle)?.focus({ preventScroll: true });
}
const barre = () => { if (E) { $('#etat').textContent = horsLigne ? 'Reconnexion…' : E.scene ? (E.scene.active ? `Scène ${E.scene.n}` : 'Entracte') : E.essai ? `Essai, ${E.toi.nom}` : E.titre; $('#etat').className = horsLigne ? 'hors' : ''; } };
/** Message bref, quand l'écran n'a pas de place prévue pour lui. */
let finBulle = 0;
const bulle = t => { const b = $('#bulle'); b.textContent = t; b.hidden = false; clearTimeout(finBulle); finBulle = setTimeout(() => { b.hidden = true; }, 5000); };
function draw(haut) {
  attente = false; if (msg) reponse = { texte: msg, fin: Date.now() + 6000 };
  const jeu = ecran === 'jeu' && E; if (jeu) suivreAlliances();
  document.title = E?.titre ?? infos?.titre ?? 'Enquête';
  $('#top').hidden = !E;
  barre();
  $('#b-orga').classList.toggle('signal', !!E?.orga?.tour?.possible); $('#b-orga').textContent = E?.orga?.tour?.possible ? 'Tour possible' : 'Organiser';
  $('#b-hide').hidden = !jeu || !E.moi; $('#b-orga').hidden = !jeu || !E.toi.orga || !E.moi;
  $('#nav').hidden = !jeu || !E.moi;
  if (jeu && E.moi) poserHtml($('#nav div'), TABS.map(([i, t, p]) => `<button data-tab="${i}" ${tab === i ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>${i === 'mis' && estAmnesie() ? 'Mémoire' : t}${i === (estAmnesie() ? 'moi' : 'mis') && E.moi.offres.length && !lie(E.moi) && !E.fin ? '<b class="point"><span>Une alliance t\'est proposée</span></b>' : ''}</button>`).join(''));
  poserHtml($('#main'), (jeu ? (estAmnesie() && VA[tab]) || V[tab] : V[ecran])());
  if (jeu && K && tab === 'acc' && finVue() > (K.fin ?? 0)) { K.fin = finVue(); noterCarnet(); }
  voile();
  if (haut) scrollTo(0, 0);
  // Le message a une place en haut de la page : si elle n'est pas à l'écran, il s'affiche en bulle.
  const vu = [...document.querySelectorAll('#main .err')].some(x => { const r = x.getBoundingClientRect(); return x.textContent && r.top >= 50 && r.bottom <= innerHeight - 70; });
  if (msg && (!$('#over').hidden || !vu)) bulle(msg);
}
const finVue = () => !E.ouvert ? 0 : E.fin ? 2 : 1;
const cleScene = () => `${E.scene.n}-${E.scene.active}`;
function voile() {
  const o = $('#over'), m = E?.moi; let h = '', mem = false, u;
  if (!E || !['salle', 'jeu'].includes(ecran)) h = '';
  else if (cache && m) h = `<h1>Écran caché</h1><button class="go" id="o-close">Reprendre</button>`;
  else if (guide) { const n = guide.n, l = ecransGuide(), z = l.length; h = `<div class="prog" role="img" aria-label="Étape ${n + 1} sur ${z}">${l.map((_, i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div><div class="wiz">${l[n]}</div><div class="row">${n ? '<button class="line" id="g-prev">Retour</button>' : ''}<button class="go" id="g-next" style="flex:1;width:auto">${n < z - 1 ? 'Suivant' : "J'ai compris"}</button></div>${n < z - 1 ? '<button id="g-skip" class="skip">Passer</button>' : ''}`; }
  else if (!m || ecran !== 'jeu') h = '';
  else if (wiz !== null) { const n = wiz, W = etapes(), z = W.length; h = `<div class="prog" role="img" aria-label="Étape ${n + 1} sur ${z}">${W.map((_, i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div><div class="wiz">${W[n](m)}</div><div class="row">${n ? '<button class="line" id="w-prev">Retour</button>' : ''}<button class="go" id="w-next" style="flex:1;width:auto">${!n ? 'Découvrir' : n < z - 1 ? 'Suivant' : 'Commencer'}</button></div>${n < z - 1 ? '<button id="w-skip" class="skip">Passer</button>' : ''}`; }
  else if (m.pause) h = `<h1>Tu es en pause</h1><button class="go" id="o-resume">Reprendre la partie</button>`;
  else if (m.resume) h = `<h1>Pendant ton absence</h1>${m.resume.length ? journal(m.resume) : "<p>Il ne s'est rien passé.</p>"}<button class="go" id="o-recap" style="margin-top:20px">Continuer</button>`;
  else if (tab !== 'orga' && tab !== 'acc' && finVue() > (K.fin ?? 0)) { mem = true; h = `<h1>Le dénouement est ouvert</h1><p>${E.fin ? 'Viens lire ce qui s\'est passé.' : 'Accuse quelqu\'un pour le lire.'}</p><button class="go" id="o-fin">${E.fin ? 'Lire la fin' : 'Accuser'}</button>`; }
  // Même écran pour tous les souvenirs : une couleur différente trahirait le coupable aux voisins.
  else if (tab !== 'orga' && E.scene && cleScene() !== '1-true' && K.scene !== cleScene()) { mem = E.scene.active; h = E.scene.active ? `<h1>Scène ${E.scene.n}</h1><p>Le jeu reprend. Reprends ton rôle.</p><button class="go" id="o-scene">J'y suis</button>` : `<h1>Entracte</h1><p>Redeviens toi-même. Les attentes sont suspendues. Tu peux encore entrer un mot entendu.</p><button class="go" id="o-scene">Compris</button>`; }
  else if (tab !== 'orga' && !E.fin && E.tours?.active && (K.tour ?? 0) < E.tours.n && !E.tours.fait && !E.tours.complet) { mem = true; h = `<h1>Qui ose se dévoiler ?</h1><p>${E.tours.dernier ? 'Avant les accusations, chacun dit à la table qui il est.' : E.tours.n === 1 ? 'Deux personnes au plus disent à la table qui elles sont.' : 'Ceux qui le veulent disent à la table qui ils sont.'}</p><p><b>Tu peux te tromper, ou mentir.</b></p><button class="go" id="o-devoiler">Choisir un nom</button><button class="skip" id="o-tour">${E.tours.dernier ? 'Plus tard' : 'Me taire'}</button>`; }
  else if (tab !== 'orga' && !E.fin && (u = E.tours?.annonces.slice(K.annonces ?? 0).filter(a => a.id !== m.id))?.length) { mem = true; h = `<h1>À la table</h1>${u.map(a => `<p><b>${nom(a.id)}</b> ${annonce(a)}.</p>`).join('')}<p>Une question à poser ? À voix haute.</p><button class="go" data-annonces="${E.tours.annonces.length}">Continuer</button>`; }
  else if (tab !== 'orga' && (u = m.lettres?.findIndex(x => !x.lu)) >= 0) { mem = true; h = `<h1>Une lettre anonyme</h1><p>${esc(m.lettres[u].texte)}</p><p><b>Le corbeau</b></p><button class="go" data-lettre="${u}">Garder ça pour moi</button>`; }
  else if (tab !== 'orga' && (u = m.poche?.findIndex(x => !x.lu)) >= 0) { mem = true; h = `<h1>Dans ta poche</h1><h3 style="margin-bottom:12px">${esc(m.poche[u].objet)}</h3><p>${esc(m.poche[u].idee)}</p>${m.poche[u].doute ? `<p>${esc(m.poche[u].doute)}</p>` : ''}<button class="go" data-objet="${u}">Garder ça pour moi</button>`; }
  else if (tab !== 'orga' && (u = m.montres?.findIndex(x => !x.lu)) >= 0) { mem = true; h = `<h1>${nom(m.montres[u].de)} te montre un objet</h1><p>${esc(m.montres[u].objet)}</p>${m.montres[u].texte ? `<p>${esc(m.montres[u].texte)}</p>` : ''}<button class="go" data-montre="${u}">J'ai vu</button>`; }
  else if (tab !== 'orga' && (u = offreNouvelle(m)) !== undefined) { mem = true; h = `<h1>${nom(u)} te propose une alliance</h1>${P(u).joueur ? `<p>${joue(u)}</p>` : ''}<p>${RULES[estAmnesie() ? 'pacte' : 'ally']}</p><button class="go" data-yes="${u}">Accepter</button><button class="line" data-no="${u}" style="width:100%;margin-top:8px">Refuser</button><button class="skip" data-plustard="${u}">Plus tard</button>`; }
  else if (tab !== 'orga' && (u = cartesNouvelles(m)).length) { mem = true; h = `<h1>${u.length > 1 ? 'Des cartes te viennent' : 'Une carte te vient'} de ${nom(u[0].recu)}</h1>${u.map(i => `<h3 style="margin-bottom:12px">${esc(i.titre)}</h3><p>${esc(i.texte)}</p>`).join('')}<button class="go" data-venues>C'est lu</button>`; }
  else if (tab !== 'orga' && !E.fin && (u = m.cartes?.length && indice(m.cartes[0]))) { mem = true; h = `<h1>Tu trouves une carte</h1><h3 style="margin-bottom:12px">${esc(u.titre)}</h3><p>${esc(u.texte)}</p><button class="go" data-carte="${esc(u.mot)}">Garder ça pour moi</button><button class="skip" data-montrecarte="${esc(u.mot)}">Montrer à tous</button>`; }
  else if (tab !== 'orga' && (u = m.souvenirs.find(x => !x.lu))) { mem = true; h = `<h1>Un souvenir te revient</h1><h3 style="margin-bottom:12px">${esc(u.titre)}</h3><p>${esc(u.texte)}</p>${u.coupable ? '<p><b>À partir de maintenant, mens.</b></p>' : ''}<button class="go" data-mem="${esc(u.id)}">Garder ça pour moi</button>`; }
  const avant = o.hidden, change = poses.over !== (h ? `<div>${h}</div>` : '');
  o.className = mem ? 'mem' : ''; poserHtml(o, h ? `<div>${h}</div>` : ''); o.hidden = !h; document.body.style.overflow = h ? 'hidden' : '';
  $('#top').inert = $('#main').inert = $('#nav').inert = !!h;
  if (h && (avant || change)) { o.scrollTop = 0; ecranLe = Date.now(); }
}

/* Une mise à jour venue d'ailleurs ne doit ni fermer le clavier ni avaler un appui : on attend la fin du geste ou de la saisie. */
let attente = false, doigt = false;
const saisie = () => { const a = document.activeElement; return !!a?.matches('input[type=text],textarea,select') && !!a.closest('#main'); };
const pousse = () => { if (doigt || saisie()) { attente = true; barre(); } else draw(); };
document.addEventListener('pointerdown', () => { doigt = true; }, true);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => setTimeout(() => { doigt = false; if (attente) pousse(); }, 80), true);
document.addEventListener('focusout', () => setTimeout(() => { if (attente) pousse(); }, 120));

/* ---------- Actions ---------- */
/** Les notes au crayon vues pendant cette visite ne seront plus « Nouveau » à la suivante. */
function lireNotes() {
  for (const i of E.moi?.indices ?? []) if (i.notes?.length > (K.marges[i.mot]?.length ?? 0)) { K.marges[i.mot] = i.notes; noterCarnet(); }
}
const vider = id => { const x = $(id); if (x) x.value = ''; };
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.id, v = id => $(id)?.value.trim() ?? '';
  oublierReponse(); sur = null;
  if (f === 'f-code-partie') { if (v('#i-partie')) location.href = '/p/' + encodeURIComponent(v('#i-partie').toUpperCase()); return; }
  if (f === 'f-creer') {
    try { const r = await requete('/api/parties', { scenario: v('#i-hist'), nom: v('#i-nom'), cle: v('#i-cle'), joue: $('#i-joue').checked, essai: $('#i-essai').checked }); location.href = '/p/' + r.code; }
    catch (x) { $('#f-creer .err[role=status]').textContent = x.message; }
    return;
  }
  if (f === 'f-histoire') {
    const err = $('#f-histoire .err'), x = $('#i-fichier').files[0];
    if (!x) { err.textContent = 'Choisis le fichier.'; return; }
    try { const r = await requete('/api/histoires', { contenu: await x.text(), cle: v('#i-cle2') }, { delai: 60_000 }); accueil = await requete('/api/scenarios'); installer = false; document.activeElement?.blur(); msg = `« ${r.titre} » est installée.`; draw(); msg = ''; }
    catch (z) { err.textContent = z.message; }
    return;
  }
  if (f === 'f-join' || f === 'f-acces') {
    try { await requete(`/api/parties/${CODE}/${f === 'f-join' ? 'rejoindre' : 'acces'}`, f === 'f-join' ? { nom: v('#i-name') } : { cle: v('#i-acces') }); document.activeElement?.blur(); await charger(); draw(1); }
    catch (x) { $('#f-join .err').textContent = x.message; }
    return;
  }
  if (f === 'f-code' && await agir('indice', { mot: v('#i-code') })) vider('#i-code');
  if (f === 'f-entendre') { if (!v('#i-quia')) msg = 'Choisis qui a dit ce mot.'; else if (await agir('entendre', { mot: v('#i-entendu'), qui: v('#i-quia') })) vider('#i-entendu'); }
  if (f === 'f-corbeau' && await agir('corbeau', { nom: v('#i-cnom'), texte: v('#i-ctexte') })) { vider('#i-ctexte'); vider('#i-cnom'); }
  if (f === 'f-devoiler') { const n = v('#i-devoiler'); if (!n) msg = 'Choisis un nom.'; else if (await agir('devoiler', { nom: n === '-' ? null : n })) { K.tour = E.tours.n; noterCarnet(); } }
  if (f === 'f-nom') { const n = v('#i-monnom'); if (n) await agir('nommer', { nom: n === '-' ? null : n }); else msg = 'Choisis un nom.'; }
  if (f === 'f-sign' && await agir('signe', { mot: v('#i-sign') })) vider('#i-sign');
  if (f === 'f-deno' && await agir('denoncer', { qui: v('#i-dw'), mot: v('#i-dm') })) vider('#i-dm');
  if (f === 'f-note') {
    const d = K.draft;
    if (!d.x.trim()) msg = 'Écris quelques mots.';
    else { const o = d.id && K.notes.find(n => n.id === d.id); if (o) Object.assign(o, d); else K.notes.push({ ...d, id: Date.now(), t: Date.now() }); K.draft = blank(); comp = false; msg = 'Noté'; noterCarnet(); }
  }
  draw();
  if (['f-sign', 'f-deno', 'f-entendre', 'f-nom'].includes(f) && msg) $('#main .err')?.scrollIntoView({ block: 'center' });
  msg = '';
});
document.addEventListener('input', e => {
  const t = e.target; if (!K) return;
  if (t.id === 'i-note') K.draft.x = t.value; else if (t.dataset.ans) K.ans[t.dataset.ans] = t.value; else if (t.id === 'i-why') K.why = t.value; else return;
  noterCarnet();
});
document.addEventListener('change', async e => {
  const t = e.target, d = t.dataset;
  // Une liste qui garde le focus bloquerait les mises à jour de l'écran.
  if (t.tagName === 'SELECT') t.blur();
  if (d.chk) {
    const [g, i] = d.chk.split('|');
    if (g === 'goal') { K.goal[i] = t.checked; noterCarnet(); }
    else { const ok = await agir(g === 'env' ? 'enveloppe' : 'mission', { i: +i, fait: t.checked, on: t.checked }); if (!ok) t.checked = !t.checked; }
    draw(); msg = '';
  } else if (t.id === 'i-nq') { K.draft.q = t.value === '' ? '' : +t.value; noterCarnet(); }
  else if (d.hypo) { K.noms[d.hypo] = t.value; noterCarnet(); }
  else if (t.id === 'i-mort') pickMort = t.value;
  else if (t.id === 'i-corbeau') pickCorbeau = t.value;
  else if (t.id === 'i-nc') { K.draft.c = t.value; noterCarnet(); }
});
async function inviter() {
  try { await navigator.share({ title: 'Une enquête t\'attend', text: `Entre ton prénom pour rejoindre la partie. Code : ${E.code}`, url: lien() }); }
  catch (e) { if (e.name !== 'AbortError') await copier(); }
}
async function copier() {
  const url = lien();
  try { await navigator.clipboard.writeText(url); bulle('Lien copié'); } catch { lienVisible = true; }
}
/* Double appui : juste après un appui, le même endroit peut porter un autre bouton, ou le même avec un autre sens. Cet appui-là ne compte pas. */
const DOUBLE = 600;
let appui = null, ecranLe = 0;
const sens = b => b.outerHTML + (b.closest('#over') ? poses.over : '');
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const t = Date.now(), proche = appui && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) < 24;
  if ((b.closest('#over') && t - ecranLe < 400) || (proche && t - appui.t < DOUBLE && sens(b) !== appui.sens)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  appui = { x: e.clientX, y: e.clientY, t, sens: sens(b) };
}, true);
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || (b.type === 'submit' && b.form)) return;
  const d = b.dataset; let haut = 0, note = false; const avant = sur; sur = null; oublierReponse(); $('#bulle').hidden = true;
  // Premier appui : le bouton demande confirmation. Second appui : on agit.
  const certain = cle => { if (avant === cle) return true; sur = cle; return false; };
  if (d.tab) { if (tab === 'enq' && sub === 'ind') lireNotes(); tab = d.tab; help = null; pick = null; haut = 1; }
  else if (d.cle) { const c = $('#' + d.cle); c.inputMode = 'text'; c.classList.remove('pin'); c.value = ''; b.hidden = true; const l = $(`label[for=${d.cle}]`); l.textContent = "Clé d'organisateur"; c.focus(); return; }
  else if (d.share) await agir('partager', { mot: d.share });
  else if (d.wrong) { K.wrong[d.wrong] = !K.wrong[d.wrong]; note = true; }
  else if (d.help) help = help === d.help ? null : d.help;
  else if (d.guide) ouvrirGuide(d.guide === 'orga');
  else if (d.sub) { sub = d.sub; haut = 1; }
  else if (d.view) view = d.view;
  else if (d.kind) { K.draft.k = d.kind; note = true; }
  else if (d.who) { const w = K.draft.who; K.draft.who = w.includes(d.who) ? w.filter(i => i !== d.who) : [...w, d.who]; note = true; }
  else if (d.note) {
    const k = d.note.slice(0, d.note.indexOf('|')), v = d.note.slice(k.length + 1);
    if (K.draft.id || !K.draft.x) K.draft = blank();
    if (k === 'who') { if (!K.draft.who.includes(v)) K.draft.who.push(v); } else K.draft[k] = k === 'q' ? +v : v;
    tab = 'enq'; sub = 'car'; comp = true; haut = 1; note = true;
  }
  else if (d.edit) { K.draft = structuredClone(K.notes.find(n => n.id === +d.edit)); comp = true; haut = 1; note = true; }
  else if (d.del) { if (certain('n' + d.del)) { K.notes = K.notes.filter(n => n.id !== +d.del); if (K.draft.id === +d.del) K.draft = blank(); note = true; } }
  else if (d.open) open1 = open1 === d.open ? null : d.open;
  else if (d.tag) { const [i, t] = d.tag.split('|'); (K.tags[i] ??= {})[t] = !K.tags[i][t]; note = true; }
  else if (d.web) { if (from === d.web || to) { from = from === d.web ? null : d.web; to = null; } else if (!from) from = d.web; else to = d.web; }
  else if (d.link) { K.links = K.links.filter(l => !(l.a === from && l.b === to)); K.links.push({ a: from, b: to, k: d.link }); from = to = null; note = true; }
  else if (d.unlink) { K.links.splice(+d.unlink, 1); note = true; }
  else if (d.mark) { const [i, v] = d.mark.split('|'); K.mark[i] = v; note = true; }
  else if (d.acc) pick = d.acc;
  else if (d.phrase) $('#i-ctexte').value = d.phrase;
  else if (d.objet) await agir('objetLu', { i: +d.objet });
  else if (d.montre) await agir('objetLu', { i: +d.montre, montre: true });
  else if (d.montrer) { const q = $(`#i-montre-${d.montrer}`).value; if (q) await agir('montrer', { i: +d.montrer, qui: q }); else msg = 'Choisis à qui le montrer.'; }
  else if (d.coup) {
    const c = $(`#i-c-${d.coup}`).value, q = $(`#i-q-${d.coup}`).value;
    if (!c || !q) msg = 'Fais les deux choix.'; else await agir('saboter', d.coup === 'note' ? { coup: 'note', mot: c, nom: q } : { coup: d.coup, n: +c, qui: q });
  }
  else if (d.annonces) { K.annonces = +d.annonces; note = true; }
  else if (d.lettre) await agir('lettreLue', { i: +d.lettre });
  else if (d.face) await agir('face', { qui: d.face });
  else if (d.nonface) await agir('refuserFace', { qui: d.nonface });
  else if (d.urgence) { if (certain('u' + d.urgence)) { const [, , type, donnees] = URGENCES[d.urgence]; if (await agir(type, donnees)) bulle(msg ||= "C'est fait"); } }
  else if (d.aider) { if (certain('a' + d.aider)) await agir('aider', { id: d.aider }); }
  else if (d.plustard) { K.offresVues.push(d.plustard); note = true; }
  else if (d.venues !== undefined) { K.cartesVues = [...new Set([...K.cartesVues, ...cartesNouvelles(E.moi).map(i => i.mot)])]; note = true; }
  else if (d.yes) await agir('accepter', { qui: d.yes });
  else if (d.no) await agir('refuser', { qui: d.no });
  else if (d.bet) { if (certain('t' + d.bet)) await agir('trahir', { qui: d.bet }); }
  else if (d.abs) await agir('absent', { id: d.abs, on: !E.orga.membres.find(m => m.id === d.abs).pause });
  else if (d.acces) { const r = await agir('acces', { id: d.acces }); if (r) cles = { [r.acces.id]: r.acces.cle }; }
  else if (d.retirer) { if (certain('r' + d.retirer)) await agir('retirer', { id: d.retirer }); }
  else if (d.carte) await agir('carteLue', { mot: d.carte });
  else if (d.montrecarte) await agir('partager', { mot: d.montrecarte });
  else if (d.mem) await agir('lu', { id: estAmnesie() ? +d.mem : d.mem });
  else switch (b.id) {
    case 'b-hide': cache = cacheGarde(true); break; case 'o-close': cache = cacheGarde(false); break;
    case 'b-orga': tab = 'orga'; haut = 1; break; case 'b-back': tab = 'moi'; haut = 1; break;
    case 'b-creer': creer = true; break; case 'b-inviter': await inviter(); break; case 'b-copier': await copier(); break;
    case 'b-fictif': await agir('fictif'); break; case 'b-installer': installer = true; break; case 'o-scene': K.scene = cleScene(); note = true; break;
    case 'b-place': if (certain('place')) await agir('place'); break;
    case 'b-tour': await agir('tour', { on: !E.tours.active }); break;
    case 'o-fin': K.fin = finVue(); note = true; tab = 'acc'; haut = 1; break;
    case 'o-tour': K.tour = E.tours.n; note = true; break; case 'o-devoiler': K.tour = E.tours.n; note = true; tab = 'table'; haut = 1; break;
    case 'b-scene': if (await agir('scene', { on: !E.scene.active }) && K) { K.scene = cleScene(); note = true; } break;
    case 'f-annuler': await agir('annulerFace'); break; case 'b-launch': await agir('lancer', { attendus: +($('#i-attendus')?.value ?? 0), scenes: $('#i-deroule')?.value === 'scenes', sansCartes: +$('#i-cartes').value }); break;
    case 'g-next': if (++guide.n >= ecransGuide().length) fermerGuide(); break; case 'g-prev': guide.n--; break; case 'g-skip': fermerGuide(); break;
    case 'w-next': wiz++; if (wiz >= etapes().length) { wiz = null; tab = 'moi'; haut = 1; } break;
    case 'w-prev': wiz--; break; case 'w-skip': wiz = null; break; case 'w-again': wiz = 1; break;
    case 'n-new': comp = true; break; case 'n-cancel': K.draft = blank(); comp = false; note = true; break;
    case 'w-ok': await agir('motPlace'); break;
    case 'a-send': await agir('proposer', { qui: $('#i-ally').value }); break; case 'a-annuler': await agir('annulerOffre'); break;
    case 'b-pause': await agir('pause', { on: true }); break; case 'o-resume': await agir('pause', { on: false }); break; case 'o-recap': await agir('resumeLu'); break;
    case 'b-carte': await agir('carte'); break; case 'b-suspendre': await agir('suspendre', { on: !E.orga.cartes.suspendu }); break;
    case 'b-help': await agir('reveler'); break;
    case 'b-open': if (certain('fin')) await agir('denouement'); break;
    case 'b-seal': if (!(pick ?? E.moi.accuse)) msg = "Choisis d'abord un suspect."; else if (await agir('accuser', { qui: pick ?? E.moi.accuse, pourquoi: K.why, ...(estAmnesie() ? { mort: (pickMort ?? E.moi.accuseMort) || null, corbeau: (pickCorbeau ?? E.moi.accuseCorbeau) || null } : {}) })) { pick = null; haut = E.ouvert; } break;
    default: return;
  }
  // La découverte est finie dès qu'on la termine ou qu'on la passe.
  if (['w-next', 'w-skip'].includes(b.id) && wiz === null && E.moi && !E.moi.decouvert) { decouverte = E.moi.decouvert = true; draw(haut); await agir('decouvert'); }
  if (note) noterCarnet();
  // Un geste envoyé au serveur peut changer l'écran après coup : le délai repart de là.
  if (appui) appui.t = Date.now();
  draw(haut); msg = '';
});
setInterval(() => { if ((E?.moi?.mot?.etat === 'encours' && tab === 'mis') || (E?.mode === 'amnesie' && [E.moi?.saisie, E.moi?.nomApres, E.moi?.faceApres, E.moi?.corbeau?.reste, E.moi?.sabotage?.reste].some(f => f > Date.now()))) pousse(); }, 20_000);

/* ---------- Départ ---------- */
draw();
if (CODE) { if (location.pathname !== `/p/${CODE}`) history.replaceState(null, '', `/p/${CODE}${location.search}`); charger(); }
else requete('/api/scenarios').then(r => { accueil = r; }, e => { msg = e.message; }).then(pousse);
