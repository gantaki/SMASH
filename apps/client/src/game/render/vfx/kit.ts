// Shared kit for the effects drawn in code (docs/VFX_GUIDE.md §0): noise and cel shader chunks, a few canvas textures,
// and a small runtime for things that play out and go (fades, inked smoke puffs, bouncing debris).
// Purely cosmetic, so Math.random is fine here.

import * as THREE from "three";
import { SilhouetteLight } from "./SilhouetteLight.ts";
import type { Particles } from "../Particles.ts";
import { G, TAU, rand, sector, shareTexture, type RGB } from "../gfx.ts";

/** The ink of the character outlines (toon.ts), so effects read as part of the same drawing. */
export const INK = 0x2e1519;
export const HOT = new THREE.Color("#fff3c4");

export const NOISE = /* glsl */ `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
`;

/** Object-space position, view-space normal and view direction, and the uv. */
export const VERT = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main() {
  vP = position;
  vUv = uv;
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

export const color = (c: RGB | THREE.ColorRepresentation): THREE.Color =>
  Array.isArray(c) ? new THREE.Color().setRGB(c[0], c[1], c[2]) : new THREE.Color(c);

export interface ShaderOpts {
  transparent?: boolean;
  side?: THREE.Side;
  additive?: boolean;
}

/** A ShaderMaterial on the shared vertex shader. Fragment shaders end with the colour space conversion. */
export function shader(frag: string, uniforms: Record<string, THREE.IUniform>, opts: ShaderOpts = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: frag,
    uniforms,
    transparent: !!opts.transparent || !!opts.additive,
    depthWrite: !(opts.transparent || opts.additive),
    side: opts.side ?? THREE.FrontSide,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

/** Transparent, unlit, not tone-mapped: the flat colour of an effect layer. */
export function flatMat(c: THREE.ColorRepresentation, opts: { additive?: boolean; map?: THREE.Texture; opacity?: number } = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: c,
    map: opts.map ?? null,
    transparent: true,
    opacity: opts.opacity ?? 1,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** A lumpy icosahedron: rocks, debris. The displacement is a function of position, so shared vertices stay together. */
export function rockGeometry(detail: number, rough: number, phase: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = Math.sin(v.x * 3.1 + phase) * Math.sin(v.y * 2.7 + 1.9 * phase) * Math.sin(v.z * 3.7 + 0.3) + 0.5 * Math.sin(v.x * 7.3 - v.z * 5.1 + phase);
    v.multiplyScalar(1 + rough * d);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Cel-shaded solid: two bands of `base` by a fixed light, lit from above-left like the arena. */
export const CEL_FRAG = /* glsl */ `
uniform vec3 uBase;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
void main() {
  float lit = dot(vN, normalize(vec3(-0.3, 0.8, 0.5)));
  gl_FragColor = vec4(uBase * (lit > 0.15 ? 1.0 : 0.55), 1.0);
  #include <colorspace_fragment>
}`;

export const celMat = (base: THREE.ColorRepresentation): THREE.ShaderMaterial => shader(CEL_FRAG, { uBase: { value: new THREE.Color(base) } });

/**
 * Streaks spiralling around a cylinder (whirlwinds, water spouts): `uCount` bands climbing at `uTwist`, turning at
 * `uSpeed`. Each band is drawn in hard steps: a hot leading edge, the body, an ink trailing edge. They thin out and
 * break up toward the top. Works on any open cylinder centred on its axis, with y from -0.5 to 0.5.
 */
const RIBBON_FRAG = /* glsl */ `
uniform float uTime; uniform float uFade; uniform float uCount; uniform float uTwist; uniform float uSpeed; uniform float uWidth;
uniform vec3 uCore; uniform vec3 uMid; uniform vec3 uEdge;
varying vec3 vP;
${NOISE}
void main() {
  float ang = atan(vP.z, vP.x) / 6.2831853;
  float y = vP.y + 0.5;
  float n = noise(vec3(ang * 24.0, y * 5.0, uTime * 2.0));
  float s = fract(ang * uCount + y * uTwist + uTime * uSpeed);
  float w = uWidth * (1.0 - y * 0.55) + (n - 0.5) * 0.14;
  if (s > w || y > 0.75 + n * 0.25) discard;
  float d = s / w;
  vec3 col = d < 0.22 ? uCore : d < 0.8 ? uMid : uEdge;
  gl_FragColor = vec4(col, uFade);
  #include <colorspace_fragment>
}`;

export interface RibbonOpts {
  count: number;
  twist: number;
  speed: number;
  width: number;
}

export function ribbonMat(core: THREE.ColorRepresentation, mid: THREE.ColorRepresentation, edge: THREE.ColorRepresentation, o: RibbonOpts): THREE.ShaderMaterial {
  return shader(
    RIBBON_FRAG,
    {
      uTime: { value: 0 },
      uFade: { value: 1 },
      uCount: { value: o.count },
      uTwist: { value: o.twist },
      uSpeed: { value: o.speed },
      uWidth: { value: o.width },
      uCore: { value: new THREE.Color(core) },
      uMid: { value: new THREE.Color(mid) },
      uEdge: { value: new THREE.Color(edge) },
    },
    { transparent: true, side: THREE.DoubleSide },
  );
}

/**
 * A blast that burns away: cel bands by heat (facing the camera and the noise), and it dissolves where the noise
 * falls under a threshold rising with `uAge` (0 to 1), edged in ink. Fireballs, splashes.
 */
const BURN_FRAG = /* glsl */ `
uniform float uAge; uniform float uScale; uniform vec3 uHot; uniform vec3 uMid; uniform vec3 uDark; uniform vec3 uInk;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE}
void main() {
  float n = fbm(vP * uScale + vec3(0.0, -uAge * 2.5, 0.0));
  float cut = uAge * 1.2 - 0.15;
  if (n < cut) discard;
  float heat = abs(dot(vN, vV)) * 0.5 + (n - 0.5) * 1.4 - uAge * 1.1 + vP.y * 0.2;
  vec3 col = heat > 0.5 ? uHot : heat > 0.12 ? uMid : uDark;
  if (uAge > 0.08 && n - cut < 0.05) col = uInk;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function burnMat(hot: THREE.ColorRepresentation, mid: THREE.ColorRepresentation, dark: THREE.ColorRepresentation, scale = 2.6, side: THREE.Side = THREE.FrontSide): THREE.ShaderMaterial {
  const m = shader(BURN_FRAG, {
    uAge: { value: 0 },
    uScale: { value: scale },
    uHot: { value: new THREE.Color(hot) },
    uMid: { value: new THREE.Color(mid) },
    uDark: { value: new THREE.Color(dark) },
    uInk: { value: new THREE.Color(INK) },
  });
  m.side = side;
  return m;
}

/** Inverted hull for an ink outline. */
export const inkMat = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/** A body and its ink hull. */
export function inked(geo: THREE.BufferGeometry, body: THREE.Material, ink: THREE.Material, width = 1.09): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(geo, ink);
  hull.scale.setScalar(width);
  g.add(new THREE.Mesh(geo, body), hull);
  return g;
}

function canvas(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface Textures {
  /** Soft radial glow. */
  glow: THREE.Texture;
  /** Cartoon smoke puff with an ink edge; tinted by the material colour. */
  puff: THREE.Texture;
  /** Jagged cracks running out from the middle. */
  cracks: THREE.Texture;
}

let textures: Textures | null = null;
export function tex(): Textures {
  if (textures) return textures;
  const glow = canvas(128, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.35, "rgba(255,255,255,0.45)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
  const puff = canvas(128, (g, s) => {
    const c = s / 2;
    g.fillStyle = "#b8b8b8";
    g.beginPath();
    g.arc(c, c, s * 0.42, 0, TAU);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(c - s * 0.09, c - s * 0.1, s * 0.27, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(46,21,25,0.9)";
    g.lineWidth = s * 0.03;
    g.beginPath();
    g.arc(c, c, s * 0.42, 0, TAU);
    g.stroke();
  });
  const cracks = canvas(512, (g, s) => {
    const c = s / 2;
    g.lineCap = "round";
    g.strokeStyle = "#fff";
    const arms = 11;
    for (let i = 0; i < arms; i++) {
      let a = (i / arms) * TAU + rand(-0.2, 0.2);
      let x = c;
      let y = c;
      const len = s * rand(0.32, 0.48);
      for (let d = 0; d < len; ) {
        const step = s * rand(0.03, 0.06);
        a += rand(-0.45, 0.45);
        g.lineWidth = s * 0.022 * (1 - d / len) + 1;
        g.beginPath();
        g.moveTo(x, y);
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        g.lineTo(x, y);
        g.stroke();
        d += step;
      }
    }
    g.lineWidth = s * 0.012;
    for (let i = 0; i < 9; i++) {
      const a0 = rand(0, TAU);
      g.beginPath();
      g.arc(c, c, s * rand(0.2, 0.3), a0, a0 + rand(0.2, 0.6));
      g.stroke();
    }
    const r = g.createRadialGradient(c, c, 0, c, c, s * 0.2);
    r.addColorStop(0, "rgba(255,255,255,0.9)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
  return (textures = { glow: shareTexture(glow), puff: shareTexture(puff), cracks: shareTexture(cracks) });
}

interface Fade {
  obj: THREE.Object3D;
  mats: THREE.Material[];
  geos: THREE.BufferGeometry[];
  t: number;
  dur: number;
  step: (k: number) => void;
}

interface Puff {
  sprite: THREE.Sprite;
  v: THREE.Vector3;
  t: number;
  life: number;
  s0: number;
  s1: number;
  o: number;
  /** Upward pull (steam rises faster as it goes), m/s². */
  lift: number;
}

interface Chunk {
  obj: THREE.Object3D;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
  life: number;
  size: number;
  /** Height of its centre when it lies on the ground. */
  rest: number;
  /** Ember trail colours, or null for none. */
  trail: [RGB, RGB] | null;
}

export interface PuffOpts {
  v?: THREE.Vector3;
  life?: number;
  s0?: number;
  s1?: number;
  tint?: THREE.ColorRepresentation;
  opacity?: number;
  delay?: number;
  lift?: number;
  /** The sprite's picture: the inked cartoon puff unless given (light.ts has soft smoke without an edge). */
  map?: THREE.Texture;
}

/** Keep the spark density authored at 60 fps. At low frame rates skip missed emissions rather
 * than piling them up at the current position. Each held effect owns its fractional phase. */
export function sparkStep(source: { sparkPhase: number }, dt: number): boolean {
  source.sparkPhase += dt * 60;
  if (source.sparkPhase < 1) return false;
  source.sparkPhase -= Math.floor(source.sparkPhase);
  return true;
}

// Wave and swing share one program. The light and its faint attenuation of the floor are
// blended together in one pass to keep the colour even over pale paving.
const FRONT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uFront, uWidth, uAlpha, uReach;
uniform vec2 uEnds;
varying vec3 vP;
void main() {
  float r = length(vP.xz);
  float d = (uFront - r) / uWidth;
  float crest = 1.0 - smoothstep(0.0, 0.28, abs(d - 0.25));
  float wake = smoothstep(0.0, 0.22, d) * (1.0 - smoothstep(0.22, 1.0, d));
  float a = (0.68 * wake + 0.56 * crest) * uAlpha;
  if (uEnds.y > uEnds.x) {
    // The whole sector is faintly visible from the first frame.
    float ends = smoothstep(uEnds.x, uEnds.y, vP.z / max(r, 0.001));
    a = (a + uReach * (0.09 + 0.35 * smoothstep(0.7, 1.0, r))) * (0.2 + 0.8 * ends);
  }
  vec3 c = mix(uColor, vec3(1.0), 0.09 * crest);
  gl_FragColor = vec4(c, 0.64 * a);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= a;
}`;

function front(c: THREE.ColorRepresentation | RGB, width: number, half = 0): THREE.ShaderMaterial {
  const m = shader(FRONT_FRAG, {
    uColor: { value: color(c) }, uFront: { value: 1 }, uWidth: { value: width },
    uAlpha: { value: 1 }, uReach: { value: 0 },
    uEnds: { value: new THREE.Vector2(Math.cos(half), Math.cos(half * 0.82)) },
  }, { transparent: true });
  m.premultipliedAlpha = true;
  return m;
}

export class Kit {
  readonly silhouettes = new SilhouetteLight();
  readonly group = new THREE.Group();
  private readonly fades: Fade[] = [];
  private readonly puffs: Puff[] = [];
  private readonly chunks: Chunk[] = [];
  time = 0;

  constructor(readonly particles: Particles) {}

  /**
   * Adds `obj` and calls `step(k)` with k from 0 to 1 over `dur`; then removes it and disposes `mats` and `geos` (made
   * for this one effect: never shared ones). A round that ends first (clear) disposes them too.
   */
  fade(obj: THREE.Object3D, mats: THREE.Material[], dur: number, step: (k: number) => void, geos: THREE.BufferGeometry[] = []): void {
    step(0);
    this.group.add(obj);
    this.fades.push({ obj, mats, geos, t: 0, dur, step });
  }

  /** An expanding ring on the ground. */
  wave(x: number, z: number, r0: number, r1: number, dur: number, c: THREE.ColorRepresentation | RGB, opacity = 0.9, thick = true, y = 0.08, face?: number): void {
    const half = face === undefined ? 0 : Math.PI / 2;
    const mat = front(c, thick ? 0.22 : 0.1, half);
    const m = new THREE.Mesh(half ? sector(half) : thick ? G.band : G.ring, mat);
    m.rotation.y = face ?? 0;
    m.position.set(x, y, z);
    this.fade(m, [mat], dur, (k) => {
      m.scale.setScalar(r0 + (r1 - r0) * (1 - (1 - k) ** 2));
      mat.uniforms.uAlpha!.value = opacity * (1 - k * k);
    });
  }

  /** A melee swing and the last trace of its reach, both on the same sector. */
  swing(x: number, z: number, face: number, range: number, half: number, c: THREE.ColorRepresentation, opacity: number): void {
    const mat = front(c, 0.42, half);
    const m = new THREE.Mesh(sector(half), mat);
    m.position.set(x, 0.065, z);
    m.rotation.y = face;
    m.scale.set(range, 1, range);
    this.fade(m, [mat], 0.34, (k) => {
      const travel = Math.min(1, k * 0.34 / 0.22);
      mat.uniforms.uFront!.value = 1 - 0.4 * (1 - travel) ** 2;
      mat.uniforms.uAlpha!.value = opacity * (1 - travel ** 3);
      mat.uniforms.uReach!.value = opacity * (1 - k * k);
    });
  }

  /** A flat decal on the ground that holds, then fades over the last part of `dur`. */
  decal(x: number, z: number, r: number, mat: THREE.MeshBasicMaterial, dur: number, y = 0.025, hold = 0.6): THREE.Mesh {
    const o = mat.opacity;
    const m = new THREE.Mesh(G.circle, mat);
    m.position.set(x, y, z);
    m.rotation.y = rand(0, TAU);
    m.scale.setScalar(r);
    m.renderOrder = -1;
    this.fade(m, [mat], dur, (k) => (mat.opacity = o * (k < hold ? 1 : 1 - (k - hold) / (1 - hold))));
    return m;
  }

  puff(x: number, y: number, z: number, o: PuffOpts = {}): void {
    const opacity = o.opacity ?? 0.8;
    const mat = new THREE.SpriteMaterial({ map: o.map ?? tex().puff, color: o.tint ?? 0x8a7470, transparent: true, depthWrite: false, opacity, rotation: rand(0, TAU) });
    const sprite = new THREE.Sprite(mat);
    const s0 = o.s0 ?? 1;
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(s0);
    sprite.visible = !o.delay;
    this.group.add(sprite);
    this.puffs.push({ sprite, v: o.v ?? new THREE.Vector3(), t: -(o.delay ?? 0), life: o.life ?? 1, s0, s1: o.s1 ?? s0 * 2, o: opacity, lift: o.lift ?? 0 });
  }

  /** Debris: flies, bounces once, skids, shrinks away. The object is removed but not disposed (shared geometry and materials). */
  chunk(obj: THREE.Object3D, x: number, y: number, z: number, v: THREE.Vector3, size: number, life: number, trail: [RGB, RGB] | null = null, rest = size): void {
    obj.position.set(x, y, z);
    obj.scale.setScalar(size);
    this.group.add(obj);
    this.chunks.push({ obj, v, spin: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), t: 0, life, size, rest, trail });
  }

  update(dt: number, time: number): void {
    this.time = time;

    for (let i = this.fades.length - 1; i >= 0; i--) {
      const f = this.fades[i]!;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.step(k);
      if (k >= 1) {
        this.group.remove(f.obj);
        for (const m of f.mats) m.dispose();
        for (const g of f.geos) g.dispose();
        this.fades.splice(i, 1);
      }
    }

    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]!;
      c.t += dt;
      c.v.y -= 22 * dt;
      c.obj.position.addScaledVector(c.v, dt);
      if (c.obj.position.y < c.rest && c.v.y < 0) {
        c.obj.position.y = c.rest;
        c.v.set(c.v.x * 0.5, -c.v.y * 0.3, c.v.z * 0.5);
        c.spin.multiplyScalar(0.5);
      }
      c.obj.rotation.x += c.spin.x * dt;
      c.obj.rotation.y += c.spin.y * dt;
      c.obj.rotation.z += c.spin.z * dt;
      const k = c.t / c.life;
      c.obj.scale.setScalar(c.size * Math.min(1, (1 - k) * 4));
      if (c.trail && dt > 0 && k < 0.7) this.particles.emit(c.obj.position.x, c.obj.position.y, c.obj.position.z, { spd: 0.3, col: c.trail[0], col2: c.trail[1], life: 0.3, size: 0.35 });
      if (k >= 1) {
        this.group.remove(c.obj);
        this.chunks.splice(i, 1);
      }
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]!;
      p.t += dt;
      if (p.t < 0) continue;
      p.sprite.visible = true;
      const k = Math.min(1, p.t / p.life);
      p.v.multiplyScalar(Math.exp(-2.2 * dt));
      p.v.y += p.lift * dt;
      p.sprite.position.addScaledVector(p.v, dt);
      p.sprite.scale.setScalar(p.s0 + (p.s1 - p.s0) * Math.sqrt(k));
      p.sprite.material.opacity = p.o * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
      if (k >= 1) {
        this.group.remove(p.sprite);
        p.sprite.material.dispose();
        this.puffs.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const f of this.fades) {
      this.group.remove(f.obj);
      // A round reset can preempt the last step, which normally releases the instance buffers.
      if (f.obj instanceof THREE.InstancedMesh) f.obj.dispose();
      for (const m of f.mats) m.dispose();
      for (const g of f.geos) g.dispose();
    }
    for (const c of this.chunks) this.group.remove(c.obj);
    for (const p of this.puffs) {
      this.group.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.fades.length = this.chunks.length = this.puffs.length = 0;
  }
}
