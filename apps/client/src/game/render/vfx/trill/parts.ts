// Trill's parts (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/trill.js, take «Восьмая»): his
// palettes, the two notes he plays (an eighth and two beamed eighths, drawn once on a canvas into one atlas), the
// shaders, and the instanced quads every part of the same kind is drawn with in one call (docs/PERFORMANCE.md §2).
// Beside them what follows a shot (the stave and its halo, pooled), the band of the stave round a body and the print
// on a wall, made once and shown while in use, never per hit.
// Light, not ink: additive glow, no bands, nothing that flickers. What a status's colour is drawn in is normal blend:
// a pale colour added as light burns to white on the arena's pale floor.

import * as THREE from "three";
import { STATUSES } from "@smash/content";
import { TAU, shareTexture, type RGB } from "../../gfx.ts";
import { NOISE, type Kit } from "../kit.ts";

// ---------- the palettes ----------

/** A palette of his light: white-hot, the step to the main colour, main, deep (where light dies), the ink of a dark pass. */
export interface Pal {
  core: THREE.Color;
  yel: THREE.Color;
  mid: THREE.Color;
  edge: THREE.Color;
  dark: THREE.Color;
}
const WHITE = new THREE.Color(1, 1, 1);
/** As the preview builds them: the core is the hot tone a third of the way to white; `yel`, when not given, between hot and main. */
const pal = (hot: string, main: string, deep: string, dark: string, yel?: string): Pal => ({
  core: new THREE.Color(hot).lerp(WHITE, 0.35),
  yel: yel ? new THREE.Color(yel) : new THREE.Color(hot).lerp(new THREE.Color(main), 0.45),
  mid: new THREE.Color(main),
  edge: new THREE.Color(deep),
  dark: new THREE.Color(dark),
});

/** His own light: ivory, lilac, his violet (content: trill.ts, the Note's glow), a deep violet, black-violet. */
export const OWN = pal("#fff6ea", "#9b5cff", "#4a22a8", "#140a26", "#d9c4ff");
/** The rosin of his bow and the rose gold of his metal: hot cores, the flash of a strike (the Note's core colour). */
export const ROSIN = pal("#fffaf0", "#f3e2a8", "#c98f6b", "#2a1a10");
/**
 * The statuses the Note's time reads as (statuses.ts, their colours): lento on an enemy (its cooldowns later), tempo
 * on a friend (theirs sooner). The main tone is the status's own; the others were set round it in the preview.
 */
export const LENTO = pal("#dce7f2", STATUSES.lento.color, "#2f465f", "#0e1620", "#8eabc8");
export const TEMPO = pal("#f4e8ff", STATUSES.tempo.color, "#6a2fc4", "#1a0b30", "#c99bff");

export type PalKey = "own" | "lento" | "tempo";
export const PALS: Record<PalKey, Pal> = { own: OWN, lento: LENTO, tempo: TEMPO };

const toRgb = (c: string): RGB => {
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};
/** Particle colours, converted once. */
export const RGBS = {
  hot: toRgb("#fff6ea"),
  main: toRgb("#9b5cff"),
  rosinHot: toRgb("#fffaf0"),
  rosinDeep: toRgb("#c98f6b"),
  dust: toRgb("#d8c8a6"),
  dustDeep: toRgb("#8f7f66"),
  lentoHot: toRgb("#dce7f2"),
  lento: toRgb(STATUSES.lento.color),
  tempoHot: toRgb("#f4e8ff"),
  tempo: toRgb(STATUSES.tempo.color),
};

/** A palette as uniforms for palCol (a material owns its uniforms; the colours are never changed). */
const palU = (p: Pal, under = 0): Record<string, THREE.IUniform> => ({
  uCore: { value: p.core.clone() },
  uYel: { value: p.yel.clone() },
  uMid: { value: p.mid.clone() },
  uEdge: { value: p.edge.clone() },
  uDark: { value: p.dark.clone() },
  uUnder: { value: under },
});

/** The height shots fly at (Fx draws projectiles there) and the height of a body's chest. */
export const SHOT_Y = 1.15;

// ---------- GLSL ----------

const PALU = /* glsl */ `uniform vec3 uCore, uYel, uMid, uEdge, uDark; uniform float uUnder;`;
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

/** A quad along its instance's z axis (as long as the z column, as wide as the x column), turned about it to face the camera. */
const AX_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b; vE = 1.0;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
  float W = length(M[0].xyz); vec3 side = normalize(cross(d, normalize(cameraPosition - c)));
  vec3 p = c + d * (uv.y - 0.5) * L + side * (uv.x - 0.5) * W;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
