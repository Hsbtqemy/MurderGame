// Histoires scellées : un fichier que seul le serveur visé peut ouvrir (X25519, HKDF, AES-256-GCM).
// L'organisateur peut ainsi installer une histoire, et y jouer, sans jamais en voir le texte.
import { createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import fs from 'node:fs';

const FORMAT = 'murdergame-scelle-1';
const b64 = b => Buffer.from(b).toString('base64url'), deB64 = s => Buffer.from(String(s), 'base64url');
const jwk = x => ({ kty: 'OKP', crv: 'X25519', x });
const publique = x => createPublicKey({ key: jwk(x), format: 'jwk' });
const derive = (prive, pub, sel) => Buffer.from(hkdfSync('sha256', diffieHellman({ privateKey: prive, publicKey: pub }), sel, FORMAT, 32));
const chiffrer = (cle, clair) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', cle, iv), d = Buffer.concat([c.update(clair), c.final()]); return b64(Buffer.concat([iv, c.getAuthTag(), d])); };
const dechiffrer = (cle, s) => { const b = deB64(s), d = createDecipheriv('aes-256-gcm', cle, b.subarray(0, 12), { authTagLength: 16 }); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };

export const cleValide = x => /^[A-Za-z0-9_-]{43}$/.test(x);
/** { publique, privee } : la clé publique se partage, la privée tient en une ligne. */
export function nouvelleCle() {
  const { x, d } = generateKeyPairSync('x25519').privateKey.export({ format: 'jwk' });
  return { publique: x, privee: `${x}.${d}` };
}
export function sceller(texte, cles) {
  const eph = generateKeyPairSync('x25519'), sel = randomBytes(16), cle = randomBytes(32);
  // La date reste lisible : entre deux versions d'une même histoire, la plus récente gagne.
  return JSON.stringify({ format: FORMAT, date: Date.now(), eph: eph.publicKey.export({ format: 'jwk' }).x, sel: b64(sel),
    pour: Object.fromEntries(cles.map(x => [x.slice(0, 8), chiffrer(derive(eph.privateKey, publique(x), sel), cle)])), contenu: chiffrer(cle, gzipSync(texte)) });
}
export const pourServeur = (scelle, privee) => { try { return Object.hasOwn(JSON.parse(scelle).pour, privee.slice(0, 8)); } catch { return false; } };
export function ouvrir(scelle, privee) {
  const s = JSON.parse(scelle), [x, d] = privee.split('.');
  if (s?.format !== FORMAT || !Object.hasOwn(s.pour ?? {}, x.slice(0, 8))) throw new Error('Ce fichier n\'est pas scellé pour ce serveur.');
  const prive = createPrivateKey({ key: { ...jwk(x), d }, format: 'jwk' });
  const cle = dechiffrer(derive(prive, publique(s.eph), deB64(s.sel)), s.pour[x.slice(0, 8)]);
  return gunzipSync(dechiffrer(cle, s.contenu), { maxOutputLength: 5_000_000 }).toString('utf8');
}
/** La clé du serveur, créée au premier démarrage. La perdre rend illisibles les histoires scellées pour elle. */
export function cleDuServeur(fichier) {
  if (fs.existsSync(fichier)) return JSON.parse(fs.readFileSync(fichier, 'utf8'));
  const cle = nouvelleCle(); fs.writeFileSync(fichier, JSON.stringify(cle), { mode: 0o600 });
  return cle;
}
