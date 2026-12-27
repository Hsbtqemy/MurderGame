// Vérification d'une histoire en mode amnésie. Même contrat que verifier() : { erreurs, avis }.
import { normaliser } from './scenario.js';
import { cleMot, distribuer, liste as invites } from './amnesie.js';

const texte = v => typeof v === 'string' && v.trim() !== '';
const liste = v => Array.isArray(v) ? v : [];
const objet = v => !!v && typeof v === 'object' && !Array.isArray(v);
// Les rôles sont tirés au sort : « tu es arrivé » ne convient pas à tout le monde.
const ACCORD = /\b(?:tu\s+(?:es|étais|seras|serais|as été|te sens|te sentais)|tu\s+t['’](?:es|étais))\s+(?:(?:pas|plus|trop|très|bien|mal|si|encore|toujours|déjà|jamais|tout|toute)\s+)*(\p{L}*(?:é|ée|i|ie|u|ue|eux|euse|if|ive|ain|aine|ant|ante|ent|ente)|seule?|assise?|prise?|morte?|fière?|inquiète?|jalouse?|surprise?|mise?)(?![\p{L}])/iu;
const COD = /\bt['’](?:a|as|ont|avait|avaient|aurait)\s+(?:\p{L}+\s+)?(abandonn|quitt|trahi|bless|oubli|aim|détest|sauv|vir|licenci|embauch|humili|reconnu|surpris|chass|aid|remplac|élev)(ée?|e?)(?![\p{L}])/iu;
const INVARIABLES = new Set(['aussi', 'ici', 'ainsi', 'souvent', 'vraiment', 'maintenant', 'pourtant', 'avant', 'devant', 'autant', 'lui', 'parmi', 'celui', 'qui', 'demi']);

export function verifierAmnesie(h) {
  const erreurs = [], avis = [], fin = () => ({ erreurs, avis });
  const exige = (o, champs, ou) => champs.forEach(c => texte(o?.[c]) || erreurs.push(`${ou} : « ${c} » manque ou est vide.`));
  exige(h, ['titre', 'intro', 'reveil', 'question', 'depot'], 'Scénario');
  for (const c of ['personnages', 'absents', 'tics', 'objets', 'liens', 'indices', 'questions', 'denouement', 'coupables'])
    if (!Array.isArray(h[c]) || !h[c].length) erreurs.push(`Scénario : la liste « ${c} » manque ou est vide.`);
  for (const c of ['personnages', 'absents', 'tics', 'objets', 'liens', 'indices']) if (liste(h[c]).some(x => !objet(x))) erreurs.push(`Scénario : « ${c} » contient un élément mal écrit.`);
  if (!objet(h.themes)) erreurs.push('Scénario : « themes » manque.');
  if (!objet(h.mort)) erreurs.push('Scénario : « mort » manque.');
  if (erreurs.length) return fin();

  const unique = (l, quoi) => { const vus = new Set(); for (const v of l) { if (vus.has(v)) erreurs.push(`${quoi} en double : « ${v} ».`); vus.add(v); } };
  const gens = [...h.personnages, h.mort, ...h.absents], ids = new Set(gens.map(x => x.id)), joues = new Set(h.personnages.map(p => p.id)), cartes = new Set(h.indices.map(i => i.mot));
  for (const x of [h.mort, ...h.absents]) if (x.genre !== undefined && !['f', 'm'].includes(x.genre)) erreurs.push(`« ${x.nom} » : « genre » vaut "f" ou "m".`);
  gens.forEach(x => { exige(x, ['id', 'nom'], `« ${x.nom || x.id} »`); if (!/^[a-z0-9-]+$/.test(x.id ?? '')) erreurs.push(`« ${x.nom} » : « id » n'accepte que des minuscules sans accent, des chiffres et des tirets.`); });
  unique(gens.map(x => x.id), 'Identifiant'); unique(gens.map(x => normaliser(x.nom)), 'Nom');
  unique(h.indices.map(i => normaliser(i.mot)), 'Mot de carte');
  h.indices.forEach((i, n) => exige(i, ['mot', 'titre', 'texte'], `Indice ${n + 1}`));
  h.questions.forEach((q, n) => texte(q) || erreurs.push(`Question ${n + 1} : vide.`));
  h.denouement.forEach((q, n) => texte(q) || erreurs.push(`Dénouement, paragraphe ${n + 1} : vide.`));
  h.tics.forEach((x, n) => exige(x, ['toi', 'autre'], `Tic ${n + 1}`)); h.objets.forEach((x, n) => exige(x, ['toi', 'autre'], `Objet ${n + 1}`));
  for (const [k, l] of Object.entries(h.themes)) if (!Array.isArray(l) || !l.every(texte)) erreurs.push(`Thème « ${k} » : une liste de mots est attendue.`);
  const besoins = (b, ou) => Array.isArray(b) ? b.forEach(m => cartes.has(m) || erreurs.push(`${ou} : la carte « ${m} » n'existe pas.`)) : erreurs.push(`${ou} : « besoin » doit être une liste.`);

  for (const p of h.personnages) {
    const ou = `Personnage « ${p.nom} »`;
    exige(p, ['image', 'bio', 'secret'], ou);
    for (const c of ['missions', 'souvenirs', 'identite']) if (!Array.isArray(p[c])) erreurs.push(`${ou} : « ${c} » doit être une liste.`);
    if (liste(p.identite).length !== 2) erreurs.push(`${ou} : il faut exactement deux souvenirs dans « identite ».`);
    for (const [n, s] of liste(p.identite).entries()) {
      const la = `${ou}, souvenir d'identité ${n + 1}`;
      if (!objet(s)) { erreurs.push(`${la} : mal écrit.`); continue; }
      exige(s, ['id', 'theme', 'sensation'], la);
      if (texte(s.theme) && !Object.hasOwn(h.themes, s.theme)) erreurs.push(`${la} : le thème « ${s.theme} » n'est pas dans « themes ».`);
      if (liste(s.crans).length !== 3 || !s.crans.every(texte)) erreurs.push(`${la} : « crans » doit contenir trois textes.`);
      if (!liste(s.coeur).length || liste(s.voisins).length < 2 || ![...liste(s.coeur), ...liste(s.voisins)].every(texte)) erreurs.push(`${la} : il faut au moins un mot dans « coeur » et deux dans « voisins ».`);
      if (s.trompeurs !== undefined && !(Array.isArray(s.trompeurs) && s.trompeurs.every(x => texte(x?.mot) && texte(x?.image)))) erreurs.push(`${la} : chaque élément de « trompeurs » a un « mot » et une « image ».`);
      for (const x of [...liste(s.coeur), ...liste(s.voisins), ...liste(s.trompeurs).map(x => x?.mot)]) if (texte(x) && !cleMot(x)) erreurs.push(`${la} : « ${x} » ne contient ni lettre ni chiffre.`);
      if (Array.isArray(s.trompeurs ?? []) && liste(s.trompeurs).every(x => texte(x?.mot))) unique([...liste(s.coeur), ...liste(s.voisins), ...liste(s.trompeurs).map(x => x.mot)].map(cleMot), `${la}, mot`);
    }
    if (p.genre !== undefined && !['f', 'm'].includes(p.genre)) erreurs.push(`${ou} : « genre » vaut "f" ou "m".`);
    for (const m of liste(p.souvenirs)) { exige(m, ['id', 'titre', 'texte'], `${ou}, souvenir`); besoins(m.besoin, `${ou}, souvenir « ${m.titre} »`); }
    if (p.relais) { exige(p.relais, ['texte'], `${ou}, relais`); besoins(p.relais.besoin, `${ou}, relais`); }
    if (p.autresLiens !== undefined && !Array.isArray(p.autresLiens)) erreurs.push(`${ou} : « autresLiens » doit être une liste.`);
    for (const l of liste(p.autresLiens)) { exige(l, ['phrase'], `${ou}, autre lien`); if (!ids.has(l?.avec) || joues.has(l?.avec)) erreurs.push(`${ou} : « autresLiens » ne relie qu'au mort ou à un absent.`); }
  }
  unique(h.personnages.flatMap(p => [...liste(p.identite), ...liste(p.souvenirs)].map(s => s?.id)), 'Identifiant de souvenir');
  const paires = [];
  h.liens.forEach((l, n) => {
    const ou = `Lien ${n + 1}`;
    if (liste(l.entre).length !== 2 || l.entre[0] === l.entre[1] || !l.entre.every(i => joues.has(i))) return erreurs.push(`${ou} : « entre » doit citer deux personnages différents.`);
    paires.push([...l.entre].sort().join(' et ')); l.entre.forEach(i => exige(l[i], ['impression', 'phrase', 'scene'], `${ou}, côté « ${i} »`));
  });
  unique(paires, 'Lien');
  const noyau = h.personnages.filter(p => p.indispensable), intrus = h.personnages.filter(p => p.horsListe);
  if (noyau.length < 3) erreurs.push('Il faut au moins trois personnages « indispensable ».');
  if (h.absents.length < 1 + intrus.length) erreurs.push(`Il faut ${1 + intrus.length} absents : un, plus un par personnage hors liste.`);
  for (const c of h.coupables) {
    const p = h.personnages.find(p => p.id === c);
    if (!p) { erreurs.push(`Le coupable « ${c} » n'est pas un personnage.`); continue; }
    if (!p.indispensable) erreurs.push(`Le coupable « ${c} » doit être « indispensable ».`);
    if (!liste(p.souvenirs).some(m => m.coupable)) avis.push(`Le coupable « ${c} » n'a aucun souvenir marqué « coupable ».`);
  }

  if (h.corbeau !== undefined) {
    const c = h.corbeau;
    if (!objet(c)) erreurs.push('« corbeau » est mal écrit.');
    else {
      exige(c, ['fiche'], 'Corbeau');
      for (const k of ['missions', 'phrases']) if (!liste(c[k]).length || !c[k].every(texte)) erreurs.push(`Corbeau : « ${k} » doit être une liste de textes.`);
      if (liste(c.phrases).some(x => x.length > 140)) erreurs.push('Corbeau : une phrase prête dépasse 140 caractères.');
      // L'absence d'une rumeur sur le mort ou un absent le désignerait.
      for (const x of gens) if (!x.horsListe && !texte(c.rumeurs?.[x.id])) erreurs.push(`Corbeau : il manque la rumeur sur « ${x.nom} ».`);
      for (const k of Object.keys(objet(c.rumeurs) ? c.rumeurs : {})) if (!ids.has(k)) erreurs.push(`Corbeau : la rumeur « ${k} » ne correspond à personne.`);
    }
  }

  const trouvailles = h.personnages.flatMap(p => liste(p.identite).map(s => [p, s?.trouvaille]).filter(([, x]) => x !== undefined));
  for (const [p, x] of trouvailles) {
    exige(x, ['objet', 'idee'], `Personnage « ${p.nom} », trouvaille`);
    if (!objet(x)) continue;
    if (x.doute !== undefined && !texte(x.doute)) erreurs.push(`Personnage « ${p.nom} », trouvaille : « doute » est vide.`);
    if (x.verite !== undefined) { exige(x.verite, ['texte'], `Personnage « ${p.nom} », vérité de la trouvaille`); besoins(x.verite?.besoin, `Personnage « ${p.nom} », vérité de la trouvaille`); }
    if (x.proprietaire !== undefined) {
      exige(x.proprietaire, ['id', 'texte'], `Personnage « ${p.nom} », propriétaire de la trouvaille`);
      if (!ids.has(x.proprietaire?.id) || x.proprietaire.id === p.id) erreurs.push(`Personnage « ${p.nom} », trouvaille : le propriétaire doit être quelqu'un d'autre de l'histoire.`);
    }
    if (x.explication !== undefined) erreurs.push(`Personnage « ${p.nom} », trouvaille : « explication » n'existe plus. Écris « doute » et « verite ».`);
  }
  if (h.sabotage !== undefined) {
    const S = h.sabotage;
    if (!liste(S?.images).length || !S.images.every(x => texte(x) || texte(x?.image))) erreurs.push('Sabotage : « images » doit être une liste de { "image", "trait" }.');
    if (!liste(S?.objets).length || !S.objets.every(objet)) erreurs.push('Sabotage : « objets » doit être une liste.');
    else S.objets.forEach((x, n) => { exige(x, ['objet', 'idee'], `Sabotage, objet ${n + 1}`); if (Object.keys(x).length > 2) erreurs.push(`Sabotage, objet ${n + 1} : seulement « objet » et « idee ».`); });
    unique([...h.personnages.flatMap(p => liste(p.identite).flatMap(s => liste(s?.trompeurs).map(t => t?.image))), ...liste(S?.images).map(x => x?.image ?? x)], 'Fausse image');
    // Sans objets au doute par défaut ni fausses images dans l'histoire, un coup du coupable se repère.
    if (trouvailles.filter(([, x]) => !x?.doute && !x?.verite).length < 3) avis.push('Sabotage : il faut au moins trois trouvailles sans « doute » ni « verite », sinon un objet glissé se repère.');
    if (h.personnages.flatMap(p => liste(p.identite).flatMap(s => liste(s?.trompeurs))).length < 3) avis.push('Sabotage : il faut au moins trois mots trompeurs, sinon une fausse image soufflée se repère.');
    if (!h.indices.some(i => i.marge)) avis.push('Sabotage : aucune carte n\'a de « marge », une note en marge viendra donc toujours du coupable.');
  }
  // Dès qu'une fiche se remplit, tout souvenir et toute fausse image doit y écrire : un manque trahirait lequel est faux.
  const identites = h.personnages.flatMap(p => liste(p.identite).map((s, n) => [`Personnage « ${p.nom} », souvenir d'identité ${n + 1}`, s ?? {}]));
  if (identites.some(([, s]) => s.fiche !== undefined)) {
    for (const [ou, s] of identites) {
      if (liste(s.fiche).length !== 3 || !s.fiche.every(texte)) erreurs.push(`${ou} : « fiche » doit contenir trois traits.`);
      if (liste(s.trompeurs).some(t => !texte(t?.trait))) erreurs.push(`${ou} : chaque mot trompeur doit avoir un « trait ».`);
    }
    if (liste(h.sabotage?.images).some(x => !texte(x?.trait))) erreurs.push('Sabotage : chaque image doit avoir un « trait ».');
  }
  if (h.nomLibre) {
    exige(h, ['bioHorsListe'], 'Scénario'); for (const x of [h.mort, ...h.absents]) exige(x, ['bio'], `« ${x.nom} »`);
    // Un texte qui dit son nom au joueur rendrait l'erreur impossible. Un nom de famille porté par plusieurs invités ne désigne personne.
    const mots = x => normaliser(x.nom).split(/[^A-Z]+/).filter(w => w.length > 1);
    const propres = p => mots(p).filter(w => !gens.some(g => g !== p && mots(g).includes(w)));
    const adresses = p => { const { nom, bio, relais, id, identite, ...reste } = p;
      return [reste, ...liste(identite).map(s => ({ ...s, id: '', trouvaille: s?.trouvaille && { ...s.trouvaille, proprietaire: undefined } })), ...h.liens.filter(l => liste(l.entre).includes(p.id)).map(l => l[p.id]),
        ...trouvailles.map(([, x]) => x?.proprietaire).filter(x => x?.id === p.id).map(x => x.texte)]; };
    for (const p of h.personnages) {
      const lus = []; (function lire(o, cle) { if (typeof o === 'string') { if (!['id', 'theme', 'avec', 'mot'].includes(cle)) lus.push(o); } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (!['besoin', 'coeur', 'voisins'].includes(k)) lire(v, k); })(adresses(p));
      for (const x of lus) { const w = propres(p).find(w => normaliser(x).split(/[^A-Z]+/).includes(w)); if (w) erreurs.push(`Personnage « ${p.nom} » : avec « nomLibre », un texte qui lui est adressé ne doit pas dire son nom : « ${x.slice(0, 60)} ».`); }
    }
  }
  // Le nom d'un intrus n'est pas sur la liste : le lire ailleurs le démasquerait.
  for (const f of h.personnages.filter(p => p.horsListe)) {
    const siens = normaliser(f.nom).split(/[^A-Z]+/).filter(w => w.length > 1 && !gens.some(g => g !== f && normaliser(g.nom).split(/[^A-Z]+/).includes(w)));
    const dit = o => typeof o === 'string' ? normaliser(o).split(/[^A-Z]+/).some(w => siens.includes(w)) : !!o && typeof o === 'object' && Object.entries(o).some(([k, v]) => !['id', 'avec', 'entre'].includes(k) && dit(v));
    for (const p of h.personnages) if (p !== f && (dit({ ...p, nom: '' }) || h.liens.some(l => liste(l.entre).includes(p.id) && dit(l[p.id])))) avis.push(`Personnage « ${p.nom} » : un de ses textes dit le nom de « ${f.nom} », qui n'est pas sur la liste.`);
  }
  const sans = h.personnages.filter(p => !p.genre).length;
  if (sans && sans < h.personnages.length) avis.push('Certains personnages ont un « genre » et d\'autres non.');
  // Une note qui cite un nom absent de la liste désignerait un personnage non joué.
  const surs = new Set([...h.personnages.filter(p => p.indispensable && !p.horsListe).map(p => p.id), h.mort.id, h.absents[0].id]);
  for (const i of h.indices) if (i.marge !== undefined && !surs.has(i.marge)) erreurs.push(`Carte « ${i.mot} » : « marge » doit citer un personnage indispensable, le mort ou le premier absent.`);

  // Tous les textes montrés aux joueurs, pour les marqueurs et les accords.
  const textes = []; (function lire(o, ou) { if (typeof o === 'string') textes.push([ou, o]); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) lire(v, ou ? `${ou}.${k}` : k); })(h, '');
  const cites = new Set();
  for (const [ou, x] of textes) {
    for (const m of x.match(/\{[^}]*\}/g) ?? []) { const [, id] = m.match(/^\{(?:tic|objet):([a-z0-9-]+)\}$/) ?? []; if (!id || !ids.has(id)) erreurs.push(`${ou} : « ${m} » n'est pas reconnu.`); else if (!joues.has(id)) cites.add(id); }
    // Un personnage dont le genre est connu de son joueur peut s'accorder.
    const [, zone, n, reste] = ou.match(/^(personnages|liens)\.(\d+)\.(.*)$/) ?? [];
    // Une vie peut être lue par quelqu'un qui se trompe de nom : elle ne doit pas trahir le genre.
    if (zone === 'personnages' ? h.personnages[n].genre && !(h.nomLibre && reste === 'bio') : zone && h.personnages.find(p => p.id === reste.split('.')[0])?.genre) continue;
    const a = x.match(ACCORD), c = x.match(COD);
    if (a && !INVARIABLES.has(a[1].toLowerCase())) avis.push(`${ou} : « ${a[0]} » s'accorde peut-être au masculin ou au féminin.`);
    else if (c) avis.push(`${ou} : « ${c[0]} » s'accorde peut-être au masculin ou au féminin.`);
  }
  for (const c of ['tics', 'objets']) if (h[c].length < h.personnages.length + cites.size) erreurs.push(`« ${c} » : il en faut au moins ${h.personnages.length + cites.size}.`);
  if (erreurs.length) return fin();

  // Un texte d'identité ne doit pas nommer quelqu'un qui peut manquer à la partie.
  const prenom = x => normaliser(x.nom).split(' ')[0], fragiles = h.personnages.filter(p => !p.indispensable || p.horsListe);
  for (const p of h.personnages) for (const f of fragiles) if (f !== p) {
    const m = new RegExp(`(^|[^A-Z])${prenom(f).replace(/[^A-Z-]/g, '.')}([^A-Z]|$)`);
    if ([p.image, ...p.identite.flatMap(s => [s.sensation, ...s.crans, ...(s.trompeurs ?? []).map(t => t.image)])].some(x => m.test(normaliser(x)))) avis.push(`Personnage « ${p.nom} » : un texte d'identité nomme « ${f.nom} », qui peut ne pas être sur la liste.`);
  }
  // Partie jouée d'avance à chaque effectif : les mots confiés suffisent-ils à tout retrouver ?
  const ordre = [...noyau, ...h.personnages.filter(p => !p.indispensable)].map(p => p.id);
  // La silhouette dit son genre au joueur : il doit rester assez de noms possibles.
  if (h.personnages.some(p => p.genre)) {
    if ([h.mort, ...h.absents].some(x => !x.genre)) avis.push('Ajoute « genre » au mort et aux absents, pour vérifier qu\'il reste assez de noms possibles. Il n\'est jamais montré.');
    else for (let n = noyau.length; n <= ordre.length; n++) {
      const possibles = invites({ histoire: h, roles: ordre.slice(0, n) }).map(x => gens.find(g => g.nom === x));
      for (const [g, mot] of [['f', 'femme'], ['m', 'homme']]) { const k = possibles.filter(x => x.genre === g || x.epicene === true).length; if (k < 3) avis.push(`À ${n} joueurs, la liste compte ${k} nom(s) de ${mot} : il en faut au moins trois.`); }
    }
  }
  for (let n = noyau.length; n <= ordre.length; n++) { const r = ordre.slice(0, n); if (!distribuer(h, r, r).complet) avis.push(`À ${n} joueurs, les mots confiés ne suffisent pas à rendre nets tous les souvenirs d'identité. Un mot touche peut-être trop de personnages.`); }
  return fin();
}
