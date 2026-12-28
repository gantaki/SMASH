// Chanchu's parts (docs/VFX_GUIDE.md §9; the approved previews tools/vfx-preview/kits/gulp.js, take «Слюна» in
// «Кобальт» + «Желе», and gulp_kit.js): his palettes (his spit, his tongue, the Bog's mud, the little light of a hit),
// the shaders, and the instanced quads every part of one kind is drawn with in one call (docs/PERFORMANCE.md §2).
// Beside them what is made once and shown while in use, never per cast: strips (the tongue, strings of spit), shells of
// jelly round a body, the crown a landing throws up, the Bog's pool, and the big tongue of Big Gulp.
// Matter, not light: his spit is a translucent cobalt jelly lit as a body (normal blend, one wet highlight, small
// bubbles caught in it, a rim in his cobalt for the read on a pale floor); additive light only for the moment of a hit.
// Nothing flickers: every noise moves slowly or is fixed to what it is drawn on.

import * as THREE from "three";
import { NOISE, type Kit } from "../kit.ts";

// ---------- the palettes ----------

/** A substance lit as a body: its lit side, its shade, its rim (the read on the pale floor), its wet highlight. */
export interface Body {
  body: string;
  shade: string;
  rim: string;
  spec: string;
}
/** His spit (the owner's pick: «Кобальт»). */
export const GOO: Body = { body: "#a9c0ff", shade: "#4468d8", rim: "#1c338f", spec: "#f4f7ff" };
/** The Spitball's: the same spit, bluer, near his own cobalt, to be read in flight on the pale floor (the owner's call). */
export const SHOT: Body = { body: "#6f93ff", shade: "#2f52cf", rim: "#142a80", spec: "#f4f7ff" };
/** His tongue (content: gulp.ts, the Tongue's colour #ff8fa3): flesh, the one warm accent of his kit. */
export const TONGUE: Body = { body: "#ff8fa3", shade: "#c24763", rim: "#7a1f36", spec: "#fff0f2" };
/** The Bog's mud under his jelly (content: gulp.ts MUD #7c6a4a): its deep tone and its pale patches. */
export const MUD = { base: "#7c6a4a", light: "#b8a27c" };

/**
 * How a substance is rendered and moves: trans (how much of the floor its middle lets through), glossP/glossK (its
 * highlight: sharp and wet), speck (small bubbles caught in it), wob/wobF (how much and how fast its outline quivers).
 * «Желе», the owner's pick, for his spit; his tongue is flesh, nearly opaque, with no bubbles in it.
 */
export interface Look {
  trans: number;
  glossP: number;
  glossK: number;
  speck: number;
  wob: number;
  wobF: number;
}
export const JELLY: Look = { trans: 0.6, glossP: 40, glossK: 1.25, speck: 0.8, wob: 1.25, wobF: 1.7 };
/** The Spitball's: thick, the floor hardly shows through it. */
export const THICK: Look = { ...JELLY, trans: 0.2, speck: 0.5 };
export const FLESH: Look = { trans: 0.08, glossP: 18, glossK: 1.1, speck: 0, wob: 1, wobF: 1 };
/** Big Gulp's tongue: the same flesh, its highlight a little softer over its length. */
const ROPE_LOOK: Look = { ...FLESH, glossK: 0.9 };
/** The style's own scale of strings and blots («Желе»): thinner strings, smaller blots, a glob stuck a little shorter. */
export const STYLE = { strand: 0.8, splat: 0.9, drip: 0.9 };

/** The light of a hit (additive, a moment): the cream of his belly over his cobalt (palCol: deep, main, yel, core). */
const LIGHT = { core: "#f9f7f0", yel: "#d9e2ff", mid: "#7d9dff", edge: "#2a48b0" };

