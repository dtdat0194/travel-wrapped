import type { Mode } from '../types.ts';
import { flagUrl } from '../data/flags.ts';
import { VehicleRenderer } from '../vehicles/vehicles.ts';
import { clamp, lerp, smoothstep, type Vec3 } from './geo.ts';
import { THEMES, type Theme } from './mapstyle.ts';
import { Projector, type View } from './projection.ts';
import type { Leg, Scene } from './scene.ts';

const DISPLAY = '"Archivo Variable", "Be Vietnam Pro", sans-serif';
const TEXT = '"Be Vietnam Pro", sans-serif';
const INK = '#14171A';
const SIGNAL = '#FFC800';
const display = (px: number, weight = 780) => `${weight} expanded ${px}px ${DISPLAY}`;
const text = (px: number, weight = 600) => `${weight} ${px}px ${TEXT}`;
type Ctx = CanvasRenderingContext2D;

const flags = new Map<string, HTMLImageElement>();
/** Loads the fonts and flags a scene uses, so the first drawn frame is already right. */
export async function loadAssets(scene: Scene): Promise<void> {
  const jobs: Promise<unknown>[] = [display(40), text(20), text(20, 500)].map((f) => document.fonts.load(f, 'Đặng 0123').catch(() => {}));
  for (const s of scene.stops) {
    const url = flagUrl(s.country);
    if (!url || flags.has(s.country)) continue;
    const img = new Image();
    img.src = url;
    flags.set(s.country, img);
    jobs.push(img.decode().catch(() => {}));
  }
  await Promise.all(jobs);
}

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const regions = new Intl.DisplayNames('en', { type: 'region' });
const regionName = (iso: string) => { try { return regions.of(iso)?.replace(/ SAR China$/, '') ?? iso; } catch { return iso; } };

/** Lucide-style plane and car glyphs on a 24px grid. */
const GLYPH: Record<Mode, Path2D> = {
  flight: new Path2D('M12 1.6c-1 0-1.7 1.2-1.7 2.8v4.3L2.4 13.6v2.1l7.9-2.4v4.6l-2.2 1.7v1.7l3.9-1.1 3.9 1.1v-1.7l-2.2-1.7v-4.6l7.9 2.4v-2.1l-7.9-4.9V4.4c0-1.6-.7-2.8-1.7-2.8Z'),
  car: new Path2D('M6.2 5.2 4 10.6a2.6 2.6 0 0 0-1.6 2.4v4.2c0 .6.4 1 1 1h1v1.3c0 .7.5 1.2 1.2 1.2h1c.7 0 1.2-.5 1.2-1.2v-1.3h8.4v1.3c0 .7.5 1.2 1.2 1.2h1c.7 0 1.2-.5 1.2-1.2v-1.3h1c.6 0 1-.4 1-1V13a2.6 2.6 0 0 0-1.6-2.4l-2.2-5.4a2 2 0 0 0-1.9-1.3H8.100a2 2 0 0 0-1.900 1.300ZM8 6h8l1.700 4.300H6.300L8 6ZM6.400 12.600a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3Zm11.200 0a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3Z'),
};

/** Sky behind the globe. Static, so the player paints it once per size. */
export function drawSpace(ctx: Ctx, w: number, h: number, k: number, theme: Theme) {
  const g = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.hypot(w, h) * 0.6);
  g.addColorStop(0, theme.space[0]);
  g.addColorStop(1, theme.space[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  if (!theme.stars) return;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lw = w / k;
  const lh = h / k;
  for (let i = 0; i < (lw * lh) / 3200; i++) {
    ctx.fillStyle = `rgba(226,236,255,${0.12 + rnd() * 0.5})`;
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, (0.4 + rnd() * 0.75) * k, 0, 7);
    ctx.fill();
  }
}

const rounded = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

function fitText(ctx: Ctx, s: string, max: number, px: number, font: (px: number) => string, min = px * 0.5): { s: string; px: number } {
  ctx.font = font(px);
  const w = ctx.measureText(s).width;
  const size = w > max ? Math.max(min, (px * max) / w) : px;
  ctx.font = font(size);
  let out = s;
  while (out.length > 2 && ctx.measureText(out).width > max) out = `${out.slice(0, -2).trimEnd()}…`;
  return { s: out, px: size };
}

