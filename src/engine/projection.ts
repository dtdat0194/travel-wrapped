import type { LngLat } from '../types.ts';
import { cross, dot, scale, toVec, type Vec3 } from './geo.ts';

/** Camera in stage pixels. `zoom` is MapLibre's zoom at that pixel size. */
export interface View { center: LngLat; zoom: number; pitch: number; bearing: number; width: number; height: number; /** Horizontal shift of the centre, px. */ ox: number; /** Vertical shift, px. */ oy: number }

const RAD = Math.PI / 180;
/** MapLibre's default vertical field of view. */
const FOV = 0.6435011087932844;

/** Same perspective as MapLibre's globe (below the zoom where it turns into Mercator), with support for altitude. */
export class Projector {
  readonly radius: number;
  private c: Vec3;
  private right: Vec3;
  private up: Vec3;
  private w: Vec3;
  private v: Vec3;
  private cam: Vec3;
  private d: number;

  constructor(readonly view: View) {
    const [lng, lat] = view.center;
    this.c = toVec(view.center);
    this.radius = (512 * 2 ** view.zoom) / (2 * Math.PI) / Math.cos(lat * RAD);
    this.d = view.height / 2 / Math.tan(FOV / 2);
    const east: Vec3 = [-Math.sin(lng * RAD), Math.cos(lng * RAD), 0];
    const north = cross(this.c, east);
    const mix = (a: Vec3, x: number, b: Vec3, y: number): Vec3 => [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y];
    const b = view.bearing * RAD;
    const p = view.pitch * RAD;
    this.right = mix(east, Math.cos(b), north, -Math.sin(b));
    this.up = mix(east, Math.sin(b), north, Math.cos(b));
    this.w = mix(this.c, Math.cos(p), this.up, -Math.sin(p));
    this.v = mix(this.c, Math.sin(p), this.up, Math.cos(p));
    this.cam = mix(this.c, 1, this.w, this.d / this.radius);
  }

  /** `p` is a unit vector, `alt` the height as a fraction of the Earth's radius. */
  project(p: Vec3, alt = 0): { x: number; y: number; visible: boolean } {
    const k = 1 + alt;
    const q = scale(p, k);
    const rel: Vec3 = [(q[0] - this.c[0]) * this.radius, (q[1] - this.c[1]) * this.radius, (q[2] - this.c[2]) * this.radius];
    const depth = Math.max(this.d - dot(rel, this.w), 1);
    const x = this.view.width / 2 + this.view.ox + (this.d * dot(rel, this.right)) / depth;
    const y = this.view.height / 2 + this.view.oy - (this.d * dot(rel, this.v)) / depth;
    // Hidden when the line of sight passes through the planet first.
    const dir: Vec3 = [q[0] - this.cam[0], q[1] - this.cam[1], q[2] - this.cam[2]];
    const t = -dot(this.cam, dir) / dot(dir, dir);
    let visible = true;
    if (t > 0 && t < 1) {
      const near: Vec3 = [this.cam[0] + dir[0] * t, this.cam[1] + dir[1] * t, this.cam[2] + dir[2] * t];
      visible = dot(near, near) > 0.9996;
    }
    return { x, y, visible };
  }
}