const bodyU = (p: Body, l: Look): Record<string, THREE.IUniform> => ({
  uBody: { value: new THREE.Color(p.body) },
  uShade: { value: new THREE.Color(p.shade) },
  uRim: { value: new THREE.Color(p.rim) },
  uSpec: { value: new THREE.Color(p.spec) },
  uTrans: { value: l.trans },
  uGlossP: { value: l.glossP },
  uGlossK: { value: l.glossK },
  uSpeck: { value: l.speck },
  uWob: { value: l.wob },
  uWobF: { value: l.wobF },
  uTime: { value: 0 },
});
const lightU = (): Record<string, THREE.IUniform> => ({
  uCore: { value: new THREE.Color(LIGHT.core) },
  uYel: { value: new THREE.Color(LIGHT.yel) },
  uMid: { value: new THREE.Color(LIGHT.mid) },
  uEdge: { value: new THREE.Color(LIGHT.edge) },
});

/** Particle colours, converted once: his light, his cobalt. */
const toRgb = (c: string): [number, number, number] => {
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};
export const RGBS = { hot: toRgb("#f6f2e6"), main: toRgb("#7d9dff") };

// ---------- GLSL ----------

const END = /* glsl */ `
  #include <colorspace_fragment>
}`;
const PALCOL = /* glsl */ `uniform vec3 uCore, uYel, uMid, uEdge;
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;
const BODYU = /* glsl */ `uniform vec3 uBody, uShade, uRim, uSpec; uniform float uTime, uTrans, uGlossP, uGlossK, uSpeck, uWob, uWobF;`;
const VARY = /* glsl */ `varying vec2 vUv; varying float vA; varying float vT; varying float vS; varying float vE; varying vec2 vLt;`;

/**
 * One vertex shader for a quad along its instance's z axis, turned to face the camera, or (z axis of length 0) a
 * billboard sized by its x and y. vLt: the screen's light (from the upper left) in the quad's own frame, so a lit body
 * keeps its highlight up and to the left whichever way it flies.
 */
const QUAD_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); float W = length(M[0].xyz);
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 Ls = normalize(vec2(-0.55, 0.8)); vec3 p;
  if (L < 1e-6) { float H = length(M[1].xyz); vE = W / max(H, 1e-4); p = c + R * (uv.x - 0.5) * W + U * (uv.y - 0.5) * H; vLt = Ls; }
  else {
    vec3 d = ax / L; vec3 side = normalize(cross(d, normalize(cameraPosition - c))); vE = W / max(L, 1e-4);
    p = c + d * (uv.y - 0.5) * L + side * (uv.x - 0.5) * W;
    vec2 sv = (viewMatrix * vec4(side, 0.0)).xy, dv = (viewMatrix * vec4(d, 0.0)).xy;
    sv /= max(length(sv), 1e-4); dv /= max(length(dv), 1e-4); vLt = vec2(dot(Ls, sv), dot(Ls, dv));
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/** Lying on the floor: centre, size (x), turned by vS. */
const LIE_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b; vE = 1.0; vLt = vec2(-0.55, 0.8);
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; float S = length(M[0].xyz);
  vec2 q = (uv - 0.5) * S; float cs = cos(vS), sn = sin(vS); q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + vec3(q.x, 0.0, q.y), 1.0);
}`;
/** Small bubbles caught in the spit (uSpeck), a few per glob, fixed to it (its seed): never flickering. */
const SPECK = /* glsl */ `
float specks(vec2 q, float seed) {
  vec2 g = q * 3.0 + seed * 7.13; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 o = vec2(h - 0.5, fract(h * 13.7) - 0.5) * 0.5; float d = length(f - o);
  return (smoothstep(0.14, 0.09, d) - smoothstep(0.07, 0.03, d) * 0.6) * step(0.5, h);
}`;
/**
 * A lit, wet body: a sphere seen in its quad, its outline wobbling by vS (0 a bead, 1 a glob), a shade in his cobalt, a
 * rim, one wet highlight; jelly lets the floor through its middle and gathers the light at its rim. vT: its seed.
 */
