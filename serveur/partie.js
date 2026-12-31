// Règles du jeu. Aucun réseau ni fichier ici : un état, des actions, et une vue par joueur.
// Règle d'or : vue() est la seule porte de sortie. Elle ne contient que ce que CE joueur a le droit de lire.
import { randomInt } from 'node:crypto';
import { normaliser } from './scenario.js';
import { Refus, refuser, exiger, membre, noter, melanger, carnet } from './commun.js';
import * as amnesie from './amnesie.js';
import * as cartes from './cartes.js';

export { Refus, membre };

export const DELAI_MOT = 5 * 60_000;
const DELAI_ACCES = 30 * 60_000;

const estAmnesie = P => P.histoire.mode === 'amnesie';

export function creer({ code, scenario, histoire, essai = false, t = Date.now() }) {
  return { v: 1, rev: 0, code, scenario, histoire, essai: !!essai, cree: t, etape: 'salle', ouvert: false,
    enveloppes: {}, partages: [], journal: [], membres: [], acces: {} };
}

/* ---------- Lecture de l'état ---------- */
const persos = P => new Map(P.histoire.personnages.map(p => [p.id, p]));
const fiche = (P, id) => P.histoire.personnages.find(p => p.id === id);
const nomDe = (P, id) => fiche(P, id).nom;
const indice = (P, mot) => P.histoire.indices.find(i => i.mot === mot);
/** Joueurs ayant un personnage, dans l'ordre du scénario. */
const table = P => P.histoire.personnages.map(c => P.membres.find(m => m.perso === c.id)).filter(Boolean);
const tenu = (P, perso) => (typeof perso === 'string' && P.membres.find(m => m.perso === perso)) || refuser("Ce personnage n'est pas dans la partie.");
const estPartage = (P, mot) => P.partages.some(s => s.mot === mot);
const connus = (P, m) => P.histoire.indices.map(i => i.mot).filter(x => m.trouves.includes(x) || estPartage(P, x) || Object.hasOwn(m.recus, x));
const souvenirs = (P, m) => { const k = connus(P, m); return fiche(P, m.perso).souvenirs.filter(s => s.besoin.every(b => k.includes(b))); };
const loyalA = m => Object.keys(m.allies).find(a => m.allies[a] === 1);
const etatMot = (m, t) => m.motRepere ? 'repere' : !m.motPlace ? '' : t - m.motPlace >= DELAI_MOT ? 'reussi' : 'encours';
const missionsDe = (P, m) => {
  const c = fiche(P, m.perso);
  // Le coupable ne reçoit sa mission en plus qu'une fois son souvenir lu.
  const sait = souvenirs(P, m).some(s => s.coupable && m.lus.includes(s.id));
  return [...c.missions, ...(sait && P.histoire.missionCoupable ? [P.histoire.missionCoupable] : [])];
};
const score = (P, m, t) => (etatMot(m, t) === 'reussi') + m.signes.length
  + missionsDe(P, m).filter((_, i) => m.missions[i]).length + Object.values(m.denonces).filter(v => v === 1).length;
const etatJoueur = m => m.pause ? 'En pause' : !m.decouvert ? 'Découvre son rôle' : 'En jeu';
const joueurs = P => P.membres.filter(m => m.joue);

/* ---------- Écriture ---------- */
/** À qui m a donné chaque carte : après une trahison, l'app s'en souvient encore. */
const retenirDon = (m, mot, a) => { const l = (m.donnes ??= {})[mot] ??= []; if (!l.includes(a)) l.push(a); };
/** Transmet à l'allié ce que m vient de trouver, tant que m est loyal. */
const transmettre = (P, m, mots) => {
  const a = loyalA(m); if (!a) return;
  const allie = tenu(P, a);
  mots.forEach(x => { allie.recus[x] ??= m.perso; retenirDon(m, x, a); });
};
const partager = (P, t, mot, par) => {
  if (estPartage(P, mot)) return;
  P.partages.push({ mot, par });
  noter(P, t, `${par ? nomDe(P, par) + ' a versé' : "L'organisation a versé"} « ${indice(P, mot).titre} » au dossier commun.`, par);
};
const incarner = (m, perso) => Object.assign(m, { perso, decouvert: false, pause: false, pauseDepuis: 0, resume: null,
  trouves: [], recus: {}, missions: {}, lus: [], motPlace: 0, motRepere: false, signes: [], denonces: {}, allies: {}, offres: [],
  accuse: null, pourquoi: '', carnet: null });
