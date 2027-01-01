import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

export type P3 = [x: number, y: number, z: number];

/**
 * Skins a grid of points (rings × points per ring) with smooth shading. When `closed`, the first and
 * last point of each ring coincide and share a normal. `group` picks a material index per quad.
 * Triangles are oriented outwards automatically.
 */
export function loft(rings: P3[][], closed: boolean, group?: (c: P3, ring: number, point: number) => number): BufferGeometry {
  const n = rings[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  rings.forEach((r, i) => r.forEach((p, j) => {
    pos.push(...p);
    uv.push(j / (n - 1), i / (rings.length - 1));
  }));
  const buckets: number[][] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
      const q = [rings[i][j], rings[i][j + 1], rings[i + 1][j], rings[i + 1][j + 1]];
      const mid: P3 = [0, 0, 0];
      for (const p of q) for (let k = 0; k < 3; k++) mid[k] += p[k] / 4;
      (buckets[group ? group(mid, i, j) : 0] ??= []).push(a, b, c, b, d, c);
    }
  }
  const at = (i: number) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  let volume = 0;
  for (const b of buckets) if (b) for (let t = 0; t < b.length; t += 3) volume += at(b[t]).dot(at(b[t + 1]).cross(at(b[t + 2])));
  const index: number[] = [];
  const g = new BufferGeometry();
  buckets.forEach((b, m) => {
    if (volume < 0) for (let t = 0; t < b.length; t += 3) [b[t], b[t + 1]] = [b[t + 1], b[t]];
    g.addGroup(index.length, b.length, m);
    for (const i of b) index.push(i);
  });
  g.setIndex(index);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  if (closed) {
    const nor = g.getAttribute('normal');
    const v = new Vector3(), w = new Vector3();
    for (let i = 0; i < rings.length; i++) {
      const a = i * n, b = a + n - 1;
      v.fromBufferAttribute(nor, a).add(w.fromBufferAttribute(nor, b)).normalize();
      nor.setXYZ(a, v.x, v.y, v.z);
      nor.setXYZ(b, v.x, v.y, v.z);
    }
  }
  return g;
}

/** Smooth (monotone cubic) interpolation through [x, y] knots sorted by x. */
export function curve(knots: [number, number][]): (x: number) => number {
  const n = knots.length;
  const s = knots.slice(1).map((k, i) => (k[1] - knots[i][1]) / (k[0] - knots[i][0]));
  const m = knots.map((_, i) => {
    if (i === 0) return s[0];
    if (i === n - 1) return s[n - 2];
    return s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]);
  });
  return (x) => {
    if (x <= knots[0][0]) return knots[0][1];
    if (x >= knots[n - 1][0]) return knots[n - 1][1];
    let i = 0;
    while (x > knots[i + 1][0]) i++;
    const h = knots[i + 1][0] - knots[i][0], t = (x - knots[i][0]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * knots[i][1] + (t3 - 2 * t2 + t) * h * m[i]
      + (3 * t2 - 2 * t3) * knots[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
