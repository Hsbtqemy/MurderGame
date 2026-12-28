// Le droit d'organiser : un PIN de 6 chiffres, ou la clé longue du fichier .env.
// Un PIN se devine si les essais sont libres. Deux compteurs l'en empêchent : un par adresse, et un pour le monde entier.
// Un téléphone où le bon PIN a déjà été entré a son propre compteur : un inconnu ne peut donc pas bloquer l'organisateur.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PAR_ADRESSE = 5, FENETRE = 15 * 60_000, PAR_JOUR = 20, JOUR = 24 * 3_600_000, APPAREILS = 20, CLE_SOLIDE = 16;
const sha = v => createHash('sha256').update(v).digest(), pareil = (a, b) => a.length === b.length && timingSafeEqual(a, b);
const lire = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const ecrire = (f, v) => { fs.writeFileSync(`${f}.tmp`, JSON.stringify(v), { mode: 0o600 }); fs.renameSync(`${f}.tmp`, f); };
const hacher = (pin, sel) => scryptSync(pin, Buffer.from(sel, 'base64url'), 32);
const fichierPin = donnees => path.join(donnees, 'pin.json');

export const estPin = v => /^\d{6}$/.test(v);
/** Les PIN que tout le monde essaie en premier : un seul chiffre, une suite, un motif répété. */
export const pinFacile = v => /^(\d)\1+$/.test(v) || /^(\d\d)\1\1$/.test(v) || /^(\d{3})\1$/.test(v) || '01234567890'.includes(v) || '09876543210'.includes(v);

/** Remplacer le PIN oublie aussi les téléphones reconnus et les erreurs passées. */
export function choisirPin(donnees, pin) {
  if (!estPin(pin)) throw new Error('Il faut exactement 6 chiffres.');
  if (pinFacile(pin)) throw new Error('Ce PIN est trop facile à deviner.');
  fs.mkdirSync(donnees, { recursive: true }); const sel = randomBytes(16).toString('base64url');
  ecrire(fichierPin(donnees), { sel, pin: hacher(pin, sel).toString('base64url') });
}
export const retirerPin = donnees => fs.rmSync(fichierPin(donnees), { force: true });

export class Organisateur {
  constructor(donnees, cle) { this.donnees = donnees; this.cle = cle; this.suivi = path.join(donnees, 'organisateur.json'); this.essais = new Map(); }
  // Relu à chaque fois : un PIN choisi en ligne de commande vaut tout de suite, sans redémarrage.
  get pin() { return lire(fichierPin(this.donnees)); }
  get protege() { return !!this.cle || !!this.pin; }
  /** Téléphones reconnus et erreurs du jour, liés au PIN actuel. */
  etat(p, t) {
    const e = lire(this.suivi), id = p?.sel ?? null, s = e && e.pour === id ? e : { pour: id, appareils: [], echecs: 0, depuis: t };
    return t - s.depuis >= JOUR ? { ...s, echecs: 0, depuis: t } : s;
  }
  /**
   * Vérifie ce qui a été entré. Renvoie { ok, bloque, appareil } ; appareil est le jeton à poser sur le téléphone en cas de succès.
   * adresse : d'où vient l'essai. jeton : celui du téléphone, s'il en a un.
   */
  verifier(saisie, adresse, jeton, t = Date.now()) {
    const p = this.pin; if (!this.cle && !p) return { ok: true };
    saisie = String(saisie ?? '').trim();
    const e = this.etat(p, t), h = jeton ? sha(jeton).toString('base64url') : null, connu = !!h && e.appareils.includes(h);
    const cleJuste = !!this.cle && pareil(sha(saisie), sha(this.cle)), solide = this.cle.length >= CLE_SOLIDE;
    // Une clé longue ne se devine pas : elle passe toujours, même quand le PIN est bloqué.
    if (!(cleJuste && solide)) {
      const qui = connu ? h : adresse; let c = this.essais.get(qui); if (!c || c.fin <= t) c = { n: 0, fin: t + FENETRE };
      if (c.n >= PAR_ADRESSE) return { ok: false, bloque: 'adresse', attente: Math.ceil((c.fin - t) / 60_000) };
      if (!connu && e.echecs >= PAR_JOUR) return { ok: false, bloque: 'jour' };
      if (!cleJuste && !(p && estPin(saisie) && pareil(hacher(saisie, p.sel), Buffer.from(p.pin, 'base64url')))) {
        // Une saisie vide n'est pas un essai.
        if (saisie) { c.n++; this.essais.set(qui, c); if (!connu) ecrire(this.suivi, { ...e, echecs: e.echecs + 1 }); }
        return { ok: false };
      }
    }
    if (connu) return { ok: true };
    const appareil = randomBytes(24).toString('base64url');
    ecrire(this.suivi, { ...e, appareils: [...e.appareils, sha(appareil).toString('base64url')].slice(-APPAREILS) });
    return { ok: true, appareil };
  }
  menage(t = Date.now()) { for (const [k, c] of this.essais) if (c.fin <= t) this.essais.delete(k); }
}
