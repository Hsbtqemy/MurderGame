// Ce que partagent les deux modes de jeu.
import { randomInt } from 'node:crypto';

/** Action refusée : le message est affiché tel quel au joueur. */
export class Refus extends Error {}
export const refuser = m => { throw new Refus(m); };
export const exiger = (cond, m) => cond || refuser(m);
export const membre = (P, id) => P.membres.find(m => m.id === id);
export const noter = (P, t, x, qui = null) => P.journal.push({ t, x, ...(qui ? { qui } : {}) });
export function melanger(l) {
  const r = [...l];
  for (let i = r.length - 1; i > 0; i--) { const j = randomInt(i + 1); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
export function carnet(m, a) {
  exiger(a.carnet && typeof a.carnet === 'object' && !Array.isArray(a.carnet), 'Carnet illisible.');
  exiger(JSON.stringify(a.carnet).length <= 60_000, 'Ton carnet est plein.');
  // Deux onglets ou deux téléphones : une version périmée n'écrase rien, l'appelant fusionne puis renvoie.
  const v = m.carnetVersion ?? 0;
  if (a.version !== undefined && a.version !== v) return { perime: true, version: v, carnet: m.carnet ?? {} };
  m.carnet = a.carnet; m.carnetVersion = v + 1;
  return { version: v + 1 };
}
