// Choisir le PIN d'organisateur :  node outils/pin.js            (sur le serveur : sudo docker compose exec jeu node outils/pin.js)
// Revenir à la clé seule :         node outils/pin.js --retirer
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { choisirPin, retirerPin } from '../serveur/organisateur.js';

const donnees = process.env.DONNEES || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'donnees');
const fin = (m, code = 1) => { console.log(m); process.exit(code); };
/** Lit une ligne sans l'afficher : chaque chiffre devient un point. */
const demander = question => new Promise(ok => {
  const e = process.stdin; let v = ''; process.stdout.write(question); e.setRawMode(true); e.resume(); e.setEncoding('utf8');
  const lire = s => { for (const c of s) {
    if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
    if (c === '\r' || c === '\n') { e.setRawMode(false); e.pause(); e.off('data', lire); process.stdout.write('\n'); return ok(v); }
    if (c === '\u007f' || c === '\b') { if (v) { v = v.slice(0, -1); process.stdout.write('\b \b'); } } else if (/\d/.test(c)) { v += c; process.stdout.write('•'); }
  } };
  e.on('data', lire);
});

if (process.argv[2] === '--retirer') { retirerPin(donnees); fin('PIN retiré. La clé CLE_ORGA est de nouveau demandée.', 0); }
if (!process.stdin.isTTY) fin('Lance cette commande dans un terminal.');
const pin = await demander('Nouveau PIN, 6 chiffres : ');
if (await demander('Encore une fois : ') !== pin) fin('Les deux PIN sont différents. Rien n\'a changé.');
try { choisirPin(donnees, pin); } catch (e) { fin(`${e.message} Rien n'a changé.`); }
fin('PIN enregistré. Il est actif tout de suite.', 0);
