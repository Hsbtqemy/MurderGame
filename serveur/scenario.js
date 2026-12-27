// Lecture et vérification des scénarios. Un scénario = un dossier avec scenario.json et ses images.
import fs from 'node:fs';
import path from 'node:path';
import { verifierAmnesie } from './verifier-amnesie.js';
import { ouvrir, pourServeur } from './sceau.js';

const texte = v => typeof v === 'string' && v.trim() !== '';
export const normaliser = v => String(v ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/Œ/g, 'OE').replace(/Æ/g, 'AE');

/* ---------- Vérités multiples ----------
   Une version ne change que ce qui se découvre en jouant. Tout ce qui est visible au lancement ou sur les cartes est commun,
   sinon un joueur pourrait deviner la version tirée. */
const CHAMPS_VERSION = ['id', 'coupables', 'denouement', 'indices', 'personnages'];
const CHAMPS_INDICE = ['titre', 'texte'], CHAMPS_PERSONNAGE = ['souvenirs', 'relais'];
const objet = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** L'histoire telle qu'elle se joue dans une version : le commun, complété par la version. */
function resoudre({ versions, ...commun }, v) {
  const plus = (o, cle) => Object.hasOwn(o ?? {}, cle) ? o[cle] : {};
  return { ...commun, coupables: v.coupables, denouement: v.denouement,
    indices: commun.indices.map(i => ({ ...i, ...plus(v.indices, i.mot) })),
    personnages: commun.personnages.map(p => ({ ...p, ...plus(v.personnages, p.id) })) };
}
/** Toutes les histoires jouables d'un scénario : une seule s'il n'a pas de « versions ». */
export const verites = s => s.versions ? s.versions.map(v => resoudre(s, v)) : [s];

/** Renvoie { erreurs, avis } : une erreur empêche de jouer, un avis signale un oubli probable. */
export function verifier(s) {
  // Une histoire mal formée au point de faire échouer la vérification est une histoire refusée, pas un serveur arrêté.
  try { return examiner(s); } catch (e) { return { erreurs: [`Le fichier est mal formé : ${e.message}`], avis: [] }; }
}
function examiner(s) {
  if (!objet(s) || s.versions === undefined) return verifierVerite(s);
  const erreurs = [], avis = [], fin = () => ({ erreurs, avis });
  if (!Array.isArray(s.versions) || s.versions.length < 2 || !s.versions.every(objet)) return erreurs.push('« versions » doit être une liste d\'au moins deux versions.'), fin();
  for (const c of ['coupables', 'denouement']) if (s[c] !== undefined) erreurs.push(`Avec « versions », « ${c} » s'écrit dans chaque version, plus en haut du fichier.`);
  for (const c of ['personnages', 'indices']) if (!Array.isArray(s[c]) || !s[c].every(objet)) erreurs.push(`Scénario : la liste « ${c} » manque ou est mal écrite.`);
  if (erreurs.length) return fin();

  const nom = (v, n) => `Version « ${texte(v.id) ? v.id : n + 1} »`, vus = new Set();
  s.versions.forEach((v, n) => {
    const ou = nom(v, n);
    if (!texte(v.id)) erreurs.push(`${ou} : « id » manque.`); else if (vus.has(v.id)) erreurs.push(`${ou} : « id » en double.`); else vus.add(v.id);
    for (const c of Object.keys(v)) if (!CHAMPS_VERSION.includes(c)) erreurs.push(`${ou} : « ${c} » ne peut pas changer d'une version à l'autre, il trahirait la version tirée.`);
    const detail = (cle, existe, permis, quoi) => {
      if (v[cle] === undefined) return;
      if (!objet(v[cle])) return erreurs.push(`${ou} : « ${cle} » doit être rangé par ${quoi}.`);
      for (const [k, o] of Object.entries(v[cle])) {
        if (!existe(k)) erreurs.push(`${ou} : « ${k} » n'existe pas dans « ${cle} ».`);
        if (!objet(o)) { erreurs.push(`${ou}, « ${k} » : contenu illisible.`); continue; }
        for (const c of Object.keys(o)) if (!permis.includes(c)) erreurs.push(`${ou}, « ${k} » : « ${c} » ne peut pas changer d'une version à l'autre, il trahirait la version tirée.`);
      }
    };
    detail('indices', k => s.indices.some(i => i.mot === k), CHAMPS_INDICE, 'mot de carte');
    detail('personnages', k => s.personnages.some(p => p.id === k), CHAMPS_PERSONNAGE, 'personnage');
  });
  if (erreurs.length) return fin();

  const toutes = verites(s), resultats = toutes.map(verifierVerite);
  // Une remarque présente dans toutes les versions vient du commun : on ne la dit qu'une fois.
  for (const [cle, liste] of [['erreurs', erreurs], ['avis', avis]]) {
    const commun = new Set(resultats[0][cle].filter(m => resultats.every(r => r[cle].includes(m))));
    liste.push(...commun);
    resultats.forEach((r, n) => r[cle].forEach(m => commun.has(m) || liste.push(`${nom(s.versions[n], n)}. ${m}`)));
  }
  if (erreurs.length) return fin();
  // Avoir ou non un souvenir manquant, ou une enveloppe laissée, se voit dès le début.
  s.personnages.forEach((p, i) => {
    for (const [quoi, a] of [['souvenirs', x => x.souvenirs.length > 0], ['relais', x => !!x.relais]])
      if (new Set(toutes.map(h => a(h.personnages[i]))).size > 1) erreurs.push(`Personnage « ${p.nom} » : « ${quoi} » existe dans certaines versions seulement, ce qui trahirait la version tirée.`);
    if (new Set(toutes.map(h => JSON.stringify(h.personnages[i].souvenirs.filter(m => !m.besoin.length)))).size > 1)
      avis.push(`Personnage « ${p.nom} » : un souvenir visible dès le lancement change selon la version, son joueur peut la deviner.`);
    if (new Set(toutes.map(h => JSON.stringify(h.personnages[i].souvenirs.map(m => [...m.besoin].sort().join('+')).sort()))).size > 1)
      avis.push(`Personnage « ${p.nom} » : ses souvenirs ne reviennent pas au même moment dans toutes les versions. Un groupe qui rejoue peut s'en servir.`);
  });
  return fin();
}

