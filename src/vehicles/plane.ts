import {
  CanvasTexture, Color, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, SRGBColorSpace,
  Vector2, type BufferGeometry, type Material,
} from 'three';
import { curve, loft, type P3 } from './loft';
import { makeCanvas } from './canvas';

/** Model space for both vehicles: +Y nose, +X right, +Z up. The jet is 10 units long. */
const R = 0.67;
const WHITE = '#F7F9FA';

/** Hull radius and centre height along Y. */
const radius = curve([[-5, 0.05], [-4.6, 0.17], [-3.8, 0.37], [-2.8, 0.57], [-1.7, R], [2.6, R]]);
const centre = curve([[-5, 0.34], [-3.8, 0.2], [-1.7, 0], [3, 0], [4.3, -0.07], [5, -0.16]]);

export function fuselageGeometry(): BufferGeometry {
  const rings: P3[][] = [];
  const M = 90, N = 48;
  for (let i = 0; i <= M; i++) {
    const v = i / M;
    // Finer rings near the nose.
    const y = -5 + 10 * (1 - (1 - v) ** 1.6);
    // The nose is a pointed ellipse.
    const r = y > 2.6 ? R * Math.max(0, 1 - ((y - 2.6) / 2.4) ** 2.5) ** 0.62 : radius(y);
    rings.push(Array.from({ length: N + 1 }, (_, j): P3 => {
      const a = (j / N) * 2 * Math.PI;
      return [-r * Math.sin(a), y, centre(y) - r * Math.cos(a)];
    }));
  }
  const g = loft(rings, true);
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) + 5) / 10);
  return g;
}

interface Section { le: P3; chord: number; thick: number; n: P3 }

const PROFILE: [t: number, h: number][] = [0, 0.012, 0.04, 0.09, 0.16, 0.28, 0.42, 0.56, 0.7, 0.85, 1].map((t) =>
  [t, 2.97 * Math.sqrt(t) - 1.26 * t - 3.516 * t * t + 2.843 * t ** 3 - 1.036 * t ** 4]);

/** Aerofoil skin. Groups: 0 main, 1 leading edge, 2 control surfaces. */
export function surface(sections: Section[], mirror = false): BufferGeometry {
  const up = PROFILE.slice().reverse();
  const ring: [number, number][] = [...up, ...PROFILE.slice(1).map(([t, h]): [number, number] => [t, -h * 0.75])];
  const rings = sections.map((s) => ring.map(([t, h]): P3 => {
    const d = h * s.thick * s.chord;
    const x = s.le[0] + s.n[0] * d;
    return [mirror ? -x : x, s.le[1] - t * s.chord + s.n[1] * d, s.le[2] + s.n[2] * d];
  }));
  return loft(rings, false, (_c, _i, j) => {
    const k = j < 10 ? 9 - j : j - 10;
    return k < 3 ? 1 : k >= 8 ? 2 : 0;
  });
}

const DIHEDRAL = 0.085;
export const wingSections = (): Section[] => {
  const out: Section[] = [];
  const le = curve([[0.2, 1.75], [0.75, 1.3], [1.8, 0.6], [4.7, -1.32]]);
  const te = curve([[0.2, -1.2], [1.9, -1.32], [4.7, -2.14]]);
  for (const x of [0.2, 0.5, 0.75, 1.1, 1.5, 1.9, 2.5, 3.2, 4, 4.7]) {
    out.push({ le: [x, le(x), -0.3 + (x - 0.2) * DIHEDRAL], chord: le(x) - te(x), thick: 0.105 - x * 0.008, n: [-DIHEDRAL, 0, 1] });
  }
  return out;
};
/** Blended winglet, continuing from the wing tip. */
export const wingletSections = (): Section[] => {
  const out: Section[] = [];
  let x = 4.7, z = -0.3 + 4.5 * DIHEDRAL, y = -1.32, chord = 0.82;
  for (let i = 0; i <= 10; i++) {
    const a = DIHEDRAL + Math.min(1, i / 6) * 1.2;
    out.push({ le: [x, y, z], chord, thick: i === 10 ? 0.02 : 0.085, n: [-Math.sin(a), 0, Math.cos(a)] });
    x += Math.cos(a) * 0.1; z += Math.sin(a) * 0.1; y -= 0.075; chord -= 0.045;
  }
  return out;
};
const tailSections = (): Section[] => [
  { le: [0, -3.55, 0.24], chord: 1.35, thick: 0.09, n: [0, 0, 1] },
  { le: [1.0, -4.18, 0.31], chord: 0.98, thick: 0.085, n: [-0.07, 0, 1] },
  { le: [1.85, -4.72, 0.37], chord: 0.64, thick: 0.08, n: [-0.07, 0, 1] },
  { le: [1.98, -4.88, 0.38], chord: 0.42, thick: 0.02, n: [-0.07, 0, 1] },
];
const finSections = (): Section[] => [
  { le: [0, -2.3, 0.46], chord: 2.5, thick: 0.03, n: [1, 0, 0] },
  { le: [0, -2.95, 0.68], chord: 1.9, thick: 0.07, n: [1, 0, 0] },
  { le: [0, -3.3, 1.0], chord: 1.62, thick: 0.085, n: [1, 0, 0] },
  { le: [0, -4.35, 2.05], chord: 0.86, thick: 0.085, n: [1, 0, 0] },
  { le: [0, -4.55, 2.16], chord: 0.62, thick: 0.02, n: [1, 0, 0] },
];

