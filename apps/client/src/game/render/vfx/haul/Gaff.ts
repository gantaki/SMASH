// Gaff (code `haul_gaff`): a thrust of his gaff. Every thrust is a straight smear in the air along the blow, from near
// his hand to the end of its reach: a soft pale streak, fuller toward its end, fading out at both ends and at its sides
// (no edge, no outline, half transparent at most), shooting out and gone from the root forward. No cone on the floor.
// Where a thrust lands: a small pale ice blink where the point met the body and a fan of short streaks off it, back
// toward him and out to the sides (the smear, small); no water and no white, which are the hook's.
// The 4th in a row, the hook, is heavier: the smear is wider, a jet of seawater bursts off the point with its drops, the
// hit is bright (a white flash and a pale ice one) and sheds water off the body, some whipped back toward him as if
// along a line; the body is dragged to him over a wet streak that dries away in puddles. Normal blend but for the
// flashes (docs/VFX_GUIDE.md §0).

import * as THREE from "three";
import { rand } from "../../gfx.ts";
import { NOISE, tex, type Kit } from "../kit.ts";
import { flareAt } from "../light.ts";
import { CHAIN_VERT } from "./HarpoonChain.ts";
import { dryAway, shed, smooth01, wetStreak, type Spray, type WetMesh } from "./water.ts";

/** The smear's height, where it starts ahead of him (m), its length (m: his reach of 4 less the root and a little). */
const SMEAR = { y: 1.15, root: 0.8, len: 3, dur: 0.18, width: 0.32, hookDur: 0.22, hookWidth: 0.4 };
/** The hook's jet: from how far ahead of him (m, the gaff's point less a little), how long, for how long, how wide. */
const JET = { from: 1.25, len: 3, dur: 0.24, width: 0.34 };
/** A plain hit: the blink (size, s, colour), the streaks (degrees off the way back to him, length m, width m, s). */
const IMPACT = { flare: 1.5, flareDur: 0.16, color: 0xcfe3ee, streaks: [-66, -34, 30, 62], len: 0.9, width: 0.16, gain: 1.4, dur: 0.16, surface: 0.42, y: 1.15 };
/** Its pale core and its softer middle. */
const CORE = new THREE.Color("#f7fbfd");
const MID = new THREE.Color("#c4dce8");
const ICE = new THREE.Color("#8fb3c9");
/** The seawater of a jet: its body, dark rim and glint (water.ts's tones). */
const BODY = new THREE.Color("#86d0e4");
const RIM = new THREE.Color("#1f4f60");
const GLINT = new THREE.Color("#ffffff");
/** The drag's wet streak: how long it may grow (m), half wide (m), how long it takes to dry (s) and holds first. */
const STREAK = { len: 2.2, half: 0.42, dry: 2.4, hold: 0.15 };
/** Drops a second thrown off each side of a body dragged. */
const DRAG_SPRAY = 30;
/** How long after the hook's hit its pull may still begin (s): the body is moved from the next tick. */
const PULL_WAIT = 0.15;

/** A smear: a camera-facing strip whose alpha is a soft gaussian across it, fading in from the root and out at the head. */
const SMEAR_FRAG = /* glsl */ `
uniform vec3 uCore, uMid; uniform float uA, uSeed, uGain;
varying vec2 vUv;
${NOISE}
void main() {
  float v = vUv.y;
  float x = abs(vUv.x - 0.5) * 2.0;
  float w = mix(0.3, 1.0, smoothstep(0.0, 0.75, v)) * (1.0 - 0.7 * smoothstep(0.8, 1.0, v));
  float e = x / max(w, 0.05);
  float lines = 0.8 + 0.3 * noise(vec3(x * 7.0, v * 1.2, uSeed));
  vec3 c = mix(uMid, uCore, exp(-e * e * 9.0));
  float a = exp(-e * e * 3.2) * smoothstep(0.0, 0.55, v) * smoothstep(1.0, 0.82, v) * lines * uA * 0.72 * uGain;
  if (a < 0.006) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

/** A jet of water: thick at its root, breaking up toward its head; a drop's body, rim and glint. */
const JET_FRAG = /* glsl */ `
uniform vec3 uBody, uRim, uGlint; uniform float uLen, uA, uSeed, uDist;
varying vec2 vUv;
${NOISE}
void main() {
  float v = vUv.y;
  float x = (vUv.x - 0.5) * 2.0;
  float w = mix(1.0, 0.5, v);
  float n = noise(vec3((v * uLen + uDist) * 3.0, x * 1.5, uSeed));
  float edge = abs(x) / w + (n - 0.5) * 0.45;
  if (edge > 1.0) discard;
  float brk = smoothstep(0.5, 1.0, v + (noise(vec3((v * uLen + uDist) * 4.5, uSeed, 1.0)) - 0.5) * 0.7);
  vec3 c = mix(uBody, uRim, smoothstep(0.4, 0.95, edge));
  c = mix(c, uGlint, smoothstep(0.22, 0.04, abs(x + 0.3)) * 0.75);
  float a = 0.94 * smoothstep(1.0, 0.82, edge) * (1.0 - brk) * uA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

/** A strip of 12 rows along its length (the shaders lay it out). Shared, never disposed. */
const STRIP = new THREE.PlaneGeometry(1, 1, 1, 12);

const easeOut3 = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;

function stripMat(frag: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: CHAIN_VERT,
    fragmentShader: frag,
    uniforms: { uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, 1) }, uLen: { value: 0.01 }, uW: { value: 0.3 }, uA: { value: 1 }, uSeed: { value: rand(0, 40) }, ...uniforms },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