function verifierVerite(s) {
  const erreurs = [], avis = [];
  const exige = (o, champs, ou) => champs.forEach(c => texte(o?.[c]) || erreurs.push(`${ou} : « ${c} » manque ou est vide.`));
  if (!s || typeof s !== 'object') return { erreurs: ['Le fichier ne contient pas un scénario.'], avis };
  if (s.mode === 'amnesie') return verifierAmnesie(s);
  if (s.mode !== undefined && s.mode !== 'classique') return { erreurs: [`Le mode « ${s.mode} » n'existe pas.`], avis };

  exige(s, ['titre', 'intro', 'question', 'consigne', 'depot'], 'Scénario');
  for (const c of ['personnages', 'indices', 'questions', 'denouement', 'coupables'])
    if (!Array.isArray(s[c]) || !s[c].length) erreurs.push(`Scénario : la liste « ${c} » manque ou est vide.`);
  if (!s.cercles || typeof s.cercles !== 'object') erreurs.push('Scénario : « cercles » manque.');
  if (erreurs.length) return { erreurs, avis };

  const unique = (liste, quoi) => {
    const vus = new Set();
    for (const v of liste) { if (vus.has(v)) erreurs.push(`${quoi} en double : « ${v} ».`); vus.add(v); }
  };
  const ids = new Set(s.personnages.map(p => p.id));
  const mots = new Set(s.indices.map(i => i.mot));
  unique(s.personnages.map(p => p.id), 'Identifiant de personnage');
  unique(s.personnages.map(p => normaliser(p.mot)), 'Mot à placer');
  unique(s.personnages.map(p => normaliser(p.motDePasse)), 'Mot de passe');
  unique(s.indices.map(i => normaliser(i.mot)), "Mot d'indice");
  unique(s.personnages.flatMap(p => (p.souvenirs ?? []).map(m => m.id)), 'Identifiant de souvenir');

  s.indices.forEach((i, n) => exige(i, ['mot', 'titre', 'texte'], `Indice ${n + 1}`));
  s.questions.forEach((q, n) => texte(q) || erreurs.push(`Question ${n + 1} : le texte est vide.`));
  s.denouement.forEach((q, n) => texte(q) || erreurs.push(`Dénouement, paragraphe ${n + 1} : le texte est vide.`));
  for (const [k, c] of Object.entries(s.cercles)) exige(c, ['titre', 'signe', 'secret'], `Cercle « ${k} »`);

  const besoins = (b, ou) => {
    if (!Array.isArray(b)) return erreurs.push(`${ou} : « besoin » doit être une liste de mots d'indices.`);
    b.forEach(m => mots.has(m) || erreurs.push(`${ou} : l'indice « ${m} » n'existe pas.`));
  };
  for (const p of s.personnages) {
    const ou = `Personnage « ${p.nom || p.id} »`;
    exige(p, ['id', 'nom', 'metier', 'bio', 'jeu', 'montrer', 'secret', 'nuit', 'mot', 'cercle', 'motDePasse'], ou);
    if (!/^[a-z0-9-]+$/.test(p.id ?? '')) erreurs.push(`${ou} : « id » n'accepte que des minuscules sans accent, des chiffres et des tirets.`);
    if (!Object.hasOwn(s.cercles, p.cercle)) erreurs.push(`${ou} : le cercle « ${p.cercle} » n'existe pas.`);
    for (const [r, t] of Object.entries(p.relations ?? {})) {
      if (!ids.has(r)) erreurs.push(`${ou} : relation avec « ${r} », qui n'existe pas.`);
      if (!texte(t)) erreurs.push(`${ou} : la relation avec « ${r} » est vide.`);
    }
    for (const c of ['missions', 'souvenirs']) if (!Array.isArray(p[c])) erreurs.push(`${ou} : « ${c} » doit être une liste.`);
    for (const m of Array.isArray(p.souvenirs) ? p.souvenirs : []) {
      exige(m, ['id', 'titre', 'texte'], `${ou}, souvenir`);
      besoins(m.besoin, `${ou}, souvenir « ${m.titre} »`);
    }
    if (p.relais) { exige(p.relais, ['texte'], `${ou}, relais`); besoins(p.relais.besoin, `${ou}, relais`); }
    else if (p.indispensable) avis.push(`${ou} est indispensable mais n'a pas de « relais » : s'il s'absente, ce qu'il sait est perdu.`);
  }
  const noyau = s.personnages.filter(p => p.indispensable);
  if (noyau.length < 2) erreurs.push('Il faut au moins deux personnages « indispensable ».');
  for (const c of s.coupables) {
    const p = s.personnages.find(p => p.id === c);
    if (!p) { erreurs.push(`Le coupable « ${c} » n'est pas un personnage.`); continue; }
    if (!p.indispensable) erreurs.push(`Le coupable « ${c} » doit être « indispensable », sinon la partie peut se jouer sans lui.`);
    if (!(p.souvenirs ?? []).some(m => m.coupable)) avis.push(`Le coupable « ${c} » n'a aucun souvenir marqué « coupable » : il n'apprendra jamais que c'est lui.`);
  }
  for (const k of Object.keys(s.cercles))
    if (noyau.filter(p => p.cercle === k).length < 2) avis.push(`Cercle « ${k} » : moins de deux personnages indispensables, le signe peut rester sans réponse.`);
  return { erreurs, avis };
}

