// Trill's parts (docs/VFX_GUIDE.md §9; the approved preview tools/vfx-preview/kits/trill.js, take «Восьмая»): his
// palettes, the two notes he plays (an eighth and two beamed eighths, drawn once on a canvas into one atlas), the
// shaders, and the instanced quads every part of the same kind is drawn with in one call (docs/PERFORMANCE.md §2).
// Beside them what follows a shot (the stave and its halo, pooled), the band of the stave round a body and the print
// on a wall, made once and shown while in use, never per hit.
// Light, not ink: additive glow, no bands, nothing that flickers. What a status's colour is drawn in is normal blend:
// a pale colour added as light burns to white on the arena's pale floor.

import * as THREE from "three";
import { STATUSES } from "@smash/content";
import { TAU, share, shareTexture, type RGB } from "../../gfx.ts";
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
/**
 * The hot cores and blooms: a flash of a strike, a heart of light. Ivory going to lilac, so that nothing round a flash
 * reads as a yellow spark (the owner's call in round 1).
 */
export const ROSIN = pal("#fffaf6", "#f1e6fb", "#b896e6", "#24163a");
/**
 * Haste (statuses.ts) on the legs, drawn solid on the pale floor where the status's own lime has no contrast: a deeper
 * green round a lime core, so it reads as the status's colour and still stands out.
 */
export const HASTE = pal("#efffc4", "#7fbf22", "#3f6a0c", "#132006", STATUSES.haste.color);
/** His shield (Allegro): ivory and lilac, his violet where its light dies. */
export const SHIELD = pal("#ffffff", "#e3d2ff", "#9b5cff", "#140a26", "#fff6ea");
/**
 * The statuses the Note's time reads as (statuses.ts, their colours): lento on an enemy (its cooldowns later), tempo
 * on a friend (theirs sooner). The main tone is the status's own; the others were set round it in the preview.
 */
export const LENTO = pal("#dce7f2", STATUSES.lento.color, "#2f465f", "#0e1620", "#8eabc8");
export const TEMPO = pal("#f4e8ff", STATUSES.tempo.color, "#6a2fc4", "#1a0b30", "#c99bff");

export type PalKey = "own" | "lento" | "tempo";
export const PALS: Record<PalKey, Pal> = { own: OWN, lento: LENTO, tempo: TEMPO };
/** The palettes a ring of sound or a stave on the floor comes in: his own and the statuses'. */
export type RingKey = PalKey | "haste";
export const RING_PALS: Record<RingKey, Pal> = { ...PALS, haste: HASTE };