const BLOB_FRAG = /* glsl */ `${BODYU} ${VARY} ${NOISE} ${SPECK}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float ang = atan(q.y, q.x);
  float wob = 1.0 - 0.16 * vS * uWob * (noise(vec3(cos(ang) * 1.4 + vT * 5.0, sin(ang) * 1.4, uTime * 2.6 * uWobF + vT)) - 0.5) * 2.0;
  float r = length(q) / wob; if (r > 1.0) discard;
  vec3 n = vec3(q / wob, sqrt(max(0.0, 1.0 - r * r)));
  vec3 L = normalize(vec3(vLt, 0.7)); float dif = clamp(dot(n, L) * 0.75 + 0.35, 0.0, 1.0);
  vec3 c = mix(uShade, uBody, smoothstep(0.22, 0.94, dif));
  float edge = smoothstep(0.55, 1.0, r);
  c = mix(c, uRim, smoothstep(0.72, 1.0, r) * 0.75 * (1.0 - 0.45 * uTrans));
  c = mix(c, uSpec, uTrans * smoothstep(0.76, 0.98, r) * 0.38);
  c = mix(c, mix(uSpec, uRim, 0.25), specks(q, vT) * uSpeck * smoothstep(0.92, 0.45, r));
  float sp = pow(clamp(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), uGlossP);
  c = mix(c, uSpec, clamp(sp * uGlossK, 0.0, 1.0));
  float a = vA * (1.0 - smoothstep(0.86, 1.0, r)) * mix(0.96, mix(0.24, 0.97, edge * edge), uTrans);
  a = max(a, vA * clamp(sp * uGlossK, 0.0, 0.97));
  gl_FragColor = vec4(c, a);
${END}`;
/** A blot of spit lying on the floor: an uneven blob, domed, glossy while wet (vT), going as vA does. */
const SPLAT_FRAG = /* glsl */ `${BODYU} ${VARY} ${NOISE} ${SPECK}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q); float ang = atan(q.y, q.x);
  float e = 0.72 + 0.26 * (noise(vec3(cos(ang) * 1.7, sin(ang) * 1.7, vS * 3.1)) - 0.5) * 2.0;
  float d = r / e; float a = smoothstep(1.0, 0.84, d) * vA; if (a < 0.01) discard;
  float h = sqrt(max(0.0, 1.0 - d * d));
  vec3 c = mix(uRim, uShade, smoothstep(0.0, 0.35, h)); c = mix(c, uBody, smoothstep(0.3, 0.85, h));
  c = mix(c, uSpec, specks(q * 1.3, vS) * uSpeck * 0.7 * smoothstep(0.9, 0.4, d));
  vec2 hp = q - vec2(-0.28, 0.32) * e; float hl = exp(-dot(hp, hp) * (10.0 + uGlossP * 0.6)) * min(1.0, uGlossK) * vT; c = mix(c, uSpec, hl * 0.9);
  float tr = mix(0.92, mix(0.4, 0.92, 1.0 - h), uTrans);
  gl_FragColor = vec4(c, a * tr);
${END}`;
/** Additive: a soft glow with a hot heart (vT how hot). */
const GLOW_FRAG = /* glsl */ `uniform float uGain; ${PALCOL} ${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
  float v = (exp(-r2 * 4.5) * 0.6 + exp(-r2 * 26.0) * (0.4 + vT)) * smoothstep(1.0, 0.75, sqrt(r2)) * vA;
  gl_FragColor = vec4(palCol(v * 1.25 + vT * 0.35) * v * uGain, 1.0);
${END}`;
/** Additive: a streak of air along its flight. */
const STREAK_FRAG = /* glsl */ `uniform float uGain; ${PALCOL} ${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
  float halo = exp(-r2 * 3.2) * smoothstep(1.0, 0.6, sqrt(r2)); float thread = exp(-(q.x * q.x * 50.0 + q.y * q.y * 2.5));
  float v = (halo * 0.4 + thread * (0.8 + vT)) * vA;
  gl_FragColor = vec4(palCol(v * 1.4 + vT * 0.4) * v * uGain, 1.0);
${END}`;
/** Additive: a thin ring facing the camera (vS its line's width, in the quad's half-size). */
const RING_FRAG = /* glsl */ `uniform float uGain; ${PALCOL} ${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q);
  float v = exp(-pow((r - 0.86) / max(vS, 0.01), 2.0)) * vA;
  gl_FragColor = vec4(palCol(v * 1.2 + vT * 0.4) * v * uGain, 1.0);
${END}`;

// ---------- instanced quads ----------

