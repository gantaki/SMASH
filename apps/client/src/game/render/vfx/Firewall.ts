// Pyra's Firewall: the ground splits along the line into a white-hot fissure with glowing side cracks, and low flames
// burn over it. On every burn tick a surge of flame runs along the wall, turning back each time, so the rhythm of the
// damage can be seen. It opens from the middle out, as its telegraph filled; at the end the flames sink, and the fissure
// cools from white through orange to dark red and closes over its char.
// Drawn as light (GAME_DESIGN §6): soft gradients, additive, no ink and no hard colour bands. The flames are a volume
// ray-marched in the shader, so they read whichever way the wall is turned to the camera.

import * as THREE from "three";
import { rand, type RGB } from "../gfx.ts";
import { HOT, NOISE, color, type Kit } from "./kit.ts";

/** The flames over the fissure: height (m, before the noise), how far they reach out from the line (× half width), brightness. */
const FLAME = { height: 0.95, width: 0.9, gain: 1.4 };
/** A surge on each burn tick: how much higher it throws the flames (m), and the share of the tick it takes to cross. */
const SURGE = { height: 1.25, cross: 0.9 };
/** Seconds: opening from the middle out, the flames sinking at the end, the fissure cooling, the char fading. */
const OPEN_TIME = 0.24;
const SINK_TIME = 0.45;
const COOL_TIME = 1.1;
const CHAR_TIME = 1.6;
/** The flame yellow between white-hot and the champion's orange. */
const YELLOW = "#ffc23a";
/** The plane the fissure and its char are drawn on reaches this far past the wall's ends and sides (m). */
const GROUND_MARGIN = { along: 0.7, across: 1.2 };
/** Ray-march steps through the flames. */
const STEPS = 26;

const VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * The flame field in the wall's own metres (x along it, z across, y up): positive inside a flame, higher toward its
 * hot heart. Noise stretched upward and rising makes tongues, torn apart more the higher they go.
 */
const FLAMES_FRAG = /* glsl */ `
uniform float uTime, uHL, uHW, uHeight, uOpen, uLife, uSurgePos, uSurgeAmp, uSeed, uGain;
uniform vec3 uCam, uMin, uMax, uCore, uYel, uMid, uEdge;
varying vec3 vL;
${NOISE}
float field(vec3 p) {
  float s = p.x;
  float open = smoothstep(uOpen + 0.2, uOpen - 0.9, abs(s));
  float ends = 1.0 - smoothstep(uHL - 0.9, uHL + 0.1, abs(s));
  float prof = 0.5 + 0.75 * noise(vec3(s * 1.1 + uSeed, uTime * 1.3, uSeed));
  float ds = s - uSurgePos;
  float h = (uHeight * prof + uSurgeAmp * exp(-ds * ds / 0.45)) * ends * open * uLife;
  if (h < 0.03) return -1.0;
  float y = p.y / h;
  float w = abs(p.z) / (uHW * (1.15 - 0.75 * clamp(y, 0.0, 1.0)));
  float n = fbm(vec3(s * 2.6 + uSeed, p.y * 1.15 - uTime * 3.6, p.z * 2.0 + uTime * 0.6));
  return (1.0 - y) + (n - 0.5) * (0.8 + 1.3 * clamp(y, 0.0, 1.2)) - w * w * 0.85 - 0.08;
}
vec2 box(vec3 ro, vec3 rd) {
  vec3 a = (uMin - ro) / rd, b = (uMax - ro) / rd;
  vec3 lo = min(a, b), hi = max(a, b);
  return vec2(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
}
void main() {
  vec3 ro = uCam, rd = normalize(vL - uCam);
  vec2 t = box(ro, rd);
  float t0 = max(t.x, 0.0), t1 = t.y;
  if (t1 <= t0) discard;
  const int N = ${STEPS};
  float dt = (t1 - t0) / float(N);
  float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < N; i++) {
    float v = field(ro + rd * (t0 + (float(i) + j) * dt));
    if (v > 0.0) {
      vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
      c = mix(c, uYel, smoothstep(0.5, 0.85, v));
      c = mix(c, uCore, smoothstep(1.0, 1.35, v));
      acc += c * smoothstep(0.0, 0.3, v) * dt;
    }
  }
  gl_FragColor = vec4(acc * uGain, 1.0);
  #include <colorspace_fragment>
}`;