export class Overlay {
  private vehicles: VehicleRenderer | null = null;
  constructor(private vehiclePx = 320) {}

  destroy() { this.vehicles?.destroy(); this.vehicles = null; }

  /** Draws everything above the map, in logical units, for the camera `view` (also in logical units). */
  draw(ctx: Ctx, scene: Scene, t: number, view: View) {
    const theme = THEMES[scene.settings.mapStyle];
    const proj = new Projector(view);
    const outro = scene.timeline.segments.find((s) => s.kind === 'outro');
    const intro = scene.timeline.segments.find((s) => s.kind === 'intro');
    const end = outro ? smoothstep(outro.start, outro.start + 0.7, t) : 0;
    const start = intro ? smoothstep(intro.end - 1.1, intro.end - 0.4, t) : 1;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this.routes(ctx, scene, t, proj, theme);
    const labels = this.markers(ctx, scene, t, proj, theme, start, end);
    this.vehicle(ctx, scene, t, proj, theme);
    labels(); // names stay readable when the vehicle passes them
    if (scene.stops.length) {
      if (scene.settings.counter) this.sign(ctx, scene, t, start * (1 - end));
      if (scene.settings.countryBanner) this.banner(ctx, scene, t, 1 - end);
      if (intro) this.intro(ctx, scene, t, intro, theme);
      if (outro) this.outro(ctx, scene, t, outro, theme);
    }
    ctx.restore();
  }

  // ---------- route ----------