export type QuadKind = "blob" | "splat" | "glow" | "streak" | "ring";
const QUAD: Record<QuadKind, { vert: string; frag: string; body: boolean }> = {
  blob: { vert: QUAD_VERT, frag: BLOB_FRAG, body: true },
  splat: { vert: LIE_VERT, frag: SPLAT_FRAG, body: true },
  glow: { vert: QUAD_VERT, frag: GLOW_FRAG, body: false },
  streak: { vert: QUAD_VERT, frag: STREAK_FRAG, body: false },
  ring: { vert: QUAD_VERT, frag: RING_FRAG, body: false },
};

const ZZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q0 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const quad = new THREE.PlaneGeometry(1, 1);

/**
 * Every quad of one kind this frame: begin(), bb(…), ax(…) or lie(…) for each, end(). One draw call whatever their
 * number, none when there is nothing to draw, and only what was written is uploaded.
 */
export class Quads {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly tint: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(kit: Kit, kind: QuadKind, private readonly max: number, o: { body?: Body; look?: Look; gain?: number; order?: number } = {}) {
    const q = QUAD[kind];
    const mat = new THREE.ShaderMaterial({
      vertexShader: q.vert,
      fragmentShader: q.frag,
      uniforms: q.body ? bodyU(o.body ?? GOO, o.look ?? JELLY) : { ...lightU(), uGain: { value: o.gain ?? 1 } },
      transparent: true,
      depthWrite: false,
      blending: q.body ? THREE.NormalBlending : THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(quad, mat, max);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor = this.tint;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.renderOrder = o.order ?? 5;
    kit.group.add(this.mesh);
  }

  /** A glob's quiver runs on the view's time. */
  set time(t: number) {
    const u = this.mesh.material.uniforms.uTime;
    if (u) u.value = t;
  }

  begin(): void {
    this.n = 0;
  }

  /** Along an axis: centre, direction, length, width (m), alpha, seed (or heat), one more number (a glob's wobble). */
  ax(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a = 1, t = 0, s = 0): void {
    if (this.n >= this.max || len < 0.005 || a < 0.004) return;
    if (_d.copy(dir).lengthSq() < 1e-8) _d.set(0, 1, 0);
    _q.setFromUnitVectors(ZZ, _d.normalize());
    _m.compose(c, _q, _s.set(w, 1, len));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, s);
    this.n++;
  }

  /** Facing the camera: centre, width (m), alpha, seed (or heat), one more number (a glob's wobble, a ring's line), height. */
  bb(c: THREE.Vector3, w: number, a = 1, t = 0, s = 0, h = w): void {
    if (this.n >= this.max || w < 0.005 || a < 0.004) return;
    _m.compose(c, _q0, _s.set(w, h, 0));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, s);
    this.n++;
  }

  /** Lying on the floor: centre, size (m), alpha, how wet, its turn (rad). */
  lie(c: THREE.Vector3, size: number, a = 1, t = 0, rot = 0): void {
    if (this.n >= this.max || size < 0.005 || a < 0.004) return;
    _m.compose(c, _q0, _s.set(size, size, size));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, rot);
    this.n++;
  }

  end(): void {
    const n = this.n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    const m = this.mesh.instanceMatrix;
    m.clearUpdateRanges();
    m.addUpdateRange(0, n * 16);
    m.needsUpdate = true;
    this.tint.clearUpdateRanges();
    this.tint.addUpdateRange(0, n * 3);
    this.tint.needsUpdate = true;
  }
}

// ---------- strips: the tongue, strings of spit ----------

/**
 * From uA to uB, facing the camera, sagging uSag in the middle, uWave a lash across, uNeck pinching the middle (1: it
 * snaps), uTaper narrowing it toward uA.
 */
