// An arena's portal pair (docs/ARENAS.md "Portal pair", the Frost Gates' corner gates, the mechanics lab's): Омут,
// standing, the take approved in the preview (tools/vfx-preview/kits/portal.js, the ring rule). An oval stands on the
// floor where the sim's ring is, as wide as the ring is across, its face to the camera and its top leaned back so the
// camera sees most of it. A dark well under the light keeps the pair's colour on pale ice; on the light, a rim that
// varies only round itself, a soft halo and spiral arms turning slowly inward at one steady pace. Specks of the pair's
// light gather off the rim and drift into the middle. On the floor only a soft spill of the light before it.
//
// A passage (the sim's `portal` event): both ovals flash for half a second and give way along the traveller's path from
// where it crossed, then spring back; the far one throws a few specks out the way it goes. The sim's rule is unchanged:
// a centre that enters the floor ring (not drawn) goes through.
//
// It stands for the whole match, so it is built once with its layout's set (Lab.ts) and kept in the scene: the scene's
// warm-up compiles it with everything hidden (vfx/warm.ts `warmHidden`), and arenaWarmup.ts on the title screen.

import * as THREE from "three";
import { FLOOR_MARK_ORDER, TAU, rand, rgb, type RGB } from "../gfx.ts";
import type { Particles } from "../Particles.ts";
import { NOISE } from "./kit.ts";

/** A pair's colours: near-white, its signature, where its light dies, the dark of its well. */
export interface PortalPal {
  hot: THREE.ColorRepresentation;
  main: THREE.ColorRepresentation;
  deep: THREE.ColorRepresentation;
  dark: THREE.ColorRepresentation;
}

/** The pairs' colours, taken in turn: apart from the ice (no blue) and from the teams' cyan and red (telegraphs only). */
export const PORTAL_PAIRS: readonly PortalPal[] = [
  { hot: "#f1e8ff", main: "#a97dff", deep: "#5b2fc4", dark: "#120824" },
  { hot: "#fff0d4", main: "#ffa245", deep: "#c4560f", dark: "#241004" },
];

/** The oval's height as a share of its width (2.5 m on the Frost Gates' 3 m ring). */
const HEIGHT_OF_WIDTH = 1.25 / 1.5;
/** How far its top leans back from the camera: an upright one shows only cos 66° of its height to the game camera. */
const LEAN = (25 * Math.PI) / 180;
/** Metres the rim's foot clears the floor, so the glow below it fades out before the floor instead of being cut. */
const CLEAR = 0.12;
/** The oval's quad, as a share of the oval: room for the halo and the collar round the rim. */
const QUAD = 2.7;
/** The floor's spill, as a share of the ring's radius. */
const SPILL = 1.4;
/** The spiral: how fast its arms turn (radians a second), how many. */
const SPIN = 0.9;
const ARMS = 3;
/**
 * A passage's bend: seconds to push in, how fast its wobble dies and how fast it swings, how deep for a body or a shot,
 * seconds after which it is over (e^-6 of it is left).
 */
const BULGE = { push: 0.09, decay: 6, wobble: 11, unit: 0.5, shot: 0.35, over: 1 };
/** A passage's flash: seconds up, seconds gone. */
const FLASH = { rise: 0.07, fall: 0.43 };
/** Specks drawn into the middle: seconds between two, their life (s), size from and to. */
const MOTES = { every: 0.16, life: [0.9, 1.3] as const, size: 0.15, size1: 0.03 };
/** Specks thrown out of the far oval on a passage: how many for a body or a shot, their speed. */
const BURST = { unit: 12, shot: 6, spd: 3.5 };
/** Where a passage crosses the oval, m up: a body, a shot. */
const CROSS = { unit: 1, shot: 1.2 };

// ---------- shaders: the oval's face, in its own plane (x across, y up) ----------

const PAL = /* glsl */ `uniform vec3 uCore, uYel, uMid, uEdge, uDark;
vec3 palCol(float v){ vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v)); c = mix(c, uYel, smoothstep(0.5, 0.85, v)); return mix(c, uCore, smoothstep(1.0, 1.35, v)); }`;