  private trace(ctx: Ctx, leg: Leg, u: number, proj: Projector, scene: Scene, ground = false) {
    const line: [x: number, y: number, u: number][] = [];
    const flush = () => {
      const shift = leg.lane * (scene.settings.lineWidth + 1.4);
      line.forEach(([x, y, at], i) => {
        if (shift) {
          // Direction over a dozen pixels, so road wiggles do not shake the shifted line.
          let a = i;
          let b = i;
          while (a > 0 && Math.hypot(line[a][0] - x, line[a][1] - y) < 6) a--;
          while (b < line.length - 1 && Math.hypot(line[b][0] - x, line[b][1] - y) < 6) b++;
          const dx = line[b][0] - line[a][0];
          const dy = line[b][1] - line[a][1];
          const d = shift * smoothstep(0, 0.06, at) * (1 - smoothstep(0.94, 1, at)) / (Math.hypot(dx, dy) || 1);
          x -= dy * d;
          y += dx * d;
        }
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      line.length = 0;
    };
    const put = (p: Vec3, alt: number, at: number) => {
      const q = proj.project(p, ground ? 0 : alt);
      if (!q.visible) { flush(); return; }
      const prev = line.at(-1);
      // Shifted lines need only one point every pixel or two.
      if (leg.lane && prev && at < 1 && Math.hypot(prev[0] - q.x, prev[1] - q.y) < 1.5) return;
      line.push([q.x, q.y, at]);
    };
    for (let i = 0; i < leg.pts.length && leg.at[i] <= u; i++) put(leg.pts[i], leg.alts[i], leg.at[i]);
    if (u < 1) { const tip = scene.pointOn(leg, u); put(tip.p, tip.alt, u); }
    flush();
  }

  private routes(ctx: Ctx, scene: Scene, t: number, proj: Projector, theme: Theme) {
    const w = scene.settings.lineWidth;
    const stroke = (legs: Leg[], u: number, alpha: number) => {
      ctx.setLineDash(legs[0].direct ? [w * 2.4, w * 2.6] : []);
      ctx.beginPath();
      for (const l of legs) this.trace(ctx, l, u, proj, scene);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = theme.dark ? 'rgba(5,8,12,.55)' : 'rgba(20,23,26,.72)';
      ctx.lineWidth = w + 2.2;
      ctx.stroke();
      ctx.strokeStyle = legs[0].color;
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
    };
    // Finished routes that look the same are drawn together; otherwise the latest lies on top.
    const done = new Map<string, Leg[]>();
    for (const l of scene.legs) {
      if (t < l.end) break;
      const key = `${l.color}${l.direct}`;
      const same = done.get(key);
      if (same) same.push(l); else done.set(key, [l]);
    }
    for (const legs of done.values()) stroke(legs, 1, 0.88);
    const now = scene.legs.find((l) => t >= l.start && t < l.end);
    if (!now) return;
    const u = scene.progress(now, t);
    if (now.mode === 'flight') {
      // The flight's shadow on the ground gives the arc its height.
      ctx.beginPath();
      this.trace(ctx, now, u, proj, scene, true);
      ctx.strokeStyle = 'rgba(4,8,14,.28)';
      ctx.lineWidth = w + 1;
      ctx.stroke();
    }
    stroke([now], u, 1);
  }

  // ---------- places ----------

  private markers(ctx: Ctx, scene: Scene, t: number, proj: Projector, theme: Theme, start: number, end: number): () => void {
    const { settings, timeline } = scene;
    const legIndex = scene.legAt(t);
    const leg = legIndex >= 0 ? scene.legs[legIndex] : null;
    const at = scene.stopAt(t);
    const next = leg ? leg.to : -1;
    const items = scene.markers.map((m) => {
      const q = proj.project(m.p);
      const first = timeline.arrivals[m.first];
      // A destination shows its name shortly before the vehicle gets there.
      const lead = m.first > 0 ? Math.min(1, (scene.legs[m.first - 1].end - scene.legs[m.first - 1].start) * 0.5) : 0.2;
      const shown = smoothstep(first - lead, first - lead + 0.35, t) * (m.first === 0 ? start : 1);
      const last = Math.max(...m.visits.filter((v) => timeline.arrivals[v] <= t), -1);
      const age = last >= 0 ? t - timeline.arrivals[last] : -1;
      const color = scene.legs[last - 1]?.color ?? scene.legs[0]?.color ?? settings.lineColor;
      const rank = m.visits.includes(next) ? 1e6 : m.visits.includes(at) ? 1e5 : timeline.arrivals[Math.max(last, 0)];
      return { m, q, shown, age, rank, color };
    }).filter((i) => i.q.visible && i.shown > 0.01);

    for (const { q, shown, age, color } of items) {
      const pulse = age >= 0 && age < 1.1 ? age / 1.1 : -1;
      if (pulse >= 0) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, lerp(5, 30, 1 - (1 - pulse) ** 3), 0, 7);
        ctx.strokeStyle = color;
        ctx.globalAlpha = (1 - pulse) * 0.9;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.globalAlpha = shown;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 5.2, 0, 7);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(q.x, q.y, 3.5, 0, 7);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!settings.labels) return () => {};
    return () => {

    const placed: [number, number, number, number][] = [];
    for (const { m, q, shown, rank } of items.sort((a, b) => b.rank - a.rank)) {
      const main = rank >= 1e5;
      const px = lerp(main ? 20 : 15.5, 15, end);
      ctx.font = text(px, 600);
      const flag = settings.flags ? flags.get(m.country) : undefined;
      const fw = flag?.naturalWidth ? px * 1.3 : 0;
      const gap = fw ? px * 0.4 : 0;
      const tw = ctx.measureText(m.name).width;
      const w = fw + gap + tw;
      // Slide names inwards at the edge of the frame while their dot is still in view.
      const [W] = scene.size;
      const edge = clamp(q.x, 12 + w / 2, Math.max(W - 12 - w / 2, 12 + w / 2));
      const x = edge - w / 2;
      const inside = 1 - smoothstep(-6, 26, Math.max(-q.x, q.x - W));
      const y = q.y - 13 - px;
      const box: [number, number, number, number] = [x - 5, y - 3, x + w + 5, y + px + 4];
      // Labels fade with how much room they have, so crowded maps never flicker.
      let room = 12;
      for (const o of placed) room = Math.min(room, Math.max(o[0] - box[2], box[0] - o[2], o[1] - box[3], box[1] - o[3]));
      const alpha = shown * inside * (main ? 1 : clamp((room + 2) / 8, 0, 1) * 0.94);
      if (alpha < 0.02) continue;
      if (alpha > 0.4) placed.push(box);
      ctx.globalAlpha = alpha;
      const rise = (1 - shown) * 8;
      if (fw && flag) {
        ctx.save();
        rounded(ctx, x, y + px * 0.1 + rise, fw, px * 0.96, 2.5);
        ctx.clip();
        ctx.drawImage(flag, x, y + px * 0.1 + rise, fw, px * 0.96);
        ctx.restore();
        rounded(ctx, x, y + px * 0.1 + rise, fw, px * 0.96, 2.5);
        ctx.strokeStyle = 'rgba(0,0,0,.25)';
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.strokeStyle = theme.halo;
      ctx.lineWidth = px * 0.26;
      ctx.strokeText(m.name, x + fw + gap, y + px * 0.94 + rise);
      ctx.fillStyle = theme.ink;
      ctx.fillText(m.name, x + fw + gap, y + px * 0.94 + rise);
      ctx.globalAlpha = 1;
    }
    };
  }

  // ---------- vehicle ----------

  private vehicle(ctx: Ctx, scene: Scene, t: number, proj: Projector, theme: Theme) {
    const i = scene.legAt(t);
    if (i < 0) return;
    const leg = scene.legs[i];
    const { settings } = scene;
    const u = scene.progress(leg, t);
    const x = (t - leg.start) / (leg.end - leg.start);
    const here = scene.pointOn(leg, u);
    const q = proj.project(here.p, here.alt);
    if (!q.visible) return;
    // Heading comes from the line on screen, over a window that irons out road wiggles.
    const reach = leg.mode === 'flight' ? 0.012 : 0.03;
    const dir = (c: number) => {
      const a = scene.pointOn(leg, Math.max(0, c - reach));
      const b = scene.pointOn(leg, Math.min(1, c + reach));
      const pa = proj.project(a.p, a.alt);
      const pb = proj.project(b.p, b.alt);
      return { h: (Math.atan2(pb.x - pa.x, pa.y - pb.y) * 180) / Math.PI, d: Math.hypot(pb.x - pa.x, pb.y - pa.y) };
    };
    const c = clamp(u, reach, 1 - reach);
    const { h } = dir(c);
    const turn = ((dir(Math.min(1 - reach, c + 0.06)).h - dir(Math.max(reach, c - 0.06)).h + 540) % 360) - 180;
    const pop = smoothstep(0, 0.09, x) * (1 - smoothstep(0.91, 1, x));
    const high = Math.sin(Math.PI * u);
    const size = (leg.mode === 'flight' ? lerp(74, 112, high) : 74) * settings.vehicleScale * lerp(0.35, 1, pop);
    this.vehicles ??= new VehicleRenderer(this.vehiclePx);
    const sprite = this.vehicles.render({
      mode: leg.mode, color: settings.vehicleColor, heading: h, tilt: proj.view.pitch,
      bank: leg.mode === 'flight' ? clamp(turn * 1.4, -28, 28) : 0,
      climb: leg.mode === 'flight' ? 9 * Math.cos(Math.PI * u) * pop : 0,
    });
    ctx.globalAlpha = smoothstep(0, 0.5, pop);
    if (leg.mode === 'flight') {
      const g = proj.project(here.p, 0);
      if (g.visible) {
        const dx = g.x - q.x + 10 * high;
        const dy = g.y - q.y + 16 * high;
        ctx.save();
        ctx.globalAlpha *= 0.34;
        ctx.filter = 'none';
        ctx.translate(q.x + dx, q.y + dy);
        ctx.drawImage(this.shadow(sprite), (-size * 0.86) / 2, (-size * 0.86) / 2, size * 0.86, size * 0.86);
        ctx.restore();
      }
    }
    if (!theme.dark) {
      // White paint needs an edge against pale maps.
      ctx.shadowColor = 'rgba(20,23,26,.7)';
      ctx.shadowBlur = 5 * ctx.getTransform().a;
    }
    ctx.drawImage(sprite, q.x - size / 2, q.y - size / 2, size, size);
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.globalAlpha = 1;
  }

  private shade: HTMLCanvasElement | null = null;
  private shadow(sprite: CanvasImageSource): HTMLCanvasElement {
    const s = 96;
    if (!this.shade) { this.shade = document.createElement('canvas'); this.shade.width = this.shade.height = s; }
    const c = this.shade.getContext('2d')!;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, s, s);
    c.drawImage(sprite, 0, 0, s, s);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = '#03070D';
    c.fillRect(0, 0, s, s);
    return this.shade;
  }

