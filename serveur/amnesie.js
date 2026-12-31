// Mode amnésie : personne ne sait qui il est. Mêmes principes que partie.js, et la même règle d'or :
// vue() est la seule porte de sortie. Les autres y figurent sous leur prénom de joueur, jamais sous leur personnage.
import { refuser, exiger, membre, noter, melanger, carnet } from './commun.js';
import { randomInt } from 'node:crypto';
import { normaliser } from './scenario.js';

const MIN = 60_000, MOTS_DEPART = 3, ESSAIS = 3, LETTRE = 140, CHANGEMENTS = 3;
/** Attentes imposées. Dans une partie d'essai, elles sont ramenées à 15 secondes. */
export const delais = P => P.essai ? { saisie: 15_000, nom: 15_000, face: 15_000, lettre: 15_000, coup: 15_000 } : { saisie: 5 * MIN, nom: 10 * MIN, face: 10 * MIN, lettre: 10 * MIN, coup: 10 * MIN };
const attente = ms => ms > MIN ? `${Math.ceil(ms / MIN)} min` : `${Math.ceil(ms / 1000)} s`;

/* ---------- Soirée en scènes ----------
   P.scenes n'existe que si l'organisateur a choisi ce déroulé. Pendant un entracte, l'heure du jeu s'arrête : toutes les attentes se figent. */
export const entracte = P => !!P.scenes && !P.scenes.active;
export const ici = (P, t) => entracte(P) ? Math.min(t, P.scenes.depuis) : t;
const horsEntracte = P => exiger(!entracte(P), "C'est l'entracte. Attends la prochaine scène.");

