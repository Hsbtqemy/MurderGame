// Lecture et vérification des scénarios. Un scénario = un dossier avec scenario.json et ses images.
import fs from 'node:fs';
import path from 'node:path';

const texte = v => typeof v === 'string' && v.trim() !== '';
export const normaliser = v => String(v ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Renvoie { erreurs, avis } : une erreur empêche de jouer, un avis signale un oubli probable. */
export function verifier(s) {
  const erreurs = [], avis = [];
  const exige = (o, champs, ou) => champs.forEach(c => texte(o?.[c]) || erreurs.push(`${ou} : « ${c} » manque ou est vide.`));
  if (!s || typeof s !== 'object') return { erreurs: ['Le fichier ne contient pas un scénario.'], avis };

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

/** Charge tous les scénarios valides des dossiers donnés. Un scénario fautif est ignoré, avec ses erreurs. */
export function chargerScenarios(racines, dire = console.warn) {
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
  }
  return tous;
}
