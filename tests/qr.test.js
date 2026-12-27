import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { grille, qr } from '../public/qr.js';

test('le QR code du lien garde sa forme', () => {
  const g = grille('https://murder.edito-revue.fr/p/ABCDE'); assert.equal(g.length, 29); // version 3
  assert.deepEqual(g[0].slice(0, 8), [true, true, true, true, true, true, true, false]);
  // Les deux copies du format sont identiques, et sont l'un des huit mots prévus par la norme pour la correction L.
  const f = [...[0, 1, 2, 3, 4, 5, 7, 8].map(x => g[8][x]), g[7][8], ...[5, 4, 3, 2, 1, 0].map(y => g[y][8])].map(Number).join('');
  assert.ok(['111011111000100', '111001011110011', '111110110101010', '111100010011101', '110011000101111', '110001100011000', '110110001000001', '110100101110110'].includes(f), f);
  assert.equal([...[0, 1, 2, 3, 4, 5, 6].map(i => g[28 - i][8]), ...[7, 6, 5, 4, 3, 2, 1, 0].map(i => g[8][28 - i])].map(Number).join(''), f);
  // Cette grille a été lue avec un lecteur indépendant. Si le code change, relis-la avant de changer l'empreinte.
  assert.equal(createHash('sha256').update(g.flat().map(Number).join('')).digest('hex').slice(0, 16), 'b2451000fe9cb9c8');
  assert.equal(grille('x'.repeat(107)), null); assert.equal(qr('x'.repeat(107)), '');
});