/** White or near-white picks get a cool slate accent, so the livery still has some contrast. */
export function planeAccent(color: string): Color {
  const c = new Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, SRGBColorSpace);
  return hsl.l > 0.93 ? new Color('#8C9BA8') : c;
}

function paintHull(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, W: number, H: number, accent: string) {
  const Y = (y: number) => ((5 - y) / 10) * H;
  /** Degrees from the crown, positive to the right wing. */
  const X = (deg: number) => (0.5 + deg / 360) * W;
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, W, H);
  // Tail colour sweeping forward along the belly.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, Y(-1.7));
  ctx.bezierCurveTo(X(-110), Y(-2.1), X(-60), Y(-2.5), X(0), Y(-2.5));
  ctx.bezierCurveTo(X(60), Y(-2.5), X(110), Y(-2.1), W, Y(-1.7));
  ctx.lineTo(W, H);
  ctx.fill();
  // Cabin windows and doors.
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#2A3742';
    for (let y = -2.9; y < 3.35; y += 0.2) {
      ctx.beginPath();
      ctx.roundRect(X(s * 69) - W * 0.0115, Y(y) - H * 0.0055, W * 0.023, H * 0.011, 5);
      ctx.fill();
    }
    ctx.strokeStyle = '#9AA6AF';
    ctx.lineWidth = 3;
    for (const y of [3.62, -3.25]) ctx.strokeRect(X(s * 76) - W * 0.035, Y(y) - H * 0.014, W * 0.07, H * 0.028);
  }
  // Cockpit glazing, drawn as six panes.
  ctx.fillStyle = '#18222B';
  const pane = (a0: number, a1: number, f0: number, f1: number, b0: number, b1: number) => {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(X(s * a0), Y(f0));
      ctx.lineTo(X(s * a1), Y(f1));
      ctx.lineTo(X(s * a1 * 0.94), Y(b1));
      ctx.lineTo(X(s * a0), Y(b0));
      ctx.fill();
    }
  };
  pane(2, 34, 4.56, 4.5, 4.2, 4.17);
  pane(38, 64, 4.48, 4.36, 4.15, 4.08);
  pane(68, 84, 4.33, 4.2, 4.05, 4.02);
}

export interface Model { group: Group; setColor(color: string): void; dispose(): void }

export function createPlane(): Model {
  const group = new Group();
  const geos: BufferGeometry[] = [];
  const mat = (color: string, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness, side: DoubleSide });
  const W = 1024, H = 2048;
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const tex = new CanvasTexture(canvas as HTMLCanvasElement);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  const hull = new MeshStandardMaterial({ map: tex, roughness: 0.38 });
  const wing = mat('#E9EDF0', 0.45);
  const edge = mat('#C3CBD2', 0.3, 0.35);
  const flap = mat('#CBD3D9', 0.5);
  const accent = mat('#888', 0.38);
  const lip = mat('#DCE2E6', 0.22, 0.75);
  const fan = mat('#1B232A', 0.6, 0.2);
  const hot = mat('#59636B', 0.4, 0.7);
  const mats: Material[] = [hull, wing, edge, flap, accent, lip, fan, hot];

  const add = (g: BufferGeometry, m: Material | Material[], x = 0, y = 0, z = 0) => {
    geos.push(g);
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(fuselageGeometry(), hull);
  // Wing-root fairing.
  add(loft(Array.from({ length: 21 }, (_, i) => {
    const t = i / 20, r = Math.sin(Math.PI * t) ** 0.6;
    return Array.from({ length: 25 }, (_, j): P3 => {
      const a = (j / 24) * 2 * Math.PI;
      return [Math.cos(a) * r * 0.76, 2.1 - t * 3.9, -0.36 + Math.sin(a) * r * 0.32];
    });
  }), true), wing);
  for (const mirror of [false, true]) {
    const s = mirror ? -1 : 1;
    add(surface(wingSections(), mirror), [wing, edge, flap]);
    add(surface(wingletSections(), mirror), [accent, accent, accent]);
    add(surface(tailSections(), mirror), [wing, edge, flap]);
    // Engine: nacelle, polished lip, fan, core and pylon. Lathe axis Y already points to the nose.
    const ex = s * 1.72, ey = 0.72, ez = -0.62;
    const lathe = (pts: [number, number][]) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), 40);
    add(lathe([[0.27, -0.85], [0.345, -0.5], [0.4, 0], [0.415, 0.35], [0.4, 0.62]]), accent, ex, ey, ez);
    add(lathe([[0.4, 0.62], [0.385, 0.72], [0.355, 0.77], [0.325, 0.74], [0.31, 0.62]]), lip, ex, ey, ez);
    add(lathe([[0.31, 0.62], [0.31, 0.45], [0.1, 0.45], [0.06, 0.58], [0, 0.63]]), fan, ex, ey, ez);
    add(lathe([[0.26, -0.84], [0.2, -0.84], [0.15, -1.05], [0.06, -1.3], [0, -1.36]]), hot, ex, ey, ez);
    add(surface([
      { le: [ex, ey + 0.1, ez + 0.28], chord: 1.7, thick: 0.05, n: [1, 0, 0] },
      { le: [ex, ey - 0.12, ez + 0.42], chord: 1.4, thick: 0.05, n: [1, 0, 0] },
    ]), [accent, accent, accent]);
  }
  add(surface(finSections()), [accent, accent, accent]);

  return {
    group,
    setColor(color) {
      const c = planeAccent(color);
      accent.color.copy(c);
      paintHull(ctx, W, H, `#${c.getHexString(SRGBColorSpace)}`);
      tex.needsUpdate = true;
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      tex.dispose();
    },
  };
}
