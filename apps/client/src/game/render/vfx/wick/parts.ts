// Tenebra's parts (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/wick.js, take «Воск»): her
// palettes (her flame, the wax she is made of), the shaders, and the instanced quads every part of the same kind is
// drawn with in one call (docs/PERFORMANCE.md §2). Beside them the thread of heat off a shot (pooled) and the pool of
// wax a burst leaves round the feet, made once and shown while in use, never per hit.
// Light, not ink: her flame is additive glow; wax is a body (drops, spots, pools) in normal blend, lit from the upper
// left with one highlight; nothing flickers.

import * as THREE from "three";
import { HOT, NOISE, type Kit } from "../kit.ts";

// ---------- the palettes ----------

/** A palette: white-hot, the step to the main colour, main, deep (where light dies), the ink of a dark pass. */
export interface Pal {
  core: THREE.Color;
  yel: THREE.Color;
  mid: THREE.Color;
  edge: THREE.Color;
  dark: THREE.Color;
}
const WHITE = new THREE.Color(1, 1, 1);
/** As the preview builds them: the core is the hot tone a third of the way to white. */
const pal = (hot: string, yel: string, main: string, deep: string, dark: string): Pal => ({
  core: new THREE.Color(hot).lerp(WHITE, 0.35),
  yel: new THREE.Color(yel),
  mid: new THREE.Color(main),
  edge: new THREE.Color(deep),
  dark: new THREE.Color(dark),
});

/** Her flame (content: wick.ts, the Hex Candle's colour): ivory, pale amber, amber, a burnt orange, tallow-dark. */
export const FLAME = pal("#fff6dc", "#ffdf9e", "#ffb347", "#c4661f", "#2a1d12");
/** Her wax (content: wick.ts, the Drip's colour): white, the amber of hot wax, ivory, an old-tallow shade, soot. */
export const WAX = pal("#fffaf0", "#ffc66e", "#f3e3b3", "#a88a55", "#3d3420");

/**
 * Her flame's own colours, as candleFlames.ts builds them from the colour it is lit in (the flames on her model and
 * over a doomed head): a hot heart, the middle a little toward white, a deeper edge, a halo between.
 */
const LIT = new THREE.Color("#ffb347");
const F_MID = LIT.clone().lerp(WHITE, 0.3);
const F_EDGE = LIT.clone().multiply(new THREE.Color(1, 0.77, 0.6));
const F_HALO = LIT.clone().lerp(F_EDGE, 0.5);

const toRgb = (c: string): [number, number, number] => {
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};
/** Particle colours, converted once. */
export const RGBS = { hot: toRgb("#fff6dc"), deep: toRgb("#c4661f"), wax: toRgb("#f3e3b3"), waxDeep: toRgb("#a88a55") };

/** A palette as uniforms for palCol (a material owns its uniforms; the colours are never changed). */
const palU = (p: Pal): Record<string, THREE.IUniform> => ({
  uCore: { value: p.core.clone() },
  uYel: { value: p.yel.clone() },
  uMid: { value: p.mid.clone() },
  uEdge: { value: p.edge.clone() },
  uDark: { value: p.dark.clone() },
});

/** The height shots fly at (Fx draws projectiles there) and her hand's. */
export const SHOT_Y = 1.15;

// ---------- GLSL ----------

const PALU = /* glsl */ `uniform vec3 uCore, uYel, uMid, uEdge, uDark;`;
const PALCOL = /* glsl */ `
vec3 palCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;
const HEAD = `${PALU}\n${NOISE}\n${PALCOL}`;
const END = /* glsl */ `
  #include <colorspace_fragment>
}`;
const VARY = /* glsl */ `varying vec2 vUv; varying float vA; varying float vT; varying float vS; varying float vE;`;

/** A quad along its instance's z axis, turned about it to face the camera; vE its width over its length. */
const AX_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
  float W = length(M[0].xyz); vE = W / max(L, 1e-4); vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  vec3 p = c + d * (uv.y - 0.5) * L + side * (uv.x - 0.5) * W;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/**
 * A quad facing the camera (x and y columns its size), turned on the screen by vS; its z column carries one more
 * number (vE: a ring's width, a flame's flare). uAnchor: where in the quad its point is (a flame stands on its wick).
 */
const BB_VERT = /* glsl */ `${VARY} uniform vec2 uAnchor;
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec2 S = vec2(length(M[0].xyz), length(M[1].xyz)); vE = length(M[2].xyz);
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 q = (uv - uAnchor) * S; float cs = cos(vS), sn = sin(vS); q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + R * q.x + U * q.y, 1.0);
}`;
/** Lying on the floor: centre, size, turned by vS. */
const SPOT_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b; vE = 1.0;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; float S = length(M[0].xyz);
  vec2 q = (uv - 0.5) * S; float cs = cos(vS), sn = sin(vS); q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + vec3(q.x, 0.0, q.y), 1.0);
}`;
/** A soft round glow with a hot heart (vT: how hot). */
const GLOW_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
  float v = (exp(-r2 * 4.5) * 0.65 + exp(-r2 * 26.0) * (0.5 + vT)) * smoothstep(1.0, 0.75, sqrt(r2)) * vA;
  gl_FragColor = vec4(palCol(v * 1.25 + vT * 0.35) * v * uGain, 1.0);