/** The fissure (additive): a wavering white-hot line, side cracks, a glow around it; it narrows and cools with uCool. */
const FISSURE_FRAG = /* glsl */ `
uniform float uTime, uHL, uHW, uOpen, uCool, uSeed;
uniform vec3 uCore, uYel, uMid, uEdge;
varying vec3 vL;
${NOISE}
void main() {
  float s = vL.x, z = vL.z;
  float m = smoothstep(uOpen + 0.2, uOpen - 0.6, abs(s)) * (1.0 - smoothstep(uHL - 0.4, uHL + 0.35, abs(s)));
  float wig = (noise(vec3(s * 1.2, uSeed, 0.0)) - 0.5) * 0.32 + (noise(vec3(s * 4.5, uSeed + 3.0, 0.0)) - 0.5) * 0.12;
  float d = abs(z - wig);
  float wid = (0.06 + 0.08 * noise(vec3(s * 2.5, uSeed + 7.0, 0.0))) * (1.0 - 0.6 * uCool) * m;
  float cr = fbm(vec3(s * 2.0, z * 2.4, uSeed + 11.0));
  float crack = (1.0 - smoothstep(0.0, 0.03, abs(cr - 0.5))) * (1.0 - smoothstep(uHW * 0.5, uHW * 1.5, abs(z))) * m * (1.0 - uCool);
  float core = 1.0 - smoothstep(wid * 0.45, wid, d);
  float halo = exp(-d * d / (0.04 + wid * wid * 8.0)) * m * (1.0 - 0.8 * uCool);
  float pulse = 0.85 + 0.15 * sin(uTime * 9.0 + s * 2.0);
  float heat = max(core * (1.0 - 0.75 * uCool), crack * 0.55) * pulse;
  vec3 c = mix(uEdge, uMid, smoothstep(0.1, 0.4, heat));
  c = mix(c, uYel, smoothstep(0.4, 0.7, heat));
  c = mix(c, uCore, smoothstep(0.7, 0.95, heat));
  gl_FragColor = vec4(c * smoothstep(0.02, 0.12, heat) * 1.25 + (uMid * 0.35 + uEdge * 0.25) * halo, 1.0);
  #include <colorspace_fragment>
}`;

/** The char under it (normal blending): a dark, ragged band that holds while it burns and fades after. */
const CHAR_FRAG = /* glsl */ `
uniform float uHL, uHW, uOpen, uAlpha, uSeed;
varying vec3 vL;
${NOISE}
void main() {
  float s = vL.x, z = vL.z;
  float m = smoothstep(uOpen + 0.2, uOpen - 0.6, abs(s)) * (1.0 - smoothstep(uHL - 0.4, uHL + 0.35, abs(s)));
  float n = fbm(vec3(s * 1.4, z * 3.0, uSeed + 5.0));
  float a = smoothstep(1.0, 0.55, abs(z) / (uHW * 1.9) + (n - 0.5) * 0.7) * m * uAlpha;
  gl_FragColor = vec4(0.07, 0.035, 0.02, a * 0.62);
  #include <colorspace_fragment>
}`;

/** What the renderer needs of a burning firewall (the sim's Firewall). */
export interface FirewallLike {
  id: number;
  x: number;
  z: number;
  ux: number;
  uz: number;
  halfLength: number;
  halfWidth: number;
  time: number;
  duration: number;
  tickInterval: number;
}

interface Wall {
  group: THREE.Group;
  flames: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  fissure: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  char: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** Local clock (seconds since it went up): advanced every frame, pulled back to the sim's when it drifts. */
  t: number;
  x: number;
  z: number;
  ux: number;
  uz: number;
  halfLength: number;
  col: [RGB, RGB];
}

const flat = (w: number, d: number) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);

export class Firewall {
  private readonly walls = new Map<number, Wall>();
  private readonly ringGeo = new THREE.RingGeometry(0.75, 1, 40);

  constructor(private readonly kit: Kit) {}

