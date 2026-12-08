// Rosmar's Harpoon and Keelhaul (code `haul_harpoon`): a heavy chain of iron links from his fist to the harpoon, the iron
// of his Anchor (his dark tone) with a worn pale shine along each link, so it reads on a dark floor, and a soft dark
// shadow round it, so it reads on a pale one. Links alternate face-on (an oval ring) and edge-on (a bar), as Grakk's chain
// does, but solid: normal blend, shaded round like a bar of metal (no bands, no outline). It pays out behind the
// harpoon in flight (the links ride with it), stays on whoever it drags or throws over him for as long as they are
// moved, and on his Anchor while the line holds it and while he swings it round; then it is reeled back into his
// fist. Driven from the state every frame (index.ts): nothing is spent on a Rosmar who throws no harpoon.

import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { Kit } from "../kit.ts";

/** The chain: width (m), link length (m), how fast it is reeled back in once let go (m/s), its least length before it goes (m). */
const CHAIN = { width: 0.42, link: 0.5, reel: 30, gone: 0.15 };
/**
 * His iron as the Anchor's lit model shows it (`body`, of his dark colour), how dark a link's shadowed side is, how
 * pale its shine (toward his light colour and signature) and how strong, how dark and strong the shadow round it.
 */
const IRON = { body: 0.72, deep: 0.3, shine: 0.32, shineA: 0.5, halo: 0.25, haloA: 0.35 };