/** « L'Étoiles » et « etoile » sont le même mot. */
export const cleMot = v => normaliser(v).replace(/^(?:(?:LE|LA|LES|UN|UNE|DES|DU)\s+|[LD]['’]\s*)/, '').replace(/[^A-Z0-9]/g, '').replace(/(.{2})[SX]$/, '$1');

/* ---------- Lecture de l'état ---------- */
const fiche = (P, id) => P.histoire.personnages.find(p => p.id === id);
const table = P => P.membres.filter(m => m.perso);
const tenu = (P, id) => (typeof id === 'string' && table(P).find(m => m.id === id)) || refuser("Cette personne n'est pas dans la partie.");
const indice = (P, mot) => P.histoire.indices.find(i => i.mot === mot);
const estPartage = (P, mot) => P.partages.some(s => s.mot === mot);
const connus = (P, m) => P.histoire.indices.map(i => i.mot).filter(x => m.trouves.includes(x) || estPartage(P, x) || Object.hasOwn(m.recus, x));
const loyalA = m => Object.keys(m.allies).find(a => m.allies[a] === 1);
const souvenirs = (P, m) => { if (!m.nomTrouve) return []; const k = connus(P, m); return fiche(P, m.perso).souvenirs.filter(s => s.besoin.every(b => k.includes(b))); };
/** Les souvenirs dans l'ordre où ils sont revenus. Leur rang sert de nom au téléphone : leur vrai identifiant peut dire de qui ils viennent. */
const revenus = (P, m) => { const l = souvenirs(P, m).map(s => s.id), vus = (m.revenus ?? []).filter(id => fiche(P, m.perso).souvenirs.some(s => s.id === id)); return [...vus, ...l.filter(id => !vus.includes(id))]; };
/** À appeler après chaque action, pour qu'un souvenir plus récent ne prenne jamais le rang d'un ancien. */
export const retenirSouvenirs = P => { for (const m of table(P)) m.revenus = revenus(P, m); };
const lien = (P, a, b) => P.histoire.liens.find(l => l.entre.includes(a) && l.entre.includes(b)) ?? null;
/** 3 : cœur. 2 : voisin. 1 : trompeur. 0 : pas un mot de ce souvenir. */
const effet = (s, cle) => s.coeur.some(x => cleMot(x) === cle) ? 3 : s.voisins.some(x => cleMot(x) === cle) ? 2 : (s.trompeurs ?? []).some(x => cleMot(x.mot) === cle) ? 1 : 0;
const net = i => i.crans >= 3;
const estCorbeau = (P, m) => m.perso === P.corbeau;
/** Les lettres reçues par ce joueur. Leur rang est propre à lui : un rang commun dirait combien d'autres en ont reçu. */
const lettresDe = (P, m) => { if (nomLibre(P)) return (m.courrier ?? []).map(c => ({ ...P.lettres[c.k], lu: c.lu })); const n = nomJuste(fiche(P, m.perso)); return n ? (P.lettres ?? []).filter(l => l.a === n) : []; };
const saitCoupable = (P, m) => souvenirs(P, m).some(s => s.coupable && m.lus.includes(s.id));
const missionsDe = (P, m) => {
  if (!m.nomTrouve) return [];
  // Celles du corbeau avant celle du coupable : les missions sont cochées par rang, un rang ne doit jamais bouger.
  return [...fiche(P, m.perso).missions, ...(estCorbeau(P, m) ? P.histoire.corbeau.missions : []), ...(saitCoupable(P, m) && P.histoire.missionCoupable ? [P.histoire.missionCoupable] : [])];
};
/** Les noms de la liste : toujours deux de plus que de rôles, même si un intrus joue. */
export function liste(P) {
  const H = P.histoire, roles = P.roles.map(id => fiche(P, id)), inscrits = roles.filter(c => !c.horsListe).map(c => c.nom);
  const absents = H.absents.slice(0, Math.max(1, roles.length + 1 - inscrits.length)).map(a => a.nom);
  return [...inscrits, H.mort.nom, ...absents].sort((a, b) => a.localeCompare(b, 'fr'));
}
const nomJuste = c => c.horsListe ? null : c.nom;
/* Avec « nomLibre », on porte le nom qu'on croit être le sien. Seuls le nom et la vie affichés en dépendent : tout le reste vient du vrai personnage,
   et rien, ni réponse, ni score, ni commande de l'organisateur, ne dit avant le dénouement si le nom est juste. */
const nomLibre = P => !!P.histoire.nomLibre;
const nomPorte = (P, m) => nomLibre(P) ? m.nomPorte ?? null : nomJuste(fiche(P, m.perso));
const vieDe = (P, nom) => nom === null ? P.histoire.bioHorsListe : [...P.histoire.personnages, P.histoire.mort, ...P.histoire.absents].find(x => x.nom === nom).bio;
/** Le premier à prendre un nom reçoit les lettres qui attendaient ce nom. */
const releverCourrier = (P, m) => (P.lettres ?? []).forEach((l, k) => { if (l.a === m.nomPorte && !l.remise) { l.remise = true; m.courrier.push({ k, lu: false }); } });
const texteDe = (P, x) => String(x).replace(/\{(tic|objet):([a-z0-9-]+)\}/g, (_, quoi, id) => {
  const n = P.signes[id]?.[quoi]; return n === undefined ? '' : P.histoire[quoi === 'tic' ? 'tics' : 'objets'][n].autre;
});
const score = (P, m, fin = false) => (m.nomTrouve && (!nomLibre(P) || (fin && nomPorte(P, m) === nomJuste(fiche(P, m.perso)))) ? 1 : 0) + missionsDe(P, m).filter((_, i) => m.missions[i]).length + Object.values(m.faces).filter(v => v === 'lien').length;
const etatJoueur = m => m.pause ? 'En pause' : !m.decouvert ? 'Se réveille' : 'En jeu';

/* ---------- Poches et coups du coupable ----------
   Un objet glissé ne doit se distinguer en rien d'une trouvaille sans « doute » propre : même file d'attente, mêmes moments, même vue. */
/** objets : trouvés, dans l'ordre. file : à trouver au prochain événement. faits : souvenirs déjà fouillés. */
const poche = m => m.poche ??= { objets: [], file: [], faits: [], montres: [], leurre: null };
const contenu = (P, o) => o.s ? fiche(P, o.perso).identite.find(s => s.id === o.s).trouvaille : P.histoire.sabotage.objets[o.n];
/** Un événement quelconque (mot, carte, nom, face-à-face) fait apparaître un objet en attente. */
const fouiller = m => { const p = poche(m); if (!p.file.length) return false; p.objets.push({ ...p.file.shift(), lu: false }); return true; };
/** Un souvenir touché livre son objet. La moitié des objets sans « doute » propre attendent l'événement suivant, comme les objets glissés. */
const trouver = (P, m, s) => {
  const p = poche(m); if (!s.trouvaille || p.faits.includes(s.id)) return false;
  p.faits.push(s.id); const o = { s: s.id, perso: m.perso };
  if (!s.trouvaille.doute && P.histoire.sabotage && randomInt(2)) { p.file.push(o); return false; }
  p.objets.push({ ...o, lu: false }); return true;
};
/** Part des cartes versées au dossier commun. */
const avancee = P => P.partages.length / P.histoire.indices.length;
const DOUTE = "Rien dans ta vie n'explique cet objet. Rien ne t'innocente non plus.";
const STADES = { image: 0, objet: 0.5, note: 0.75 };
/** Les notes en marge d'une carte. Celles de l'histoire arrivent au stade où le coupable peut en écrire. */
const notesDe = (P, i, stade) => {
  const mienne = i.marge && stade >= STADES.note ? [...P.histoire.personnages, P.histoire.mort, ...P.histoire.absents].find(x => x.id === i.marge)?.nom : null;
  return [...new Set([mienne, ...(P.coups ?? []).filter(c => c.type === 'note' && c.mot === i.mot).map(c => c.nom)])].filter(n => n && liste(P).includes(n)).sort((a, b) => a.localeCompare(b, 'fr'));
};

/* ---------- Se dévoiler ----------
   Trois tours, que l'organisateur lance et termine. Une annonce est une parole publique : elle peut être fausse, et rien ne la compare au nom adopté. */
const TOURS = 3, AU_PREMIER = 2;
const toursDe = P => P.tours ??= { n: 0, active: false, annonces: [] };
/** Au troisième tour, une accusation déjà scellée suffit : une table peut accuser sans avoir tout trouvé. */
const tourPossible = (P, n) => n === 1 ? avancee(P) >= 0.5 : n === 2 ? avancee(P) >= 0.75 : n === TOURS && (avancee(P) >= 1 || table(P).some(m => m.accuse));
const annoncesDuTour = P => toursDe(P).annonces.filter(x => x.n === P.tours.n);

/* ---------- Distribution des mots ---------- */
/** Pour chaque mot utile, le texte à afficher et les rôles qu'il touche. */
function motsUtiles(H, roles) {
  const mots = new Map();
  for (const id of roles) for (const s of H.personnages.find(p => p.id === id).identite)
    for (const x of [...s.coeur, ...s.voisins, ...(s.trompeurs ?? []).map(t => t.mot)]) {
      const c = cleMot(x); if (!mots.has(c)) mots.set(c, { mot: x, touche: new Set() });
      mots.get(c).touche.add(id);
    }
  return mots;
}
/** Joue la partie d'avance, tout le monde disant tous ses mots : combien de souvenirs deviennent nets ? */
function simuler(H, roles, mains) {
  const dits = new Set(), files = new Map(mains.map(m => [m.perso, [...m.file]])), nets = new Set();
  mains.forEach(m => m.mots.forEach(x => dits.add(cleMot(x))));
  for (let bouge = true; bouge;) {
    bouge = false;
    for (const id of roles) for (const s of H.personnages.find(p => p.id === id).identite) {
      if (nets.has(s.id)) continue;
      let n = 0; const vus = new Set();
      for (const x of [...s.coeur, ...s.voisins]) { const c = cleMot(x); if (dits.has(c) && !vus.has(c)) { vus.add(c); n += effet(s, c) - 1; } }
      if (n < 3) continue;
      nets.add(s.id); bouge = true;
      const f = files.get(id); if (f?.length) dits.add(cleMot(f.shift()));
    }
  }
  return nets.size;
}
/** Confie chaque mot à un joueur qu'il ne touche pas : trois au départ, les autres au fil des souvenirs. */
export function distribuer(H, roles, porteurs) {
  const mots = [...motsUtiles(H, roles).values()], but = roles.length * 2; let mieux = null;
  for (let essai = 0; essai < 200; essai++) {
    const mains = porteurs.map(perso => ({ perso, tout: [] }));
    for (const w of melanger(mots)) {
      const libres = melanger(mains.filter(m => !w.touche.has(m.perso))).sort((a, b) => a.tout.length - b.tout.length);
      if (libres.length) libres[0].tout.push(w.mot);
    }
    // Peu de mots pour beaucoup de joueurs : un même mot peut être confié deux fois.
    for (const m of mains) for (const w of melanger(mots)) { if (m.tout.length >= MOTS_DEPART) break; if (!w.touche.has(m.perso) && !m.tout.includes(w.mot)) m.tout.push(w.mot); }
    for (const m of mains) { m.mots = m.tout.slice(0, MOTS_DEPART); m.file = m.tout.slice(MOTS_DEPART); }
    const n = simuler(H, roles, mains);
    if (!mieux || n > mieux.n) mieux = { n, mains };
    if (n === but) break;
  }
  // Si les mots gardés en réserve bloquent la partie, on les donne tous dès le départ.
  if (mieux.n < but) { for (const m of mieux.mains) { m.mots = m.tout; m.file = []; } mieux.n = simuler(H, roles, mieux.mains); }
  return { mains: mieux.mains, complet: mieux.n === but };
}
/** Donne à un autre joueur actif les mots que plus personne de présent ne porte. */
function relayer(P, mots) {
  const utiles = motsUtiles(P.histoire, P.roles);
  for (const x of mots) {
    const c = cleMot(x), w = utiles.get(c), actifs = table(P).filter(m => !m.pause);
    if (!w || actifs.some(m => [...m.mots, ...m.file].some(y => cleMot(y) === c))) continue;
    const libre = melanger(actifs.filter(m => !w.touche.has(m.perso))).sort((a, b) => a.mots.length - b.mots.length)[0];
    if (libre) libre.mots.push(w.mot);
  }
}

/* ---------- Lancement et arrivées ---------- */
const reveiller = (P, m, perso) => Object.assign(m, { perso, decouvert: false, pause: false, pauseDepuis: 0, resume: null,
  trouves: [], recus: {}, missions: {}, lus: [], mots: [], file: [], nomTrouve: false, nomPorte: null, changements: 0, courrier: [], nomApres: 0, echecs: 0, saisieApres: 0,
  identite: Object.fromEntries(fiche(P, perso).identite.map(s => [s.id, { crans: 0, faux: null, entendus: [] }])),
  impressions: [], face: null, refus: [], faces: {}, faceApres: 0, allies: {}, offres: [], accuse: null, accuseMort: null, accuseCorbeau: null, lettreApres: 0, poche: null, derniereCible: null, pourquoi: '', carnet: null });

export function lancer(P, joueurs, roles, attendus, t, scenes = false) {
  const H = P.histoire;
  if (scenes) P.scenes = { n: 1, active: true, depuis: t };
  P.roles = [...roles, ...H.personnages.map(p => p.id).filter(id => !roles.includes(id)).slice(0, attendus)];
  const tous = [...H.personnages, H.mort, ...H.absents].map(x => x.id), cites = new Set(JSON.stringify(H).match(/\{(?:tic|objet):[a-z0-9-]+\}/g)?.map(x => x.slice(x.indexOf(':') + 1, -1)) ?? []);
  // Les joués d'abord, puis ceux dont un texte cite le tic ou l'objet : le vérificateur garantit qu'il y en a assez.
  const ordre = [...H.personnages.map(p => p.id), ...tous.filter(id => !fiche(P, id) && cites.has(id))];
  const tics = melanger(H.tics.keys()), objets = melanger(H.objets.keys());
  P.signes = Object.fromEntries(ordre.map((id, i) => [id, { tic: tics[i], objet: objets[i] }]));
  joueurs.forEach((m, i) => reveiller(P, m, roles[i]));
  // Dans une partie d'essai, l'organisateur est le corbeau : il peut tout tester depuis son téléphone.
  P.coups = [];
  if (H.corbeau) { P.corbeau = ((P.essai && joueurs.find(m => m.orga)) || joueurs[randomInt(joueurs.length)]).perso; P.lettres = []; }
  const { mains } = distribuer(H, P.roles, roles);
  for (const main of mains) { const m = joueurs.find(m => m.perso === main.perso); m.mots = main.mots; m.file = main.file; }
}
/** Les places prévues au lancement, ou ouvertes depuis, que personne n'occupe. */
export const placesLibres = P => P.roles.length - table(P).length;
export function arriver(P, m, t) {
  const pris = new Set(table(P).map(x => x.perso)), perso = P.roles.find(id => !pris.has(id));
  reveiller(P, m, perso);
  const utiles = [...motsUtiles(P.histoire, P.roles).values()];
  // Ses propres souvenirs peuvent demander des mots qui ne circulaient pas encore.
  relayer(P, utiles.map(w => w.mot));
  for (const w of melanger(utiles)) { if (m.mots.length >= MOTS_DEPART) break; if (!w.touche.has(perso) && !m.mots.includes(w.mot)) m.mots.push(w.mot); }
  noter(P, t, `${m.nom} rejoint la partie.`, m.id);
}

/* ---------- Écriture ---------- */
const transmettre = (P, m, mots) => { const a = loyalA(m); if (a) mots.forEach(x => { tenu(P, a).recus[x] ??= m.id; const l = (m.donnes ??= {})[x] ??= []; if (!l.includes(a)) l.push(a); }); };
const allier = (P, m, autre) => {
  exiger(!loyalA(m) && !loyalA(autre), "L'un de vous est déjà engagé dans une alliance.");
  m.allies[autre.id] = 1; autre.allies[m.id] = 1;
  // S'allier à quelqu'un de son passé réveille l'impression du lien. On n'a qu'un allié à la fois : impossible de tester toute la table.
  if (lien(P, m.perso, autre.perso)) for (const [p, q] of [[m, autre], [autre, m]]) if (!p.impressions.includes(q.id)) p.impressions.push(q.id);
  transmettre(P, m, m.trouves); transmettre(P, autre, autre.trouves);
};
export const pause = (P, m, on, t) => {
  if (m.pause === on) return;
  m.pause = on;
  if (on) m.pauseDepuis = P.journal.length; else m.resume = m.pauseDepuis;
  // Au retour aussi : si tout le monde était en pause, les mots des absents n'avaient trouvé personne.
  relayer(P, table(P).filter(x => x.pause).flatMap(x => [...x.mots, ...x.file]));
  noter(P, t, `${m.nom} ${on ? 'fait une pause' : 'est de retour'}.`, m.id);
};
/** Un souvenir gagne des crans. Renvoie true s'il vient de devenir net. */
const preciser = (P, m, i, crans) => {
  const avant = net(i); i.crans = Math.min(3, i.crans + crans); i.faux = null;
  if (avant || !net(i)) return false;
  // Au dernier souvenir, toute la réserve sort : plus rien ne la libérerait, et un retardataire peut en avoir besoin.
  m.mots.push(...m.file.splice(0, Object.values(m.identite).every(net) ? m.file.length : 1));
  return true;
};

export const JOUEUR = {
  decouvert(P, m) { m.decouvert = true; },
  entendre(P, m, a, t) {
    exiger(ici(P, t) >= m.saisieApres, `Trop d'essais sans effet. Réessaie dans ${attente(m.saisieApres - ici(P, t))}.`);
    const cle = cleMot(a.mot); exiger(cle, 'Écris le mot entendu.');
    const x = tenu(P, a.qui); exiger(x !== m, 'Choisis la personne qui a dit ce mot.');
    const ss = fiche(P, m.perso).identite, porte = x.mots.some(y => cleMot(y) === cle);
    const touches = ss.map(s => ({ s, i: m.identite[s.id], e: effet(s, cle) })).filter(o => o.e);
    const utiles = touches.filter(o => !net(o.i) && !o.i.entendus.includes(cle));
    if ((touches.length && !utiles.length) || m.leurres?.includes(cle)) return 'Ce mot ne t\'apporte plus rien.';
    if (porte && utiles.length) {
      let clair = false, avant = m.mots.length, objet = fouiller(m);
      for (const { s, i, e } of utiles) {
        i.entendus.push(cle);
        if (e === 1) { const y = s.trompeurs.find(y => cleMot(y.mot) === cle); i.faux = y.image; i.fauxTrait = y.trait ?? null; } else clair = preciser(P, m, i, e - 1) || clair;
        if (!objet) objet = trouver(P, m, s);
      }
      m.echecs = 0;
      if (utiles.some(o => o.e > 1) && lien(P, m.perso, x.perso) && !m.impressions.includes(x.id)) m.impressions.push(x.id);
      return `${clair ? 'Un souvenir devient net.' : 'Une image change.'}${m.mots.length > avant ? ' Un nouveau mot te vient.' : ''}`;
    }
    // Un faux souvenir soufflé par le coupable attend un vrai mot sans effet : il passe alors pour un mot trompeur ordinaire.
    const p = poche(m), flous = ss.map(s => m.identite[s.id]).filter(i => !net(i) && !i.faux);
    if (p.leurre !== null && porte && !touches.length && !m.sansEffet?.includes(cle) && flous.length) {
      const y = P.histoire.sabotage.images[p.leurre], i = flous.sort((a, b) => a.crans - b.crans)[0];
      i.faux = y.image ?? y; i.fauxTrait = y.trait ?? null;
      p.leurre = null; (m.leurres ??= []).push(cle); m.echecs = 0; fouiller(m);
      return 'Une image change.';
    }
    // Un mot déjà essayé pour rien ne peut plus faire apparaître un faux souvenir : cela n'arrive jamais avec un vrai mot trompeur.
    if (!touches.length && !m.sansEffet?.includes(cle)) (m.sansEffet ??= []).push(cle);
    const proche = touches.length || ss.some(s => (P.histoire.themes[s.theme] ?? []).some(y => cleMot(y) === cle));
    // La même saisie renvoyée après une coupure ne compte qu'une fois.
    const essai = `${x.id} ${cle}`, repete = m.dernierEssai === essai; m.dernierEssai = essai;
    if (!repete && ++m.echecs >= ESSAIS) { m.echecs = 0; m.saisieApres = ici(P, t) + delais(P).saisie; }
    return proche ? "C'est proche." : 'Rien ne vient.';
  },
  nommer(P, m, a, t) {
    if (nomLibre(P)) return adopter(P, m, a, t);
    exiger(!m.nomTrouve, 'Tu connais déjà ton nom.');
    exiger(peutNommer(m), 'Tu ne te souviens pas encore assez.');
    exiger(ici(P, t) >= m.nomApres, `Réessaie dans ${attente(m.nomApres - ici(P, t))}.`);
    exiger(a.nom === null || liste(P).includes(a.nom), 'Choisis un nom.');
    if (a.nom !== nomJuste(fiche(P, m.perso))) { m.nomApres = ici(P, t) + delais(P).nom; return "Non. Ce n'est pas toi."; }
    m.nomTrouve = true; fouiller(m);
    return 'Oui. Tout te revient.';
  },
  face(P, m, a, t) {
    const x = tenu(P, a.qui); exiger(x !== m, 'Choisis quelqu\'un d\'autre.');
    exiger(!m.faces[x.id], 'Vous avez déjà eu votre face-à-face.');
    exiger(ici(P, t) >= m.faceApres, `Prochain face-à-face dans ${attente(m.faceApres - ici(P, t))}.`);
    if (x.face !== m.id) { m.face = x.id; m.refus = m.refus.filter(i => i !== x.id); return; }
    exiger(ici(P, t) >= x.faceApres, `${x.nom} doit encore attendre ${attente(x.faceApres - ici(P, t))}.`);
    const r = lien(P, m.perso, x.perso) ? 'lien' : 'rien';
    for (const [p, q] of [[m, x], [x, m]]) { p.face = null; p.faces[q.id] = r; p.faceApres = ici(P, t) + delais(P).face; fouiller(p); }
    return r === 'lien' ? 'Une scène te revient.' : 'Rien ne vient.';
  },
  refuserFace(P, m, a) { const x = tenu(P, a.qui); if (x.face === m.id) { x.face = null; if (!x.refus.includes(m.id)) x.refus.push(m.id); } },
  /** Le corbeau écrit à un nom. La réponse est la même pour un joueur, le mort ou un absent. */
  corbeau(P, m, a, t) {
    exiger(estCorbeau(P, m) && m.nomTrouve, 'Action inconnue.'); horsEntracte(P);
    const nom = nomPorte(P, m), texte = String(a.texte ?? '').trim();
    exiger(a.nom !== nom && liste(P).includes(a.nom), 'Choisis un nom.');
    exiger(texte, 'Écris ton message.'); exiger(texte.length <= LETTRE, `${LETTRE} caractères au plus.`);
    exiger(ici(P, t) >= m.lettreApres, `Prochain message dans ${attente(m.lettreApres - ici(P, t))}.`);
    exiger(P.lettres.at(-1)?.a !== a.nom, 'Pas deux fois de suite au même nom.');
    // Le coupable et le corbeau peuvent être la même personne : lettres et coups partagent la même attente.
    const porteurs = nomLibre(P) ? table(P).filter(x => x.nomTrouve && x.nomPorte === a.nom) : [];
    P.lettres.push({ a: a.nom, texte, t, lu: false, remise: porteurs.length > 0 }); porteurs.forEach(x => x.courrier.push({ k: P.lettres.length - 1, lu: false })); m.lettreApres = ici(P, t) + delais(P).lettre;
    return 'Message parti.';
  },
  lettreLue(P, m, a) { const l = Number.isInteger(a.i) && (nomLibre(P) ? m.courrier : lettresDe(P, m))[a.i]; if (l) l.lu = true; },
  /** Un coup du coupable. La réponse ne dit jamais si la cible y était sensible. */
  saboter(P, m, a, t) {
    const S = P.histoire.sabotage, H = P.histoire; exiger(S && saitCoupable(P, m), 'Action inconnue.'); horsEntracte(P);
    exiger(Object.hasOwn(STADES, a.coup) && avancee(P) >= STADES[a.coup], 'Trop tôt pour ce coup.');
    exiger(ici(P, t) >= m.lettreApres, `Prochain coup dans ${attente(m.lettreApres - ici(P, t))}.`);
    const c = { type: a.coup, par: m.id, t };
    if (a.coup === 'note') {
      exiger(connus(P, m).includes(a.mot), 'Choisis une carte que tu connais.'); exiger(liste(P).includes(a.nom), 'Choisis un nom.');
      exiger(!P.coups.some(x => x.type === 'note' && x.mot === a.mot), 'Cette carte porte déjà ta note.');
      Object.assign(c, { mot: a.mot, nom: a.nom });
    } else {
      const x = tenu(P, a.qui), l = a.coup === 'image' ? S.images : S.objets; exiger(x !== m, 'Choisis quelqu\'un d\'autre.');
      exiger(m.derniereCible !== x.id, 'Pas deux fois de suite sur la même personne.');
      exiger(Number.isInteger(a.n) && a.n >= 0 && a.n < l.length && !P.coups.some(y => y.type === a.coup && y.n === a.n), 'Choisis dans la liste.');
      if (a.coup === 'image') poche(x).leurre = a.n; else poche(x).file.push({ n: a.n });
      m.derniereCible = x.id; Object.assign(c, { qui: x.id, n: a.n });
    }
    P.coups.push(c); m.lettreApres = ici(P, t) + delais(P).coup;
    return "C'est fait.";
  },
  /** Montre un objet à quelqu'un, sans l'idée qui va avec. i = -1 : l'objet de départ. */
  montrer(P, m, a) {
    const x = tenu(P, a.qui), p = poche(m); exiger(x !== m, 'Choisis quelqu\'un d\'autre.');
    exiger(a.i === -1 || (Number.isInteger(a.i) && p.objets[a.i]), 'Tu n\'as pas cet objet.');
    const o = a.i === -1 ? { objet: P.histoire.objets[P.signes[m.perso].objet].toi } : contenu(P, p.objets[a.i]), l = poche(x).montres;
    // Le propriétaire reconnaît son objet en privé. Celui qui montre lit toujours la même réponse.
    if (!l.some(y => y.de === m.id && y.i === a.i)) l.push({ de: m.id, i: a.i, objet: o.objet, texte: o.proprietaire?.id === x.perso ? o.proprietaire.texte : null, lu: false });
    return 'Objet montré.';
  },
  objetLu(P, m, a) { const p = poche(m), o = Number.isInteger(a.i) && (a.montre ? p.montres : p.objets)[a.i]; if (o) o.lu = true; },
  annulerFace(P, m) { m.face = null; },
  indice(P, m, a) {
    const v = normaliser(a.mot); exiger(v, 'Écris le mot de la carte.');
    const i = P.histoire.indices.find(i => normaliser(i.mot) === v) ?? refuser('Ce mot ne correspond à aucun indice.');
    exiger(!connus(P, m).includes(i.mot), 'Tu connais déjà cet indice.');
    m.trouves.push(i.mot); transmettre(P, m, [i.mot]); fouiller(m);
    return `Indice ajouté : ${i.titre}`;
  },
  partager(P, m, a, t) {
    exiger(connus(P, m).includes(a.mot), 'Tu ne connais pas cet indice.');
    if (estPartage(P, a.mot)) return;
    table(P).filter(x => !connus(P, x).includes(a.mot)).forEach(fouiller);
    P.partages.push({ mot: a.mot, par: m.id });
    noter(P, t, `${m.nom} a versé « ${indice(P, a.mot).titre} » au dossier commun.`, m.id);
  },
  lu(P, m, a) { const id = revenus(P, m)[a.id]; if (id && souvenirs(P, m).some(s => s.id === id) && !m.lus.includes(id)) m.lus.push(id); },
  mission(P, m, a) {
    exiger(Number.isInteger(a.i) && a.i >= 0 && a.i < missionsDe(P, m).length, 'Mission inconnue.');
    m.missions[a.i] = !!a.fait;
  },
  proposer(P, m, a) {
    const x = tenu(P, a.qui);
    exiger(x !== m && !m.allies[x.id], 'Alliance impossible.');
    exiger(!loyalA(m), 'Tu as déjà un allié.');
    if (m.offres.includes(x.id)) { allier(P, m, x); m.offres = m.offres.filter(o => o !== x.id); return; }
    if (!x.offres.includes(m.id)) x.offres.push(m.id);
  },
  annulerOffre(P, m) { table(P).forEach(x => { x.offres = x.offres.filter(o => o !== m.id); }); },
  accepter(P, m, a) {
    exiger(m.offres.includes(a.qui), "Cette proposition n'existe plus.");
    allier(P, m, tenu(P, a.qui)); m.offres = m.offres.filter(o => o !== a.qui);
  },
  refuser(P, m, a) { m.offres = m.offres.filter(o => o !== a.qui); },
  trahir(P, m, a) { exiger(m.allies[tenu(P, a.qui).id] === 1, "Vous n'êtes pas alliés."); m.allies[a.qui] = 2; },
  /** Annonce un nom à toute la table, vrai ou faux. */
  devoiler(P, m, a, t) {
    const s = toursDe(P), dits = annoncesDuTour(P); exiger(s.active && !P.ouvert, "Ce n'est pas le moment de te dévoiler.");
    exiger(a.nom === null || liste(P).includes(a.nom), 'Choisis un nom.');
    exiger(!dits.some(x => x.id === m.id), "Ton annonce est déjà faite pour ce tour.");
    exiger(s.n > 1 || dits.length < AU_PREMIER, 'Deux personnes se sont déjà dévoilées. Attends le prochain tour.');
    s.annonces.push({ n: s.n, id: m.id, nom: a.nom, t });
    noter(P, t, a.nom === null ? `${m.nom} dit ne pas être sur la liste.` : `${m.nom} dit être ${a.nom}.`, m.id);
    return "C'est annoncé.";
  },
  pause(P, m, a, t) { pause(P, m, !!a.on, t); },
  resumeLu(P, m) { m.resume = null; },
  carnet: (P, m, a) => carnet(m, a),
  accuser(P, m, a, t) {
    const x = tenu(P, a.qui);
    exiger(x !== m, "Tu ne peux pas t'accuser.");
    exiger(!(P.ouvert && (m.accuse || P.pourTous)), 'Le dénouement est ouvert, ton accusation ne change plus.');
    exiger(!a.mort || liste(P).includes(a.mort), 'Ce nom n\'est pas sur la liste.');
    const c = a.corbeau && P.corbeau ? tenu(P, a.corbeau) : null; exiger(c !== m, "Tu ne peux pas t'accuser.");
    const pourquoi = String(a.pourquoi ?? '').slice(0, 1000);
    if (!m.accuse) noter(P, t, `${m.nom} a scellé son accusation.`, m.id);
    m.accuse = x.id; m.accuseMort = a.mort || null; m.accuseCorbeau = c?.id ?? null; m.pourquoi = pourquoi;
  },
};
// L'autre souvenir doit au moins être trouble. Une fausse image compte aussi, sinon ce refus la trahirait.
const peutNommer = m => { const l = Object.values(m.identite); return l.some(net) && l.every(i => i.crans > 0 || i.faux); };

/** Porter un nom de la liste, juste ou non. La réponse est toujours la même. */
function adopter(P, m, a, t) {
  exiger(a.nom === null || liste(P).includes(a.nom), 'Choisis un nom.');
  exiger(!(P.ouvert && (m.accuse || P.pourTous)), 'Le dénouement est ouvert, ton nom ne change plus.');
  if (m.nomTrouve) {
    exiger(!m.accuse, 'Ton accusation est scellée, ton nom ne change plus.');
    exiger(m.nomPorte !== a.nom, 'Tu portes déjà ce nom.');
    exiger(m.changements < CHANGEMENTS, 'Tu ne peux plus changer de nom.');
    exiger(ici(P, t) >= m.nomApres, `Réessaie dans ${attente(m.nomApres - ici(P, t))}.`);
    m.changements++;
  } else {
    exiger(peutNommer(m), 'Tu ne te souviens pas encore assez.');
    m.nomTrouve = true; fouiller(m);
  }
  m.nomPorte = a.nom; m.nomApres = ici(P, t) + delais(P).nom; releverCourrier(P, m);
  return "C'est noté.";
}

export const ORGA = {
  /** Ouvre une place de plus. La liste des invités s'allonge pour tous : c'est à l'organisateur d'en décider. */
  place(P, m, a, t) {
    exiger(!P.ouvert, 'Le dénouement est ouvert.'); exiger(placesLibres(P) === 0, 'Une place est déjà libre.');
    const c = P.histoire.personnages.find(p => !P.roles.includes(p.id)) ?? refuser('La partie est complète.');
    P.roles.push(c.id);
    noter(P, t, "Quelqu'un de plus est attendu. La liste des invités a changé.");
    return 'Place ouverte';
  },
  /** Termine la scène en cours, ou lance la suivante. */
  scene(P, m, a, t) {
    const s = P.scenes ?? refuser('Cette partie se joue en continu.');
    exiger(typeof a.on === 'boolean', 'Action inconnue.');
    if (s.active === a.on) return; // deux appuis de suite
    if (a.on) {
      // Les attentes reprennent là où elles s'étaient arrêtées.
      for (const x of table(P)) for (const c of ['saisieApres', 'nomApres', 'faceApres', 'lettreApres']) if (x[c] > s.depuis) x[c] += t - s.depuis;
      if (P.cartes) P.cartes.prochaine += t - s.depuis;
      s.n++;
    }
    s.active = a.on; s.depuis = t;
    noter(P, t, a.on ? `La scène ${s.n} commence.` : `Fin de la scène ${s.n}. Entracte.`);
  },
  /** Ouvre le prochain tour où l'on peut se dévoiler, ou termine celui en cours. */
  tour(P, m, a, t) {
    const s = toursDe(P); exiger(typeof a.on === 'boolean', 'Action inconnue.');
    if (s.active === a.on) return; // deux appuis de suite
    if (a.on) { exiger(!P.ouvert, 'Le dénouement est ouvert.'); exiger(s.n < TOURS, 'Les trois tours sont passés.'); exiger(a.force === true || tourPossible(P, s.n + 1), 'Trop tôt pour ce tour.'); s.n++; }
    s.active = a.on;
    noter(P, t, a.on ? 'Vous pouvez vous dévoiler.' : 'Vous ne pouvez plus vous dévoiler.');
  },
  /** Urgence : plus personne n'attend. */
  lever(P, m, a, t) {
    for (const x of table(P)) { x.saisieApres = x.nomApres = x.faceApres = x.lettreApres = x.echecs = 0; }
    noter(P, t, "L'organisation a levé toutes les attentes."); return 'Attentes levées';
  },
  /** Urgence : tous les souvenirs d'identité deviennent nets, chez tout le monde. */
  reveilTotal(P, m, a, t) {
    for (const x of table(P)) for (const s of fiche(P, x.perso).identite) { const i = x.identite[s.id]; if (!net(i)) { preciser(P, x, i, 3); trouver(P, x, s); } }
    noter(P, t, "L'organisation a rendu ses souvenirs à chacun."); return 'Souvenirs rendus';
  },
  /** Débloque un joueur sans rien montrer à l'organisateur : même réponse qu'il reste ou non quelque chose à retrouver. */
  aider(P, m, a, t) {
    const x = tenu(P, a.id), i = Object.values(x.identite).filter(i => !net(i)).sort((a, b) => b.crans - a.crans)[0];
    if (i) { preciser(P, x, i, 3); const s = fiche(P, x.perso).identite.find(s => x.identite[s.id] === i); if (!fouiller(x)) trouver(P, x, s); }
    noter(P, t, `L'organisation a envoyé un souvenir à ${x.nom}.`);
    return 'Souvenir envoyé';
  },
};

const corbeauFin = (P, js) => {
  const c = js.find(x => x.perso === P.corbeau); if (!c) return null;
  const voix = js.filter(x => x !== c && x.accuseCorbeau === c.id).length, votants = js.filter(x => x !== c && x.accuse).length;
  return { id: c.id, voix, votants, demasque: voix * 2 > votants, envoyees: P.lettres.length };
};

/* ---------- Ce que voit un joueur ---------- */
export function completerVue(P, m, v, { t, enLigne }) {
  const H = P.histoire, js = table(P), T = x => texteDe(P, x), reste = d => Math.max(0, d - ici(P, t));
  v.scene = P.scenes ? { n: P.scenes.n, active: P.scenes.active, depuis: P.scenes.depuis } : null;
  // Ordre d'arrivée des joueurs : l'ordre du scénario donnerait les identités.
  v.depot = H.depot; v.questions = H.questions; v.reveil = H.reveil; v.liste = liste(P); v.avecCorbeau = !!P.corbeau; v.nomLibre = nomLibre(P);
  v.table = js.map(x => ({ id: x.id, nom: x.nom, etat: etatJoueur(x), pause: x.pause }));
  v.journal = P.journal.slice(-12).map(({ t, x }) => ({ t, x }));
  const s = toursDe(P), actif = s.active && !P.ouvert, dits = annoncesDuTour(P);
  v.tours = { n: s.n, active: actif, complet: s.n === 1 && dits.length >= AU_PREMIER, dernier: s.n === TOURS, annonces: s.annonces.map(({ id, nom, t }) => ({ id, nom, t })), fait: dits.some(x => x.id === m.id) };
  if (m.orga) v.orga = { places: placesLibres(P), placeAOuvrir: P.roles.length < H.personnages.length, tour: actif || P.ouvert || s.n >= TOURS ? null : { n: s.n + 1, possible: tourPossible(P, s.n + 1) },
    membres: P.membres.map(x => ({ id: x.id, nom: x.nom, joue: !!x.perso, etat: x.perso ? etatJoueur(x) : 'Organise', pause: !!x.pause, accuse: !!x.accuse, enLigne: x.fictif || enLigne.has(x.id) })),
    enveloppes: H.indices.map((_, i) => !!P.enveloppes[i]), reste: H.indices.length - P.partages.length, scelles: js.filter(x => x.accuse).length };

  if (m.perso) {
    const c = fiche(P, m.perso), k = connus(P, m), s = souvenirs(P, m), sg = P.signes[c.id], joue = id => P.roles.includes(id), p = poche(m), stade = avancee(P), sait = H.sabotage && saitCoupable(P, m), rangs = revenus(P, m);
    // Un nom absent de la liste désignerait l'intrus, ou un absent que personne n'attend.
    const nomme = x => v.liste.includes(x.nom) ? x.nom : "Quelqu'un";
    v.moi = {
      id: m.id, objet: H.objets[sg.objet].toi, tic: H.tics[sg.tic].toi, image: T(c.image), mots: m.mots,
      identite: c.identite.map(x => { const i = m.identite[x.id];
        return { texte: T(i.faux ?? (i.crans ? x.crans[i.crans - 1] : x.sensation)), etat: net(i) ? 'net' : i.crans || i.faux ? 'trouble' : 'sensation' }; }),
      // Une ligne fausse a la même forme qu'une ligne encore incertaine.
      genre: c.genre ?? null, traits: !c.identite.some(x => x.fiche) ? [] : c.identite.map(x => { const i = m.identite[x.id], t = i.faux ? i.fauxTrait : i.crans ? x.fiche?.[i.crans - 1] : null; return { texte: t ? T(t) : null, sur: net(i) }; }),
      saisie: reste(m.saisieApres), peutNommer: peutNommer(m), nomApres: reste(m.nomApres),
      fiche: !m.nomTrouve ? null : { nom: nomLibre(P) ? m.nomPorte : c.nom, surListe: nomPorte(P, m) !== null, bio: T(nomLibre(P) ? vieDe(P, m.nomPorte) : c.bio),
        ...(nomLibre(P) ? { changements: m.accuse ? 0 : CHANGEMENTS - m.changements } : {}), secret: T(c.secret),
        liens: [...H.liens.filter(l => l.entre.includes(c.id) && l.entre.every(joue)).map(l => ({ avec: nomme(fiche(P, l.entre.find(i => i !== c.id))), phrase: T(l[c.id].phrase) })),
          ...(c.autresLiens ?? []).map(l => ({ avec: nomme([H.mort, ...H.absents].find(x => x.id === l.avec)), phrase: T(l.phrase) }))].sort((a, b) => a.avec.localeCompare(b.avec, 'fr')) },
      souvenirs: s.map(x => ({ id: rangs.indexOf(x.id), titre: T(x.titre), texte: T(x.texte), coupable: !!x.coupable, lu: m.lus.includes(x.id) })),
      impressions: Object.fromEntries(m.impressions.map(id => [id, T(lien(P, c.id, tenu(P, id).perso)[c.id].impression)])),
      face: m.face, faceApres: reste(m.faceApres), demandes: js.filter(x => x.face === m.id).map(x => x.id), refus: m.refus,
      faces: Object.fromEntries(Object.entries(m.faces).map(([id, r]) => [id, r === 'lien' ? T(lien(P, c.id, tenu(P, id).perso)[c.id].scene) : null])),
      missions: missionsDe(P, m).map((x, i) => ({ texte: T(x), fait: !!m.missions[i], ...(estCorbeau(P, m) && H.corbeau.missions.includes(x) ? { corbeau: true } : {}) })),
      // Le doute vient avec le nom, la vérité avec les cartes. Rien ne dit d'avance quels objets en ont une.
      poche: p.objets.map(o => { const x = contenu(P, o); return { objet: T(x.objet), idee: T(x.idee), doute: m.nomTrouve ? T(x.doute ?? DOUTE) : null, verite: m.nomTrouve && x.verite?.besoin.every(b => k.includes(b)) ? T(x.verite.texte) : null, lu: o.lu }; }),
      montres: p.montres.map(o => ({ de: o.de, objet: T(o.objet), texte: o.texte ? T(o.texte) : null, lu: o.lu })),
      sabotage: !sait ? null : { reste: reste(m.lettreApres), derniere: m.derniereCible, stades: Object.fromEntries(Object.entries(STADES).map(([k, x]) => [k, stade >= x])),
        images: H.sabotage.images.map((x, n) => ({ n, texte: T(x.image ?? x) })).filter(x => !P.coups.some(c => c.type === 'image' && c.n === x.n)),
        objets: H.sabotage.objets.map((x, n) => ({ n, texte: T(x.objet) })).filter(x => !P.coups.some(c => c.type === 'objet' && c.n === x.n)),
        cartes: k.filter(x => !P.coups.some(c => c.type === 'note' && c.mot === x)) },
      lettres: lettresDe(P, m).map(l => ({ texte: l.texte, t: l.t, lu: l.lu })),
      corbeau: !m.nomTrouve || !estCorbeau(P, m) ? null : { fiche: T(H.corbeau.fiche), phrases: H.corbeau.phrases, reste: reste(m.lettreApres), envoyees: P.lettres.map(l => ({ a: l.a, texte: l.texte, t: l.t })),
        // L'ordre alphabétique et l'absence de trou : rien ne doit distinguer le mort ou un absent.
        noms: v.liste.filter(n => n !== nomPorte(P, m)).map(nom => ({ nom, rumeur: T(H.corbeau.rumeurs[[...H.personnages, H.mort, ...H.absents].find(x => x.nom === nom).id]) })) }, score: score(P, m),
      allies: m.allies, offres: m.offres.filter(o => !m.allies[o]), envoyees: js.filter(x => x.offres.includes(m.id) && !m.allies[x.id]).map(x => x.id),
      indices: k.map(x => { const p = P.partages.find(p => p.mot === x), i = indice(P, x);
        return { mot: x, titre: T(i.titre), texte: T(i.texte), notes: notesDe(P, i, stade), partage: !!p, par: p?.par ?? null, trouve: m.trouves.includes(x), recu: m.recus[x] ?? null, donne: m.donnes?.[x] ?? [] }; }),
      relais: Object.fromEntries(js.filter(x => x !== m && x.pause && fiche(P, x.perso).relais).map(x => { const r = fiche(P, x.perso).relais; return [x.id, r.besoin.every(b => k.includes(b)) ? T(r.texte) : null]; })),
      decouvert: m.decouvert, pause: m.pause, accuse: m.accuse, accuseMort: m.accuseMort, accuseCorbeau: m.accuseCorbeau, pourquoi: m.pourquoi,
      resume: m.resume === null ? null : P.journal.slice(m.resume).filter(l => l.qui !== m.id).map(({ t, x }) => ({ t, x })),
    };
  }
  if (P.ouvert && (m.accuse || !m.perso || P.pourTous)) {
    const voix = {}; js.forEach(x => { if (x.accuse) voix[x.accuse] = (voix[x.accuse] ?? 0) + 1; });
    v.fin = { coupables: js.filter(x => H.coupables.includes(x.perso)).map(x => x.id), mort: H.mort.nom, corbeau: corbeauFin(P, js),
      coups: (P.coups ?? []).map(c => ({ type: c.type, qui: c.qui ?? null, texte: T(c.type === 'image' ? H.sabotage.images[c.n].image ?? H.sabotage.images[c.n] : c.type === 'objet' ? H.sabotage.objets[c.n].objet : `Demandez à ${c.nom}`), carte: c.mot ? indice(P, c.mot).titre : null })), texte: H.denouement.map(T), voix,
      identites: js.map(x => ({ id: x.id, nom: fiche(P, x.perso).nom, ...(nomLibre(P) ? { juste: x.nomTrouve && nomPorte(P, x) === nomJuste(fiche(P, x.perso)), porte: x.nomTrouve ? x.nomPorte ?? 'Hors liste' : null } : {}) })),
      total: js.filter(x => x.accuse).length, enAttente: P.pourTous ? 0 : js.filter(x => !x.accuse).length,
      scores: js.map(x => ({ id: x.id, n: score(P, x, true) })).sort((a, b) => b.n - a.n).slice(0, 3),
      trahisons: js.flatMap(x => Object.keys(x.allies).filter(a => x.allies[a] === 2).map(a => ({ de: x.id, a }))) };
  }
  return v;
}