  /** Draws firewall `w`, burning. Fx calls it every frame while the sim has it. */
  burn(w: FirewallLike, dt: number, col: [RGB, RGB]): void {
    let v = this.walls.get(w.id);
    if (!v) this.walls.set(w.id, (v = this.make(w, col)));
    const live = w.duration - w.time;
    v.t += dt;
    if (Math.abs(v.t - live) > 0.1) v.t = live;
    const t = v.t;
    const left = w.duration - t;
    const open = -1 + (w.halfLength + 2.2) * Math.min(1, t / OPEN_TIME);
    // It pops a little higher as it opens, then settles; it sinks over its last moments.
    const pop = t < 0.45 ? 1 + 0.25 * Math.sin((t / 0.45) * Math.PI) : 1;
    const sink = Math.max(0, Math.min(1, left / SINK_TIME));
    const time = this.kit.time;
    const fu = v.flames.material.uniforms;
    fu.uTime!.value = time;
    fu.uOpen!.value = open;
    fu.uLife!.value = pop * sink;
    // A surge on each burn tick, running from one end to the other and back the next time.
    const n = Math.floor(t / w.tickInterval);
    const f = (t - n * w.tickInterval) / w.tickInterval;
    const dir = n % 2 ? -1 : 1;
    const surge = dir * (-w.halfLength - 0.6 + (2 * w.halfLength + 1.2) * Math.min(1, f / SURGE.cross));
    fu.uSurgePos!.value = surge;
    fu.uSurgeAmp!.value = SURGE.height * Math.sin(Math.PI * Math.min(1, f / SURGE.cross)) * sink;
    const gu = v.fissure.material.uniforms;
    gu.uTime!.value = time;
    gu.uOpen!.value = open;
    const cu = v.char.material.uniforms;
    cu.uOpen!.value = open;
    cu.uAlpha!.value = Math.min(1, t / 0.3);

    const p = this.kit.particles;
    if (dt > 0) {
      const at = (s: number): [number, number] => [w.x + w.ux * s, w.z + w.uz * s];
      // Sparks thrown up at the head of the surge and along the opening.
      if (Math.abs(surge) < w.halfLength) {
        const [x, z] = at(surge);
        p.emit(x, 0.4, z, { n: 2, spd: 1.2, vy: 4.5, col: [1, 0.92, 0.7], col2: col[1], life: 0.45, size: 0.4, drag: 1 });
      }
      if (t < OPEN_TIME + 0.06) {
        for (const side of [-1, 1]) {
          const [x, z] = at(side * Math.min(w.halfLength, Math.max(0, open - 0.5)));
          p.emit(x, 0.3, z, { n: 3, spd: 3, up: 1, vy: 3, col: [1, 0.95, 0.75], col2: col[0], life: 0.5, size: 0.45, drag: 1.5, jit: 0.4 });
        }
      }
      // Embers drifting up off the flames.
      const k = Math.floor(dt * 9 * w.halfLength * sink + Math.random());
      for (let i = 0; i < k; i++) {
        const [x, z] = at(rand(-1, 1) * w.halfLength);
        p.emit(x, rand(0.4, 1.2), z, { spd: 0.5, vy: rand(2.5, 4.5), col: [1, 0.85, 0.5], col2: col[1], life: 0.8, size: 0.22, jit: 0.5, drag: 0.5 });
      }
    }
    this.kit.glow(w.x, 1.4, w.z, 0xff8a3a, 40 * pop * sink * (0.85 + 0.15 * Math.sin(time * 23) * Math.sin(time * 7.3)));
  }

