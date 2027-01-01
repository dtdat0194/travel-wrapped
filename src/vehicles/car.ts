import {
  CapsuleGeometry, CylinderGeometry, DataTexture, DoubleSide, Group, LinearFilter, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, type BufferGeometry, type Material,
} from 'three';
import { curve, loft, type P3 } from './loft';
import type { Model } from './plane';

/** Metres: +Y front, +X right, +Z up. 4.3 long, 1.9 wide, 1.62 tall. */
/** Points per stretch of the half outline: tail, rear corner, side, front corner, front. */
const PARTS = [14, 22, 34, 22, 14];
const HALF = PARTS.reduce((a, b) => a + b);
type Breaks = [tailX: number, rearY: number, frontY: number, frontX: number];

/**
 * Rounded rectangle in plan (superellipse), starting at the middle of the tail. Points land exactly on
 * the breaks, so a material change that follows a stretch has a clean edge from ring to ring.
 */
function outline(y0: number, y1: number, half: number, pow: number, taper: number, br: Breaks): [x: number, y: number][] {
  const cy = (y0 + y1) / 2, ry = (y1 - y0) / 2;
  const M = 1500;
  const dense: [number, number][] = [];
  const len = [0];
  for (let i = 0; i <= M; i++) {
    const a = -Math.PI / 2 + (i / M) * Math.PI;
    const s = Math.sin(a);
    const y = cy + Math.sign(s) * Math.abs(s) ** (2 / pow) * ry;
    const x = Math.max(0, Math.cos(a)) ** (2 / pow) * half * (1 - taper * Math.max(0, (y - cy) / ry) ** 2);
    dense.push([x, y]);
    if (i) len.push(len[i - 1] + Math.hypot(x - dense[i - 1][0], y - dense[i - 1][1]));
  }
  const first = (from: number, ok: (p: [number, number]) => boolean) => {
    let i = from;
    while (i < M && !ok(dense[i])) i++;
    return i;
  };
  const i1 = first(0, (p) => p[0] >= br[0]), i2 = first(i1, (p) => p[1] >= br[1]);
  const i3 = first(i2, (p) => p[1] >= br[2]), i4 = first(i3, (p) => p[1] > cy && p[0] <= br[3]);
  const knots = [0, i1, i2, i3, i4, M].map((i) => len[i]);
  const right: [number, number][] = [];
  for (let s = 0, k = 0; s < PARTS.length; s++) for (let j = s ? 1 : 0; j <= PARTS[s]; j++) {
    const d = knots[s] + ((knots[s + 1] - knots[s]) * j) / PARTS[s];
    while (k < M - 1 && len[k + 1] < d) k++;
    const t = Math.min(1, (d - len[k]) / (len[k + 1] - len[k] || 1));
    right.push([dense[k][0] + (dense[k + 1][0] - dense[k][0]) * t, dense[k][1] + (dense[k + 1][1] - dense[k][1]) * t]);
  }
  return [...right, ...right.slice(0, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
}

/** Which stretch of the outline a quad belongs to: 0 tail .. 4 front. */
function part(point: number): number {
  let j = point < HALF ? point : 2 * HALF - 1 - point;
  let s = 0;
  while (j >= PARTS[s]) j -= PARTS[s++];
  return s;
}

/** Shoulder height along the car: short sloping bonnet, level waist, slightly raised tail. */
const waist = curve([[-2.15, 0.98], [-1.6, 1.02], [0.6, 0.99], [1.1, 0.95], [1.8, 0.84], [2.15, 0.72]]);

const BODY: Breaks = [0.36, -1.8, 1.66, 0.46];
const PAINT = 0, TRIM = 1, HEAD = 2, TAIL = 3;

export function bodyGeometry(): BufferGeometry {
  // Level 0..1 climbs the flank; above 1 closes the top.
  const front = curve([[0, 2.0], [0.25, 2.1], [0.55, 2.15], [0.85, 2.08], [1, 1.98]]);
  const rear = curve([[0, -2.0], [0.3, -2.12], [0.6, -2.13], [0.9, -2.06], [1, -2.0]]);
  const half = curve([[0, 0.84], [0.25, 0.925], [0.55, 0.95], [0.8, 0.93], [0.94, 0.885], [1, 0.84]]);
  const rings: P3[][] = [];
  const L = 34;
  for (let i = 0; i <= L; i++) {
    const t = i / L;
    rings.push(outline(rear(t), front(t), half(t), 5.2, 0.06, BODY).map(([x, y]): P3 => [x, y, 0.24 + (waist(y) - 0.24) * t]));
  }
  const edge = outline(rear(1), front(1), half(1), 5.2, 0.06, BODY);
  for (const [s, up] of [[0.97, 0.018], [0.9, 0.035], [0.7, 0.055], [0.4, 0.068], [0.001, 0.072]]) {
    rings.push(edge.map(([x, y]): P3 => [x * s, y * s, waist(y * s) + up]));
  }
  return loft(rings, true, (_c, ring, point) => {
    if (ring >= L) return PAINT;
    const t = (ring + 0.5) / L, p = part(point);
    if (t < 0.25) return TRIM;
    if (p === 3 && t > 0.66 && t < 0.94) return t > 0.72 && t < 0.89 ? HEAD : TRIM;
    if (p === 4 && t > 0.72 && t < 0.89) return TRIM;
    if (p === 4 && t < 0.52) return TRIM;
    if (p === 1 && t > 0.66 && t < 0.9) return TAIL;
    if (p === 0 && t > 0.76 && t < 0.84) return TAIL;
    return PAINT;
  });
}

/** Cabin: groups 0 paint (roof, pillars), 1 glass. */
export function cabinGeometry(): BufferGeometry {
  const front = curve([[0, 1.12], [1, 0.32]]);
  const rear = curve([[0, -1.98], [0.5, -1.84], [1, -1.6]]);
  const half = curve([[0, 0.85], [0.5, 0.775], [1, 0.665]]);
  const rings: P3[][] = [];
  const L = 16;
  const breaks = (t: number): Breaks => [half(t) * 0.88, rear(t) + 0.36, front(t) - 0.2, half(t) * 0.84];
  const roof = (y: number) => 1.585 - 0.03 * (y + 0.5) ** 2;
  for (let i = 0; i <= L; i++) {
    const t = i / L;
    rings.push(outline(rear(t), front(t), half(t), 6.5, 0.07, breaks(t)).map(([x, y]): P3 => [x, y, 0.97 + (roof(y) - 0.97) * t * 0.95]));
  }
  const edge = outline(rear(1), front(1), half(1), 6.5, 0.07, breaks(1));
  for (const [s, up] of [[0.985, -0.012], [0.95, 0.004], [0.8, 0.018], [0.45, 0.028], [0.001, 0.03]]) {
    rings.push(edge.map(([x, y]): P3 => [x * s, -0.64 + (y + 0.64) * s, roof(-0.64 + (y + 0.64) * s) + up]));
  }
  return loft(rings, true, (_c, ring, point) => ((ring + 0.5) / L < 0.9 && part(point) % 2 === 0 ? 1 : 0));
}

function shadowTexture(): DataTexture {
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = Math.abs((i + 0.5) / n * 2 - 1), y = Math.abs((j + 0.5) / n * 2 - 1);
    const r = Math.min(1, (x ** 3.2 + y ** 3.2) ** (1 / 3.2));
    const s = Math.min(1, (1 - r) / 0.42);
    d[(j * n + i) * 4 + 3] = 255 * s * s * (3 - 2 * s);
  }
  const t = new DataTexture(d, n, n);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function createCar(): Model {
  const group = new Group();
  const geos: BufferGeometry[] = [];
  const std = (color: string, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
  const paint = new MeshPhysicalMaterial({ color: '#fff', roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.16, side: DoubleSide });
  const glass = std('#111A21', 0.12, 0.1);
  const trim = std('#20272D', 0.7);
  const head = new MeshStandardMaterial({ color: '#F4FAFF', emissive: '#DDEEFF', emissiveIntensity: 0.55, roughness: 0.2 });
  const tail = new MeshStandardMaterial({ color: '#D3161B', emissive: '#E0141A', emissiveIntensity: 0.5, roughness: 0.25 });
  const tyre = std('#15191C', 0.85);
  const rim = std('#CDD4D9', 0.3, 0.6);
  const tex = shadowTexture();
  const shade = new MeshBasicMaterial({ map: tex, color: '#05090C', transparent: true, opacity: 0.6, depthWrite: false });
  const mats: Material[] = [paint, glass, trim, head, tail, tyre, rim, shade];

  const add = (g: BufferGeometry, m: Material | Material[], x = 0, y = 0, z = 0) => {
    geos.push(g);
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const ground = add(new PlaneGeometry(2.75, 5.1), shade, 0.05, -0.06, 0.01);
  ground.castShadow = ground.receiveShadow = false;
  ground.renderOrder = -1;

  add(bodyGeometry(), [paint, trim, head, tail]);
  add(cabinGeometry(), [paint, glass]);
  for (const s of [-1, 1]) {
    add(new CapsuleGeometry(0.028, 1.5, 4, 10), trim, s * 0.6, -0.62, 1.63);
    const mirror = add(new SphereGeometry(0.12, 20, 14), paint, s * 0.91, 0.66, 1.03);
    mirror.scale.set(1.15, 0.6, 0.72);
    for (const y of [1.32, -1.3]) {
      const arch = add(new CylinderGeometry(0.43, 0.43, 0.1, 40), trim, s * 0.92, y, 0.4);
      const wheel = add(new CylinderGeometry(0.35, 0.35, 0.24, 40), tyre, s * 0.858, y, 0.35);
      const wall = add(new TorusGeometry(0.3, 0.045, 10, 40), tyre, s * 0.962, y, 0.35);
      const disc = add(new CylinderGeometry(0.245, 0.245, 0.02, 32), trim, s * 0.968, y, 0.35);
      arch.rotation.z = wheel.rotation.z = disc.rotation.z = Math.PI / 2;
      wall.rotation.y = Math.PI / 2;
      const ring = add(new TorusGeometry(0.235, 0.02, 8, 36), rim, s * 0.977, y, 0.35);
      ring.rotation.y = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 2 * Math.PI;
        const spoke = add(new CapsuleGeometry(0.028, 0.19, 3, 8), rim, s * 0.98, y + Math.cos(a) * 0.115, 0.35 + Math.sin(a) * 0.115);
        spoke.rotation.x = a;
      }
    }
  }
  return {
    group,
    setColor(color) {
      paint.color.set(color);
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      tex.dispose();
    },
  };
}
