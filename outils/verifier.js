// Vérifie un scénario : npm run verifier -- scenarios/belvedere
import fs from 'node:fs';
import path from 'node:path';
import { verifier } from '../serveur/scenario.js';

const cible = process.argv[2];
if (!cible) { console.error('Indique le dossier du scénario, par exemple : npm run verifier -- scenarios/belvedere'); process.exit(2); }
let s;
try { s = JSON.parse(fs.readFileSync(cible.endsWith('.json') ? cible : path.join(cible, 'scenario.json'), 'utf8')); }
catch (e) { console.error(`Lecture impossible : ${e.message}`); process.exit(1); }
const { erreurs, avis } = verifier(s);
erreurs.forEach(e => console.log(`ERREUR  ${e}`));
avis.forEach(a => console.log(`AVIS    ${a}`));
if (!erreurs.length) console.log(`« ${s.titre} » est jouable, de ${s.personnages.filter(p => p.indispensable).length} à ${s.personnages.length} joueurs${s.versions ? `, avec ${s.versions.length} vérités possibles` : ''}.`);
process.exit(erreurs.length ? 1 : 0);