  // ---------- lettering ----------

  private km(scene: Scene, km: number) { return scene.settings.unit === 'mi' ? km * 0.621371 : km; }

  /** Airport-style sign: pictogram, where we are heading, and the running distance. */
  private sign(ctx: Ctx, scene: Scene, t: number, alpha: number) {
    if (alpha < 0.01) return;
    const [W, H] = scene.size;
    const i = scene.legAt(t);
    const at = scene.stopAt(t);
    const leg = i >= 0 ? scene.legs[i] : null;
    const total = leg ? scene.kmBefore[i] + leg.km * scene.progress(leg, t) : at > 0 ? scene.kmBefore[at - 1] + scene.legs[at - 1].km : 0;
    const mode: Mode = leg?.mode ?? scene.legs[at > 0 ? at - 1 : 0]?.mode ?? 'flight';
    const m = W > H ? 36 : 30;
    const h = 50;
    const y = H > W * 1.5 ? H * 0.085 : m;
    const unit = scene.settings.unit;
    const num = nf.format(this.km(scene, total));
    ctx.font = display(22, 760);
    const digits = num.replace(/\d/g, '0');
    const nw = ctx.measureText(digits).width;
    ctx.font = text(13, 600);
    const uw = ctx.measureText(unit).width;
    const right = nw + uw + 6 + 32;
    const maxW = Math.min(W - m * 2, 470);
    const name = scene.stops[leg ? leg.to : at].name;
    const fitted = fitText(ctx, name, maxW - h - right - 30, 19, (p) => text(p, 600), 14);
    const nameW = ctx.measureText(fitted.s).width;
    const w = h + 15 + nameW + 15 + right;
    ctx.globalAlpha = alpha;
    ctx.save();
    rounded(ctx, m, y, w, h, 8);
    ctx.clip();
    ctx.fillStyle = INK;
    ctx.fillRect(m, y, w, h);
    ctx.fillStyle = SIGNAL;
    ctx.fillRect(m, y, h, h);
    ctx.translate(m + h / 2, y + h / 2);
    if (mode === 'flight') ctx.rotate(Math.PI / 4);
    ctx.scale(1.3, 1.3);
    ctx.translate(-12, -12.300);
    ctx.fillStyle = INK;
    ctx.fill(GLYPH[mode], 'evenodd');
    ctx.restore();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = text(fitted.px, 600);
    ctx.fillText(fitted.s, m + h + 15, y + h / 2 + 1);
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    ctx.fillRect(m + h + 30 + nameW, y + 13, 1, h - 26);
    ctx.fillStyle = SIGNAL;
    ctx.font = display(22, 760);
    ctx.textAlign = 'right';
    ctx.fillText(num, m + w - 16 - uw - 6, y + h / 2 + 1);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = text(13, 600);
    ctx.fillText(unit, m + w - 16, y + h / 2 + 3);
    ctx.globalAlpha = 1;
  }