/** A strip from its tail (v = 0, his fist) to its head (v = 1), turned to face the camera. */
export const CHAIN_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 c = uHead - uDir * (1.0 - uv.y) * uLen;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * uW, 1.0);
}`;

/**
 * Links uLink m long counted from his fist (uScroll slides them), alternately an oval ring seen face-on, as wide as the
 * chain, and a bar seen edge-on that runs into the rings on either side. Each is a round bar of iron: dark at its
 * sides, its own iron across, a pale worn shine along its crown. Round them, a soft dark shadow, so they stand off a
 * pale floor (no outline: it fades out from them).
 */
const CHAIN_FRAG = /* glsl */ `
uniform vec3 uIron, uDeep, uShine, uHalo; uniform float uLink, uScroll, uLen, uFade, uHaloA, uShineA;
varying vec2 vUv;
void main() {
  float x = (vUv.x - 0.5) * 2.0;
  float a = abs(x);
  float k = (vUv.y * uLen + uScroll) / uLink;
  float f = fract(k) - 0.5;
  float aa = max(fwidth(k), 1e-4);
  float q;
  float cover;
  float near;
  if (mod(floor(k), 2.0) < 1.0) {
    float d = length(vec2(f / 0.66, x / 0.9));
    q = abs(d - 0.68) / 0.3;
    cover = 1.0 - smoothstep(1.0 - aa * 8.0, 1.0, q);
    near = abs(d - 0.68) - 0.3;
  } else {
    q = a / 0.4;
    float len = abs(f) - 0.62;
    cover = (1.0 - smoothstep(1.0 - aa * 6.0, 1.0, q)) * (1.0 - smoothstep(-aa * 2.0, 0.0, len));
    near = max(a - 0.4, len * 0.6);
  }
  float rim = sqrt(max(0.0, 1.0 - q * q));
  vec3 iron = mix(uDeep, uIron, rim);
  iron = mix(iron, uShine, pow(rim, 10.0) * uShineA);
  float halo = (1.0 - smoothstep(0.0, 0.32, near)) * uHaloA;
  gl_FragColor = vec4(mix(uHalo, iron, cover), max(cover, halo) * uFade);
  #include <colorspace_fragment>
}`;

/** One quad: the shaders lay it out. */
const QUAD = new THREE.PlaneGeometry(1, 1, 1, 1);

type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

/** A chain in the colours of `col` (his light colour, his dark one: the iron) and `hex` (his signature, in its shine). */
function chainStrip(col: [RGB, RGB], hex: THREE.ColorRepresentation): Strip {
  const dark = new THREE.Color(col[1][0], col[1][1], col[1][2]);
  const iron = dark.clone().multiplyScalar(IRON.body);
  const light = new THREE.Color(col[0][0], col[0][1], col[0][2]);
  const sign = new THREE.Color(hex);
  const m = new THREE.Mesh(
    QUAD,
    new THREE.ShaderMaterial({
      vertexShader: CHAIN_VERT,
      fragmentShader: CHAIN_FRAG,
      uniforms: {
        uHead: { value: new THREE.Vector3() },
        uDir: { value: new THREE.Vector3(0, 0, 1) },
        uLen: { value: 0.01 },
        uW: { value: CHAIN.width },
        uLink: { value: CHAIN.link },
        uScroll: { value: 0 },
        uFade: { value: 1 },
        uIron: { value: iron },
        uDeep: { value: dark.clone().multiplyScalar(IRON.deep) },
        uShine: { value: dark.clone().lerp(light.clone().lerp(sign, 0.4), IRON.shine) },
        uShineA: { value: IRON.shineA },
        uHalo: { value: dark.clone().multiplyScalar(IRON.halo) },
        uHaloA: { value: IRON.haloA },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}
/** Heights (m): his fist, the harpoon in flight (the view's 1.15), a body held on it, his Anchor. */
const FIST_Y = 1.35;
const SHOT_Y = 1.15;
const BODY_Y = 1.0;
const PET_Y = 0.55;

/** Where the chain ends this frame: a point, or nothing (let go: it is reeled in). */
export interface ChainEnd {
  x: number;
  y: number;
  z: number;
}

interface Line {
  strip: Strip;
  /** The far end, as last held; its length now, and how far its links have slid (they ride with the far end). */
  end: THREE.Vector3;
  len: number;
  scroll: number;
  /** Whether it was held this frame. */
  held: boolean;
}

export class HarpoonChain {
  private readonly lines = new Map<number, Line>();
  private readonly fist = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly head = new THREE.Vector3();

  constructor(private readonly kit: Kit) {}

  /** Rosmar `owner` drawn at (x, z) holds the chain on `end` this frame. */
  hold(owner: number, x: number, z: number, end: ChainEnd, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    let l = this.lines.get(owner);
    if (!l) {
      const strip = chainStrip(col, hex);
      this.kit.group.add(strip);
      this.lines.set(owner, (l = { strip, end: new THREE.Vector3(end.x, end.y, end.z), len: 0, scroll: 0, held: true }));
    }
    l.end.set(end.x, end.y, end.z);
    l.held = true;
    this.draw(l, x, z, Math.hypot(end.x - x, end.z - z) < 1e-3 ? 0 : Math.atan2(end.x - x, end.z - z), -1);
  }

  /** Every frame, after the holds: a chain not held this frame is reeled into the fist of `at(owner)` and goes. */
  frame(at: (id: number) => { x: number; z: number } | null, dt: number): void {
    for (const [owner, l] of this.lines) {
      if (l.held) {
        l.held = false;
        continue;
      }
      const o = at(owner);
      if (!o) {
        this.drop(owner);
        continue;
      }
      // Reeled in: the far end comes back along the chain to his fist.
      const face = Math.atan2(l.end.x - o.x, l.end.z - o.z);
      this.draw(l, o.x, o.z, face, Math.max(0, l.len - CHAIN.reel * dt));
      if (l.len <= CHAIN.gone) this.drop(owner);
    }
  }

  /** Lays the chain from his fist (at x, z, facing `face`) to its end, or `len` metres toward it (−1: all the way). */
  private draw(l: Line, x: number, z: number, face: number, len: number): void {
    const fx = Math.sin(face);
    const fz = Math.cos(face);
    // His right fist, a little ahead of him and to his side.
    this.fist.set(x + fx * 0.55 - fz * 0.4, FIST_Y, z + fz * 0.55 + fx * 0.4);
    this.dir.copy(l.end).sub(this.fist);
    const full = this.dir.length();
    this.dir.divideScalar(full || 1);
    const was = l.len;
    l.len = len < 0 ? full : Math.min(full, len);
    // Its links ride with the far end: paid out, they go out with it; reeled in, they come back.
    l.scroll -= l.len - was;
    const head = this.head.copy(this.fist).addScaledVector(this.dir, l.len);
    if (len >= 0) l.end.copy(head);
    const u = l.strip.material.uniforms;
    (u.uHead!.value as THREE.Vector3).copy(head);
    (u.uDir!.value as THREE.Vector3).copy(this.dir);
    u.uLen!.value = Math.max(0.01, l.len);
    u.uScroll!.value = l.scroll;
    u.uFade!.value = 1;
    l.strip.visible = l.len > CHAIN.gone;
  }

  private drop(owner: number): void {
    const l = this.lines.get(owner);
    if (!l) return;
    l.strip.removeFromParent();
    l.strip.material.dispose();
    this.lines.delete(owner);
  }

  clear(): void {
    for (const owner of [...this.lines.keys()]) this.drop(owner);
  }

  /** Made up, for vfx/warm.ts: one chain held, so its shader compiles. */
  warm(col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    this.hold(-1, 0, 0, { x: 0, y: SHOT_Y, z: 4 }, col, hex);
  }
}

export const CHAIN_HEIGHTS = { shot: SHOT_Y, body: BODY_Y, pet: PET_Y } as const;