const toRgb = (c: string): RGB => {
  const k = new THREE.Color(c);
  return [k.r, k.g, k.b];
};
/** Particle colours, converted once. */
export const RGBS = {
  hot: toRgb("#fff6ea"),
  lilac: toRgb("#d9c4ff"),
  main: toRgb("#9b5cff"),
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

/** The signs in the atlas (GLYPH). */
const GLYPHS = 7;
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
/** The same quad lying flat (in the plane of its axis and the horizontal): an accent that must read from above whichever way it points. */
const FLAT_VERT = /* glsl */ `${VARY}
void main() {
  vUv = uv; vA = instanceColor.r; vT = instanceColor.g; vS = instanceColor.b; vE = 1.0;
  mat4 M = modelMatrix * instanceMatrix; vec3 c = M[3].xyz; vec3 ax = M[2].xyz; float L = length(ax); vec3 d = ax / max(L, 1e-5);
  float W = length(M[0].xyz); vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), d));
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
 * A ring of sound: a thin core in a soft glow (three widths of the same line, vE the core's width in the quad's
 * half-size), a little uneven round itself (noise pinned to the ring, never to time), a faint fill inside. uSolid: in
 * normal blend as the palette's own colour (a status's colour must read as that colour on the pale floor).
 */
const RING_FRAG = /* glsl */ `uniform float uGain, uSolid;
${HEAD}
${VARY}
void main() {
  vec2 q = (vUv - 0.5) * 2.0; float r = length(q);
  float d = (r - 0.86) / max(vE, 0.01); float un = 0.65 + 0.35 * noise(vec3(q * 2.6, vE * 40.0));
  float line = (exp(-d * d) * 0.67 + exp(-d * d / 9.0) * 0.24 + exp(-d * d / 36.0) * 0.08) * un; float fill = (1.0 - smoothstep(0.2, 0.86, r)) * 0.03;
  float v = (line + fill) * vA;
  if (uSolid > 0.5) gl_FragColor = vec4(mix(uMid, uYel, line), clamp(line * vA * uGain * 1.3, 0.0, 1.0));
  else gl_FragColor = vec4(palCol(v * 1.2 + vT * 0.4) * v * uGain, 1.0);
${END}`;
/** An accent mark, >, pointing along its axis: two strokes meeting at the tip, a hot line in a soft glow. */
const CHEV_FRAG = /* glsl */ `uniform float uGain;
${HEAD}
${VARY}
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
void main() {
  vec2 q = (vUv - 0.5) * 2.0;
  float d = min(seg(q, vec2(-0.78, -0.62), vec2(0.0, 0.62)), seg(q, vec2(0.78, -0.62), vec2(0.0, 0.62)));
  float core = exp(-pow(d / 0.05, 2.0)), glow = exp(-pow(d / 0.17, 2.0)) * 0.45;
  float v = (core * (0.55 + 0.9 * vT) + glow) * vA;
  gl_FragColor = vec4(palCol(v * 1.3 + vT * 0.35) * v * uGain, 1.0);
${END}`;
/** A sign's cell in the atlas: vE 1 the eighth, 2 the pair, and so on (GLYPH). */
const CELL = /* glsl */ `vec2((vUv.x + floor(vE + 0.5) - 1.0) / ${GLYPHS}.0, vUv.y)`;
/** The note as drawn (normal blend); vT flashes it to hot; uRemap maps the drawing's light onto the palette (a status's notes). */
const NOTE_FRAG = /* glsl */ `uniform sampler2D uMap; uniform float uRemap;
${HEAD}
${VARY}
void main() {
  vec4 tx = texture2D(uMap, ${CELL}); float a = tx.a * vA; if (a < 0.01) discard;
  float L = dot(tx.rgb, vec3(0.3, 0.59, 0.11));
  vec3 re = mix(uDark, uEdge, smoothstep(0.0, 0.22, L)); re = mix(re, uMid, smoothstep(0.2, 0.5, L)); re = mix(re, uCore, smoothstep(0.72, 0.98, L));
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

// ---------- the signs he plays ----------

/** The signs of his music, by their cell in the atlas. */
export const GLYPH = { eighth: 0, pair: 1, rest: 2, fermata: 3, chord: 4, sixteenth: 5, head: 6 } as const;
export type Glyph = (typeof GLYPH)[keyof typeof GLYPH];

/** Each sign drawn in a 256-px cell: an eighth, two beamed eighths, a quarter rest, a fermata, a chord, a sixteenth, a whole note's head. */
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
  (g) => {
    g.save();
    g.strokeStyle = g.fillStyle;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = 22;
    g.beginPath();
    g.moveTo(104, 26);
    g.lineTo(150, 82);
    g.lineTo(112, 128);
    g.lineTo(156, 178);
    g.stroke();
    g.lineWidth = 17;
    g.beginPath();
    g.moveTo(156, 178);
    g.bezierCurveTo(104, 156, 84, 204, 126, 236);
    g.stroke();
    g.beginPath();
    g.moveTo(152, 76);
    g.lineTo(104, 126);
    g.lineTo(126, 146);
    g.lineTo(166, 96);
    g.closePath();
    g.fill();
    g.restore();
  },
  (g) => {
    g.beginPath();
    g.ellipse(128, 160, 104, 96, 0, Math.PI, 0);
    g.ellipse(128, 166, 86, 72, 0, 0, Math.PI, true);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(128, 142, 22, 0, TAU);
    g.fill();
  },
  (g) => {
    for (const y of [214, 168, 122]) {
      g.beginPath();
      g.ellipse(108, y, 34, 24, -0.4, 0, TAU);
      g.fill();
    }
    g.fillRect(132, 22, 14, 192);
  },
  (g) => {
    g.beginPath();
    g.ellipse(100, 204, 40, 28, -0.45, 0, TAU);
    g.fill();
    g.fillRect(128, 34, 14, 172);
    for (const dy of [0, 46]) {
      g.beginPath();
      g.moveTo(128, 34 + dy);
      g.bezierCurveTo(146, 76 + dy, 212, 84 + dy, 194, 148 + dy);
      g.bezierCurveTo(190, 110 + dy, 162, 98 + dy, 142, 94 + dy);
      g.closePath();
      g.fill();
    }
  },
  (g) => {
    g.beginPath();
    g.ellipse(128, 132, 84, 58, -0.35, 0, TAU);
    g.ellipse(128, 132, 40, 44, 0.55, 0, TAU);
    g.fill("evenodd");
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

/** A sign as his chitin: glossy black-violet, a rosin light along its inner edge; the two notes a highlight on each head. */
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
  // A highlight on the heads of the two notes the Note flies as.
  if (i > 1) return;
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

/** Every sign side by side in one 1792 × 256 texture: every sign of a palette in one draw call. */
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

export type QuadKind = "glow" | "ring" | "note" | "noteGlow" | "streak" | "chev";
const QUAD: Record<QuadKind, { vert: string; frag: string }> = {
  glow: { vert: BB_VERT, frag: GLOW_FRAG },
  ring: { vert: BB_VERT, frag: RING_FRAG },
  note: { vert: BB_VERT, frag: NOTE_FRAG },
  noteGlow: { vert: BB_VERT, frag: NOTE_GLOW_FRAG },
  streak: { vert: AX_VERT, frag: STREAK_FRAG },
  chev: { vert: FLAT_VERT, frag: CHEV_FRAG },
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
const quad = share(new THREE.PlaneGeometry(1, 1));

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
    if (!normal && (kind === "glow" || kind === "streak" || kind === "noteGlow")) kit.silhouettes.protect(mat);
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
const stripGeo = share(new THREE.PlaneGeometry(1, 1, 2, 32));

function strip(frag: string, w: number, gain: number, p: Pal): Strip {
  const mat = new THREE.ShaderMaterial({
    vertexShader: STRIP_VERT,
    fragmentShader: frag,
    uniforms: {
      ...palU(p),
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

/** What follows one shot in flight: the stave and the halo under it. Pooled (Trails). */
export interface Trail {
  staff: Strip;
  halo: Strip;
}

/** A trail's look: widths (m) and gains (the Note's from the preview «Восьмая»; Tacet's from «Пауза»). */
export interface TrailLook {
  staff: { w: number; gain: number };
  halo: { w: number; gain: number };
}
export const NOTE_TRAIL: TrailLook = { staff: { w: 0.62, gain: 1.25 }, halo: { w: 0.5, gain: 0.9 } };
export const TACET_TRAIL: TrailLook = { staff: { w: 0.62, gain: 0.9 }, halo: { w: 0.6, gain: 1.1 } };

/** A pool of trails in one palette: one is taken for a shot in flight and given back when it has drawn back in. */
export class Trails {
  private readonly free: Trail[] = [];

  constructor(
    private readonly kit: Kit,
    private readonly p: Pal = OWN,
    private readonly look: TrailLook = NOTE_TRAIL,
  ) {}

  take(): Trail {
    const { p, look } = this;
    const t = this.free.pop() ?? { staff: strip(STAFF_FRAG, look.staff.w, look.staff.gain, p), halo: strip(HALO_FRAG, look.halo.w, look.halo.gain, p) };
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

const LOCAL_VERT = /* glsl */ `varying vec2 vUv; varying vec3 vL; void main() { vUv = uv; vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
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

/** The band round a body (m): radius at a champion's radius of 0.7, height; haste's, a little lower and tighter. */
export const BAND = { r: 0.56, h: 0.42, gain: 0.95 };
export const HASTE_BAND = { r: 0.5, h: 0.36, gain: 1.2 };
const bandGeos = new Map<number, THREE.CylinderGeometry>();
const bandGeo = (r: number, h: number): THREE.CylinderGeometry => {
  const key = r * 100 + h;
  let g = bandGeos.get(key);
  if (!g) bandGeos.set(key, (g = share(new THREE.CylinderGeometry(r, r, h, 32, 1, true))));
  return g;
};

export type Band = THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
/** A band of the stave in palette `p`'s colour, hidden until used. */
export function band(kit: Kit, p: Pal, o: { r: number; h: number; gain: number } = BAND): Band {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: BAND_FRAG,
    uniforms: { ...palU(p), uA: { value: 0 }, uGain: { value: o.gain } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(bandGeo(o.r, o.h), mat);
  m.renderOrder = 5;
  m.visible = false;
  kit.group.add(m);
  return m;
}

// ---------- discs: on the floor, or stood up on a wall ----------

/** A unit disc in its local xz (radius 1): every floor and wall shader below draws on it. */
const discGeo = share(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
const DISC_VERT = /* glsl */ `varying vec3 vL; void main() { vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * A disc of a floor shader: the light, and (when `under` > 0) its dark pass in normal blend just below it, sharing every
 * uniform but uUnder. `solid`: one layer in normal blend (a status's colour), no dark pass. Hidden until used; `u`
 * writes both. Made once, never per use.
 */
export interface Disc {
  group: THREE.Group;
  u: Record<string, THREE.IUniform>;
}
export function disc(kit: Kit, frag: string, uniforms: Record<string, THREE.IUniform>, p: Pal, o: { under?: number; solid?: boolean; order?: number } = {}): Disc {
  const u: Record<string, THREE.IUniform> = { ...palU(p), ...uniforms };
  const g = new THREE.Group();
  const order = o.order ?? 2;
  const make = (under: number, blending: THREE.Blending, ord: number): THREE.Mesh => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: DISC_VERT,
      fragmentShader: frag,
      uniforms: under > 0 ? { ...u, uUnder: { value: under } } : u,
      transparent: true,
      depthWrite: false,
      blending,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(discGeo, mat);
    m.renderOrder = ord;
    return m;
  };
  g.add(make(0, o.solid ? THREE.NormalBlending : THREE.AdditiveBlending, order));
  if (!o.solid && o.under) {
    const dark = make(o.under, THREE.NormalBlending, order - 1);
    dark.position.y = -0.01;
    g.add(dark);
  }
  g.visible = false;
  kit.group.add(g);
  return { group: g, u };
}

/**
 * Rings of sound travelling together (uK the first one's radius, uGap behind it) on the unit disc. Each ring a thin
 * core in a soft glow, its width growing with its radius; uSoft 0 a sharp front and a soft tail (a shock), 1 soft on
 * both sides (a hum); a little uneven round itself (noise pinned to uRot, never to time). No stave stamped: the owner
 * asked for no print on a wall.
 */
export const SOUND_FRAG = /* glsl */ `uniform float uK, uA, uN, uGap, uW, uRot, uRA, uSoft;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xz; float r = length(p); float v = 0.0; float ang = atan(p.y, p.x);
  for (int i = 0; i < 4; i++) {
    float fi = float(i); if (fi >= uN) break; float rk = uK - fi * uGap; if (rk <= 0.01) continue;
    float w = uW * (0.55 + 0.9 * rk) * (1.0 + fi * 0.45); float d = r - rk;
    float edge = d > 0.0 ? exp(-pow(d / (w * mix(0.45, 1.1, uSoft)), 2.0))
      : exp(-pow(d / (w * 1.5), 2.0)) * mix(0.55, 0.8, uSoft) + exp(-pow(d / (w * 0.35), 2.0)) * mix(0.45, 0.2, uSoft);
    float un = 0.62 + 0.38 * noise(vec3(cos(ang) * 2.2 + fi * 3.1, sin(ang) * 2.2, fi * 1.7 + uRot));
    float halo = exp(-pow(d / (w * 3.5), 2.0)) * 0.3;
    v += (edge * 0.8 + halo) * un * (1.0 - fi * 0.3) * (1.0 - 0.45 * rk) * smoothstep(1.0, 0.8, rk);
  }
  v *= uRA * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(min(v, 0.8) * 1.05) * smoothstep(0.02, 0.2, v), 1.0);
${END}`;
export const soundDisc = (kit: Kit, under: number): Disc =>
  disc(kit, SOUND_FRAG, { uK: { value: 0 }, uA: { value: 0 }, uN: { value: 1 }, uGap: { value: 0.2 }, uW: { value: 0.05 }, uRot: { value: 0 }, uRA: { value: 1 }, uSoft: { value: 0 } }, OWN, { under });

/**
 * The stave bent into a ring: up to five circles round uR (fractions of the disc), each its own width and brightness,
 * a little uneven round itself; drawn round to uSweep from the angle uRot with a bright point at its tip (uLead); a soft
 * fill inside (uFill). uSolid: a status's colour in normal blend.
 */
export const STAVE_FRAG = /* glsl */ `uniform float uA, uR, uGap, uN, uW, uSweep, uRot, uFill, uSolid, uLead;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xz; float r = length(p); float a01 = fract((atan(p.x, p.y) + uRot) / 6.2831853);
  float rev = uSweep >= 1.0 ? 1.0 : smoothstep(uSweep + 0.004, uSweep - 0.03, a01);
  float lines = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i); if (fi >= uN) break; float ri = uR + (fi - (uN - 1.0) * 0.5) * uGap; float wi = uW * (0.7 + 0.18 * fi); float dl = (r - ri) / wi;
    lines += (exp(-dl * dl) * 0.7 + exp(-dl * dl / 10.0) * 0.25) * (1.0 - 0.13 * fi) * (0.65 + 0.35 * noise(vec3(p * 5.0 / max(uR * 7.0, 0.5), fi * 2.3)));
  }
  float lead = uSweep >= 1.0 ? 0.0 : exp(-pow((a01 - uSweep) * 28.0, 2.0)) * uLead;
  float inner = uR - (uN - 1.0) * 0.5 * uGap; float fill = smoothstep(inner + 0.02, inner - 0.35, r) * smoothstep(0.0, inner, r + 0.15) * uFill;
  float v = (lines * (rev + lead * 1.5) + fill * rev) * uA;
  if (uSolid > 0.5) gl_FragColor = vec4(mix(uMid, uYel, 0.35 + 0.4 * lead), clamp(v * 0.75, 0.0, 1.0));
  else gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(min(v, 0.8) * 0.95 + lead * 0.5) * smoothstep(0.02, 0.2, v), 1.0);
${END}`;
export const staveDisc = (kit: Kit, p: Pal, solid: boolean): Disc =>
  disc(
    kit,
    STAVE_FRAG,
    { uA: { value: 0 }, uR: { value: 0.5 }, uGap: { value: 0.03 }, uN: { value: 5 }, uW: { value: 0.01 }, uSweep: { value: 1 }, uRot: { value: 0 }, uFill: { value: 0 }, uSolid: { value: solid ? 1 : 0 }, uLead: { value: 1 } },
    p,
    { solid, under: solid ? 0 : 0.2 },
  );

/**
 * A sound wave on the floor: up to three rings, each wavy round its edge (uLobes whole waves, uAmp their height as a
 * share of the radius, uPh where they stand), travelling out; a thin core in a soft glow.
 */
export const WAVY_FRAG = /* glsl */ `uniform float uA, uK, uGap, uN, uW, uAmp, uLobes, uPh;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xz; float r = length(p); float ang = atan(p.y, p.x); float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i); if (fi >= uN) break; float rk = uK - fi * uGap; if (rk <= 0.01) continue;
    float rr = rk * (1.0 + uAmp * (1.0 - fi * 0.25) * sin(ang * uLobes + uPh + fi * 0.5)); float w = uW * (1.0 + fi * 0.45); float d = (r - rr) / w;
    v += (exp(-d * d) * 0.75 + exp(-d * d / 9.0) * 0.3) * (1.0 - fi * 0.3) * smoothstep(1.0, 0.85, rk);
  }
  v *= uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(min(v, 0.85) * 1.05) * smoothstep(0.02, 0.2, v), 1.0);
${END}`;
export const wavyDisc = (kit: Kit): Disc =>
  disc(kit, WAVY_FRAG, { uA: { value: 0 }, uK: { value: 0 }, uGap: { value: 0 }, uN: { value: 3 }, uW: { value: 0.01 }, uAmp: { value: 0.06 }, uLobes: { value: 9 }, uPh: { value: 0 } }, OWN, { under: 0.15 });

// ---------- volumes: a column of light, a shell round a friend ----------

const FRES_VERT = /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
void main() { vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vW = position; vUv = uv; gl_Position = projectionMatrix * mv; }`;
/** An open column of light from the floor up: brighter at its rim and foot, wisps rising (noise scrolling up, as a whole). */
const PILLAR_FRAG = /* glsl */ `uniform float uTime, uA, uRise;
${HEAD}
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = atan(vW.z, vW.x); float h = vUv.y;
  float n = fbm(vec3(cos(a) * 1.5, sin(a) * 1.5, h * 3.0 - uTime * uRise));
  float v = (pow(rim, 1.6) * 0.7 + 0.25) * (0.55 + 0.8 * n) * pow(1.0 - h, 1.6) * uA;
  v += exp(-h * h * 60.0) * 0.5 * uA;
  gl_FragColor = vec4(palCol(v * 1.2) * v, 1.0);
${END}`;
/** The column (m): radius, height. */
export const PILLAR = { r: 1.95, h: 3.4, rise: 2.5 };
const pillarGeo = share(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0));
export type Volume = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
export function pillar(kit: Kit): Volume {
  const mat = new THREE.ShaderMaterial({
    vertexShader: FRES_VERT,
    fragmentShader: PILLAR_FRAG,
    uniforms: { ...palU(OWN), uTime: { value: 0 }, uA: { value: 0 }, uRise: { value: PILLAR.rise } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(pillarGeo, mat);
  m.renderOrder = 5;
  m.visible = false;
  kit.group.add(m);
  return m;
}

/**
 * Allegro's shield, «клетка стана» (the owner's pick by default): the stave as five rings of latitude opening from the
 * middle (uOpen) and three great circles turning round it, almost no skin; uHit flashes it all (as it appears). The
 * circles turn as a whole: nothing runs across it.
 */
const SHELL_FRAG = /* glsl */ `uniform float uA, uOpen, uGain, uTime, uHit;
${HEAD}
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec2 vUv;
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV))); vec3 p = normalize(vW); float y = p.y;
  float lat = 0.0; for (int i = 0; i < 5; i++) { float yi = -0.36 + 0.18 * float(i); lat += exp(-pow((y - yi) / 0.018, 2.0)); }
  lat *= smoothstep(uOpen + 0.05, uOpen - 0.1, abs(y) * 1.6);
  float mer = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i); float a = uTime * (0.8 + 0.3 * fi) + fi * 2.094;
    vec3 nn = normalize(vec3(cos(a), 0.3 * sin(a * 0.7 + fi), sin(a))); mer += exp(-pow(dot(p, nn) / 0.02, 2.0));
  }
  mer *= smoothstep(0.0, 0.6, uOpen);
  float v = pow(rim, 3.0) * 0.4 + lat * (0.45 + 0.55 * rim) + mer * (0.35 + 0.65 * rim) + 0.012;
  v = (v + uHit * (0.35 + rim)) * uA;
  gl_FragColor = vec4(palCol(v * 1.25) * v * uGain, 1.0);
${END}`;
const shellGeo = share(new THREE.SphereGeometry(1, 40, 24));
export function shell(kit: Kit): Volume {
  const mat = new THREE.ShaderMaterial({
    vertexShader: FRES_VERT,
    fragmentShader: SHELL_FRAG,
    uniforms: { ...palU(SHIELD), uA: { value: 0 }, uOpen: { value: 0 }, uGain: { value: 1 }, uTime: { value: 0 }, uHit: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(shellGeo, mat);
  m.renderOrder = 5;
  m.visible = false;
  kit.group.add(m);
  return m;
}

// ---------- the ultimate: a wave of music, and the score it plays ----------

/**
 * On the floor under the wave: a crescent front, hot at its crest, light dying behind it, five stave lines streaming
 * back from it and ripples behind the crest (both pinned to the floor through uDist), energy rushing up into the crest
 * (noise scrolling forward as a whole). Local +z is the way it goes; uHalf its half-width.
 */
const WASH_FRAG = /* glsl */ `uniform float uA, uDist, uWake, uHalf, uTime, uBody, uLines;
${HEAD}
varying vec3 vL;
void main() {
  vec2 p = vL.xz; float x = p.x / uHalf; float front = 0.9 - 0.55 * x * x; float b = front - p.y;
  float edge = (1.0 - smoothstep(0.84, 1.12, abs(x))) * (1.0 - smoothstep(uWake + 0.15, uWake + 0.5, b));
  float crest = exp(-pow(b / 0.2, 2.0)) * 1.6 + exp(-pow(b / 0.07, 2.0)) * 1.2; float body = b > 0.0 ? exp(-b / 1.3) : 0.0; float ahead = b < 0.0 ? exp(-pow(b / 0.18, 2.0)) : 0.0;
  float wz = uDist - b;
  float rip = pow(0.5 + 0.5 * cos(wz * 10.5), 10.0) * smoothstep(0.15, 0.5, b);
  float lines = 0.0; for (int i = 0; i < 5; i++) { float fi = float(i); float xi = (fi - 2.0) * 0.36 + 0.05 * sin(wz * 1.6 + fi * 1.3); lines += exp(-pow((x - xi) / 0.03, 2.0)); }
  float n = fbm(vec3(x * 2.2, (b + uTime * 6.0) * 0.8, 0.0)); float energy = smoothstep(0.3, 0.8, n);
  float v = (crest + ahead * 0.6 + body * uBody * (0.3 + 0.9 * energy) + rip * body * 0.8 + lines * body * uLines * 1.1) * edge * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * .85) * smoothstep(0.04, 0.42, v) * .72, 1.0);
${END}`;
/** Standing on the crest: a curved sheet of sound, five waving lines of light, hot at its foot, energy flowing up and out. */
const SHEET_FRAG = /* glsl */ `uniform float uA, uDist, uTime;
${HEAD}
varying vec2 vUv;
void main() {
  float x = (vUv.x - 0.5) * 2.0; float y = vUv.y;
  float edge = smoothstep(1.0, 0.78, abs(x)); float top = smoothstep(1.0, 0.3, y);
  float lines = 0.0; for (int i = 0; i < 5; i++) { float fi = float(i); float yi = 0.14 + 0.15 * fi + 0.06 * sin(x * 4.2 + uDist * 0.8 + fi * 1.7) * (0.4 + 0.6 * fi / 4.0); lines += exp(-pow((y - yi) / 0.03, 2.0)) * (1.0 - fi * 0.12); }
  float n = fbm(vec3(abs(x) * 1.7 - uTime * 1.6, y * 2.4 - uTime * 2.2, 0.0)); float energy = smoothstep(0.32, 0.82, n);
  float foot = exp(-y * 9.0) * 1.1 + exp(-y * 3.0) * 0.7;
  float v = (foot * 0.8 + lines * 0.8 + energy * 0.5 * top) * edge * top * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * .97) * smoothstep(0.04, 0.38, v) * .79, 1.0);
${END}`;
/**
 * The stave written out ahead of him on the floor through the wind-up (uK of it unrolled, a hot point leading), lit
 * where the wave plays it (uFront, m along it) and gone behind it. Local +z is the way it goes, uL its length.
 */
const SCORE_FRAG = /* glsl */ `uniform float uL, uHalf, uK, uA, uFront;
${HEAD}
varying vec3 vL;
void main() {
  float x = vL.x / uHalf; float z = vL.z; float s = z / uL;
  float rev = smoothstep(uK + 0.01, uK - 0.025, s) * smoothstep(0.0, 0.015, s);
  float lines = 0.0; for (int i = 0; i < 5; i++) { float xi = (float(i) - 2.0) * 0.38; lines += exp(-pow((x - xi) / 0.024, 2.0)); }
  float edge = smoothstep(1.05, 0.92, abs(x));
  float played = uFront > -50.0 ? smoothstep(uFront - 0.3, uFront + 0.3, z) : 1.0; float hot = uFront > -50.0 ? exp(-pow((z - uFront) / 0.7, 2.0)) : 0.0;
  float lead = uK < 1.0 ? exp(-pow((s - uK) * uL / 0.45, 2.0)) : 0.0;
  float v = lines * edge * rev * (0.55 * played + hot * 1.6 + lead * 1.4) * uA;
  gl_FragColor = uUnder > 0.0 ? vec4(uDark, clamp(v, 0.0, 1.0) * uUnder) : vec4(palCol(v * 1.2) * smoothstep(0.02, 0.2, v), 1.0);
${END}`;

/** A pair of meshes of one shader, the light and its dark pass, sharing every uniform but uUnder. */
function lit(kit: Kit, geo: THREE.BufferGeometry, vert: string, frag: string, uniforms: Record<string, THREE.IUniform>, under: number, order: number, side: THREE.Side = THREE.FrontSide): THREE.Group {
  const u = { ...palU(OWN), ...uniforms };
  const g = new THREE.Group();
  for (const [un, ord, blending] of [
    [0, order, THREE.AdditiveBlending],
    [under, order - 1, THREE.NormalBlending],
  ] as const) {
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: un > 0 ? { ...u, uUnder: { value: un } } : u, transparent: true, depthWrite: false, blending, side });
    if (un === 0) kit.silhouettes.protect(mat);
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = ord;
    m.frustumCulled = false;
    g.add(m);
  }
  g.userData.u = u;
  return g;
}
const uOf = (g: THREE.Group): Record<string, THREE.IUniform> => g.userData.u as Record<string, THREE.IUniform>;

/** The wave's look (the owner's pick, «Поток нот»): a low sheet on the crest, the floor's body and lines softer. */
const WAVE_LOOK = { sheetH: 0.86, sheetA: 0.64, body: 0.34, lines: 0.48, washUnder: 0.62, sheetUnder: 0.4 };

/** A wave made once (the floor wash and one sheet), for a half-width `half` (m): `set` places and lights it. */
export class Wave {
  readonly group = new THREE.Group();
  private readonly wash: THREE.Group;
  private readonly sheet: THREE.Group;

  constructor(kit: Kit, half: number) {
    const L = WAVE_LOOK;
    const washGeo = new THREE.PlaneGeometry(half * 2.35, 4.6, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.05, -1.3);
    this.wash = lit(kit, washGeo, DISC_VERT, WASH_FRAG, { uWake: { value: 0 }, uA: { value: 0 }, uDist: { value: 0 }, uHalf: { value: half }, uTime: { value: 0 }, uBody: { value: L.body }, uLines: { value: L.lines } }, L.washUnder, 2);
    const sheetGeo = new THREE.PlaneGeometry(half * 2.1, L.sheetH, 40, 6).translate(0, L.sheetH / 2, 0);
    const P = sheetGeo.attributes.position!;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i) / half;
      P.setZ(i, 0.88 - 0.55 * x * x);
    }
    this.sheet = lit(kit, sheetGeo, LOCAL_VERT, SHEET_FRAG, { uA: { value: 0 }, uDist: { value: 0 }, uTime: { value: 0 } }, L.sheetUnder, 6, THREE.DoubleSide);
    this.group.add(this.wash, this.sheet);
    this.group.visible = false;
    kit.group.add(this.group);
  }

  /** Its crest at (x, z), going (dx, dz), `dist` m from where it set off, at alpha `a`; `time` the shaders' clock. */
  set(x: number, z: number, dx: number, dz: number, dist: number, a: number, time: number, wake = dist): void {
    uOf(this.wash).uWake!.value = wake;
    this.group.visible = a > 0.004;
    this.group.position.set(x, 0, z);
    this.group.rotation.y = Math.atan2(dx, dz);
    for (const [g, k] of [
      [this.wash, 1],
      [this.sheet, WAVE_LOOK.sheetA],
    ] as const) {
      const u = uOf(g);
      u.uA!.value = a * k;
      u.uDist!.value = dist;
      u.uTime!.value = time;
    }
  }
}

/** The score: the stave written ahead of him, `len` m long and `half` m half-wide; `u` its uniforms. */
export class Score {
  readonly group: THREE.Group;
  readonly u: Record<string, THREE.IUniform>;

  constructor(kit: Kit, len: number, half: number) {
    const geo = new THREE.PlaneGeometry(half * 2.1, len).rotateX(-Math.PI / 2).translate(0, 0, len / 2);
    this.group = lit(kit, geo, DISC_VERT, SCORE_FRAG, { uL: { value: len }, uHalf: { value: half }, uK: { value: 0 }, uA: { value: 0 }, uFront: { value: -99 } }, 0.5, 2);
    this.u = uOf(this.group);
    this.group.visible = false;
    kit.group.add(this.group);
  }
}

// ---------- wings (Flutter): a cricket's forewing, drawn in light ----------

let wingTexture: THREE.Texture | null = null;
/** A forewing with its veins, white on a 256² canvas (tinted by its material), drawn once for the session. */
function wingTex(): THREE.Texture {
  if (wingTexture) return wingTexture;
  const [c, g] = canvas(256, 256);
  const path = (): void => {
    g.beginPath();
    g.moveTo(8, 128);
    g.bezierCurveTo(70, 52, 196, 46, 248, 112);
    g.bezierCurveTo(236, 170, 120, 196, 8, 128);
    g.closePath();
  };
  const gr = g.createLinearGradient(8, 0, 248, 0);
  gr.addColorStop(0, "rgba(255,255,255,.55)");
  gr.addColorStop(0.6, "rgba(255,255,255,.22)");
  gr.addColorStop(1, "rgba(255,255,255,.4)");
  path();
  g.fillStyle = gr;
  g.fill();
  g.save();
  path();
  g.clip();
  g.strokeStyle = "rgba(255,255,255,.9)";
  g.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    g.lineWidth = i === 2 ? 4 : 2.2;
    g.beginPath();
    g.moveTo(10, 128);
    g.bezierCurveTo(80, 120 - 28 + i * 9, 160, 70 + i * 16, 250, 60 + i * 20);
    g.stroke();
  }
  for (let i = 0; i < 9; i++) {
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(40 + i * 24, 70);
    g.lineTo(46 + i * 24, 186);
    g.stroke();
  }
  g.restore();
  path();
  g.lineWidth = 5;
  g.strokeStyle = "rgba(255,255,255,.95)";
  g.filter = "blur(1.5px)";
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (wingTexture = shareTexture(t));
}

/** The wings' planes (m): the forewing and the hind wing, each from its root at x 0. */
const foreGeo = share(new THREE.PlaneGeometry(1.55, 0.8).rotateX(-Math.PI / 2).translate(0.75, 0, 0));
const hindGeo = share(new THREE.PlaneGeometry(1.15, 0.62).rotateX(-Math.PI / 2).translate(0.55, 0, 0.06));

/**
 * Two pairs of wings drawn in light (additive), on a group placed at the champion's feet and turned as he faces. The
 * left pair is the right pair mirrored (scale.x −1), so its yaw and roll are mirrored too: both sides beat as one.
 */
export class Wings {
  readonly group = new THREE.Group();
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly mat2: THREE.MeshBasicMaterial;
  private readonly parts: { piv: THREE.Group; w: THREE.Mesh; sg: number; fore: boolean }[] = [];

  constructor(kit: Kit) {
    const mk = (color: string): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({ map: wingTex(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0 });
    this.mat = mk("#c9a3ff");
    this.mat2 = mk("#a07aff");
    for (const sg of [1, -1])
      for (const fore of [true, false]) {
        const piv = new THREE.Group();
        const w = new THREE.Mesh(fore ? foreGeo : hindGeo, fore ? this.mat : this.mat2);
        w.renderOrder = fore ? 7 : 6;
        piv.add(w);
        piv.position.set(0.12 * sg, fore ? 1.38 : 1.24, fore ? -0.26 : -0.3);
        piv.scale.x = sg;
        this.group.add(piv);
        this.parts.push({ piv, w, sg, fore });
      }
    this.group.visible = false;
    kit.group.add(this.group);
  }

  /** At (x, y, z) facing `face`: open 0..1, the forewings' beat −1..1, the hind wings' (a beat behind), alpha. */
  pose(x: number, y: number, z: number, face: number, open: number, flap: number, flap2: number, a: number): void {
    this.group.visible = a > 0.01;
    if (!this.group.visible) return;
    this.mat.opacity = a;
    this.mat2.opacity = a * 0.7;
    this.group.position.set(x, y, z);
    this.group.rotation.y = face;
    for (const p of this.parts) {
      const f = p.fore ? flap : flap2;
      p.piv.rotation.set(0.12 * f, p.sg * (p.fore ? 0.95 - 0.7 * open : 1.2 - 0.8 * open), p.sg * ((p.fore ? 0.42 : 0.22) + 0.55 * f), "YZX");
      p.w.scale.setScalar(0.35 + 0.65 * open);
    }
  }

  hide(): void {
    this.group.visible = false;
  }
}