${END}`;
/** A thin ring in the air (vE its line's width, in the quad's half-size). */
const RING_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q);
  float v = (exp(-pow((r - 0.86) / max(vE, 0.01), 2.0)) + smoothstep(0.86, 0.2, r) * 0.06) * vA;
  gl_FragColor = vec4(palCol(v * 1.2 + vT * 0.4) * v * uGain, 1.0);
${END}`;
/** An ember: a hot thread in a soft halo, along its flight. */
const STREAK_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
  float halo = exp(-r2 * 3.2) * smoothstep(1.0, 0.6, sqrt(r2)); float thread = exp(-(q.x * q.x * 60.0 + q.y * q.y * 2.5));
  float v = (halo * 0.4 + thread * (0.9 + vT)) * vA;
  gl_FragColor = vec4(palCol(v * 1.5 + vT * 0.4) * v * uGain, 1.0);
${END}`;
/**
 * Her flame (candleFlames.ts's, as approved): a teardrop round at the wick and drawn to a point, swaying by noise that
 * rises up it, an ivory heart, a soft halo round the wick. The quad's point is the wick (uAnchor 0.5, 0.22); vT its
 * seed, vE how far it is flared (1 as it burns; more: wider and hotter for a moment).
 */
const FLAME_FRAG = /* glsl */ `uniform float uGain, uTime; uniform vec3 uFHot, uFMid, uFEdge, uFHalo;
${HEAD}
${VARY}
void main() {
  float fl = max(vE, 1.0);
  float y = (vUv.y - 0.22) / 0.74; float xs = (vUv.x - 0.5) / 0.74; float x = xs * 2.35 * fl / (0.6 + 0.4 * fl);
  x -= (noise(vec3(y * 2.6 - uTime * 2.2, vT * 7.31, 0.0)) - 0.5) * 0.22 * smoothstep(0.1, 1.0, y);
  float w = 0.42 * pow(clamp(y / 0.28, 0.0, 1.0), 0.5) * pow(clamp((1.0 - y) / 0.72, 0.0, 1.0), 1.25);
  float d = abs(x) / max(w, 1e-3);
  float body = (1.0 - smoothstep(0.55, 1.0, d)) * smoothstep(0.0, 0.06, y) * step(y, 1.0);
  float core = (1.0 - smoothstep(0.0, 0.55, d)) * (1.0 - smoothstep(0.15, 0.6 + 0.15 * (fl - 1.0), y));
  float r = length(vec2(vUv.x - 0.5, vUv.y - 0.22)) / 0.34; float halo = pow(max(0.0, 1.0 - r), 2.2) * 0.55 * (0.7 + 0.3 * fl);
  vec3 c = mix(mix(uFEdge, uFMid, smoothstep(0.0, 0.8, 1.0 - d)), uFHot, core);
  gl_FragColor = vec4((c * body * 1.4 + uFHalo * halo) * vA * uGain, 1.0);
${END}`;
/**
 * A drop of wax along its flight (its head at the front): lit as a body from the upper left, a highlight on the head;
 * vT how hot it is (an amber edge). Normal blend.
 */
const DROP_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 p = vec2((vUv.x - 0.5) * vE, vUv.y - 0.5); float r = 0.5 * vE * 0.92; float hc = 0.5 - r; float dist;
  if (p.y >= hc) dist = length(p - vec2(0.0, hc)) / r;
  else { float t = clamp((p.y + 0.5) / (hc + 0.5), 0.0, 1.0); dist = abs(p.x) / max(r * pow(t, 0.85), 1e-4); }
  float a = (1.0 - smoothstep(0.78, 1.0, dist)) * vA; if (a < 0.01) discard;
  vec2 q = (p - vec2(0.0, hc)) / r;
  vec3 c = mix(uEdge, uMid, clamp(0.62 - 0.4 * q.x + 0.2 * q.y, 0.0, 1.0));
  c = mix(c, uYel, smoothstep(0.45, 0.95, dist) * vT * 0.9 + vT * 0.2);
  vec2 h = q - vec2(-0.32, 0.3); c = mix(c, uCore, exp(-dot(h, h) * 16.0) * 0.95);
  gl_FragColor = vec4(c, a);
${END}`;
/** A spot of wax on the floor: a blob with a soft, uneven edge, amber while hot (vT), setting to ivory. Normal blend. */
const SPOT_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q); float n = noise(vec3(q * 2.2, vS * 3.1));
  float a = (1.0 - smoothstep(0.62, 0.95, r + (n - 0.5) * 0.35)) * vA; if (a < 0.01) discard;
  vec3 c = mix(uEdge, uMid, 0.55 + 0.45 * smoothstep(0.7, 0.1, r)); c = mix(c, uYel, vT * smoothstep(0.9, 0.2, r));
  vec2 h = q - vec2(-0.25, 0.25); c = mix(c, uCore, exp(-dot(h, h) * 14.0) * 0.6);
  gl_FragColor = vec4(c, a * 0.95);
