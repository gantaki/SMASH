// Atrax's Fang, as approved in the preview (tools/vfx-preview/kits/latch.js, take A «Когти в воздухе», the owner's
// pick of 6 December 2026).
// - A quick strike is one hook raking the air at chest height: two thin arcs side by side (the marks of two claws), a
//   white-hot thread in a gold halo, swept in a tenth of a second from his right to his left for the right hook, back
//   for the left; a star where the hook's tip passes, a fan of sparks the way it goes.
// - Armed (any landing, every strike of a Frenzy): a steady red glow on both hooks until the strike.
// - The heavy strike: in its wind-up both hooks raised and crossed over his brow, red and hotter as it fills; then a red
//   X torn in the air (two tears, down and apart), a star and a flash, red shards of chitin thrown along the blow, a
//   red ring on the floor; on every enemy it hits, the same X burnt over its body, facing the camera, drawn over
//   everything and following it for a moment. It is drawn over Frenzy's haze too (ABOVE_FRENZY), where the floor is dark.
// Light, not ink: additive glow, no bands, nothing that flickers (the armed glow is steady).

import * as THREE from "three";
import { rand } from "../../gfx.ts";
import { tex } from "../kit.ts";
import type { Kit } from "../kit.ts";
import { ABOVE_FRENZY } from "../../FrenzySight.ts";
import { mats, under, type FloorMesh } from "../earth.ts";
import { flareAt } from "../light.ts";
import { HEAD, dim } from "../grakk/parts.ts";
import { glint } from "../feint/parts.ts";
import { LensSet, RED, SILK, palOf, rgbOf, type Tones } from "./parts.ts";

/** The reach the arcs are drawn for (his Fang's): another reach scales them over the floor. */
const REACH = 2.6;
/** A quick strike's two arcs: radius (m, start and end), heights (m), angles (radians from his facing, the right hook's: from his right to past his middle), strip width (m), and how each sweeps. */
const ARCS = [
  { r0: 1.7, r1: 1.85, y0: 1.4, y1: 0.95, width: 0.42, dur: 0.2, delay: 0, lead: 0.4, trail: 0.3, a: 1.2, hot: 1.6, thin: 0.3 },
  { r0: 2.05, r1: 2.2, y0: 1.3, y1: 0.85, width: 0.34, dur: 0.18, delay: 0.025, lead: 0.4, trail: 0.25, a: 1.0, hot: 1.4, thin: 0.3 },
] as const;
const ARC_ANGLES = { from: -1.35, to: 1.05 };
/** Where the hook's tip passes (m ahead, height): its star and its sparks. */
const TIP = { ahead: 1.95, y: 1.15, star: 1.2, starDur: 0.16, sparks: 9, speed: 8, spread: 0.45 };
/** The heavy strike's tears: where they cross (m ahead), their width and how they sweep. */
const TEAR = { ahead: 1.5, width: 0.8, dur: 0.34, lead: 0.32, trail: 0.45, a: 1.35, hot: 1.8, thin: 0.32 };
/**
 * The X over an enemy it hits: half the length of each line (m), their half angle from upright (radians), how much
 * thicker than a floor cut, the height of its middle (about a body's), seconds, brightness.
 */
const MARK = { len: 1.8, ang: 0.62, thick: 1.4, y: 1.2, dur: 0.7, a: 1.3 };
/** The heavy strike's flash, stars, shards, sparks, ring and motes. */
const BLOW = { y: 1.25, star: 3.2, starDur: 0.3, redStar: 1.8, redDur: 0.26, flare: 3.2, flareDur: 0.24, shards: 16, shardSpeed: 9, sparks: 14, sparkSpeed: 11, ring: { r0: 0.3, r1: 2.0, dur: 0.34, w: 0.16, a: 1.0 }, motes: 16 };
/** The heavy wind-up: the crossed hooks over his brow (m ahead, height and rise, length, width) and red drawn into them (a second). */
const RAISE = { ahead: 0.3, y: 2.05, rise: 0.15, len: 0.9, w: 0.16, rate: 40, r: 0.9 };
/** His hooks (m): ahead of him, out to each side, the height of the armed glow; its size and strength. */
const HOOK = { ahead: 0.35, side: 0.42, y: 1.15, size: 0.75, a: 0.75 };

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const easeOut3 = (k: number): number => 1 - (1 - k) ** 3;