const IMAGE = ['svg', 'webp', 'png', 'jpg'];
const image = (dossier, nom) => IMAGE.map(e => `${nom}.${e}`).find(f => fs.existsSync(path.join(dossier, f))) ?? null;

/** Charge tous les scénarios valides des dossiers donnés. Un scénario fautif est ignoré, avec ses erreurs.
    fermees reçoit le nom et la raison de chaque histoire scellée du premier dossier, celui du jeu, qui ne s'ouvre pas. */
export function chargerScenarios(racines, dire = console.warn, privee = null, fermees = []) {
  const tous = new Map();
  for (const racine of racines) {
    if (!fs.existsSync(racine)) continue;
    for (const id of fs.readdirSync(racine).sort()) {
      const dossier = path.join(racine, id), fichier = path.join(dossier, 'scenario.json');
      if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(fichier)) continue;
      let histoire;
      try { histoire = JSON.parse(fs.readFileSync(fichier, 'utf8')); }
      catch (e) { dire(`Scénario « ${id} » ignoré, JSON invalide : ${e.message}`); continue; }
      const { erreurs } = verifier(histoire);
      if (erreurs.length) { dire(`Scénario « ${id} » ignoré :\n  - ${erreurs.join('\n  - ')}`); continue; }
      tous.set(id, { id, dossier, histoire, couverture: image(dossier, 'couverture'),
        portraits: Object.fromEntries(histoire.personnages.map(p => [p.id, image(dossier, `portraits/${p.id}`)])) });
    }
    if (privee) for (const f of fs.readdirSync(racine).sort()) if (f.endsWith('.scelle')) {
      // Rien d'une histoire scellée ne doit passer dans les journaux, même en cas d'erreur.
      let contenu = '';
      try {
        contenu = fs.readFileSync(path.join(racine, f), 'utf8'); const s = lireScelle(contenu, privee);
        // Livrée avec le jeu et installée à la main : la plus récente reste, celle du jeu à date égale.
        if (!(tous.get(s.id)?.date >= s.date)) tous.set(s.id, s);
      } catch {
        const cle = !pourServeur(contenu, privee);
        dire(`Histoire scellée « ${f} » ignorée : ${cle ? 'elle est scellée pour une autre clé que celle de ce serveur (voir /sceau)' : 'elle est illisible ou contient des erreurs'}.`);
        if (racine === racines[0]) fermees.push({ nom: f.slice(0, -7), cle });
      }
    }
  }
  return tous;
}

/** Ouvre et vérifie une histoire scellée. L'erreur ne dit jamais ce qu'il y a dedans. */
export function lireScelle(contenu, privee) {
  let histoire, date;
  try { histoire = JSON.parse(ouvrir(contenu, privee)); date = Number(JSON.parse(contenu).date) || 0; } catch { throw new Error('Ce fichier ne s\'ouvre pas. Il est abîmé, ou scellé pour un autre serveur.'); }
  const n = verifier(histoire).erreurs.length;
  if (n) throw new Error(`Cette histoire contient ${n} erreur${n > 1 ? 's' : ''}. Renvoie-la à la personne qui l'a écrite.`);
  const id = `s-${normaliser(histoire.titre).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'histoire'}`;
  return { id, date, dossier: null, histoire, couverture: null, portraits: {} };
}