  private make(w: FirewallLike, col: [RGB, RGB]): Wall {
    const seed = rand(0, 50);
    const top = 1.7 * (FLAME.height * 1.25 + SURGE.height);
    const half = 1.65 * w.halfWidth * FLAME.width;
    const min = new THREE.Vector3(-w.halfLength - 0.2, 0, -half);
    const max = new THREE.Vector3(w.halfLength + 0.2, top, half);
    const palette = { uCore: { value: HOT.clone() }, uYel: { value: new THREE.Color(YELLOW) }, uMid: { value: color(col[0]) }, uEdge: { value: color(col[1]) } };
    const flamesMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FLAMES_FRAG,
      uniforms: {
        ...palette,
        uTime: { value: 0 },
        uHL: { value: w.halfLength },
        uHW: { value: w.halfWidth * FLAME.width },
        uHeight: { value: FLAME.height },
        uOpen: { value: -1 },
        uLife: { value: 0 },
        uSurgePos: { value: -99 },
        uSurgeAmp: { value: 0 },
        uSeed: { value: seed },
        uGain: { value: FLAME.gain },
        uCam: { value: new THREE.Vector3() },
        uMin: { value: min },
        uMax: { value: max },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const flames = new THREE.Mesh(new THREE.BoxGeometry(max.x * 2, top, half * 2).translate(0, top / 2, 0), flamesMat);
    flames.renderOrder = 3;
    // The shader marches in the wall's own metres: bring the camera into them.
    flames.onBeforeRender = (_r, _s, camera) => {
      const c = flamesMat.uniforms.uCam!.value as THREE.Vector3;
      flames.worldToLocal(c.copy(camera.position));
    };
    const groundW = (w.halfLength + GROUND_MARGIN.along) * 2;
    const fissureMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FISSURE_FRAG,
      uniforms: { ...palette, uTime: { value: 0 }, uHL: { value: w.halfLength }, uHW: { value: w.halfWidth }, uOpen: { value: -1 }, uCool: { value: 0 }, uSeed: { value: seed } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fissure = new THREE.Mesh(flat(groundW, GROUND_MARGIN.across * 2), fissureMat);
    fissure.position.y = 0.03;
    fissure.renderOrder = 2;
    const charMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: CHAR_FRAG,
      uniforms: { uHL: { value: w.halfLength }, uHW: { value: w.halfWidth }, uOpen: { value: -1 }, uAlpha: { value: 0 }, uSeed: { value: seed } },
      transparent: true,
      depthWrite: false,
    });
    const char = new THREE.Mesh(flat(groundW, GROUND_MARGIN.across * 2), charMat);
    char.position.y = 0.02;
    char.renderOrder = 1;
    const group = new THREE.Group();
    group.add(char, fissure, flames);
    // Its long side along (ux, uz): a turn of θ about y sends local x to (cos θ, −sin θ).
    group.rotation.y = Math.atan2(-w.uz, w.ux);
    group.position.set(w.x, 0, w.z);
    this.kit.group.add(group);
    return { group, flames, fissure, char, t: w.duration - w.time, x: w.x, z: w.z, ux: w.ux, uz: w.uz, halfLength: w.halfLength, col };
  }

  /** A shot crossed a firewall: a ring of flame flashes in the wall's plane where it went through, and sparks burst on. */
  kindle(x: number, z: number): void {
    let best: Wall | undefined;
    let bestD = Infinity;
    for (const v of this.walls.values()) {
      const d = Math.hypot(x - v.x, z - v.z);
      if (d < bestD) [best, bestD] = [v, d];
    }
    const col = best?.col ?? ([[1, 0.62, 0.2], [0.8, 0.14, 0.02]] as [RGB, RGB]);
    // The wall's normal is the way the shot was going (across the wall), up to its sign: the ring looks the same either way.
    const nx = best ? -best.uz : 0;
    const nz = best ? best.ux : 1;
    const y = 1.15;
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc86a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(x, y, z);
    ring.rotation.y = Math.atan2(nx, nz);
    this.kit.fade(ring, [ringMat], 0.3, (k) => {
      ring.scale.setScalar(0.3 + 1.1 * Math.sqrt(k));
      ringMat.opacity = 1 - k;
    });
    this.kit.particles.emit(x, y, z, { n: 26, spd: 5, up: 0.5, col: [1, 0.96, 0.8], col2: col[0], life: 0.4, size: 0.4, drag: 2 });
  }

  /** Firewalls not in `alive` have burnt out: their fissure cools and closes, their char fades, then they are gone. */
  retain(alive: Set<number>): void {
    for (const [id, v] of this.walls) {
      if (alive.has(id)) continue;
      this.walls.delete(id);
      v.group.remove(v.flames);
      v.flames.geometry.dispose();
      v.flames.material.dispose();
      const gu = v.fissure.material.uniforms;
      const cu = v.char.material.uniforms;
      this.kit.group.remove(v.group);
      this.kit.fade(v.group, [v.fissure.material, v.char.material], CHAR_TIME, (k) => {
        const t = k * CHAR_TIME;
        gu.uTime!.value = this.kit.time;
        gu.uCool!.value = Math.min(1, t / COOL_TIME);
        // Closed: past the cooling the fissure's plane is drawn empty.
        if (t >= COOL_TIME) gu.uOpen!.value = -9;
        cu.uAlpha!.value = 1 - k;
        if (k >= 1) {
          v.fissure.geometry.dispose();
          v.char.geometry.dispose();
        }
      });
    }
  }

  /** Round over, rewound: everything goes at once, without cooling (the kit drops what is already cooling). */
  clear(): void {
    for (const v of this.walls.values()) {
      this.kit.group.remove(v.group);
      for (const m of [v.flames, v.fissure, v.char]) {
        m.geometry.dispose();
        m.material.dispose();
      }
    }
    this.walls.clear();
  }
}