  /** Country name on first arrival. */
  private banner(ctx: Ctx, scene: Scene, t: number, alpha: number) {
    const [W, H] = scene.size;
    for (const [iso, at] of scene.countries) {
      const a = smoothstep(at - 0.3, at + 0.15, t) * (1 - smoothstep(at + 1.5, at + 2, t)) * alpha;
      if (a < 0.01) continue;
      // Two countries in quick succession: the newer one takes over.
      const newer = [...scene.countries.values()].filter((x) => x > at);
      const over = newer.length ? 1 - smoothstep(Math.min(...newer) - 0.55, Math.min(...newer) - 0.3, t) : 1;
      if (a * over < 0.01) continue;
      const f = fitText(ctx, regionName(iso), W * 0.74, 40, (p) => display(p, 780), 20);
      const tw = ctx.measureText(f.s).width;
      const flag = scene.settings.flags ? flags.get(iso) : undefined;
      const fw = flag?.naturalWidth ? f.px * 1.15 : 0;
      const gap = fw ? 14 : 0;
      const x = (W - tw - fw - gap) / 2;
      const y = H * (H > W ? 0.77 : 0.85) + (1 - smoothstep(at - 0.3, at + 0.25, t)) * 14;
      ctx.globalAlpha = a * over;
      if (fw && flag) {
        const fh = fw * 0.75;
        ctx.save();
        rounded(ctx, x, y - fh / 2, fw, fh, 5);
        ctx.clip();
        ctx.drawImage(flag, x, y - fh / 2, fw, fh);
        ctx.restore();
      }
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const theme = THEMES[scene.settings.mapStyle];
      ctx.strokeStyle = theme.halo;
      ctx.lineWidth = 7;
      ctx.strokeText(f.s, x + fw + gap, y + 2);
      ctx.fillStyle = theme.ink;
      ctx.fillText(f.s, x + fw + gap, y + 2);
      ctx.globalAlpha = 1;
    }
  }