interface Drag {
  /** Who drags it, and since when it waits for its pull (s). */
  by: number;
  wait: number;
  track: WetMesh | null;
  x0: number;
  z0: number;
}

export class Gaff {
  /** Bodies hooked, by unit id: waiting for their pull, then dragged over their streak. */
  private readonly drags = new Map<number, Drag>();

  constructor(
    private readonly kit: Kit,
    private readonly spray: Spray,
  ) {}

  /** A thrust from (x, z) along (dx, dz) (unit); `hook`: the 4th in a row. */
  thrust(x: number, z: number, dx: number, dz: number, hook: boolean): void {
    const root = new THREE.Vector3(x + dx * SMEAR.root, SMEAR.y, z + dz * SMEAR.root);
    const dir = new THREE.Vector3(dx, 0, dz);
    this.smear(root, dir, SMEAR.len, hook ? SMEAR.hookDur : SMEAR.dur, hook ? SMEAR.hookWidth : SMEAR.width);
    if (!hook) return;
    const tip = new THREE.Vector3(x + dx * JET.from, SMEAR.y, z + dz * JET.from);
    this.jet(tip, dir);
    // The jet's drops: thrown on along the blow, a little spread, falling short of its reach and beyond it.
    for (let i = 0; i < 46; i++) {
      const a = rand(-0.12, 0.12);
      const ux = dx * Math.cos(a) - dz * Math.sin(a);
      const uz = dx * Math.sin(a) + dz * Math.cos(a);
      const along = rand(0.55, 1.75);
      const sp = rand(6, 9.4);
      this.spray.drop(x + dx * (JET.from + along), SMEAR.y + rand(-0.05, 0.05) - along * 0.05, z + dz * (JET.from + along), ux * sp, rand(-1.6, 0.4), uz * sp, rand(0.035, 0.08));
    }
  }