// ---------- a stroke through the air: a strip along a curve, its head sweeping along it ----------

const STROKE_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/**
 * uHead: how far along (0..1) the head has gone; behind it the body lasts uTrail; uThin: how thin the body is behind
 * the head (a share of the width at the head); thickest in the middle of the curve, pointed at both ends.
 */
const SWEEP_FRAG = /* glsl */ `
uniform float uHead, uTrail, uA, uHot, uThin;
varying vec2 vUv;
${HEAD}
void main() {
  float s = vUv.y; float d = uHead - s; if (d < -0.03) discard;
  float body = d < 0.0 ? smoothstep(-0.03, 0.0, d) : exp(-d / uTrail);
  float taper = pow(sin(3.14159265 * clamp(s, 0.0, 1.0)), 0.7);
  float th = (uThin + (1.0 - uThin) * exp(-d * d * 40.0)) * taper;
  float x = (vUv.x - 0.5) * 2.0 / max(th, 0.03);
  float lead = exp(-d * d * 300.0);
  float v = (exp(-x * x * 20.0) * uHot * (0.7 + 0.9 * lead) + exp(-x * x * 2.2) * 0.5) * body * uA * step(abs(x), 3.0);
  gl_FragColor = vec4(palCol(v * 1.35) * v, 1.0);
  #include <colorspace_fragment>
}`;

/** A strip `width` m wide along the points, its faces across `normal`. */
function strokeGeo(pts: THREE.Vector3[], normal: THREE.Vector3, width: number): THREE.BufferGeometry {
  const n = pts.length;
  const pos = new Float32Array(n * 6);
  const uv = new Float32Array(n * 4);
  const idx: number[] = [];
  const t = V();
  const side = V();
  for (let i = 0; i < n; i++) {
    t.copy(pts[Math.min(i + 1, n - 1)]!).sub(pts[Math.max(i - 1, 0)]!).normalize();
    side.crossVectors(t, normal).normalize().multiplyScalar(width / 2);
    const p = pts[i]!;
    pos.set([p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z], i * 6);
    uv.set([0, i / (n - 1), 1, i / (n - 1)], i * 4);
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Points along an arc round the origin (radius r0 to r1, angle a0 to a1 from +z, height y0 to y1). */
const arcPts = (r0: number, r1: number, a0: number, a1: number, y0: number, y1: number, n = 40): THREE.Vector3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const s = i / n;
    const a = a0 + (a1 - a0) * s;
    const r = r0 + (r1 - r0) * s;
    return V(Math.sin(a) * r, y0 + (y1 - y0) * s, Math.cos(a) * r);
  });
/** A quadratic Bézier through three points. */
const bez = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, n = 40): THREE.Vector3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const s = i / n;
    const a = (1 - s) * (1 - s);
    const b = 2 * s * (1 - s);
    const c = s * s;
    return V(p0.x * a + p1.x * b + p2.x * c, p0.y * a + p1.y * b + p2.y * c, p0.z * a + p1.z * b + p2.z * c);
  });

// Every stroke's shape is laid out once, round him facing +z (his right is −x), and placed by the mesh: shared, never
// disposed. The left hook's arcs are the right's mirrored.
const ARC_GEOS = ARCS.map((a) => strokeGeo(arcPts(a.r0, a.r1, ARC_ANGLES.from, ARC_ANGLES.to, a.y0, a.y1), UP, a.width));
/** The two tears, down and apart, in a plane leaning back toward him over the cone (the right hook's tears toward his right). */
const TEAR_GEOS = [1, -1].map((side) => {
  const n = V(0, 0.7, -0.7).normalize();
  const at = TEAR.ahead;
  // His right is −x: the tear starts high on one side, crosses the middle, ends low on the other.
  const p0 = V(side * 0.85, 2.25, at - 0.45);
  const p1 = V(-side * 0.15, 1.45, at + 0.25);
  const p2 = V(-side * 1.35, 0.35, at + 0.55);
  return strokeGeo(bez(p0, p1, p2), n, TEAR.width);
});

