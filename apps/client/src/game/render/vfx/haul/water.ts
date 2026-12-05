// Seawater off Rosmar, drawn as a liquid and not as smoke: drops with a dark rim and a glint that fly, stretch along
// their flight and fall, a wet splat where each lands (a big one throws two smaller back up), and wet floor that dries
// from its edges inward, breaking up into puddles. Everything is in normal blend: water on the arena's floor reads by
// being darker and glossier than it, where light (additive) would only wash the floor out and haze would read as
// smoke (docs/GAME_DESIGN.md §6, nothing glows here).
// Drops and splashes are one instanced mesh each, alive for the whole round: a frame of spray is one draw call.

import * as THREE from "three";
import { TAU, rand } from "../../gfx.ts";
import { NOISE, type Kit } from "../kit.ts";

/** Most drops in the air at once, and most splashes on the floor. */
const DROPS = 360;
const SPLASHES = 96;
/** Gravity on a drop (m/s²): a little over the real one, as the game's falls are. */
const GRAVITY = 15;
/** A splash: how long its wet spot lasts (s), how wide it spreads (times the drop's size, at its start and its end). */
const SPLASH = { life: 0.9, r0: 2.2, r1: 3.6 };
/** A drop at least this big (radius, m) throws two smaller ones back up where it lands, half its size. */
const REBOUND = 0.06;

/** The water's tones: the body of a drop, its dark rim, its glint; the wet floor and its sheen. */
const BODY = new THREE.Color("#6fbdd3");
const RIM = new THREE.Color("#1f4f60");
const GLINT = new THREE.Color("#ffffff");
const WET = new THREE.Color("#33261b");
const SHEEN = new THREE.Color("#f2f8f6");

// ---------- drops ----------