const allier = (P, m, autre) => {
  exiger(!loyalA(m) && !loyalA(autre), "L'un de vous est déjà engagé dans une alliance.");
  m.allies[autre.perso] = 1; autre.allies[m.perso] = 1;
  transmettre(P, m, m.trouves); transmettre(P, autre, autre.trouves);
};

export function nettoyerNom(v) {
  // Les caractères invisibles permettraient de prendre le prénom d'un autre.
  const n = String(v ?? '').replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 20);
  exiger(n, 'Écris ton prénom.');
  return n;
}

/** Ajoute quelqu'un : en salle d'attente avant le lancement, avec un personnage libre ensuite. */
export function rejoindre(P, { id, nom, jeton = null, orga = false, joue = true, fictif = false }, t = Date.now()) {
  nom = nettoyerNom(nom);
  exiger(!P.membres.some(m => normaliser(m.nom) === normaliser(nom)), "Ce prénom est déjà pris. Si c'est toi, demande un code d'accès à l'organisateur.");
  exiger(!P.ouvert && P.etape !== 'abandon', 'Cette partie est terminée.');
  exiger(!joue || joueurs(P).length < P.histoire.personnages.length, 'La partie est complète.');
  if (joue && P.etape === 'jeu' && estAmnesie(P)) exiger(amnesie.placesLibres(P) > 0, "Toutes les places prévues sont prises. Demande à l'organisateur d'en ouvrir une.");
  const m = { id, nom, jeton, orga, joue, fictif, perso: null };
  P.membres.push(m);
  if (joue && P.etape === 'jeu' && estAmnesie(P)) amnesie.arriver(P, m, t);
  else if (joue && P.etape === 'jeu') {
    const libre = P.histoire.personnages.find(c => !P.membres.some(x => x.perso === c.id));
    incarner(m, libre.id);
    noter(P, t, `${libre.nom} rejoint la partie.`, libre.id);
  }
  return m;
}

/** Un nouveau téléphone prend la place d'un joueur. Toujours visible dans le journal, pour qu'on ne puisse pas lire un rôle en douce. */
export function reprendre(P, m, jeton, t = Date.now()) {
  m.jeton = jeton;
  noter(P, t, `${m.nom} a changé de téléphone.`);
}
export function membreDuCode(P, cle, t = Date.now()) {
  const a = Object.hasOwn(P.acces, cle) ? P.acces[cle] : null;
  if (!a || a.fin < t) return null;
  delete P.acces[cle];
  return membre(P, a.id) ?? null;
}

const pause = (P, m, on, t) => {
  if (m.pause === on) return;
  m.pause = on;
  if (on) m.pauseDepuis = P.journal.length; else m.resume = m.pauseDepuis;
  noter(P, t, `${nomDe(P, m.perso)} ${on ? 'fait une pause' : 'est de retour'}.`, m.perso);
};