const STRIP_VERT = /* glsl */ `uniform vec3 uA, uB; uniform float uW, uSag, uNeck, uWave, uPh, uTaper; varying vec2 vUv; varying float vW;
void main() {
  vUv = uv; float u = uv.y; vec3 c = mix(uA, uB, u); float bell = sin(3.14159 * u); c.y -= uSag * bell;
  vec3 d = uB - uA; d = length(d) > 1e-4 ? normalize(d) : vec3(0.0, 0.0, 1.0); vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  c += side * sin(u * 7.0 + uPh) * uWave * bell;
  float w = uW * (1.0 - uNeck * pow(bell, 0.5)) * mix(1.0 - uTaper, 1.0, u); vW = w / max(uW, 1e-4);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * max(w, 0.0), 1.0);
}`;
/** A wet tube lit across its width: rim, shade, body, a highlight along its upper edge. Normal blend. */
const TUBE_FRAG = /* glsl */ `${BODYU} uniform float uAlpha; varying vec2 vUv; varying float vW;
void main() {
  float x = (vUv.x - 0.5) * 2.0; float n = sqrt(max(0.0, 1.0 - x * x));
  vec3 c = mix(uRim, uShade, smoothstep(0.0, 0.5, n)); c = mix(c, uBody, smoothstep(0.4, 0.95, n));
  c = mix(c, uSpec, exp(-pow((x + 0.38) * (3.0 + uGlossP * 0.12), 2.0)) * 0.8 * min(1.0, uGlossK));
  float a = uAlpha * smoothstep(1.0, 0.8, abs(x)) * smoothstep(0.03, 0.2, vW) * mix(1.0, 0.45 + 0.55 * abs(x), uTrans);
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
${END}`;

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
const stripGeo = new THREE.PlaneGeometry(1, 1, 1, 24);

/** How a strip is laid this frame (its width in m; sag, wave, neck in the shader's terms). */
export interface StripLay {
  w?: number;
  sag?: number;
  neck?: number;
  wave?: number;
  ph?: number;
  taper?: number;
  alpha?: number;
}

/** A pool of strips of one substance, made once: one is taken while it is drawn and given back after. */
export class Strips {
  private readonly free: Strip[];

  constructor(kit: Kit, n: number, body: Body, look: Look, order: number) {
    this.free = Array.from({ length: n }, () => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: STRIP_VERT,
        fragmentShader: TUBE_FRAG,
        uniforms: {
          ...bodyU(body, look),
          uAlpha: { value: 1 },
          uA: { value: new THREE.Vector3() },
          uB: { value: new THREE.Vector3() },
          uW: { value: 0.05 },
          uSag: { value: 0 },
          uNeck: { value: 0 },
          uWave: { value: 0 },
          uPh: { value: 0 },
          uTaper: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(stripGeo, mat);
      // Its vertices are placed in the shader: the geometry's own bounds mean nothing.
      m.frustumCulled = false;
      m.renderOrder = order;
      m.visible = false;
      kit.group.add(m);
      return m;
    });
  }

  take(): Strip | null {
    return this.free.pop() ?? null;
  }

  give(s: Strip | null): void {
    if (!s) return;
    s.visible = false;
    this.free.push(s);
  }

  /** Every strip, in use or not (the warm-up shows each once). */
  get all(): readonly Strip[] {
    return this.free;
  }
}

/** Lays strip `s` from a to b this frame. */
export function lay(s: Strip, a: THREE.Vector3, b: THREE.Vector3, o: StripLay = {}): void {
  const u = s.material.uniforms;
  (u.uA!.value as THREE.Vector3).copy(a);
  (u.uB!.value as THREE.Vector3).copy(b);
  u.uAlpha!.value = o.alpha ?? 1;
  u.uSag!.value = o.sag ?? 0;
  u.uNeck!.value = o.neck ?? 0;
  u.uWave!.value = o.wave ?? 0;
  u.uPh!.value = o.ph ?? 0;
  u.uTaper!.value = o.taper ?? 0;
  if (o.w) u.uW!.value = o.w;
  s.visible = true;
}

// ---------- a shell of jelly round a body ----------

/** Quivering by noise (uQ), dented where a hit lands (uDent, uDentK). */
const SHELL_VERT = /* glsl */ `uniform float uTime, uQ, uDentK, uSeed; uniform vec3 uDent; varying vec3 vN; varying vec3 vV; varying vec3 vO; ${NOISE}
void main() {
  vec3 n = normalize(normal); float q = (noise(n * 2.2 + vec3(uSeed, uTime * 1.6, uSeed)) - 0.5) * uQ;
  float dent = exp(-pow(acos(clamp(dot(n, normalize(uDent)), -1.0, 1.0)) / 0.6, 2.0)) * uDentK;
  vec3 p = position * (1.0 + q - dent * 0.3); vO = n;
  vN = normalize(normalMatrix * n); vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
}`;
/**
 * Round (the owner's call), translucent in its middle, its rim in his cobalt, a wet highlight and the specks of the
 * style; not flat: clouds of denser jelly drifting slowly through it and pale veins where it folds (the owner's call),
 * fixed to the shell and moving slowly.
 */