// ---------- the X over the enemy hit ----------

const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** A square that always faces the camera, at the mesh's place and scale: vL is the point in its own plane. */
const FACING_VERT = /* glsl */ `
varying vec3 vL;
void main() {
  vL = position;
  vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * (c + vec4(position.xy * length(modelMatrix[0].xyz), 0.0, 0.0));
}`;
/** Two lines at ±uAng from upright, uL m from the middle to their ends, drawn out from the middle to uK. */
const MARK_FRAG = /* glsl */ `
uniform float uK, uA, uL, uAng, uThick, uSeed;
varying vec3 vL;
${HEAD}
float cut(vec2 p, float ang) {
  vec2 t = vec2(sin(ang), cos(ang)); vec2 n = vec2(t.y, -t.x); float al = dot(p, t) / uL; float ac = dot(p, n);
  float reveal = smoothstep(uK + 0.02, uK - 0.06, abs(al)); float taper = clamp(1.0 - abs(al), 0.0, 1.0); float w = (0.035 + 0.075 * taper) * uThick;
  float grain = 0.75 + 0.5 * noise(vec3(al * 14.0, uSeed, ang));
  return (exp(-pow(ac / w, 2.0)) + exp(-pow(ac / (w * 4.5), 2.0)) * 0.22) * reveal * taper * grain;
}
void main() {
  vec2 p = vL.xy; float v = max(cut(p, uAng), cut(p, -uAng)) * uA;
  gl_FragColor = vec4(palCol(v * 1.3) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;
/** An upright square, the X's half length to its edge. Shared, never disposed. */
const MARK_SQUARE = new THREE.PlaneGeometry(2 * MARK.len * 1.1, 2 * MARK.len * 1.1);
/** A red ring going out on the floor. */
const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA;
varying vec3 vL;
${HEAD}
void main() {
  float d = (length(vL.xz) - uK) / uWid;
  float v = exp(-d * d) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.3) * smoothstep(0.02, 0.2, v), 1.0);
  #include <colorspace_fragment>
}`;
const UNIT_SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

function floorMesh(geo: THREE.BufferGeometry, frag: string, t: Tones, uniforms: Record<string, THREE.IUniform>, dark: number): FloorMesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: frag,
    uniforms: { ...palOf(t), uSeed: { value: rand(0, 40) }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(geo, mat) as FloorMesh;
  m.renderOrder = 2;
  return under(m, dark);
}

// ---------- sparks and shards ----------

interface Spark {
  p: THREE.Vector3;
  v: THREE.Vector3;
  len: number;
  w: number;
  life: number;
  age: number;
  red: boolean;
  /** Radians a second a shard tumbles (0: a spark, along its flight). */
  spin: number;
  ax: THREE.Vector3;
}
const SPARK = { heat: 0.7, grav: 6, drag: 4 };

const _a = V();
const _b = V();
const _c = V();

export class Fang {
  private readonly silkSparks: LensSet;
  private readonly redSparks: LensSet;
  private readonly redHooks: LensSet;
  private readonly sparks: Spark[] = [];
  /** The armed glow on each armed unit's two hooks, kept while it lasts (the same sprites, never rebuilt). */
  private readonly glows = new Map<number, { s: [THREE.Sprite, THREE.Sprite]; seen: boolean }>();
  private readonly glowMat: THREE.SpriteMaterial;
  private readonly red = rgbOf(RED);
  private gathered = 0;
  /** The X over each enemy hit, following it while it lasts (`done` once its fade has run). */
  private readonly marks: { unit: number; m: THREE.Mesh; done: boolean }[] = [];

  constructor(private readonly kit: Kit) {
    this.silkSparks = new LensSet(kit.group, "lens", SILK, 200);
    this.redSparks = new LensSet(kit.group, "lens", RED, 200);
    this.redHooks = new LensSet(kit.group, "filament", RED, 16);
    this.glowMat = new THREE.SpriteMaterial({ map: tex().glow, color: new THREE.Color(RED.main), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: HOOK.a, toneMapped: false });
  }