/* ---------- Actions d'un joueur ---------- */
const JOUEUR = {
  decouvert(P, m) { m.decouvert = true; },
  indice(P, m, a) {
    const v = normaliser(a.mot);
    exiger(v, 'Écris le mot de la carte.');
    const i = P.histoire.indices.find(i => normaliser(i.mot) === v) ?? refuser('Ce mot ne correspond à aucun indice.');
    exiger(!connus(P, m).includes(i.mot), 'Tu connais déjà cet indice.');
    m.trouves.push(i.mot); transmettre(P, m, [i.mot]);
    return `Indice ajouté : ${i.titre}`;
  },
  partager(P, m, a, t) {
    exiger(connus(P, m).includes(a.mot), 'Tu ne connais pas cet indice.');
    partager(P, t, a.mot, m.perso);
  },
  lu(P, m, a) { if (souvenirs(P, m).some(s => s.id === a.id) && !m.lus.includes(a.id)) m.lus.push(a.id); },
  motPlace(P, m, a, t) { if (!m.motPlace && !m.motRepere) m.motPlace = t; },
  mission(P, m, a) {
    exiger(Number.isInteger(a.i) && a.i >= 0 && a.i < missionsDe(P, m).length, 'Mission inconnue.');
    m.missions[a.i] = !!a.fait;
  },
  signe(P, m, a) {
    const v = normaliser(a.mot), moi = fiche(P, m.perso);
    exiger(v, 'Écris le mot de passe reçu.');
    const autre = table(P).find(x => x !== m && fiche(P, x.perso).cercle === moi.cercle && normaliser(fiche(P, x.perso).motDePasse) === v)
      ?? refuser('Ce mot de passe ne vient pas de ton cercle.');
    if (!m.signes.includes(autre.perso)) m.signes.push(autre.perso);
    return `${nomDe(P, autre.perso)} fait partie de ton cercle.`;
  },
  denoncer(P, m, a, t) {
    const x = tenu(P, a.qui), v = normaliser(a.mot);
    exiger(x !== m && !m.denonces[x.perso], 'Tu as déjà fait ton essai pour cette personne.');
    exiger(v, 'Écris le mot entendu.');
    exiger(etatMot(x, t) !== 'reussi', 'Trop tard, son mot est déjà passé.');
    exiger(!x.motRepere, "Son mot a déjà été repéré.");
    const ok = v === normaliser(fiche(P, x.perso).mot);
    m.denonces[x.perso] = ok ? 1 : 2;
    if (!ok) return `Raté, ce n'était pas le mot de ${nomDe(P, x.perso)}.`;
    x.motRepere = true;
    noter(P, t, `${nomDe(P, m.perso)} a démasqué le mot secret de ${nomDe(P, x.perso)}.`, m.perso);
    return "Bien entendu, c'était son mot !";
  },
  proposer(P, m, a) {
    const x = tenu(P, a.qui);
    exiger(x !== m && !m.allies[x.perso], 'Alliance impossible.');
    exiger(!loyalA(m), 'Tu as déjà un allié.');
    if (m.offres.includes(x.perso)) { allier(P, m, x); m.offres = m.offres.filter(o => o !== x.perso); return; }
    if (!x.offres.includes(m.perso)) x.offres.push(m.perso);
  },
  annulerOffre(P, m) { table(P).forEach(x => { x.offres = x.offres.filter(o => o !== m.perso); }); },
  accepter(P, m, a) {
    exiger(m.offres.includes(a.qui), "Cette proposition n'existe plus.");
    allier(P, m, tenu(P, a.qui));
    m.offres = m.offres.filter(o => o !== a.qui);
  },
  refuser(P, m, a) { m.offres = m.offres.filter(o => o !== a.qui); },
  trahir(P, m, a) { exiger(m.allies[tenu(P, a.qui).perso] === 1, "Vous n'êtes pas alliés."); m.allies[a.qui] = 2; },
  pause(P, m, a, t) { pause(P, m, !!a.on, t); },
  resumeLu(P, m) { m.resume = null; },
  carnet: (P, m, a) => carnet(m, a),
  accuser(P, m, a, t) {
    const x = tenu(P, a.qui);
    exiger(x !== m, 'Tu ne peux pas t\'accuser.');
    exiger(!(P.ouvert && (m.accuse || P.pourTous)), 'Le dénouement est ouvert, ton accusation ne change plus.');
    const pourquoi = String(a.pourquoi ?? '').slice(0, 1000);
    if (!m.accuse) noter(P, t, `${nomDe(P, m.perso)} a scellé son accusation.`, m.perso);
    m.accuse = x.perso; m.pourquoi = pourquoi;
  },
};