  private intro(ctx: Ctx, scene: Scene, t: number, seg: { start: number; end: number }, theme: Theme) {
    const out = 1 - smoothstep(seg.end - 1.4, seg.end - 0.7, t);
    if (out <= 0.01) return;
    const [W, H] = scene.size;
    const tall = H > W;
    const a = out; // fully there on the first frame, which becomes the video's thumbnail
    const b = out;
    const cy = tall ? H * 0.145 : H * 0.2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = a;
    // Year as a departure-gate plate.
    const ys = Math.min(W * 0.2, H * 0.16);
    ctx.font = display(ys, 800);
    const yw = ctx.measureText(String(scene.trip.year)).width;
    rounded(ctx, W / 2 - yw / 2 - ys * 0.28, cy - ys * 0.6, yw + ys * 0.56, ys * 1.2, ys * 0.14);
    ctx.fillStyle = SIGNAL;
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(String(scene.trip.year), W / 2, cy + ys * 0.04);
    ctx.globalAlpha = b;
    const size = Math.min(W, H) * 0.062;
    const room = W * 0.84;
    ctx.font = display(size, 740);
    const words = scene.trip.title.split(' ');
    let lines = [scene.trip.title];
    if (ctx.measureText(scene.trip.title).width > room * 1.1 && words.length > 1) {
      // Break where the two lines come out most even.
      const width = (x: string[]) => ctx.measureText(x.join(' ')).width;
      let best = Infinity;
      for (let i = 1; i < words.length; i++) {
        const longest = Math.max(width(words.slice(0, i)), width(words.slice(i)));
        if (longest < best) { best = longest; lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')]; }
      }
    }
    let ty = cy + ys * 0.6 + size * 1.15;
    for (const l of lines) {
      const f = fitText(ctx, l, room, size, (p) => display(p, 740));
      ctx.strokeStyle = theme.halo;
      ctx.lineWidth = f.px * 0.2;
      ctx.strokeText(f.s, W / 2, ty);
      ctx.fillStyle = theme.ink;
      ctx.fillText(f.s, W / 2, ty);
      ty += size * 1.2;
    }
    ctx.globalAlpha = 1;
  }

  private outro(ctx: Ctx, scene: Scene, t: number, seg: { start: number; end: number }, theme: Theme) {
    const x = t - seg.start;
    if (x < 0.3) return;
    const [W, H] = scene.size;
    const { stats } = scene;
    const unit = scene.settings.unit;
    const wide = W > H * 1.2;
    const count = (to: number, delay: number) => { const p = clamp((x - delay) / 1.5, 0, 1); return to * (1 - (1 - p) ** 4); };
    const show = (delay: number) => smoothstep(delay, delay + 0.5, x);
    const S = Math.min(W, H);
    const pad = wide ? 52 : S * 0.065;
    const colW = wide ? W * 0.44 : W - pad * 2;

    // Scrims keep the lettering readable over imagery.
    const shade = theme.dark ? '5,8,12' : '244,246,247';
    ctx.globalAlpha = show(0.3);
    const scrim = (x0: number, y0: number, x1: number, y1: number, w: number, h: number, a: number) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(${shade},${a})`);
      g.addColorStop(0.55, `rgba(${shade},${a * 0.72})`);
      g.addColorStop(1, `rgba(${shade},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), w, h);
    };
    if (wide) scrim(0, 0, W * 0.58, 0, W * 0.58, H, 0.9);
    else { scrim(0, 0, 0, H * 0.33, W, H * 0.33, 0.86); scrim(0, H, 0, H * 0.66, W, H * 0.34, 0.92); }

    const line = (s: string, px: number, lx: number, ly: number, font: (p: number) => string, color: string, a: number, max = colW) => {
      const f = fitText(ctx, s, max, px, font);
      ctx.globalAlpha = a;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = color;
      ctx.fillText(f.s, lx, ly);
      return ctx.measureText(f.s).width;
    };

