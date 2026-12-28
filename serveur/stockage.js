// Une partie = un fichier JSON. Écriture dans un fichier temporaire puis renommage :
// un redémarrage du serveur au mauvais moment ne peut pas laisser un fichier à moitié écrit.
import fs from 'node:fs';
import path from 'node:path';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE = new RegExp(`^[${ALPHABET}]{5}$`);

export class Stockage {
  constructor(dossier) {
    this.dossier = path.join(dossier, 'parties');
    fs.mkdirSync(this.dossier, { recursive: true, mode: 0o700 });
    this.memoire = new Map();
  }
  fichier(code) { return path.join(this.dossier, `${code}.json`); }
  lire(code) {
    if (!CODE.test(code)) return null;
    if (this.memoire.has(code)) return this.memoire.get(code);
    let P;
    try { P = JSON.parse(fs.readFileSync(this.fichier(code), 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    this.memoire.set(code, P);
    return P;
  }
  ecrire(P) {
    const f = this.fichier(P.code), tmp = `${f}.tmp`, fd = fs.openSync(tmp, 'w', 0o600);
    // writeFileSync insiste jusqu'au dernier octet, ou échoue : l'ancienne version reste alors en place.
    try { fs.writeFileSync(fd, JSON.stringify(P)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, f);
    this.memoire.set(P.code, P);
  }
  /** Oublie en mémoire les parties que plus personne ne regarde ; elles restent sur le disque. */
  liberer(garder) { for (const code of this.memoire.keys()) if (!garder(code)) this.memoire.delete(code); }
  codeLibre(hasard) {
    let c; do c = Array.from({ length: 5 }, () => ALPHABET[hasard(ALPHABET.length)]).join(''); while (fs.existsSync(this.fichier(c)));
    return c;
  }
}