/**
 * A quad facing the camera (x and y columns its size), turned on the screen by instanceColor.b; its z column carries
 * one more number (vE: a ring's width, a note's cell in the atlas). instanceColor: r alpha, g heat, b the turn.
 */
const BB_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec2 S = vec2(length(M[0].xyz), length(M[1].xyz)); vE = length(M[2].xyz);
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 q = (uv - 0.5) * S; float cs = cos(vS), sn = sin(vS); q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + R * q.x + U * q.y, 1.0);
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
/**
 * A ring of sound: a thin bright line (vE its width, in the quad's half-size) and a faint fill inside it. uSolid: in
 * normal blend as the palette's own colour (a status's colour must read as that colour on the pale floor).
 */
const RING_FRAG = /* glsl */ `uniform float uGain, uSolid;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q);
  float line = exp(-pow((r - 0.86) / max(vE, 0.01), 2.0)); float fill = smoothstep(0.86, 0.2, r) * 0.08;
  float v = (line + fill) * vA;
  if (uSolid > 0.5) gl_FragColor = vec4(mix(uMid, uYel, line * 0.5), clamp(line * vA * uGain, 0.0, 1.0));
  else gl_FragColor = vec4(palCol(v * 1.2 + vT * 0.4) * v * uGain, 1.0);
${END}`;
/** A note's cell in the atlas: vE 1 the eighth, 2 the pair. */
const CELL = /* glsl */ `vec2((vUv.x + floor(vE + 0.5) - 1.0) * 0.5, vUv.y)`;
/** The note as drawn (normal blend); vT flashes it to hot; uRemap maps the drawing's light onto the palette (a status's notes). */
const NOTE_FRAG = /* glsl */ `uniform sampler2D uMap; uniform float uRemap;
${HEAD}
${VARY}
void main() {
  vec4 tx = texture2D(uMap, ${CELL}); float a = tx.a * vA; if (a < 0.01) discard;
  float L = dot(tx.rgb, vec3(0.3, 0.59, 0.11));
  vec3 re = mix(uDark, uEdge, smoothstep(0.0, 0.22, L)); re = mix(re, uMid, smoothstep(0.2, 0.5, L)); re = mix(re, uCore, smoothstep(0.6, 0.95, L));
  gl_FragColor = vec4(mix(mix(tx.rgb, re, uRemap), uCore, vT), a);
${END}`;
/** The glow behind a note (its blurred shape); uSolid: a soft halo of a status's colour in normal blend. */
const NOTE_GLOW_FRAG = /* glsl */ `uniform sampler2D uMap; uniform float uGain, uSolid;
${HEAD}
${VARY}
void main() {
  float a = texture2D(uMap, ${CELL}).a * vA;
  if (uSolid > 0.5) gl_FragColor = vec4(mix(uEdge, uMid, 0.55 + 0.45 * a), clamp(a * 0.6 * uGain, 0.0, 1.0));
  else gl_FragColor = vec4(palCol(a * 1.1 + vT * 0.6) * a * uGain, 1.0);
${END}`;
/** A spark of a strike: a halo along its axis with a hot thread through it. */
const STREAK_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r2 = dot(q, q);
  float halo = exp(-r2 * 3.2) * smoothstep(1.0, 0.6, sqrt(r2)); float thread = exp(-(q.x * q.x * 60.0 + q.y * q.y * 2.5));
  float v = (halo * 0.45 + thread * (0.9 + vT)) * vA;
  gl_FragColor = vec4(palCol(v * 1.5 + vT * 0.4) * v * uGain, 1.0);