    const dim = theme.dark ? 'rgba(255,255,255,.78)' : 'rgba(20,23,26,.74)';
    let y = wide ? H * 0.19 : H > W * 1.5 ? H * 0.105 : H * 0.085;
    // Header: year plate and title.
    const ps = S * 0.046;
    ctx.globalAlpha = show(0.3);
    ctx.font = display(ps, 800);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const yw = ctx.measureText(String(scene.trip.year)).width;
    rounded(ctx, pad, y - ps * 1.05, yw + ps * 0.7, ps * 1.45, 5);
    ctx.fillStyle = SIGNAL;
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(String(scene.trip.year), pad + ps * 0.35, y + ps * 0.04);
    line(scene.trip.title, ps * 0.95, pad + yw + ps * 1.15, y, (p) => text(p, 600), theme.ink, show(0.35), colW - yw - ps * 1.15);

    // Headline number.
    const big = S * (wide ? 0.15 : 0.135);
    y += big * 1.22;
    const km = `${nf.format(count(this.km(scene, stats.totalKm), 0.4))}`;
    const kw = line(km, big, pad, y, (p) => display(p, 800), theme.ink, show(0.4), colW - S * 0.11);
    line(unit, S * 0.05, pad + kw + S * 0.018, y, (p) => text(p, 600), dim, show(0.4));
    y += S * 0.068;
    const laps = stats.earthLaps >= 0.1 ? `${nf2.format(stats.earthLaps)} times around the Earth` : `Longest route: ${stats.longest?.from ?? ''} to ${stats.longest?.to ?? ''}`;
    line(laps, S * 0.042, pad, y, (p) => text(p, 500), dim, show(0.6));

    // Departure-board rows.
    const rows: [number, string][] = [[stats.countries.length, stats.countries.length === 1 ? 'country' : 'countries'], [stats.places, stats.places === 1 ? 'place' : 'places'], [stats.flights, stats.flights === 1 ? 'flight' : 'flights'], [stats.drives, stats.drives === 1 ? 'drive' : 'drives']];
    const cols = rows.filter((r) => r[0] > 0);
    const n = S * 0.085;
    const ny = wide ? H * 0.66 : H > W * 1.5 ? H * 0.86 : H * 0.865;
    const perRow = wide ? 2 : cols.length;
    const cw = colW / perRow;
    cols.forEach(([value, label], i) => {
      const a = show(0.8 + i * 0.12);
      const cx = pad + (i % perRow) * cw;
      const cy = ny + Math.floor(i / perRow) * n * 1.95;
      ctx.globalAlpha = a;
      ctx.fillStyle = SIGNAL;
      if (theme.dark) ctx.fillRect(cx, cy - n * 1.05, cw - 14, 2.5);
      else { ctx.fillStyle = INK; ctx.fillRect(cx, cy - n * 1.05, cw - 14, 2.5); }
      line(nf.format(Math.round(count(value, 0.8 + i * 0.12))), n, cx, cy, (p) => display(p, 780), theme.ink, a, cw - 16);
      line(label, S * 0.032, cx, cy + S * 0.048, (p) => text(p, 500), dim, a, cw - 12);
    });

    // Flags of every country, smaller when there are many.
    if (scene.settings.flags && stats.countries.length) {
      const avail = colW;
      const c = stats.countries.length;
      const fw = clamp((avail + 7) / c - 7, 15, S * 0.056);
      const fh = fw * 0.75;
      const per = Math.max(1, Math.floor((avail + 7) / (fw + 7)));
      const lines = Math.ceil(c / per);
      const fy = (wide ? H * 0.66 : ny) - n * 1.05 - 18 - lines * (fh + 7) + 7;
      stats.countries.forEach((iso, i) => {
        const img = flags.get(iso);
        if (!img?.naturalWidth) return;
        ctx.globalAlpha = show(1.1 + Math.min(i * 0.05, 1));
        const fx = pad + (i % per) * (fw + 7);
        const yy = fy + Math.floor(i / per) * (fh + 7);
        ctx.save();
        rounded(ctx, fx, yy, fw, fh, 3);
        ctx.clip();
        ctx.drawImage(img, fx, yy, fw, fh);
        ctx.restore();
      });
    }
    ctx.globalAlpha = 1;
  }
}