const DROP_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec3 aVel;
attribute float aSize;
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 c = modelViewMatrix * vec4(aPos, 1.0);
  // Stretched along its flight as the screen sees it: a falling drop is a streak, a slow one is round.
  vec2 v = (modelViewMatrix * vec4(aVel, 0.0)).xy;
  float sp = length(v);
  vec2 d = sp > 1e-4 ? v / sp : vec2(0.0, 1.0);
  // (n, d) turns the quad without mirroring it, so its front stays to the camera.
  vec2 n = vec2(d.y, -d.x);
  float stretch = 1.0 + min(sp * 0.12, 2.0);
  c.xy += (n * position.x + d * position.y * stretch) * aSize * 2.0;
  gl_Position = projectionMatrix * c;
}`;

const DROP_FRAG = /* glsl */ `
uniform vec3 uBody, uRim, uGlint;
varying vec2 vUv;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec3 c = mix(uBody, uRim, smoothstep(0.45, 0.95, r));
  // A glint up and to the left, where the arena's light comes from.
  c = mix(c, uGlint, smoothstep(0.32, 0.12, length(vUv - vec2(-0.3, 0.32))));
  gl_FragColor = vec4(c, 0.95 * smoothstep(1.0, 0.85, r));
  #include <colorspace_fragment>
}`;

// ---------- splashes ----------

const SPLASH_VERT = /* glsl */ `
attribute float aAge;
varying vec2 vUv; varying float vAge; varying float vSeed;
void main() {
  vUv = uv * 2.0 - 1.0;
  vAge = aAge;
  vSeed = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const SPLASH_FRAG = /* glsl */ `
uniform vec3 uSheen, uWet;
varying vec2 vUv; varying float vAge; varying float vSeed;
${NOISE}
void main() {
  // A dark wet spot where the drop hit, lobed as a splat is, its edge catching the light while it is fresh; it
  // soaks in and is gone.
  float a0 = atan(vUv.y, vUv.x);
  float e = 0.62 + 0.3 * (noise(vec3(cos(a0) * 1.6, sin(a0) * 1.6, vSeed)) - 0.5) * 2.0;
  float r = length(vUv) / e;
  float spot = smoothstep(1.0, 0.86, r);
  if (spot < 0.01) discard;
  float rim = smoothstep(0.62, 0.86, r) * (1.0 - vAge) * (1.0 - vAge);
  vec3 c = mix(uWet, uSheen, rim * 0.8);
  gl_FragColor = vec4(c, spot * mix(0.42, 0.5, rim) * (1.0 - vAge * vAge));
  #include <colorspace_fragment>
}`;

interface Drop {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  s: number;
}

interface Splash {
  x: number;
  z: number;
  r: number;
  t: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Drops of water in flight and their splashes: emit, then step once a frame. */
export class Spray {
  private readonly drops: Drop[] = [];
  private readonly splashes: Splash[] = [];
  /** Drops thrown back up by a landing this frame: flying from the next. */
  private readonly rebound: Drop[] = [];
  private readonly dropMesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly splashMesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aVel: THREE.InstancedBufferAttribute;
  private readonly aSize: THREE.InstancedBufferAttribute;
  private readonly aAge: THREE.InstancedBufferAttribute;

  constructor(kit: Kit) {
    const dg = new THREE.PlaneGeometry(1, 1);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 3), 3);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 3), 3);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(DROPS), 1);
    for (const a of [this.aPos, this.aVel, this.aSize]) a.setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute("aPos", this.aPos);
    dg.setAttribute("aVel", this.aVel);
    dg.setAttribute("aSize", this.aSize);
    const dm = new THREE.ShaderMaterial({
      vertexShader: DROP_VERT,
      fragmentShader: DROP_FRAG,
      uniforms: { uBody: { value: BODY }, uRim: { value: RIM }, uGlint: { value: GLINT } },
      transparent: true,
      depthWrite: false,
    });
    this.dropMesh = new THREE.InstancedMesh(dg, dm, DROPS);
    this.dropMesh.count = 0;
    this.dropMesh.frustumCulled = false;
    this.dropMesh.renderOrder = 9;

    const sg = new THREE.PlaneGeometry(2, 2);
    this.aAge = new THREE.InstancedBufferAttribute(new Float32Array(SPLASHES), 1);
    this.aAge.setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute("aAge", this.aAge);
    const sm = new THREE.ShaderMaterial({
      vertexShader: SPLASH_VERT,
      fragmentShader: SPLASH_FRAG,
      uniforms: { uSheen: { value: SHEEN }, uWet: { value: WET } },
      transparent: true,
      depthWrite: false,
    });
    this.splashMesh = new THREE.InstancedMesh(sg, sm, SPLASHES);
    this.splashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.splashMesh.count = 0;
    this.splashMesh.frustumCulled = false;
    this.splashMesh.renderOrder = 2;
    kit.group.add(this.dropMesh, this.splashMesh);
  }

  /** A drop of size `s` (m, its radius) at (x, y, z) flying at (vx, vy, vz). The oldest goes when there are too many. */
  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number): void {
    if (this.drops.length >= DROPS) this.drops.shift();
    this.drops.push({ x, y, z, vx, vy, vz, s });
  }

  /** A splash on the floor at (x, z) of a drop of size `r` (its radius, m). */
  splash(x: number, z: number, r: number): void {
    if (this.splashes.length >= SPLASHES) this.splashes.shift();
    this.splashes.push({ x, z, r, t: 0 });
  }

  /** Drops thrown out of a ring of radius `r` round (x, z), between heights y0 and y1: speed out and up in m/s. */
  burst(x: number, z: number, r: number, y0: number, y1: number, n: number, out: [number, number], up: [number, number], size: [number, number]): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.3, 0.3);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const sp = rand(out[0], out[1]);
      this.drop(x + c * r, rand(y0, y1), z + s * r, c * sp, rand(up[0], up[1]), s * sp, rand(size[0], size[1]));
    }
  }

  step(dt: number): void {
    let n = 0;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i]!;
      d.vy -= GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y <= 0.02) {
        // Landed: a wet spot, the bigger the drop the wider, and a big drop breaks into two that bounce up.
        this.splash(d.x, d.z, d.s);
        if (d.s >= REBOUND) {
          for (let j = 0; j < 2; j++) {
            const a = rand(0, TAU);
            const sp = rand(0.6, 1.4);
            this.rebound.push({ x: d.x, y: 0.03, z: d.z, vx: d.vx * 0.25 + Math.cos(a) * sp, vy: rand(0.9, 1.7), vz: d.vz * 0.25 + Math.sin(a) * sp, s: d.s * 0.5 });
          }
        }
        continue;
      }
      this.drops[n++] = d;
      this.aPos.setXYZ(n - 1, d.x, d.y, d.z);
      this.aVel.setXYZ(n - 1, d.vx, d.vy, d.vz);
      this.aSize.setX(n - 1, d.s);
    }
    this.drops.length = n;
    for (const r of this.rebound) this.drop(r.x, r.y, r.z, r.vx, r.vy, r.vz, r.s);
    this.rebound.length = 0;
    this.dropMesh.count = n;
    if (n) {
      this.aPos.needsUpdate = this.aVel.needsUpdate = this.aSize.needsUpdate = true;
      for (const a of [this.aPos, this.aVel]) a.addUpdateRange(0, n * 3);
      this.aSize.addUpdateRange(0, n);
    }

    let m = 0;
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i]!;
      s.t += dt;
      const k = s.t / SPLASH.life;
      if (k >= 1) continue;
      this.splashes[m++] = s;
      const r = s.r * (SPLASH.r0 + (SPLASH.r1 - SPLASH.r0) * (1 - (1 - k) ** 3));
      _m.compose(_p.set(s.x, 0.035, s.z), _q, _s.set(r, r, r));
      this.splashMesh.setMatrixAt(m - 1, _m);
      this.aAge.setX(m - 1, k);
    }
    this.splashes.length = m;
    this.splashMesh.count = m;
    if (m) {
      this.splashMesh.instanceMatrix.needsUpdate = true;
      this.aAge.needsUpdate = true;
    }
  }

  clear(): void {
    this.drops.length = this.splashes.length = 0;
    this.dropMesh.count = this.splashMesh.count = 0;
  }
}