${END}`;

// ---------- the notes he plays ----------

/** An eighth note and two beamed eighths, drawn in a 256-px cell. */
const SHAPES: readonly ((g: CanvasRenderingContext2D) => void)[] = [
  (g) => {
    g.beginPath();
    g.ellipse(104, 196, 42, 29, -0.45, 0, TAU);
    g.fill();
    g.fillRect(134, 50, 14, 148);
    g.beginPath();
    g.moveTo(134, 50);
    g.bezierCurveTo(150, 96, 218, 104, 196, 182);
    g.bezierCurveTo(194, 134, 168, 118, 148, 112);
    g.closePath();
    g.fill();
  },
  (g) => {
    g.beginPath();
    g.ellipse(72, 202, 36, 25, -0.45, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(184, 180, 36, 25, -0.45, 0, TAU);
    g.fill();
    g.fillRect(96, 72, 12, 132);
    g.fillRect(208, 50, 12, 132);
    g.beginPath();
    g.moveTo(96, 72);
    g.lineTo(220, 48);
    g.lineTo(220, 80);
    g.lineTo(96, 104);
    g.closePath();
    g.fill();
  },
];
const CELL_PX = 256;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** The shape's inner edge as a soft line of colour: the shape minus a blurred, shifted copy of itself. */
function rim(shape: (g: CanvasRenderingContext2D) => void, col: string, blur: number, shrink: number): HTMLCanvasElement {
  const [c, g] = canvas(CELL_PX, CELL_PX);
  g.fillStyle = col;
  shape(g);
  g.globalCompositeOperation = "destination-out";
  g.filter = `blur(${blur}px)`;
  g.translate(shrink, -shrink);
  g.fillStyle = "#000";
  shape(g);
  return c;
}

/** A note as his chitin: glossy black-violet, a rosin light along its inner edge, a highlight on each head. */
function paintNote(g: CanvasRenderingContext2D, i: number): void {
  const shape = SHAPES[i]!;
  const gr = g.createLinearGradient(0, 40, 0, 230);
  gr.addColorStop(0, "#7d52e6");
  gr.addColorStop(0.55, "#4a2390");
  gr.addColorStop(1, "#22103f");
  g.fillStyle = gr;
  shape(g);
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = 0.9;
  g.drawImage(rim(shape, "#ffd9a8", 5, 4), 0, 0);
  g.globalAlpha = 0.85;
  g.fillStyle = "#fff0d6";
  g.filter = "blur(2px)";
  g.beginPath();
  if (i === 0) g.ellipse(96, 184, 20, 8, -0.45, 0, TAU);
  else {
    g.ellipse(66, 191, 16, 6, -0.45, 0, TAU);
    g.ellipse(178, 169, 16, 6, -0.45, 0, TAU);
  }
  g.fill();
}

/** The glow behind a note: a blurred white copy of its shape. */
function paintGlow(g: CanvasRenderingContext2D, i: number): void {
  const shape = SHAPES[i]!;
  g.fillStyle = "#fff";
  g.filter = "blur(14px)";
  shape(g);
  g.filter = "blur(4px)";
  shape(g);
}

/** Both notes side by side in one 512 × 256 texture: every note of a palette in one draw call. */
function atlas(paint: (g: CanvasRenderingContext2D, i: number) => void): THREE.Texture {
  const [c, g] = canvas(CELL_PX * SHAPES.length, CELL_PX);
  for (let i = 0; i < SHAPES.length; i++) {
    const [cell, cg] = canvas(CELL_PX, CELL_PX);
    paint(cg, i);
    g.drawImage(cell, i * CELL_PX, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return shareTexture(t);
}
let notes: { body: THREE.Texture; glow: THREE.Texture } | null = null;
/** Drawn once for the session, when the warm-up first builds the module, and uploaded by it. */
export function noteAtlas(): { body: THREE.Texture; glow: THREE.Texture } {
  return (notes ??= { body: atlas(paintNote), glow: atlas(paintGlow) });
}

// ---------- instanced quads ----------

export type QuadKind = "glow" | "ring" | "note" | "noteGlow" | "streak";
const QUAD: Record<QuadKind, { vert: string; frag: string }> = {
  glow: { vert: BB_VERT, frag: GLOW_FRAG },
  ring: { vert: BB_VERT, frag: RING_FRAG },
  note: { vert: BB_VERT, frag: NOTE_FRAG },
  noteGlow: { vert: BB_VERT, frag: NOTE_GLOW_FRAG },
  streak: { vert: AX_VERT, frag: STREAK_FRAG },
};
export interface QuadOpts {
  gain?: number;
  order?: number;
  /** A status's colour: normal blend, the palette's own colour (rings, a note's halo). */
  solid?: boolean;
  /** A note mapped onto the palette (a status's notes) instead of drawn as painted. */
  remap?: boolean;
}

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
    o: QuadOpts = {},
  ) {
    const map = kind === "note" ? noteAtlas().body : kind === "noteGlow" ? noteAtlas().glow : null;
    const normal = kind === "note" || !!o.solid;
    const mat = new THREE.ShaderMaterial({
      vertexShader: QUAD[kind].vert,
      fragmentShader: QUAD[kind].frag,
      uniforms: { ...palU(p), uMap: { value: map }, uGain: { value: o.gain ?? 1 }, uSolid: { value: o.solid ? 1 : 0 }, uRemap: { value: o.remap ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
      blending: normal ? THREE.NormalBlending : THREE.AdditiveBlending,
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

  begin(): void {
    this.n = 0;
  }

  /** Facing the camera: centre, size (m), alpha, heat, turn on the screen (rad), one more number (a ring's width, a note's cell). */
  bb(c: THREE.Vector3, size: number, a = 1, t = 0, rot = 0, ex = 1): void {
    if (this.n >= this.max || size < 0.005 || a < 0.004) return;
    _m.compose(c, _q0, _s.set(size, size, ex));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, rot);
    this.n++;
  }

  /** Along an axis: centre, direction, length, width (m), alpha, heat. */
  ax(c: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, a = 1, t = 0): void {
    if (this.n >= this.max || len < 0.005 || a < 0.004) return;
    if (_d.copy(dir).lengthSq() < 1e-8) _d.copy(ZZ);
    _q.setFromUnitVectors(ZZ, _d.normalize());
    _m.compose(c, _q, _s.set(w, 1, len));
    this.mesh.setMatrixAt(this.n, _m);
    this.tint.setXYZ(this.n, a, t, 0);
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

// ---------- strips that follow a shot ----------

/** A camera-facing strip from uHead back along uDir for uLen m, uW wide. */
const STRIP_VERT = /* glsl */ `
uniform vec3 uHead, uDir; uniform float uLen, uW;
varying vec2 vUv;
void main() {
  vUv = uv; float u = 1.0 - uv.y; vec3 c = uHead - uDir * u * uLen;
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * uW, 1.0);
}`;
/**
 * The stave: five lines opening behind the note, each with a slow wave pinned to the path (uDist), so the lines lie
 * where they were drawn instead of sliding along with the note.
 */
const STAFF_FRAG = /* glsl */ `uniform float uGain, uFade, uDist, uLen;
${HEAD}
varying vec2 vUv;
void main() {
  float u = 1.0 - vUv.y; float x = (vUv.x - 0.5) * 2.0; float s = uDist - u * uLen;
  float open = 0.35 + 0.65 * smoothstep(0.0, 0.7, u); float v = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i); float y0 = (fi - 2.0) * 0.36 * open; float w = 0.05 * sin(s * 2.4 + fi * 1.7) * u;
    v += exp(-pow((x - y0 - w) / 0.06, 2.0)) * (fi == 2.0 ? 1.15 : 0.85);
  }
  v *= pow(1.0 - u, 1.25) * smoothstep(0.0, 0.06, u);
  gl_FragColor = vec4(palCol(v * 1.15 + 0.15) * v * uGain * uFade, 1.0);