const SHELL_FRAG = /* glsl */ `${BODYU} uniform float uA, uSeed, uThick; varying vec3 vN; varying vec3 vV; varying vec3 vO; ${NOISE} ${SPECK}
void main() {
  vec3 N = normalize(vN), Vv = normalize(vV); float f = 1.0 - abs(dot(N, Vv));
  vec3 c = mix(uBody, uShade, 0.25 + 0.2 * uThick); c = mix(c, uRim, pow(f, 2.2) * 0.8);
  vec3 Ld = normalize(vec3(-0.5, 0.8, 0.6)); float sp = pow(max(dot(reflect(-Ld, N), Vv), 0.0), uGlossP) * uGlossK;
  vec2 sq = vec2(atan(vO.z, vO.x) * 1.6, vO.y * 2.4); c = mix(c, mix(uSpec, uRim, 0.25), specks(sq, uSeed) * uSpeck * (1.0 - f));
  c = mix(c, uSpec, clamp(sp, 0.0, 1.0)); c = mix(c, uSpec, pow(f, 5.0) * 0.3 * uTrans);
  float a = (mix(0.9, mix(0.12 + 0.4 * uThick, 0.92, pow(f, 1.5)), uTrans) + sp) * uA;
  float cl = smoothstep(0.42, 0.7, fbm(vO * 2.3 + vec3(uSeed, uTime * 0.22, uSeed * 0.5)));
  float vein = smoothstep(0.07, 0.0, abs(fbm(vO * 2.6 + vec3(uSeed + 3.0, -uTime * 0.18, 1.0)) - 0.5)) * (1.0 - f * 0.6);
  c = mix(c, uShade, cl * 0.5); c = mix(c, uRim, cl * cl * 0.2); c = mix(c, mix(uBody, uSpec, 0.6), vein * 0.35);
  a += (cl * 0.22 + vein * 0.1) * uA;
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
${END}`;
const sphere = new THREE.SphereGeometry(1, 40, 28);

export type Shell = THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
/** A shell of jelly, hidden until used. */
export function shell(kit: Kit): Shell {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    uniforms: {
      ...bodyU(GOO, JELLY),
      uA: { value: 0 },
      uSeed: { value: 0 },
      uQ: { value: 0.07 },
      uDent: { value: new THREE.Vector3(0, 0, 1) },
      uDentK: { value: 0 },
      uThick: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
  });
  const m = new THREE.Mesh(sphere, mat);
  m.renderOrder = 8;
  m.visible = false;
  kit.group.add(m);
  return m;
}

// ---------- the crown of a landing ----------

/** An open wall of jelly thrown up where he lands: it flares outward as it rises, its top lobed into points. */
const CROWN_VERT = /* glsl */ `uniform float uTime, uSeed, uFlare; varying vec3 vN; varying vec3 vV; varying float vY; varying float vAng; ${NOISE}
void main() {
  vec3 p = position; float y = p.y; vAng = atan(p.z, p.x);
  float w = 1.0 + uFlare * y * y + (noise(vec3(vAng * 3.0, y * 2.0, uSeed + uTime * 2.0)) - 0.5) * 0.12 * y; p.xz *= w; vY = y;
  vec3 n = normalize(vec3(position.x, -uFlare * y * 0.8, position.z));
  vN = normalize(normalMatrix * n); vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
}`;
/**
 * Thin and clear in its middle, a rim in his cobalt and a highlight along its top; uBreak tears it into holes as it
 * falls. It fades toward its foot, so nothing reads as lying on the floor (the owner's call: no marks where he lands).
 */