/** Sans cartes : confie la suivante à un joueur. */
const donner = (P, t) => {
  const r = cartes.donner(P, t, (m, mot) => (estAmnesie(P) ? amnesie.JOUEUR : JOUEUR).indice(P, m, { mot }, t));
  if (r && estAmnesie(P)) amnesie.retenirSouvenirs(P);
  return r;
};
/** À appeler régulièrement tant qu'un téléphone est connecté. Renvoie true si la partie a changé. */
export const avancer = (P, t = Date.now()) => P.etape === 'jeu' && !P.ouvert && !!P.cartes && P.cartes.reste === null && !amnesie.entracte(P) && t >= P.cartes.prochaine && donner(P, t);

/* ---------- Actions de l'organisateur : aucune ne renvoie un secret ---------- */
const ORGA = {
  lancer(P, m, a, t) {
    exiger(P.etape === 'salle', 'La partie est déjà lancée.');
    const js = joueurs(P), noyau = P.histoire.personnages.filter(p => p.indispensable);
    exiger(js.length >= noyau.length, `Il faut au moins ${noyau.length} joueurs.`);
    const roles = melanger([...noyau, ...P.histoire.personnages.filter(p => !p.indispensable)].slice(0, js.length)).map(p => p.id);
    if (estAmnesie(P)) {
      const attendus = Number.isInteger(a.attendus) ? Math.min(Math.max(0, a.attendus), P.histoire.personnages.length - js.length) : 0;
      amnesie.lancer(P, js, roles, attendus, t, a.scenes === true);
    } else js.forEach((x, i) => incarner(x, roles[i]));
    cartes.preparer(P, a.sansCartes, t);
    P.etape = 'jeu';
    noter(P, t, 'La partie commence.');
  },
  /** Ferme la partie pour tous. La vue ne contient alors plus rien de l'histoire : la solution reste secrète. */
  abandonner(P) {
    exiger(!P.ouvert, 'La partie est déjà finie.');
    P.etape = 'abandon';
  },
  retirer(P, m, a) {
    exiger(P.etape === 'salle', 'La partie est déjà lancée.');
    exiger(a.id !== m.id, 'Tu ne peux pas te retirer.');
    P.membres = P.membres.filter(x => x.id !== a.id);
  },
  absent(P, m, a, t) {
    const x = membre(P, a.id); exiger(x?.perso, 'Joueur inconnu.');
    (estAmnesie(P) ? amnesie.pause : pause)(P, x, !!a.on, t);
  },
  acces(P, m, a, t) {
    const x = membre(P, a.id); exiger(x && x !== m, 'Joueur inconnu.');
    for (const k of Object.keys(P.acces)) if (P.acces[k].id === x.id || P.acces[k].fin < t) delete P.acces[k];
    let cle; do cle = String(randomInt(100000, 1000000)); while (P.acces[cle]);
    P.acces[cle] = { id: x.id, fin: t + DELAI_ACCES };
    return { acces: { id: x.id, cle } };
  },
  enveloppe(P, m, a) {
    exiger(Number.isInteger(a.i) && a.i >= 0 && a.i < P.histoire.indices.length, 'Enveloppe inconnue.');
    P.enveloppes[a.i] = !!a.on;
  },
  /** Sans cartes : en donne une tout de suite. La réponse ne dit pas à qui. */
  carte(P, m, a, t) {
    exiger(P.cartes && P.etape === 'jeu', 'Cette partie se joue avec des cartes à cacher.');
    exiger(!P.ouvert, 'Le dénouement est ouvert.'); exiger(!amnesie.entracte(P), "C'est l'entracte. Attends la prochaine scène.");
    exiger(donner(P, t), "Il n'y a plus de carte à donner.");
    return "Quelqu'un a trouvé une carte";
  },
  suspendre(P, m, a, t) {
    exiger(P.cartes && P.etape === 'jeu', 'Cette partie se joue avec des cartes à cacher.');
    cartes.suspendre(P, a.on, amnesie.ici(P, t));
  },
  reveler(P, m, a, t) {
    exiger(P.etape === 'jeu', "La partie n'est pas lancée.");
    const l = P.histoire.indices.filter(i => !estPartage(P, i.mot)); exiger(l.length, 'Tous les indices sont déjà révélés.');
    for (const i of a.tout === true ? l : l.slice(0, 1)) partager(P, t, i.mot, null);
    return a.tout === true ? 'Tous les indices sont révélés' : 'Indice révélé';
  },
  denouement(P, m, a, t) {
    exiger(P.etape === 'jeu', "La partie n'est pas lancée.");
    exiger(a.force === true || P.membres.some(x => x.accuse), "Personne n'a encore accusé.");
    // En urgence, tout le monde lit la fin, même sans avoir accusé : plus personne ne peut accuser ensuite.
    if (a.force === true) P.pourTous = true;
    if (!P.ouvert) { P.ouvert = true; noter(P, t, 'Le dénouement est ouvert.'); }
  },
};

