// QR code d'un lien court, sans dépendance : octets, correction L, versions 1 à 5 (106 octets au plus).
const VERSIONS = [null, [19, 7], [34, 10], [55, 15], [80, 20], [108, 26]]; // octets de données, octets de correction
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); }
const fois = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;

/** Reed-Solomon : le reste de la division par le polynôme générateur. */
function correction(donnees, n) {
  let g = [1];
  for (let i = 0; i < n; i++) g = [...g, 0].map((c, k) => c ^ (k ? fois(g[k - 1], EXP[i]) : 0));
  const r = [...donnees, ...Array(n).fill(0)];
  for (let i = 0; i < donnees.length; i++) { const c = r[i]; if (c) g.forEach((x, k) => { r[i + k] ^= fois(x, c); }); }
  return r.slice(donnees.length);
}
const MASQUES = [(y, x) => (y + x) % 2, y => y % 2, (y, x) => x % 3, (y, x) => (y + x) % 3, (y, x) => ((y >> 1) + Math.floor(x / 3)) % 2,
  (y, x) => y * x % 2 + y * x % 3, (y, x) => (y * x % 2 + y * x % 3) % 2, (y, x) => ((y + x) % 2 + y * x % 3) % 2];

/** La grille du QR code, true pour une case noire. null si le texte est trop long. */
export function grille(texte) {
  const o = [...new TextEncoder().encode(texte)], v = VERSIONS.findIndex(x => x && o.length + 2 <= x[0]); if (v < 0) return null;
  const [place, ec] = VERSIONS[v], n = 17 + 4 * v;
  let bits = '0100' + o.length.toString(2).padStart(8, '0') + o.map(x => x.toString(2).padStart(8, '0')).join('') + '0000';
  const d = bits.match(/.{8}/g).map(x => parseInt(x, 2)); for (let i = 0; d.length < place; i++) d.push(i % 2 ? 0x11 : 0xec);
  bits = [...d, ...correction(d, ec)].map(x => x.toString(2).padStart(8, '0')).join('');

  const fixe = Array.from({ length: n }, () => Array(n).fill(null)), poser = (y, x, b) => { if (y >= 0 && x >= 0 && y < n && x < n) fixe[y][x] = !!b; };
  // Une mire est faite d'anneaux : max(|dy|, |dx|) donne la distance au centre.
  const mire = (cy, cx, rayon, blancs) => { for (let y = -rayon; y <= rayon; y++) for (let x = -rayon; x <= rayon; x++) poser(cy + y, cx + x, !blancs.includes(Math.max(Math.abs(y), Math.abs(x)))); };
  for (let i = 0; i < n; i++) { poser(6, i, i % 2 === 0); poser(i, 6, i % 2 === 0); }
  mire(3, 3, 4, [2, 4]); mire(3, n - 4, 4, [2, 4]); mire(n - 4, 3, 4, [2, 4]);
  if (v > 1) mire(n - 7, n - 7, 2, [1]);

  const format = (g, m) => {
    let r = (8 | m) << 10; for (let i = 14; i >= 10; i--) if (r >> i & 1) r ^= 0x537 << (i - 10); // correction L = 01
    const f = ((8 | m) << 10 | r) ^ 0x5412, b = i => !!(f >> i & 1);
    for (let i = 0; i < 15; i++) {
      g[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = b(i);
      g[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i] = b(i);
    }
    g[n - 8][8] = true;
  };
  format(fixe, 0); // réserve les cases du format avant de placer les données
  const chemin = [];
  for (let x = n - 1, monte = true; x > 0; x -= 2, monte = !monte) {
    if (x === 6) x--;
    for (let k = 0; k < n; k++) for (const c of [x, x - 1]) { const y = monte ? n - 1 - k : k; if (fixe[y][c] === null) chemin.push([y, c]); }
  }
  // Le masque retenu est celui qui laisse le moins de longues suites et de pavés de même couleur.
  const cout = g => { let p = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (x > 3 && [1, 2, 3, 4].every(k => g[y][x - k] === g[y][x])) p++; if (y > 3 && [1, 2, 3, 4].every(k => g[y - k][x] === g[y][x])) p++;
    if (x && y && g[y][x] === g[y - 1][x] && g[y][x] === g[y][x - 1] && g[y][x] === g[y - 1][x - 1]) p += 3; } return p; };
  return MASQUES.map((masque, m) => { const g = fixe.map(l => [...l]); chemin.forEach(([y, x], i) => { g[y][x] = (bits[i] === '1') !== (masque(y, x) === 0); }); format(g, m); return g; })
    .map(g => [cout(g), g]).sort((a, b) => a[0] - b[0])[0][1];
}
/** Le même en SVG, avec sa marge blanche. Chaîne vide si le texte est trop long. */
export function qr(texte) {
  const g = grille(texte); if (!g) return '';
  const n = g.length + 8;
  return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code du lien d'invitation" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${g.flatMap((l, y) => l.map((b, x) => b ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')}"/></svg>`;
}