const CROWN_FRAG = /* glsl */ `${BODYU} uniform float uA, uSeed, uBreak; varying vec3 vN; varying vec3 vV; varying float vY; varying float vAng; ${NOISE}
void main() {
  float top = 1.0 - 0.42 * noise(vec3(vAng * 4.0, uSeed, 0.0)) - 0.2 * noise(vec3(vAng * 11.0, uSeed + 5.0, 0.0));
  if (vY > top) discard;
  if (noise(vec3(vAng * 6.0, vY * 4.0, uSeed + 2.0)) < uBreak * (0.6 + 0.6 * vY)) discard;
  vec3 N = normalize(vN), Vv = normalize(vV); float f = 1.0 - abs(dot(N, Vv));
  vec3 c = mix(uBody, uShade, 0.35); c = mix(c, uRim, pow(f, 2.0) * 0.7);
  float edge = smoothstep(top - 0.12, top, vY); c = mix(c, uSpec, edge * 0.6 * min(1.0, uGlossK));
  vec3 Ld = normalize(vec3(-0.5, 0.8, 0.6)); float sp = pow(max(dot(reflect(-Ld, N), Vv), 0.0), uGlossP) * uGlossK; c = mix(c, uSpec, clamp(sp, 0.0, 1.0));
  float a = (mix(0.9, mix(0.3, 0.85, pow(f, 1.2)), uTrans) + edge * 0.3 + sp) * uA * smoothstep(0.0, 0.3, vY);
  gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
${END}`;
const wall = new THREE.CylinderGeometry(1, 1, 1, 72, 10, true).translate(0, 0.5, 0);