${END}`;

// ---------- instanced quads ----------

export type QuadKind = "glow" | "ring" | "streak" | "flame" | "flameAx" | "drop" | "spot";
const QUAD: Record<QuadKind, { vert: string; frag: string; normal?: boolean; anchor?: readonly [number, number] }> = {
  glow: { vert: BB_VERT, frag: GLOW_FRAG },
  ring: { vert: BB_VERT, frag: RING_FRAG },
  streak: { vert: AX_VERT, frag: STREAK_FRAG },
  flame: { vert: BB_VERT, frag: FLAME_FRAG, anchor: [0.5, 0.22] },
  flameAx: { vert: AX_VERT, frag: FLAME_FRAG },
  drop: { vert: AX_VERT, frag: DROP_FRAG, normal: true },
  spot: { vert: SPOT_VERT, frag: SPOT_FRAG, normal: true },
};

const ZZ = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q0 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const quad = new THREE.PlaneGeometry(1, 1);

/**
 * Every quad of one kind and palette this frame: begin(), bb(…) or ax(…) for each, end(). One draw call whatever their
 * number, none when there is nothing to draw, and only what was written is uploaded.
 */
export class Quads {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly tint: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(
    kit: Kit,
    kind: QuadKind,
    private readonly max: number,
    p: Pal,
    o: { gain?: number; order?: number } = {},
  ) {
    const q = QUAD[kind];
    const mat = new THREE.ShaderMaterial({
      vertexShader: q.vert,
      fragmentShader: q.frag,
      uniforms: {
        ...palU(p),
        uGain: { value: o.gain ?? 1 },
        uTime: { value: 0 },
        uAnchor: { value: new THREE.Vector2(...(q.anchor ?? [0.5, 0.5])) },
        uFHot: { value: HOT.clone() },
        uFMid: { value: F_MID.clone() },
        uFEdge: { value: F_EDGE.clone() },
        uFHalo: { value: F_HALO.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: q.normal ? THREE.NormalBlending : THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(quad, mat, max);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor = this.tint;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.renderOrder = o.order ?? 3;
    kit.group.add(this.mesh);
  }

  /** A flame's sway runs on the view's time. */
  set time(t: number) {
    this.mesh.material.uniforms.uTime!.value = t;
  }

  begin(): void {
    this.n = 0;
  }

  /** Facing the camera: centre, size (m; `h` its height when not square), alpha, heat, turn on the screen (rad), one more number. */
  bb(c: THREE.Vector3, size: number, a = 1, t = 0, rot = 0, ex = 1, h = size): void {
    if (this.n >= this.max || size < 0.005 || a < 0.004) return;
    _m.compose(c, _q0, _s.set(size, h, ex));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, rot);
    this.n++;
  }

  /** Along an axis: centre, direction, length, width (m), alpha, heat, one more number (vS). */
  ax(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a = 1, t = 0, s = 0): void {
    if (this.n >= this.max || len < 0.005 || a < 0.004) return;
    if (_d.copy(dir).lengthSq() < 1e-8) _d.copy(ZZ);
    _q.setFromUnitVectors(ZZ, _d.normalize());
    _m.compose(c, _q, _s.set(w, 1, len));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, s);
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

// ---------- the thread of heat off a shot ----------

/** A camera-facing strip from uHead back along uDir for uLen m, uW wide, widening behind; uRise lifts its older part. */
const STRIP_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW, uRise;
varying vec2 vUv;
void main() {
  vUv = uv; float u = 1.0 - uv.y; vec3 c = uHead - uDir * u * uLen; c.y += u * u * uRise;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * uW * (0.5 + 0.9 * u), 1.0);
}`;
/** A thin thread of tallow smoke, its noise pinned to the path (uDist), widening and thinning as it rises. Normal blend. */
const SMOKE_FRAG = /* glsl */ `uniform float uGain, uFade, uDist, uLen, uTime; uniform vec3 uCol;
${HEAD}
varying vec2 vUv;
void main() {
  float u = 1.0 - vUv.y; float x = (vUv.x - 0.5) * 2.0; float s = uDist - u * uLen;
  float wob = (noise(vec3(s * 1.7, uTime * 0.6, 0.0)) - 0.5) * 0.8 * u;
  float n = fbm(vec3(s * 2.2, x * 1.5, uTime * 0.4));
  float v = exp(-pow((x - wob) / (0.28 + 0.5 * u), 2.0)) * (0.55 + 0.7 * n) * pow(1.0 - u, 1.3) * smoothstep(0.0, 0.12, u);
  gl_FragColor = vec4(uCol, clamp(v * uGain * uFade, 0.0, 1.0));
${END}`;

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
const stripGeo = new THREE.PlaneGeometry(1, 1, 2, 32);
/** The thread's look (preview «Воск»): width (m), how dark, how far its older part rises (m), its colour. */
const HEAT = { w: 0.22, gain: 0.32, rise: 0.35, col: "#6e5a3e" };