// ---------- wet floor ----------

/**
 * Wet floor: a darker patch with a crisp, lobed outline (a liquid's, not a haze's), darkest just inside it, with soft
 * pale gloss in the middle, drying from its outline inward (uDry, 0 to 1) until it breaks into puddles and is gone.
 * In the mesh's own space: a strip along +z with round ends (uShape 0; uK the share revealed, uL its length, uHalf its
 * half width, metres) or a disc (uShape 1; uHalf its radius).
 */
const WET_FRAG = /* glsl */ `
uniform float uShape, uL, uHalf, uK, uA, uDry, uSeed;
uniform vec3 uWet, uSheen;
varying vec3 vL;
${NOISE}
void main() {
  // Metres on the floor, and the distance to the patch's outline as a share of its half width (1 at the outline).
  vec2 m;
  float dist;
  if (uShape < 0.5) {
    // A strip along +z with round ends: its head where the belly is now, its tail where he flopped down.
    m = vec2(vL.x * uHalf, vL.z * uL);
    float z0 = uHalf, z1 = max(z0, uK * uL - uHalf);
    dist = length(vec2(m.x, m.y - clamp(m.y, z0, z1))) / uHalf;
  } else {
    m = vL.xz * uHalf;
    dist = length(vL.xz);
  }
  // Past the widest a lobe can reach: out before any noise (most of a strip not yet revealed).
  if (dist > 1.3) discard;
  // Lobes along the outline, as spilt water spreads: slow noise over the floor, not wisps.
  float wob = noise(vec3(m * 1.1, uSeed)) - 0.5 + 0.45 * (noise(vec3(m * 2.6, uSeed + 5.0)) - 0.5);
  // Drying: the outline creeps in, faster where the ground drinks faster, until only puddles are left.
  float patchy = noise(vec3(m * 1.4, uSeed + 7.0));
  float e = (0.9 + wob * 0.45) * (1.0 - uDry * (0.5 + 0.7 * patchy));
  float fw = fwidth(dist);
  float body = 1.0 - smoothstep(e - fw, e + fw, dist);
  if (body < 0.01) discard;
  // Darker just inside the outline (where water stands thickest), and soft pale gloss in the middle.
  float tide = smoothstep(e - 0.22, e - 0.03, dist);
  float gloss = smoothstep(0.6, 0.78, noise(vec3(m.x * 1.4, m.y * 0.45, uSeed + 3.0))) * (1.0 - smoothstep(e - 0.4, e - 0.15, dist)) * (1.0 - uDry);
  vec3 c = mix(uWet, uSheen, gloss * 0.75);
  float a = mix(0.3 + 0.16 * tide, 0.3, gloss);
  gl_FragColor = vec4(c, body * uA * a);
  #include <colorspace_fragment>
}`;

const WET_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** A flat square on the floor, −1 to 1, and a strip along +z from 0 to 1, −1 to 1 across. Shared, never disposed. */
const SQUARE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const STRIP = new THREE.PlaneGeometry(2, 1, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);

export type WetMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

function wetMat(shape: 0 | 1, len: number, half: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: WET_VERT,
    fragmentShader: WET_FRAG,
    uniforms: {
      uShape: { value: shape },
      uL: { value: len },
      uHalf: { value: half },
      uK: { value: 1 },
      uA: { value: 1 },
      uDry: { value: 0 },
      uSeed: { value: rand(0, 40) },
      uWet: { value: WET },
      uSheen: { value: SHEEN },
    },
    transparent: true,
    depthWrite: false,
  });
}

/** A wet streak along +z, `len` m long and `half` m half wide: set uK (the share revealed), uA and uDry. */
export function wetStreak(len: number, half: number): WetMesh {
  const m = new THREE.Mesh(STRIP, wetMat(0, len, half));
  m.scale.set(half, 1, len);
  m.renderOrder = 1;
  m.position.y = 0.03;
  return m;
}

/** A round wet patch of radius `r` at (x, z) that holds `hold` of `dur` seconds, then dries away. */
export function wetPatch(kit: Kit, x: number, z: number, r: number, dur: number, hold = 0.3): void {
  const mat = wetMat(1, r, r);
  const m = new THREE.Mesh(SQUARE, mat);
  m.position.set(x, 0.028, z);
  m.rotation.y = rand(0, TAU);
  m.scale.setScalar(r);
  m.renderOrder = 1;
  kit.fade(m, [mat], dur, (k) => {
    const d = Math.max(0, (k - hold) / (1 - hold));
    mat.uniforms.uDry!.value = d;
    mat.uniforms.uA!.value = 1 - d ** 3;
  });
}