/** Applique une action. Renvoie { msg } ou des données pour l'auteur de l'action. */
export function agir(P, id, a, t = Date.now()) {
  const m = membre(P, id) ?? refuser('Tu ne fais plus partie de cette partie.');
  exiger(P.etape !== 'abandon', 'Cette partie a été abandonnée.');
  const type = String(a?.type);
  const orga = estAmnesie(P) ? { ...ORGA, ...amnesie.ORGA } : ORGA, joueur = { ...(estAmnesie(P) ? amnesie.JOUEUR : JOUEUR), ...(P.cartes ? cartes.JOUEUR : {}) };
  let r;
  if (Object.hasOwn(orga, type)) { exiger(m.orga, "Réservé à l'organisateur."); r = orga[type](P, m, a, t); }
  else if (Object.hasOwn(joueur, type)) { exiger(m.perso, "La partie n'est pas lancée."); r = joueur[type](P, m, a, t); }
  else refuser('Action inconnue.');
  if (estAmnesie(P) && P.etape === 'jeu') amnesie.retenirSouvenirs(P);
  return typeof r === 'string' ? { msg: r } : r ?? {};
}

/* ---------- Ce que voit un joueur ---------- */
/** enLigne : id des membres connectés. portrait(id) : adresse publique du portrait, ou null. */
export function vue(P, id, { t = Date.now(), enLigne = new Set(), portrait = () => null } = {}) {
  const m = membre(P, id); if (!m) return null;
  const H = P.histoire, noyau = H.personnages.filter(p => p.indispensable).length;
  const v = { rev: P.rev, mode: H.mode ?? 'classique', code: P.code, titre: H.titre, question: H.question, etape: P.etape, ouvert: P.ouvert, pourTous: !!P.pourTous, essai: P.essai,
    toi: { id: m.id, nom: m.nom, orga: m.orga, joue: m.joue } };
  if (P.etape === 'abandon') return v;
  if (P.etape === 'salle')
    return { ...v, min: noyau, max: H.personnages.length,
      salle: P.membres.map(x => ({ id: x.id, nom: x.nom, orga: x.orga, joue: x.joue, enLigne: x.fictif || enLigne.has(x.id) })) };

  if (estAmnesie(P)) return cartes.completerVue(P, m, amnesie.completerVue(P, m, v, { t, enLigne }), amnesie.ici(P, t));

  const js = table(P), cast = persos(P);
  v.consigne = H.consigne; v.depot = H.depot; v.questions = H.questions;
  v.table = js.map(x => { const c = cast.get(x.perso); return { id: c.id, nom: c.nom, metier: c.metier, portrait: portrait(c.id), joueur: x.nom, etat: etatJoueur(x), pause: x.pause }; });
  v.journal = P.journal.slice(-12).map(({ t, x }) => ({ t, x }));

  if (m.orga) v.orga = {
    membres: P.membres.map(x => ({ id: x.id, nom: x.nom, perso: x.perso, etat: x.perso ? etatJoueur(x) : 'Organise', pause: !!x.pause, accuse: !!x.accuse, enLigne: x.fictif || enLigne.has(x.id) })),
    enveloppes: H.indices.map((_, i) => !!P.enveloppes[i]), reste: H.indices.length - P.partages.length, scelles: js.filter(x => x.accuse).length };

  if (m.perso) {
    const c = cast.get(m.perso), k = connus(P, m), s = souvenirs(P, m), cercle = H.cercles[c.cercle], ici = new Set(js.map(x => x.perso));
    v.moi = {
      id: c.id, bio: c.bio, jeu: c.jeu, montrer: c.montrer, secret: c.secret, nuit: c.nuit,
      relations: Object.fromEntries(Object.entries(c.relations ?? {}).filter(([r]) => ici.has(r))),
      souvenirs: s.map(x => ({ id: x.id, titre: x.titre, texte: x.texte, coupable: !!x.coupable, lu: m.lus.includes(x.id) })), manque: c.souvenirs.length > s.length,
      mot: { mot: c.mot, etat: etatMot(m, t), reste: m.motPlace ? Math.max(0, m.motPlace + DELAI_MOT - t) : 0 },
      signe: { titre: cercle.titre, signe: cercle.signe, motDePasse: c.motDePasse, reconnus: m.signes, secret: m.signes.length ? cercle.secret : null },
      missions: missionsDe(P, m).map((x, i) => ({ texte: x, fait: !!m.missions[i] })), score: score(P, m, t),
      denonces: Object.keys(m.denonces), allies: m.allies, offres: m.offres.filter(o => !m.allies[o]),
      envoyees: js.filter(x => x.offres.includes(m.perso) && !m.allies[x.perso]).map(x => x.perso),
      indices: k.map(x => { const p = P.partages.find(p => p.mot === x), i = indice(P, x);
        return { mot: x, titre: i.titre, texte: i.texte, partage: !!p, par: p?.par ?? null, trouve: m.trouves.includes(x), recu: m.recus[x] ?? null, donne: m.donnes?.[x] ?? [] }; }),
      // Ce qu'un joueur en pause a laissé, lisible seulement par qui connaît les bons indices.
      relais: Object.fromEntries(js.filter(x => x !== m && x.pause && cast.get(x.perso).relais).map(x => { const r = cast.get(x.perso).relais; return [x.perso, r.besoin.every(b => k.includes(b)) ? r.texte : null]; })),
      decouvert: m.decouvert, pause: m.pause, accuse: m.accuse, pourquoi: m.pourquoi,
      resume: m.resume === null ? null : P.journal.slice(m.resume).filter(l => l.qui !== m.perso).map(({ t, x }) => ({ t, x })),
    };
  }
  // Le dénouement n'est envoyé qu'une fois ouvert, et seulement à qui a accusé (ou à un organisateur qui ne joue pas), sauf urgence.
  if (P.ouvert && (m.accuse || !m.perso || P.pourTous)) {
    const voix = {}; js.forEach(x => { if (x.accuse) voix[x.accuse] = (voix[x.accuse] ?? 0) + 1; });
    v.fin = { coupables: H.coupables, texte: H.denouement, voix, total: js.filter(x => x.accuse).length, enAttente: P.pourTous ? 0 : js.filter(x => !x.accuse).length,
      scores: js.map(x => ({ id: x.perso, n: score(P, x, t) })).sort((a, b) => b.n - a.n).slice(0, 3),
      trahisons: js.flatMap(x => Object.keys(x.allies).filter(a => x.allies[a] === 2).map(a => ({ de: x.perso, a }))) };
  }
  return cartes.completerVue(P, m, v, t);
}
