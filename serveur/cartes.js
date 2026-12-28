// Jouer « sans cartes » : au lieu d'être cachées dans la maison, les cartes sont confiées une à une à un joueur, au fil de la soirée.
// P.cartes n'existe que dans ces parties. Le destinataire est choisi sans regarder son rôle : recevoir une carte n'apprend rien sur lui.
import { exiger, refuser, noter, melanger } from './commun.js';

/** Durées proposées pour toute l'enquête, en minutes. */
const DUREES = [60, 120, 180], ESSAI = 30_000;

export function preparer(P, duree, t) {
  if (!DUREES.includes(duree)) return;
  const pas = P.essai ? ESSAI : Math.round(duree * 60_000 / P.histoire.indices.length);
  P.cartes = { pas, prochaine: t + pas, reste: null, dernier: null };
}

const estPartage = (P, mot) => P.partages.some(s => s.mot === mot);
const connait = (m, mot) => m.trouves.includes(mot) || Object.hasOwn(m.recus, mot);
const recues = m => m.cartes ?? [];

/** Une carte et la personne qui la reçoit, ou null. D'abord les cartes que personne n'a, dans l'ordre de l'histoire.
    Ensuite celles que quelqu'un garde pour lui : une deuxième personne les trouve, et un silence ne bloque pas l'enquête. */
function choisir(P) {
  const js = P.membres.filter(m => m.perso), actifs = js.filter(m => !m.pause), n = x => js.filter(m => connait(m, x)).length;
  const mots = P.histoire.indices.map(i => i.mot).filter(x => !estPartage(P, x)).sort((a, b) => n(a) - n(b));
  for (const mot of mots) {
    const l = actifs.filter(m => !connait(m, mot)); if (!l.length) continue;
    // Jamais deux de suite à la même personne, sauf s'il n'y a qu'elle : un retardataire rattrape les autres sans tout recevoir d'un coup.
    const autres = l.filter(m => m.id !== P.cartes.dernier);
    return { mot, m: melanger(autres.length ? autres : l).sort((a, b) => recues(a).length - recues(b).length)[0] };
  }
  return null;
}

/** Confie la prochaine carte. trouver(m, mot) applique la règle du mode de jeu, comme si le joueur avait entré le mot. */
export function donner(P, t, trouver) {
  const c = P.cartes, x = choisir(P);
  if (c.reste === null) c.prochaine = t + c.pas;
  if (!x) return false;
  trouver(x.m, x.mot); (x.m.cartes ??= []).push({ mot: x.mot, lu: false }); c.dernier = x.m.id;
  noter(P, t, "Quelqu'un a trouvé une carte.");
  return true;
}

export const JOUEUR = {
  indice() { refuser('Cette partie se joue sans cartes à chercher.'); },
  carteLue(P, m, a) { const c = recues(m).find(c => c.mot === a.mot); if (c) c.lu = true; },
};
/** Suspend ou reprend la distribution. t : l'heure du jeu, arrêtée pendant un entracte. */
export function suspendre(P, on, t) {
  const c = P.cartes; exiger(typeof on === 'boolean', 'Action inconnue.');
  if (on === (c.reste !== null)) return;
  if (on) c.reste = Math.max(0, c.prochaine - t); else { c.prochaine = t + c.reste; c.reste = null; }
}

export function completerVue(P, m, v, t) {
  v.sansCartes = !!P.cartes; if (!P.cartes) return v;
  const c = P.cartes, js = P.membres.filter(x => x.perso), mots = P.histoire.indices.map(i => i.mot);
  if (v.moi) v.moi.cartes = recues(m).filter(c => !c.lu && !estPartage(P, c.mot)).map(c => c.mot);
  if (v.orga) v.orga.cartes = { donnees: mots.filter(x => estPartage(P, x) || js.some(j => connait(j, x))).length, total: mots.length, suspendu: c.reste !== null, reste: c.reste ?? Math.max(0, c.prochaine - t) };
  return v;
}