// The bend: the plane is pushed along its normal round the point crossed. The camera looks almost straight at the face,
// so the push alone hardly shows: `lens` also draws the face's pattern and rim pulled into the dent, and `lit` lights
// the sides of the bend from the upper left (negative: the side turned away).
const BEND = /* glsl */ `uniform float uRX, uRY, uC, uBulge; uniform vec2 uHit;
float bendAt(vec2 q){ vec2 d = q - uHit; return exp(-dot(d, d) * 2.5) * smoothstep(1.35, 0.7, length(q)); }`;
const VERT = /* glsl */ `${BEND} varying vec3 vL;
void main(){ vec3 p = position; vL = vec3(p.x, p.y - uC, 0.0); p.z += uBulge * bendAt(vL.xy / vec2(uRX, uRY));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const LENS = /* glsl */ `vec2 lens(vec2 q){ return q - (q - uHit) * bendAt(q) * uBulge * 1.7; }
float lit(vec2 q){ return uBulge * dot(q - uHit, normalize(vec2(-0.45, 0.9))) * bendAt(q) * 9.0; }
float foot(){ return smoothstep(0.0, 0.22, vL.y + uC); }`;

// The well: dark inside the rim and a soft dark collar round it, so the light on top keeps the pair's colour on pale
// ice instead of burning white. Normal blend, under the light.
const HOLE = /* glsl */ `uniform float uA, uFlash; ${BEND} ${PAL} varying vec3 vL; ${LENS}
void main(){ vec2 q = vL.xy / vec2(uRX, uRY); vec2 p = lens(q); float r = length(p);
  float inside = smoothstep(1.03, 0.94, r);
  float collar = exp(-pow((r - 1.0) / 0.12, 2.0)) * 0.45;
  vec3 c = mix(uDark, mix(uDark, uEdge, 0.45), smoothstep(0.15, 1.0, r));
  c *= 1.0 - 0.6 * clamp(-lit(q), 0.0, 1.0);
  gl_FragColor = vec4(c, max(clamp(inside * (0.93 - 0.12 * r) * (1.0 - 0.12 * uFlash) + 0.25 * max(-lit(q), 0.0), 0.0, 1.0), collar) * uA * foot());
  #include <colorspace_fragment>
}`;

// The light: the rim varies only round itself, the arms turn at one steady pace and die into the deep at the middle.
// uFlash lights it from the middle out, and the rim with it. Additive.
const SWIRL = /* glsl */ `uniform float uA, uTime, uSeed, uSpin, uFlash, uArms; ${BEND} ${PAL} varying vec3 vL; ${NOISE} ${LENS}
void main(){ vec2 q = vL.xy / vec2(uRX, uRY); vec2 p = lens(q); float r = length(p); float a = atan(p.y, p.x);
  float ar = a + uTime * 0.22;
  float rn = noise(vec3(cos(ar) * 2.2 + uSeed, sin(ar) * 2.2, uSeed));
  float rim = exp(-pow((r - 1.0) / 0.05, 2.0)) * (0.8 + 0.45 * rn);
  float halo = exp(-pow((r - 1.0) / 0.2, 2.0)) * 0.22;
  float s = a * uArms + log(max(r, 0.04)) * 2.4 * uArms + uTime * uSpin;
  float arm = pow(0.5 + 0.5 * sin(s), 4.0);
  float aw = a - uTime * 0.5;
  float n = fbm(vec3(cos(aw) * 1.7 + uSeed, sin(aw) * 1.7, r * 2.6));
  float body = smoothstep(1.0, 0.8, r) * smoothstep(0.1, 0.62, r);
  float v = rim * 1.05 + halo * 0.55 + arm * smoothstep(0.28, 0.72, n) * body * 0.6 + exp(-r * r * 30.0) * 0.12;
  v += uFlash * (exp(-r * r * 3.0) * smoothstep(1.05, 0.85, r) * 0.2 + rim * 0.35 + halo * 0.3);
  v += max(lit(q), 0.0) * smoothstep(1.1, 0.8, r) * 0.55;
  v *= uA * foot();
  gl_FragColor = vec4(palCol(v) * smoothstep(0.02, 0.22, v), 1.0);
  #include <colorspace_fragment>
}`;

// On the floor only a soft spill of the light on the ground before the oval: no ring, no threshold drawn. Additive.
const FLOOR_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLOOR = /* glsl */ `uniform float uR, uA, uFlash; ${PAL} varying vec3 vL;
void main(){ vec2 p = vL.xz; vec2 e = p * vec2(1.0, 1.6);
  float spill = exp(-dot(e, e) / (uR * uR) * 2.2) * 0.22 * step(0.0, p.y + 0.15);
  float v = spill * (1.0 + uFlash * 1.5) * uA;
  gl_FragColor = vec4(palCol(v * 1.3) * v, 1.0);
  #include <colorspace_fragment>
}`;

function palUniforms(p: PortalPal): Record<string, THREE.IUniform> {
  const hot = new THREE.Color(p.hot);
  const main = new THREE.Color(p.main);
  return {
    uCore: { value: hot.clone().lerp(new THREE.Color(1, 1, 1), 0.35) },
    uYel: { value: hot.clone().lerp(main, 0.45) },
    uMid: { value: main },
    uEdge: { value: new THREE.Color(p.deep) },
    uDark: { value: new THREE.Color(p.dark) },
  };
}

function material(vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, additive: boolean, side: THREE.Side): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side,
  });
}

/** One end of a pair. */
export class PortalGate {
  readonly group = new THREE.Group();
  private readonly stand = new THREE.Group();
  private readonly rx: number;
  private readonly ry: number;
  private readonly c: number;
  private readonly hot: RGB;
  private readonly main: RGB;
  /** Shared by the well and the light: one flash and one bend drive both. */
  private readonly u: Record<string, THREE.IUniform>;
  private readonly floor: THREE.ShaderMaterial;
  private readonly swirl: THREE.ShaderMaterial;
  private flashT = Infinity;
  private bulgeT = BULGE.over;
  private bulgeA = 0;
  private mote = 0;
  /** The face's normal (world), and its axis across (world, horizontal). */
  private readonly normal: THREE.Vector3;
  private readonly across: THREE.Vector3;
  private readonly at = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();

  /** At (x, z), the ring's `radius`, its face turned by `yaw` (0: toward +z, where the camera stands). */
  constructor(x: number, z: number, radius: number, pal: PortalPal, yaw: number) {
    this.rx = radius;
    this.ry = radius * HEIGHT_OF_WIDTH;
    this.c = this.ry + CLEAR;
    this.hot = rgb(pal.hot);
    this.main = rgb(pal.main);
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
    this.normal = new THREE.Vector3(0, Math.sin(LEAN), Math.cos(LEAN)).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    this.across = new THREE.Vector3(1, 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * SPILL * 2, radius * SPILL * 2).rotateX(-Math.PI / 2),
      material(FLOOR_VERT, FLOOR, { ...palUniforms(pal), uR: { value: radius }, uA: { value: 1 }, uFlash: { value: 0 } }, true, THREE.FrontSide),
    );
    floor.position.y = 0.03;
    floor.renderOrder = FLOOR_MARK_ORDER;
    this.floor = floor.material;

    this.stand.rotation.x = -LEAN;
    this.u = {
      uRX: { value: this.rx },
      uRY: { value: this.ry },
      uC: { value: this.c },
      uA: { value: 1 },
      uFlash: { value: 0 },
      uBulge: { value: 0 },
      uHit: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      uSeed: { value: rand(0, 40) },
    };
    const plane = (): THREE.PlaneGeometry => new THREE.PlaneGeometry(this.rx * QUAD, this.ry * QUAD, 32, 32).translate(0, this.c, 0);
    const pu = palUniforms(pal);
    const hole = new THREE.Mesh(plane(), material(VERT, HOLE, { ...pu, ...this.u }, false, THREE.DoubleSide));
    const swirl = new THREE.Mesh(plane(), material(VERT, SWIRL, { ...pu, ...this.u, uSpin: { value: SPIN }, uArms: { value: ARMS } }, true, THREE.DoubleSide));
    this.swirl = swirl.material;
    // The bend moves the vertices beyond the plane's bounds; the quad is small, so it is simply always drawn.
    hole.frustumCulled = swirl.frustumCulled = false;
    swirl.position.z = 0.005;
    swirl.renderOrder = hole.renderOrder + 1;
    this.stand.add(hole, swirl);
    this.group.add(floor, this.stand);
  }

  /** The middle of the oval, in the world. */
  private centre(out: THREE.Vector3): THREE.Vector3 {
    return this.stand.localToWorld(out.set(0, this.c, 0));
  }

  update(time: number, dt: number, particles: Particles): void {
    this.u.uTime!.value = time;
    this.flashT += dt;
    const k = this.flashT < FLASH.rise ? this.flashT / FLASH.rise : Math.max(0, 1 - (this.flashT - FLASH.rise) / FLASH.fall);
    const f = this.flashT < FLASH.rise ? k : k * k;
    this.u.uFlash!.value = f;
    this.floor.uniforms.uFlash!.value = f;
    // The bend: pushed in, then a wobble that dies out in about half a second.
    // Once it has died out it is 0 (and stays finite: cos of a clock run to infinity is NaN, and so the oval).
    this.bulgeT = Math.min(this.bulgeT + dt, BULGE.over);
    const bt = this.bulgeT;
    this.u.uBulge!.value =
      bt >= BULGE.over
        ? 0
        : bt < BULGE.push
          ? this.bulgeA * Math.sin(((bt / BULGE.push) * Math.PI) / 2)
          : this.bulgeA * Math.exp(-(bt - BULGE.push) * BULGE.decay) * Math.cos((bt - BULGE.push) * BULGE.wobble);
    if (!this.group.parent?.visible) return;
    // Specks gather off the rim and drift into the middle.
    this.mote += dt;
    while (this.mote > MOTES.every) {
      this.mote -= MOTES.every;
      const a = rand(0, TAU);
      const q = rand(1.05, 1.3);
      const life = rand(MOTES.life[0], MOTES.life[1]);
      this.stand.updateWorldMatrix(true, false);
      const p = this.stand.localToWorld(this.at.set(Math.cos(a) * this.rx * q, this.c + Math.sin(a) * this.ry * q, 0.05));
      const c = this.centre(this.mid);
      const vx = ((c.x - p.x) * 0.85) / life;
      const vy = ((c.y - p.y) * 0.85) / life;
      const vz = ((c.z - p.z) * 0.85) / life;
      const h = Math.hypot(vx, vz);
      // No random spread (cone 0): the speed's own random share only lets some of them stop short of the middle.
      particles.emit(p.x, p.y, p.z, { spd: h, dx: h > 0 ? vx / h : 0, dz: h > 0 ? vz / h : 0, cone: 0, vy, col: this.hot, col2: this.main, life, size: MOTES.size, size1: MOTES.size1 });
    }
  }

  /**
   * Something went through: `ox`, `oz` is where it crossed from the ring's middle (it comes out at the same offset),
   * moving along (dx, dz); `small` for a shot or a crate. `out`: this is the end it comes out of.
   */
  passage(ox: number, oz: number, dx: number, dz: number, small: boolean, out: boolean, particles: Particles): void {
    this.flashT = 0;
    this.bulgeT = 0;
    const dot = dx * this.normal.x + dz * this.normal.z;
    this.bulgeA = (small ? BULGE.shot : BULGE.unit) * (Math.sign(dot) || 1);
    const across = Math.max(-this.rx, Math.min(this.rx, ox * this.across.x + oz * this.across.z));
    const height = small ? CROSS.shot : CROSS.unit;
    (this.u.uHit!.value as THREE.Vector2).set(across / this.rx, (height / Math.cos(LEAN) - this.c) / this.ry);
    if (!out) return;
    this.stand.updateWorldMatrix(true, false);
    const c = this.centre(this.mid);
    particles.emit(c.x, c.y, c.z, { n: small ? BURST.shot : BURST.unit, spd: BURST.spd, dx, dz, cone: 0.4, vy: 0.3, col: this.hot, col2: this.main, life: 0.4, size: 0.26, drag: 2.5, jit: 0.8 });
  }
}
