import {
  BackSide, DirectionalLight, Group, HalfFloatType, HemisphereLight, Matrix4, Mesh, NoBlending, NoToneMapping,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
  Vector3, WebGLRenderer, WebGLRenderTarget, type Texture,
} from 'three';
import type { Mode } from '../types';
import { makeCanvas } from './canvas';
import { createCar } from './car';
import { createPlane, type Model } from './plane';
import { groundYaw, viewTilt, type VehiclePose } from './pose';

export type { VehiclePose } from './pose';

const RAD = Math.PI / 180;
/** Model length as a fraction of the canvas. */
const FILL = 0.7;
const SPEC: Record<Mode, { length: number; centre: [number, number, number] }> = {
  flight: { length: 10, centre: [0, 0, 0.1] },
  car: { length: 4.3, centre: [0, 0, 0.7] },
};

/** Studio surroundings in screen space: soft box at the top left, cooler and darker at the bottom right. */
function environment(renderer: WebGLRenderer): WebGLRenderTarget<Texture> {
  const scene = new Scene();
  const geo = new SphereGeometry(10, 48, 32);
  const mat = new ShaderMaterial({
    side: BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d;
      void main(){
        vec3 n = normalize(d);
        float k = dot(n, normalize(vec3(-.55, .65, .6)));
        vec3 c = mix(vec3(.16, .2, .26), vec3(.62, .66, .7), smoothstep(-.8, .9, k));
        c += vec3(5., 4.85, 4.6) * smoothstep(.9, .965, k);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  scene.add(new Mesh(geo, mat));
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0, 0.1, 30);
  pmrem.dispose();
  geo.dispose();
  mat.dispose();
  return rt;
}

/** Downsamples, tone maps, and lays a faint dark halo behind the model so it separates from any map. */
function compositor(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: null }, texel: { value: 0 } },
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D map; uniform float texel; varying vec2 u;
      vec3 tone(vec3 x){ return mix(x, .78 + .22 * (1. - exp(-(x - .78) / .22)), step(.78, x)); }
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      void main(){
        vec4 s = vec4(0.);
        for (int i = 0; i < 4; i++) {
          vec2 o = (vec2(float(i & 1), float(i >> 1)) - .5) * texel;
          vec4 c = texture2D(map, u + o);
          s += vec4(srgb(tone(c.rgb / max(c.a, 1e-4))) * c.a, c.a) * .25;
        }
        float near = 0., far = 0.;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * .3926991;
          vec2 d = vec2(cos(a), sin(a));
          near += texture2D(map, u + d * .0055).a;
          far += texture2D(map, u + vec2(-.004, .006) + d * (.01 + .006 * float(i & 1))).a;
        }
        float halo = max(near / 16. * .38, far / 16. * .3);
        float a = s.a + halo * (1. - s.a);
        gl_FragColor = vec4(s.rgb + vec3(.035, .055, .075) * halo * (1. - s.a), a);
      }`,
  });
}

/** Draws the jet or the car at any pose into one transparent square canvas. Pure function of the pose. */
export class VehicleRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  private readonly target: WebGLRenderTarget;
  private readonly env: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly screen = new Scene();
  private readonly camera = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 10);
  private readonly quad = new PlaneGeometry(2, 2);
  private readonly post = compositor();
  private readonly pivot = new Group();
  private readonly key = new DirectionalLight('#FFF8EE', 1.75);
  private readonly hemi = new HemisphereLight('#F3F8FF', '#4E5A66', 0.72);
  private readonly models: Record<Mode, Model> = { flight: createPlane(), car: createCar() };
  private readonly colors: Partial<Record<Mode, string>> = {};
  private destroyed = false;

  constructor(pixelSize: number) {
    const px = Math.max(16, Math.round(pixelSize));
    this.canvas = makeCanvas(px, px);
    this.renderer = new WebGLRenderer({
      canvas: this.canvas as HTMLCanvasElement, alpha: true, antialias: false, premultipliedAlpha: true,
      preserveDrawingBuffer: true, powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(px, px, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    const size = Math.min(px * 2, Math.max(px, 2048), this.renderer.capabilities.maxTextureSize);
    this.target = new WebGLRenderTarget(size, size, { type: HalfFloatType, samples: 4 });
    this.post.uniforms.map.value = this.target.texture;
    this.post.uniforms.texel.value = 1 / size;
    const quad = new Mesh(this.quad, this.post);
    quad.frustumCulled = false;
    this.screen.add(quad);

    this.env = environment(this.renderer);
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.55;
    this.camera.position.z = 5;
    this.key.position.set(-1.5, 1.9, 2.3);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.radius = 2.5;
    this.key.shadow.intensity = 0.6;
    this.key.shadow.normalBias = 0.006;
    Object.assign(this.key.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 1, far: 6 });
    const fill = new DirectionalLight('#DCE9FF', 0.35);
    fill.position.set(2, -0.6, 1.6);
    this.scene.add(this.pivot, this.key, this.hemi, fill);
    this.pivot.matrixAutoUpdate = false;
    for (const mode of ['flight', 'car'] as const) this.pivot.add(this.models[mode].group);
  }

  render(v: VehiclePose): HTMLCanvasElement | OffscreenCanvas {
    if (this.destroyed) return this.canvas;
    for (const mode of ['flight', 'car'] as const) this.models[mode].group.visible = mode === v.mode;
    if (this.colors[v.mode] !== v.color) {
      this.models[v.mode].setColor(v.color);
      this.colors[v.mode] = v.color;
    }
    const { length, centre } = SPEC[v.mode];
    const tilt = viewTilt(v.mode, v.tilt);
    const s = FILL / length;
    // Screen space: lean the ground back, turn to the heading, then pitch and roll the model itself.
    this.pivot.matrix
      .makeRotationX(-tilt)
      .multiply(new Matrix4().makeRotationZ(-groundYaw(v.heading, tilt)))
      .multiply(new Matrix4().makeRotationX(v.climb * RAD))
      .multiply(new Matrix4().makeRotationY(v.bank * RAD))
      .multiply(new Matrix4().makeScale(s, s, s))
      .multiply(new Matrix4().makeTranslation(-centre[0], -centre[1], -centre[2]));
    this.pivot.matrixWorldNeedsUpdate = true;
    this.hemi.position.copy(new Vector3(0, Math.sin(tilt), Math.cos(tilt)));

    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.screen, this.camera);
    return this.canvas;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.models.flight.dispose();
    this.models.car.dispose();
    this.key.dispose();
    this.hemi.dispose();
    this.quad.dispose();
    this.post.dispose();
    this.env.dispose();
    this.target.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