  /** A plain thrust landed on a body at (x, z), struck from (sx, sz): a small blink and a fan of streaks off it. */
  strike(x: number, z: number, sx: number, sz: number): void {
    const d = Math.hypot(x - sx, z - sz) || 1;
    const fx = (x - sx) / d;
    const fz = (z - sz) / d;
    const p = new THREE.Vector3(x - fx * IMPACT.surface, IMPACT.y, z - fz * IMPACT.surface);
    flareAt(this.kit, tex().glow, p.x, p.y, p.z, IMPACT.flare, IMPACT.flareDur, IMPACT.color);
    for (const deg of IMPACT.streaks) {
      const a = ((deg + rand(-8, 8)) * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const dir = new THREE.Vector3(-(fx * c - fz * s), rand(-0.25, 0.35), -(fx * s + fz * c)).normalize();
      this.smear(p.clone().addScaledVector(dir, 0.12), dir, IMPACT.len * rand(0.8, 1.1), IMPACT.dur, IMPACT.width, IMPACT.gain);
    }
  }

  /** The hook's hit on a body at (x, z), struck from (sx, sz): bright, and wet; then it is dragged (`frame`). */
  hit(target: number, by: number, x: number, z: number, sx: number, sz: number): void {
    const { kit, spray } = this;
    const d = Math.hypot(x - sx, z - sz) || 1;
    const dx = (x - sx) / d;
    const dz = (z - sz) / d;
    const glow = tex().glow;
    flareAt(kit, glow, x - dx * 0.35, 1.1, z - dz * 0.35, 2.2, 0.22, 0xffffff);
    flareAt(kit, glow, x - dx * 0.35, 1.1, z - dz * 0.35, 1.3, 0.32, ICE);
    shed(spray, x, 1.05, z, 18, 0.35, [0.6, 1.6], [0.6, 2.4], [0.04, 0.075], dx * 0.6, 0, dz * 0.6);
    // Whipped back toward him, as if along the line.
    for (let i = 0; i < 16; i++) {
      const s = rand(-1, 1);
      spray.drop(x - dz * s * 0.3, 1.05 + rand(0, 0.3), z + dx * s * 0.3, -dx * rand(2.5, 4.5) - dz * s * 0.8, rand(2.2, 3.6), -dz * rand(2.5, 4.5) + dx * s * 0.8, rand(0.04, 0.07));
    }
    const old = this.drags.get(target);
    if (old?.track) dryAway(kit, old.track, STREAK.dry, STREAK.hold);
    this.drags.set(target, { by, wait: 0, track: null, x0: x, z0: z });
  }

  /**
   * Every frame: each hooked body's drag. `at(id)` says where a unit is drawn and whether it is still pulled by its
   * hooker (null: gone or hidden).
   */
  frame(at: (id: number, by: number) => { x: number; z: number; pulled: boolean } | null, dt: number): void {
    for (const [id, g] of this.drags) {
      const p = at(id, g.by);
      if (!p || (!p.pulled && (g.track || (g.wait += dt) > PULL_WAIT))) {
        if (g.track) dryAway(this.kit, g.track, STREAK.dry, STREAK.hold);
        this.drags.delete(id);
        continue;
      }
      if (!p.pulled) continue;
      const bx = p.x - g.x0;
      const bz = p.z - g.z0;
      const run = Math.hypot(bx, bz);
      if (!g.track && run > 0.05) {
        // From where it was struck, toward him: the streak is laid back along its drag.
        const track = wetStreak(STREAK.len, STREAK.half);
        track.position.set(g.x0, 0.03, g.z0);
        track.rotation.y = Math.atan2(bx, bz);
        track.material.uniforms.uA!.value = 0.85;
        this.kit.group.add(track);
        g.track = track;
      }
      if (g.track) g.track.material.uniforms.uK!.value = Math.min(1, run / STREAK.len + 0.2);
      if (dt <= 0 || run < 1e-3) continue;
      const fx = bx / run;
      const fz = bz / run;
      for (const s of [-1, 1]) {
        const sx = -fz * s;
        const sz = fx * s;
        for (let n = Math.floor(DRAG_SPRAY * dt + Math.random()); n-- > 0; ) {
          this.spray.drop(p.x + sx * 0.4 + fx * 0.3, 0.2, p.z + sz * 0.4 + fz * 0.3, sx * rand(1.4, 2.6) + fx * rand(0, 1), rand(1.2, 2.4), sz * rand(1.4, 2.6) + fz * rand(0, 1), rand(0.04, 0.07));
        }
      }
    }
  }

  private smear(root: THREE.Vector3, dir: THREE.Vector3, len: number, dur: number, width: number, gain = 1): void {
    const mat = stripMat(SMEAR_FRAG, { uCore: { value: CORE }, uMid: { value: MID }, uGain: { value: gain } });
    mat.uniforms.uW!.value = width;
    mat.uniforms.uDir!.value = dir;
    const m = new THREE.Mesh(STRIP, mat);
    m.frustumCulled = false;
    m.renderOrder = 8;
    const u = mat.uniforms;
    this.kit.fade(m, [mat], dur, (k) => {
      const head = len * easeOut3(k / 0.3);
      const tail = len * 0.92 * smooth01((k - 0.25) / 0.75);
      (u.uHead!.value as THREE.Vector3).copy(root).addScaledVector(dir, head);
      u.uLen!.value = Math.max(0.01, head - tail);
      u.uA!.value = 1 - smooth01((k - 0.55) / 0.45);
    });
  }

  private jet(root: THREE.Vector3, dir: THREE.Vector3): void {
    const mat = stripMat(JET_FRAG, { uDist: { value: 0 }, uBody: { value: BODY }, uRim: { value: RIM }, uGlint: { value: GLINT } });
    mat.uniforms.uW!.value = JET.width;
    mat.uniforms.uDir!.value = dir;
    const m = new THREE.Mesh(STRIP, mat);
    m.frustumCulled = false;
    m.renderOrder = 8;
    const u = mat.uniforms;
    this.kit.fade(m, [mat], JET.dur, (k) => {
      const head = JET.len * easeOut(k * 1.6);
      const tail = JET.len * 0.8 * smooth01((k - 0.35) / 0.65);
      (u.uHead!.value as THREE.Vector3).copy(root).addScaledVector(dir, head);
      u.uLen!.value = Math.max(0.01, head - tail);
      u.uDist!.value = tail;
      u.uA!.value = 1 - smooth01((k - 0.6) / 0.4);
    });
  }

  clear(): void {
    for (const g of this.drags.values()) {
      if (!g.track) continue;
      g.track.removeFromParent();
      g.track.material.dispose();
    }
    this.drags.clear();
  }

  /** Every material once (vfx/warm.ts): a hook and its drag. */
  warm(): void {
    this.thrust(0, 0, 0, 1, true);
    this.strike(0, 3, 0, 0);
    this.hit(-1, -2, 0, 3, 0, 0);
    this.frame(() => ({ x: 0, z: 2, pulled: true }), 0.016);
    this.frame(() => null, 0.016);
  }
}