/** A pool of heat threads: one is taken for a shot in flight and given back when it has drawn back in. */
export class Heat {
  private readonly free: Strip[] = [];
  private readonly used = new Set<Strip>();

  constructor(private readonly kit: Kit) {}

  take(): Strip {
    const s =
      this.free.pop() ??
      (() => {
        const mat = new THREE.ShaderMaterial({
          vertexShader: STRIP_VERT,
          fragmentShader: SMOKE_FRAG,
          uniforms: {
            ...palU(WAX),
            uHead: { value: new THREE.Vector3() },
            uDir: { value: new THREE.Vector3(0, 0, 1) },
            uLen: { value: 0.01 },
            uW: { value: HEAT.w },
            uRise: { value: HEAT.rise },
            uGain: { value: HEAT.gain },
            uFade: { value: 1 },
            uDist: { value: 0 },
            uTime: { value: 0 },
            uCol: { value: new THREE.Color(HEAT.col) },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const m = new THREE.Mesh(stripGeo, mat);
        // Its vertices are placed in the shader: the geometry's own bounds mean nothing.
        m.frustumCulled = false;
        m.renderOrder = 2;
        return m;
      })();
    this.kit.group.add(s);
    this.used.add(s);
    return s;
  }

  give(s: Strip): void {
    this.kit.group.remove(s);
    this.used.delete(s);
    this.free.push(s);
  }

  set time(t: number) {
    for (const s of this.used) s.material.uniforms.uTime!.value = t;
  }
}

/** Points a strip: head, unit direction of flight, length shown, distance travelled, how dark (0..1). */
export function aimStrip(s: Strip, head: THREE.Vector3, dir: THREE.Vector3, len: number, dist: number, fade: number): void {
  const u = s.material.uniforms;
  (u.uHead!.value as THREE.Vector3).copy(head);
  (u.uDir!.value as THREE.Vector3).copy(dir);
  u.uLen!.value = Math.max(0.01, len);
  u.uDist!.value = dist;
  u.uFade!.value = fade;
}

// ---------- a pool of wax on the floor ----------

const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main() { vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Wax spreading to uR (of the unit disc): an uneven rim, a highlight, amber setting to ivory (uHeat). Normal blend. */
const POOL_FRAG = /* glsl */ `uniform float uR, uHeat, uA, uSeed;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xz; float r = length(p); float n = fbm(vec3(p * 2.4, uSeed));
  float e = r + (n - 0.5) * 0.35 * uR;
  float a = (1.0 - smoothstep(uR * 0.82, uR, e)) * uA; if (a < 0.01) discard;
  vec3 c = mix(uEdge, uMid, 0.55 + 0.45 * smoothstep(uR, 0.0, r)); c = mix(c, uYel, uHeat * smoothstep(uR, 0.0, r));
  vec2 h = p - vec2(-0.2, 0.2) * uR;
  float rim = smoothstep(0.1, 0.0, abs(e - uR * 0.85)) * 0.4;
  c = mix(c, uCore, rim + exp(-dot(h, h) / max(uR * uR * 0.05, 1e-3)) * 0.4);
  gl_FragColor = vec4(c, a * 0.9);
${END}`;
/** A pool's disc (m: its unit radius is scaled by this). */
export const POOL_R = 1.4;
const poolGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export type Pool = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
/** A pool of wax lying on the floor, hidden until used. */
export function pool(kit: Kit): Pool {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: POOL_FRAG,
    uniforms: { ...palU(WAX), uR: { value: 0 }, uHeat: { value: 1 }, uA: { value: 0 }, uSeed: { value: 0 } },
    transparent: true,
    depthWrite: false,
  });
  const m = new THREE.Mesh(poolGeo, mat);
  m.scale.setScalar(POOL_R);
  m.renderOrder = 1;
  m.visible = false;
  kit.group.add(m);
  return m;
}