  /**
   * A strike from (x, z) along (dx, dz), `range` m long. `hand` is the hook that swings a quick strike (1 the right,
   * −1 the left); `heavy` both at once.
   */
  strike(x: number, z: number, dx: number, dz: number, range: number, heavy: boolean, hand: 1 | -1): void {
    const face = Math.atan2(dx, dz);
    const s = range / REACH;
    if (heavy) this.heavy(x, z, dx, dz, face, s);
    else this.quick(x, z, dx, dz, face, s, hand);
  }

  private quick(x: number, z: number, dx: number, dz: number, face: number, s: number, hand: 1 | -1): void {
    ARCS.forEach((a, i) => this.stroke(ARC_GEOS[i]!, x, z, face, s, hand === -1, SILK, a));
    const tip = _a.set(x + dx * TIP.ahead * s, TIP.y, z + dz * TIP.ahead * s);
    glint(this.kit, tip, TIP.star, TIP.starDur);
    // Toward his left for the right hook (his left is (dz, −dx) facing (dx, dz)), and forward.
    const dir = _b.set(dz * hand + dx * 0.6, 0, -dx * hand + dz * 0.6).normalize();
    this.burst(tip, dir, TIP.sparks, TIP.speed, TIP.spread, false);
  }

  private heavy(x: number, z: number, dx: number, dz: number, face: number, s: number): void {
    for (const g of TEAR_GEOS) this.stroke(g, x, z, face, s, false, RED, { ...TEAR, delay: 0 });
    const ax = x + dx * TEAR.ahead * s;
    const az = z + dz * TEAR.ahead * s;
    const c = _a.set(ax, BLOW.y, az);
    glint(this.kit, c, BLOW.star, BLOW.starDur);
    glint(this.kit, _c.copy(c).setY(BLOW.y + 0.05), BLOW.redStar, BLOW.redDur, RED.main);
    flareAt(this.kit, tex().glow, c.x, c.y, c.z, BLOW.flare, BLOW.flareDur, dim(RED.main, 0.6));
    const fwd = _b.set(dx, 0, dz);
    for (let i = 0; i < BLOW.shards; i++) this.spark(c, this.aim(fwd, 0.7, 0.5, BLOW.shardSpeed), rand(0.3, 0.5), rand(0.12, 0.18), rand(0.35, 0.55), true, rand(6, 12));
    this.burst(c, fwd, BLOW.sparks, BLOW.sparkSpeed, 0.55, true);
    this.ring(ax, az);
    this.kit.particles.emit(c.x, c.y, c.z, { n: BLOW.motes, spd: 4, vy: 0.8, up: 0.6, col: this.red.hot, col2: this.red.deep, life: 0.45, size: 0.18, drag: 3, grav: 1.5 });
  }