export type Crown = THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
/** A crown of jelly, hidden until used. */
export function crown(kit: Kit): Crown {
  const mat = new THREE.ShaderMaterial({
    vertexShader: CROWN_VERT,
    fragmentShader: CROWN_FRAG,
    uniforms: { ...bodyU(GOO, JELLY), uA: { value: 0 }, uSeed: { value: 0 }, uBreak: { value: 0 }, uFlare: { value: 0.5 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(wall, mat);
  m.renderOrder = 8;
  m.visible = false;
  kit.group.add(m);
  return m;
}

// ---------- the Bog ----------

const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main() { vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/**
 * His jelly over the floor, spreading to uR (of the unit disc), drying (uDry): lighter and clean (the owner's call),
 * soft patches of pale mud in it, pale swirls on its film turning slowly; no outline: its edge is lobed and bayed by
 * noise, a little deeper just inside it and a broken wet lip, then it simply fades out.
 */
const BOG_FRAG = /* glsl */ `${BODYU} uniform float uR, uA, uSeed, uDry; uniform vec3 uMud, uMudD; varying vec3 vL; ${NOISE}
void main() {
  vec2 p = vL.xz; float r = length(p); vec2 dir = r > 1e-4 ? p / r : vec2(1.0, 0.0);
  float R = max(uR * (1.0 - 0.25 * uDry), 1e-3);
  float d = r / R + (fbm(vec3(dir * 1.7, uSeed)) - 0.5) * 0.55 + (fbm(vec3(p * 1.6, uSeed + 4.0)) - 0.5) * 0.35;
  float body = smoothstep(0.93, 0.885, d); if (body < 0.01) discard;
  float ang = uTime * 0.05; vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p;
  float mudP = smoothstep(0.45, 0.72, fbm(vec3(p * 1.1, uSeed + 1.0)));
  vec3 mud = mix(uMudD, uMud, fbm(vec3(p * 3.0, uSeed + 2.0)));
  float m = fbm(vec3(q * 1.9, uSeed + uTime * 0.06)); float ridge = smoothstep(0.05, 0.0, abs(m - 0.55));
  float wet = 1.0 - uDry;
  vec3 c = mix(uBody, uShade, 0.42 + 0.22 * smoothstep(0.4, 0.7, m));
  c = mix(c, mud, mudP * 0.4);
  c = mix(c, mix(uBody, uSpec, 0.5), ridge * 0.45 * min(1.0, uGlossK) * wet);
  float lip = smoothstep(0.1, 0.0, abs(d - 0.8)) * smoothstep(0.35, 0.6, fbm(vec3(p * 2.4, uSeed + 6.0)));
  c = mix(c, uShade, smoothstep(0.7, 0.9, d) * 0.25); c = mix(c, uSpec, lip * 0.35 * wet);
  c = mix(c, mix(mud, uBody, 0.55), uDry * 0.6);
  gl_FragColor = vec4(c, body * uA * mix(0.74, 0.88, mudP) * (1.0 - 0.3 * uDry));
${END}`;
/** The Bog's disc (m): its unit radius is scaled by the bog's own radius; drawn a little wider, the edge's lobes. */
const BOG_DISC = 1.15;
const bogGeo = new THREE.PlaneGeometry(2 * BOG_DISC, 2 * BOG_DISC).rotateX(-Math.PI / 2);

export type Bog = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
/** A bog lying on the floor, hidden until used. */
export function bog(kit: Kit): Bog {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: BOG_FRAG,
    uniforms: {
      ...bodyU(GOO, JELLY),
      uR: { value: 0 },
      uA: { value: 0 },
      uSeed: { value: 0 },
      uDry: { value: 0 },
      uMud: { value: new THREE.Color(MUD.light) },
      uMudD: { value: new THREE.Color(MUD.base) },
    },
    transparent: true,
    depthWrite: false,
  });
  const m = new THREE.Mesh(bogGeo, mat);
  m.renderOrder = 1;
  m.visible = false;
  kit.group.add(m);
  return m;
}

// ---------- Big Gulp's tongue: a ribbon along any curve ----------

/** Each point of the curve carries its tangent and width; the ribbon turns its face to the camera in the shader. */
const ROPE_VERT = /* glsl */ `attribute vec3 aTan; attribute float aW; varying vec2 vUv; varying float vW;
void main() {
  vUv = uv; vW = 1.0; vec3 c = position; vec3 s = normalize(cross(normalize(aTan), normalize(cameraPosition - c)));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + s * (uv.x - 0.5) * aW, 1.0);
}`;

const _t = new THREE.Vector3();

/** A ribbon of up to `max` points, shaded as his tongue: set(points, n, width(u)) lays it along the first n. */
export class Rope {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pos: Float32Array;
  private readonly tan: Float32Array;
  private readonly w: Float32Array;
  private readonly uv: Float32Array;

  constructor(kit: Kit, private readonly max: number) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 6);
    this.tan = new Float32Array(max * 6);
    this.w = new Float32Array(max * 2);
    this.uv = new Float32Array(max * 4);
    const idx: number[] = [];
    for (let i = 0; i < max - 1; i++) {
      const a = 2 * i;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    for (let i = 0; i < max; i++) this.uv[i * 4 + 2] = 1;
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aTan", new THREE.BufferAttribute(this.tan, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aW", new THREE.BufferAttribute(this.w, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      vertexShader: ROPE_VERT,
      fragmentShader: TUBE_FRAG,
      uniforms: { ...bodyU(TONGUE, ROPE_LOOK), uAlpha: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
    kit.group.add(this.mesh);
  }

  set(pts: readonly THREE.Vector3[], count: number, width: (u: number) => number): void {
    const n = Math.min(this.max, count, pts.length);
    if (n < 2) {
      this.mesh.visible = false;
      return;
    }
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      _t.copy(pts[Math.min(n - 1, i + 1)]!).sub(pts[Math.max(0, i - 1)]!);
      const k = i / (n - 1);
      const wd = width(k);
      for (let j = 0; j < 2; j++) {
        const o = (2 * i + j) * 3;
        this.pos[o] = p.x;
        this.pos[o + 1] = p.y;
        this.pos[o + 2] = p.z;
        this.tan[o] = _t.x;
        this.tan[o + 1] = _t.y;
        this.tan[o + 2] = _t.z;
        this.w[2 * i + j] = wd;
        this.uv[(2 * i + j) * 2 + 1] = k;
      }
    }
    const g = this.mesh.geometry;
    for (const a of ["position", "aTan", "aW", "uv"]) {
      const at = g.attributes[a] as THREE.BufferAttribute;
      at.clearUpdateRanges();
      at.addUpdateRange(0, n * 2 * at.itemSize);
      at.needsUpdate = true;
    }
    g.setDrawRange(0, (n - 1) * 6);
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  set time(t: number) {
    this.mesh.material.uniforms.uTime!.value = t;
  }
}

/** Every material here whose noise runs on the view's time. */
export function timeOf(m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>, t: number): void {
  const u = m.material.uniforms.uTime;
  if (u) u.value = t;
}