${END}`;
/** A soft violet halo under the stave: a wide glow, no noise. */
const HALO_FRAG = /* glsl */ `uniform float uGain, uFade, uDist, uLen;
${HEAD}
varying vec2 vUv;
void main() {
  float u = 1.0 - vUv.y; float a = abs(vUv.x - 0.5) * 2.0;
  float v = exp(-a * a * 3.5) * pow(1.0 - u, 1.6) * smoothstep(0.0, 0.08, u) * 0.55;
  gl_FragColor = vec4(palCol(v * 1.2) * v * uGain * uFade, 1.0);
${END}`;

export type Strip = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
const stripGeo = new THREE.PlaneGeometry(1, 1, 2, 32);

function strip(frag: string, w: number, gain: number): Strip {
  const mat = new THREE.ShaderMaterial({
    vertexShader: STRIP_VERT,
    fragmentShader: frag,
    uniforms: {
      ...palU(OWN),
      uHead: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector3(0, 0, 1) },
      uLen: { value: 0.01 },
      uW: { value: w },
      uGain: { value: gain },
      uFade: { value: 1 },
      uDist: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(stripGeo, mat);
  // Its vertices are placed in the shader: the geometry's own bounds mean nothing.
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** What follows one note in flight: the stave and the halo under it. Pooled (Trails). */
export interface Trail {
  staff: Strip;
  halo: Strip;
}

/** The trail's look (preview «Восьмая»): widths (m) and gains. */
const STAFF = { w: 0.62, gain: 1.25 };
const HALO = { w: 0.5, gain: 0.9 };

/** A pool of trails: one is taken for a note in flight and given back when it has drawn back in (no material per shot). */
export class Trails {
  private readonly free: Trail[] = [];

  constructor(private readonly kit: Kit) {}

  take(): Trail {
    const t = this.free.pop() ?? { staff: strip(STAFF_FRAG, STAFF.w, STAFF.gain), halo: strip(HALO_FRAG, HALO.w, HALO.gain) };
    this.kit.group.add(t.staff, t.halo);
    return t;
  }

  give(t: Trail): void {
    this.kit.group.remove(t.staff, t.halo);
    this.free.push(t);
  }
}

/** Points a strip: head, unit direction of flight, length shown, distance travelled, how bright (0..1). */
export function aimStrip(s: Strip, head: THREE.Vector3, dir: THREE.Vector3, len: number, dist: number, fade: number): void {
  const u = s.material.uniforms;
  (u.uHead!.value as THREE.Vector3).copy(head);
  (u.uDir!.value as THREE.Vector3).copy(dir);
  u.uLen!.value = Math.max(0.01, len);
  u.uDist!.value = dist;
  u.uFade!.value = fade;
}

// ---------- round a body: the stave as a band ----------

const LOCAL_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
/** Five thin lines round the band, in the status's own colour (normal blend). */
const BAND_FRAG = /* glsl */ `uniform float uA, uGain;
${HEAD}
varying vec2 vUv;
void main() {
  float y = vUv.y; float v = 0.0;
  for (int i = 0; i < 5; i++) v += exp(-pow((y - 0.1 - 0.2 * float(i)) / 0.038, 2.0));
  v *= smoothstep(0.0, 0.08, y) * smoothstep(1.0, 0.92, y) * uA;
  gl_FragColor = vec4(mix(uMid, uYel, 0.35), clamp(v * uGain, 0.0, 1.0));
${END}`;

/** The band round a body (m): radius at a champion's radius of 0.7, height. */
export const BAND = { r: 0.56, h: 0.42 };
const bandGeo = new THREE.CylinderGeometry(BAND.r, BAND.r, BAND.h, 32, 1, true);

export type Band = THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
/** A band of the stave in palette `p`'s colour, hidden until used. */
export function band(kit: Kit, p: Pal): Band {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: BAND_FRAG,
    uniforms: { ...palU(p), uA: { value: 0 }, uGain: { value: 0.95 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(bandGeo, mat);
  m.renderOrder = 5;
  m.visible = false;
  kit.group.add(m);
  return m;
}

// ---------- on a wall: a ring of sound and the stave printed ----------

/**
 * Rings travelling together (uK the first one's radius, uGap behind it) on a unit disc lying in its local xz; uStaff
 * stamps five lines across the middle. uUnder: the dark pass under the light, in normal blend.
 */
const SOUND_VERT = /* glsl */ `varying vec3 vL; void main() { vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SOUND_FRAG = /* glsl */ `uniform float uK, uA, uN, uGap, uW, uStaff, uRA;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xz; float r = length(p); float v = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i); if (fi >= uN) break; float rk = uK - fi * uGap; if (rk <= 0.01) continue;
    v += exp(-pow((r - rk) / uW, 2.0)) * (1.0 - fi * 0.22) * smoothstep(1.0, 0.8, rk);
  }
  float st = 0.0; for (int i = 0; i < 5; i++) { float y0 = (float(i) - 2.0) * 0.13; st += exp(-pow((p.y - y0) / 0.022, 2.0)); }
  st *= smoothstep(0.85, 0.2, abs(p.x)) * smoothstep(0.45, 0.25, abs(p.y)) * uStaff;
  v = (v * uRA + st) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.2) * smoothstep(0.02, 0.2, v), 1.0);
${END}`;
/** The print's half-size (m) and how dark its dark pass is. */
export const PRINT = { r: 1.5, under: 0.4 };
const printGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

/** A print on a wall: the light and its dark pass, standing up, hidden until used. `set` writes a uniform on both. */
export interface Print {
  group: THREE.Group;
  set(name: "uK" | "uA" | "uN" | "uGap" | "uW" | "uStaff" | "uRA", v: number): void;
}
export function print(kit: Kit): Print {
  const make = (under: number, order: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: SOUND_VERT,
      fragmentShader: SOUND_FRAG,
      uniforms: { ...palU(OWN, under), uK: { value: 0 }, uA: { value: 0 }, uN: { value: 1 }, uGap: { value: 0.2 }, uW: { value: 0.05 }, uStaff: { value: 0 }, uRA: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: under > 0 ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(printGeo, mat);
    m.renderOrder = order;
    return m;
  };
  const light = make(0, 3);
  const dark = make(PRINT.under, 2);
  // Stood up against the wall: its local xz faces along the group's +z.
  const g = new THREE.Group();
  const disc = new THREE.Group().add(dark, light);
  disc.rotation.x = Math.PI / 2;
  disc.scale.setScalar(PRINT.r);
  g.add(disc);
  g.visible = false;
  kit.group.add(g);
  return {
    group: g,
    set(name, v) {
      light.material.uniforms[name]!.value = v;
      dark.material.uniforms[name]!.value = v;
    },
  };
}