  /** One stroke along a shape laid out round him, placed at (x, z) facing `face`, `s` times its reach. */
  private stroke(geo: THREE.BufferGeometry, x: number, z: number, face: number, s: number, mirror: boolean, t: Tones, o: { dur: number; delay: number; lead: number; trail: number; a: number; hot: number; thin: number }): void {
    const mat = new THREE.ShaderMaterial({
      vertexShader: STROKE_VERT,
      fragmentShader: SWEEP_FRAG,
      uniforms: { ...palOf(t), uHead: { value: 0 }, uTrail: { value: o.trail }, uA: { value: 0 }, uHot: { value: o.hot }, uThin: { value: o.thin } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 7;
    m.frustumCulled = false;
    m.position.set(x, 0, z);
    m.rotation.y = face;
    m.scale.set(mirror ? -s : s, 1, s);
    const u = mat.uniforms;
    const all = o.dur + o.delay;
    const hold = 0.5;
    this.kit.fade(m, [mat], all, (k0) => {
      const k = Math.max(0, (k0 * all - o.delay) / o.dur);
      u.uHead!.value = easeOut3(Math.min(1, k / o.lead));
      u.uA!.value = k0 * all < o.delay ? 0 : o.a * (k < hold ? 1 : 1 - (k - hold) / (1 - hold));
    });
  }

  /** The heavy strike hit unit `unit`, standing at (x, z): the X burnt over its body, drawn over everything. */
  mark(unit: number, x: number, z: number): void {
    const mat = new THREE.ShaderMaterial({
      vertexShader: FACING_VERT,
      fragmentShader: MARK_FRAG,
      uniforms: { ...palOf(RED), uSeed: { value: rand(0, 40) }, uK: { value: 0 }, uA: { value: 0 }, uL: { value: MARK.len }, uAng: { value: MARK.ang }, uThick: { value: MARK.thick } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(MARK_SQUARE, mat);
    m.renderOrder = 10;
    m.frustumCulled = false;
    m.layers.enable(ABOVE_FRENZY);
    m.position.set(x, MARK.y, z);
    const entry = { unit, m, done: false };
    this.marks.push(entry);
    const u = mat.uniforms;
    this.kit.fade(m, [mat], MARK.dur, (k) => {
      u.uK!.value = 1 - (1 - Math.min(1, k / 0.18)) ** 2;
      u.uA!.value = MARK.a * (k < 0.35 ? 1 : (1 - (k - 0.35) / 0.65) ** 1.4);
      if (k >= 1) entry.done = true;
    });
  }

  private ring(x: number, z: number): void {
    const o = BLOW.ring;
    const m = floorMesh(UNIT_SQUARE, RING_FRAG, RED, { uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 } }, 0.4);
    m.position.set(x, 0.05, z);
    const u = m.material.uniforms;
    this.kit.fade(m, mats(m), o.dur, (k) => {
      const r = o.r0 + (o.r1 - o.r0) * (1 - (1 - k) ** 2);
      const R = r + o.w * 2;
      m.scale.setScalar(R);
      u.uK!.value = r / R;
      u.uWid!.value = o.w / R;
      u.uA!.value = o.a * (1 - k);
    });
  }

  /** A velocity along `dir` (unit), `spread` of a random direction mixed in, lifted by `up`, about `spd` m/s. */
  private aim(dir: THREE.Vector3, spread: number, up: number, spd: number): THREE.Vector3 {
    const r = V(rand(-1, 1), rand(-0.2, 1) * up, rand(-1, 1)).normalize().multiplyScalar(spread);
    return V().copy(dir).multiplyScalar(1 - spread).add(r).normalize().multiplyScalar(spd * rand(0.55, 1.1));
  }

  private burst(p: THREE.Vector3, dir: THREE.Vector3, n: number, spd: number, spread: number, red: boolean): void {
    for (let i = 0; i < n; i++) this.spark(p, this.aim(dir, spread, 0.5, spd), rand(0.25, 0.45), rand(0.06, 0.1), rand(0.2, 0.34), red, 0);
  }

  private spark(p: THREE.Vector3, v: THREE.Vector3, len: number, w: number, life: number, red: boolean, spin: number): void {
    this.sparks.push({ p: p.clone(), v, len, w, life, age: 0, red, spin, ax: V(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize() });
  }

  /** The heavy strike's wind-up at (x, z) facing (dx, dz), `k` of it done: both hooks crossed over his brow, red drawn into them. Every frame of it. */
  windUp(x: number, z: number, dx: number, dz: number, k: number, dt: number): void {
    const c = _a.set(x + dx * RAISE.ahead, RAISE.y + RAISE.rise * easeOut3(k), z + dz * RAISE.ahead);
    for (const side of [1, -1]) {
      // His right is (−dz, dx) facing (dx, dz): each hook leans out to a side and up.
      const d = _b.set(-dz * side, 0.9, dx * side);
      this.redHooks.put(c, d, RAISE.len, RAISE.w, 0.35 + 0.65 * k, 0.4 + 0.6 * k);
    }
    this.gathered += RAISE.rate * dt * (0.5 + k);
    while (this.gathered >= 1) {
      this.gathered -= 1;
      const q = _c.set(c.x + rand(-1, 1) * RAISE.r, c.y + rand(-0.4, 0.6), c.z + rand(-1, 1) * RAISE.r);
      const vx = (c.x - q.x) / 0.18;
      const vy = (c.y - q.y) / 0.18;
      const vz = (c.z - q.z) / 0.18;
      const L = Math.hypot(vx, vz) || 1;
      this.kit.particles.emit(q.x, q.y, q.z, { spd: L, dx: vx / L, dz: vz / L, cone: 0, vy, col: this.red.hot, col2: this.red.main, life: 0.18, size: 0.14 });
    }
  }

  /** Unit `id` is armed this frame: a steady red glow on both hooks at (x, z) facing `face`. */
  armed(id: number, x: number, z: number, face: number): void {
    let g = this.glows.get(id);
    if (!g) {
      const s: [THREE.Sprite, THREE.Sprite] = [new THREE.Sprite(this.glowMat), new THREE.Sprite(this.glowMat)];
      for (const sp of s) {
        sp.scale.setScalar(HOOK.size);
        sp.renderOrder = 9;
        this.kit.group.add(sp);
      }
      this.glows.set(id, (g = { s, seen: true }));
    }
    g.seen = true;
    const fx = Math.sin(face);
    const fz = Math.cos(face);
    g.s.forEach((sp, i) => {
      const side = i ? -1 : 1;
      // His right is (−fz, fx).
      sp.position.set(x + fx * HOOK.ahead - fz * HOOK.side * side, HOOK.y, z + fz * HOOK.ahead + fx * HOOK.side * side);
    });
  }

  /**
   * Every frame, after the draws: sparks fly, each X follows the unit it was burnt on (`posOf`: where it is drawn, or
   * nothing while it is not seen), what nobody armed this frame goes out, the quad sets are sent.
   */
  frame(dt: number, posOf?: (unit: number) => { x: number; z: number } | undefined): void {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const mk = this.marks[i]!;
      if (mk.done) {
        this.marks.splice(i, 1);
        continue;
      }
      const p = posOf?.(mk.unit);
      mk.m.visible = !posOf || !!p;
      if (p) mk.m.position.set(p.x, MARK.y, p.z);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.v.multiplyScalar(Math.exp(-SPARK.drag * dt));
      s.v.y -= SPARK.grav * dt;
      s.p.addScaledVector(s.v, dt);
      const dir = s.spin ? _a.copy(s.v).normalize().applyAxisAngle(s.ax, s.age * s.spin) : s.v;
      const flat = s.spin ? 0.35 + 0.65 * Math.abs(Math.cos(s.age * s.spin)) : 1;
      (s.red ? this.redSparks : this.silkSparks).put(s.p, dir, s.len * (1 - 0.4 * k), s.w * (1 - 0.5 * k) * flat, 1 - k * k, SPARK.heat * (1 - k));
    }
    for (const [id, g] of this.glows) {
      if (g.seen) {
        g.seen = false;
        continue;
      }
      for (const sp of g.s) sp.removeFromParent();
      this.glows.delete(id);
    }
    for (const set of [this.silkSparks, this.redSparks, this.redHooks]) set.end();
    // The next frame's wind-ups are drawn before its frame(): the lists start again here.
    for (const set of [this.silkSparks, this.redSparks, this.redHooks]) set.begin();
  }

  clear(): void {
    this.sparks.length = 0;
    this.marks.length = 0;
    for (const g of this.glows.values()) for (const sp of g.s) sp.removeFromParent();
    this.glows.clear();
    for (const set of [this.silkSparks, this.redSparks, this.redHooks]) {
      set.begin();
      set.end();
    }
  }

  /** Every part once (the warm-up's kit): both strokes, both hands, the heavy strike and its X, a wind-up, the armed glow. */
  warm(): void {
    this.strike(0, 0, 0, 1, REACH, false, 1);
    this.strike(0, 0, 0, 1, REACH, false, -1);
    this.strike(0, 0, 0, 1, REACH, true, 1);
    this.mark(-1, 0, 1.5);
    this.windUp(0, 0, 0, 1, 0.5, 0.1);
    this.armed(-1, 0, 0, 0);
    this.frame(0.016);
    for (const set of [this.silkSparks, this.redSparks, this.redHooks]) {
      set.put(_a.set(0, 1, 0), UP, 0.3, 0.1);
      set.end();
    }
  }
}
