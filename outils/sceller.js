// Scelle une histoire pour un serveur :  node outils/sceller.js DOSSIER SORTIE.scelle CLE [AUTRE_CLE…]
// Crée une clé d'auteur :                 node outils/sceller.js --nouvelle-cle
// Rouvre une copie avec sa clé privée :   CLE_PRIVEE=… node outils/sceller.js --ouvrir FICHIER.scelle SORTIE.json
import fs from 'node:fs';
import path from 'node:path';
import { nouvelleCle, sceller, ouvrir, cleValide } from '../serveur/sceau.js';
import { verifier } from '../serveur/scenario.js';

const [a, b, ...reste] = process.argv.slice(2);
const fin = m => { console.error(m); process.exit(1); };
if (a === '--nouvelle-cle') console.log(JSON.stringify(nouvelleCle(), null, 2));
else if (a === '--ouvrir') { try { fs.writeFileSync(reste[0], ouvrir(fs.readFileSync(b, 'utf8'), process.env.CLE_PRIVEE ?? ''), { mode: 0o600 }); } catch (e) { fin(`Impossible d'ouvrir : ${e.message}`); } }
else {
  if (!a || !b || !reste.length) fin('Usage : node outils/sceller.js DOSSIER SORTIE.scelle CLE [AUTRE_CLE…]');
  if (!reste.every(cleValide)) fin('Une clé est mal copiée : elle fait 43 caractères.');
  const texte = fs.readFileSync(a.endsWith('.json') ? a : path.join(a, 'scenario.json'), 'utf8');
  if (verifier(JSON.parse(texte)).erreurs.length) fin('Cette histoire a des erreurs. Lance d\'abord : npm run verifier -- ' + a);
  fs.writeFileSync(b, sceller(texte, reste));
  console.log(`Scellé pour ${reste.length} clé(s) : ${b}`);
}
