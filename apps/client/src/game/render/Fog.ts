// Fog of war on the floor: everything no eye of the viewer's team has a line to is darkened. The rule itself is the
// sim's (vision.ts); this only draws it, from the same eyes and the same sight-blocking obstacles: into a small mask
// over the arena, blurred so the edge is soft, which the sheet on the floor reads.

import * as THREE from "three";
import type { ArenaShape } from "@smash/content";
import { blocksSight, overWalls, sightRange, wallReach, watchers, type MatchState } from "@smash/sim";
import { FOE, G, basic, discard, freeMaterial } from "./gfx.ts";
import { compileInSlices } from "./programs.ts";

// Enough for the arena's walls and everything four Kroms can have standing at once (a Colosseum is ten pieces, plus
// two raised walls each): 6 + 4 × 12 = 54. Past the limit the nearest blockers to the eyes are drawn first.
const MAX_BOXES = 64;
const MAX_CIRCLES = 6;
/** How dark the fog is, and how fast it comes and goes when it is switched on or off (round end). */
const FOG_OPACITY = 0.42;
const FOG_FADE = 4;
const FOG_HEIGHT = 0.035;
/**
 * How soft the fog's edge is: the spread (one standard deviation, meters) of the blur over the seen/unseen mask. The
 * edge fades over about four times this.
 */
const FOG_SOFT = 0.6;
/**
 * The mask is drawn into a square texture over the arena, this many texels to one FOG_SOFT, then blurred. The blur
 * hides the texels, so it costs the same on any screen: a few hundred texels a side, not a sight test per pixel.
 */
const SOFT_TEXELS = 2.5;
const MASK_MIN = 64;
const MASK_MAX = 256;
/** Taps each side of the middle in one blur pass: covers three spreads at SOFT_TEXELS. */
const BLUR_TAPS = 8;
/**
 * Where an eye's reach ends (rules.vision.range), sight does not stop at a line: the floor darkens over the last
 * this many meters of it. An enemy is seen all the way to the end of the reach, where the fog is full.
 */
const RANGE_SOFT = 4.5;
/** An eye's reach when nothing limits it: further than any two points of the arena are apart (a uniform cannot be infinite). */
const NO_LIMIT = 1e4;
/** The mark left where an enemy went out of sight. */
const GHOST_LIFE = 1.4;

/** A full-target quad: the mask and the blur passes. */
const quadVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** 1 where no eye of the team has a line to, 0 where one has; four taps a texel, so the edge does not crawl as eyes move. */
const maskFragment = (maxEyes: number) => /* glsl */ `
// xy: where the eye is; z: how far it reaches (a blinded unit sees only so far; otherwise further than the arena is wide);
// w: 1 for an eye that looks down from above (up on a perch: status overWalls), which no wall cuts.
uniform vec4 uEyes[${maxEyes}];
uniform int uEyeCount;
uniform vec4 uBoxes[${MAX_BOXES}];
uniform vec2 uHalf[${MAX_BOXES}];
uniform int uBoxCount;
uniform vec3 uCircles[${MAX_CIRCLES}];
uniform int uCircleCount;
/** Half the side of the square the mask covers, and a quarter texel, meters. */
uniform float uReach;
uniform float uQuarter;
uniform float uRangeSoft;
varying vec2 vUv;

bool cut(vec2 a, vec2 b) {
  for (int i = 0; i < ${MAX_BOXES}; i++) {
    if (i >= uBoxCount) break;
    vec4 bx = uBoxes[i];
    vec2 da = a - bx.xy;
    vec2 db = b - bx.xy;
    vec2 p0 = vec2(da.x * bx.z + da.y * bx.w, -da.x * bx.w + da.y * bx.z);
    vec2 p1 = vec2(db.x * bx.z + db.y * bx.w, -db.x * bx.w + db.y * bx.z);
    vec2 d = p1 - p0;
    d = mix(d, vec2(1e-6), vec2(lessThan(abs(d), vec2(1e-6))));
    vec2 t1 = (-uHalf[i] - p0) / d;
    vec2 t2 = (uHalf[i] - p0) / d;
    vec2 lo = min(t1, t2);
    vec2 hi = max(t1, t2);
    if (max(max(lo.x, lo.y), 0.0) <= min(min(hi.x, hi.y), 1.0)) return true;
  }
  for (int i = 0; i < ${MAX_CIRCLES}; i++) {
    if (i >= uCircleCount) break;
    vec3 c = uCircles[i];
    vec2 v = b - a;
    float t = clamp(dot(c.xy - a, v) / max(dot(v, v), 1e-6), 0.0, 1.0);
    if (distance(c.xy, a + v * t) < c.z) return true;
  }
  return false;
}

// How well the point is seen, turned over: 0 in plain sight, 1 unseen. Sight fades out over the last uRangeSoft
// meters of an eye's reach (never over more than a part of a short reach: a blinded eye's few meters keep an edge).
float dark(vec2 p) {
  float seen = 0.0;
  for (int i = 0; i < ${maxEyes}; i++) {
    if (i >= uEyeCount) break;
    float reach = uEyes[i].z;
    float d = distance(uEyes[i].xy, p);
    float clear = 1.0 - smoothstep(reach - min(uRangeSoft, reach * 0.4), reach, d);
    // Only an eye that would see it better than the best so far is worth the walk through the blockers.
    if (clear > seen && (uEyes[i].w > 0.5 || !cut(uEyes[i].xy, p))) seen = clear;
  }
  return 1.0 - seen;
}

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uReach;
  float q = uQuarter;
  float k = (dark(p + vec2(q, q)) + dark(p + vec2(-q, q)) + dark(p + vec2(q, -q)) + dark(p + vec2(-q, -q))) * 0.25;
  gl_FragColor = vec4(k, k, k, 1.0);
}`;

/** One pass of a Gaussian blur along uStep (a texel in uv, along one axis). */
const blurFragment = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uStep;
uniform float uSigma;
varying vec2 vUv;
void main() {
  float s = 0.0;
  float ws = 0.0;
  for (int i = -${BLUR_TAPS}; i <= ${BLUR_TAPS}; i++) {
    float x = float(i);
    float w = exp(-0.5 * x * x / (uSigma * uSigma));
    s += texture2D(uSrc, vUv + uStep * x).r * w;
    ws += w;
  }
  s /= ws;
  gl_FragColor = vec4(s, s, s, 1.0);
}`;

const sheetVertex = /* glsl */ `
varying vec2 vPos;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPos = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const sheetFragment = /* glsl */ `
uniform sampler2D uMask;
uniform float uReach;
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vPos;
void main() {
  float k = texture2D(uMask, vPos / (2.0 * uReach) + 0.5).r;
  // A little steeper than the blur alone: the edge is soft, but the fog still reads as a place, not a haze.
  k = smoothstep(0.0, 1.0, k);
  if (k <= 0.002) discard;
  gl_FragColor = vec4(uColor, k * uOpacity);
}`;

const target = (size: number): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(size, size, {
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    generateMipmaps: false,
  });

interface Ghost {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  t: number;
}

export class Fog {
  readonly group = new THREE.Group();
  private readonly mat: THREE.ShaderMaterial;
  private readonly sheet: THREE.Mesh;
  /** The mask's passes: drawn into `maskA`, blurred across into `maskB`, and down back into `maskA`, which the sheet reads. */
  private readonly maskA: THREE.WebGLRenderTarget;
  private readonly maskB: THREE.WebGLRenderTarget;
  private readonly maskMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly texel: number;
  private readonly eyes: THREE.Vector4[];
  private readonly boxes = Array.from({ length: MAX_BOXES }, () => new THREE.Vector4());
  private readonly half = Array.from({ length: MAX_BOXES }, () => new THREE.Vector2());
  private readonly circles = Array.from({ length: MAX_CIRCLES }, () => new THREE.Vector3());
  private readonly ghosts: Ghost[] = [];
  private level = 0;
  /** The mask's programs are compiled (`compile`): it is not drawn before, or that frame would wait for them. */
  private ready = false;

  /** `shape`: the arena wall's outline, which the sheet of fog covers. */
  constructor(
    shape: ArenaShape,
    private readonly renderer: THREE.WebGLRenderer,
    maxEyes: number,
  ) {
    this.eyes = Array.from({ length: maxEyes }, () => new THREE.Vector4());
    const reach = wallReach(shape);
    const size = Math.max(MASK_MIN, Math.min(MASK_MAX, Math.ceil((2 * reach * SOFT_TEXELS) / FOG_SOFT)));
    this.texel = (2 * reach) / size;
    this.maskA = target(size);
    this.maskB = target(size);
    this.maskMat = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: maskFragment(maxEyes),
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uEyes: { value: this.eyes },
        uEyeCount: { value: 0 },
        uBoxes: { value: this.boxes },
        uHalf: { value: this.half },
        uBoxCount: { value: 0 },
        uCircles: { value: this.circles },
        uCircleCount: { value: 0 },
        uReach: { value: reach },
        uQuarter: { value: this.texel / 4 },
        uRangeSoft: { value: RANGE_SOFT },
      },
    });
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: quadVertex,
      fragmentShader: blurFragment,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uSrc: { value: null },
        uStep: { value: new THREE.Vector2() },
        // Never wider than the taps reach (a small arena gets the smallest mask, and so more texels to a spread).
        uSigma: { value: Math.min(FOG_SOFT / this.texel, BLUR_TAPS / 3) },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.maskMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.mat = new THREE.ShaderMaterial({
      vertexShader: sheetVertex,
      fragmentShader: sheetFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMask: { value: this.maskA.texture },
        uReach: { value: reach },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color(0x04060b) },
      },
    });
    // A circle's sheet is the unit circle; a polygon's has its corners where the wall's are (CircleGeometry starts at
    // +x and turns toward -z once laid flat, so a quarter turn back puts the first corner half a side past +z); a
    // rectangle's is a plane of its own size. Whatever its outline, it reads the mask by where it lies.
    if (shape.kind === "rect") this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(shape.halfWidth * 2, shape.halfDepth * 2).rotateX(-Math.PI / 2), this.mat);
    else {
      const sheet = shape.kind === "circle" ? G.circle : new THREE.CircleGeometry(1, shape.sides, Math.PI / shape.sides - Math.PI / 2).rotateX(-Math.PI / 2);
      this.sheet = new THREE.Mesh(sheet, this.mat);
      this.sheet.scale.setScalar(reach);
    }
    this.sheet.position.y = FOG_HEIGHT;
    // Under the telegraphs and markers, which lie on the floor too.
    this.sheet.renderOrder = -1;
    this.group.add(this.sheet);
  }

  /**
   * Compiles the mask's programs, which are drawn in a scene of their own that no other warm-up reaches (and are others
   * for every size of a team). Into the mask, not the screen: what is drawn into is part of a program's key.
   */
  async compile(kept: WeakSet<object>, alive: () => boolean): Promise<void> {
    const r = this.renderer;
    const passes = new THREE.Group();
    for (const m of [this.maskMat, this.blurMat]) passes.add(new THREE.Mesh(this.quad.geometry, m));
    const under = (): (() => void) => {
      const before = r.getRenderTarget();
      r.setRenderTarget(this.maskA);
      return () => r.setRenderTarget(before);
    };
    await compileInSlices(r, passes, this.quadCamera, this.quadScene, kept, { under, alive });
    this.ready = true;
  }

  /** The three passes of the mask: who sees what, blurred across, blurred down. */
  private drawMask(): void {
    const r = this.renderer;
    const before = r.getRenderTarget();
    const step = this.blurMat.uniforms.uStep!.value as THREE.Vector2;
    const inv = 1 / this.maskA.width;
    this.quad.material = this.maskMat;
    r.setRenderTarget(this.maskA);
    r.render(this.quadScene, this.quadCamera);
    this.quad.material = this.blurMat;
    this.blurMat.uniforms.uSrc!.value = this.maskA.texture;
    step.set(inv, 0);
    r.setRenderTarget(this.maskB);
    r.render(this.quadScene, this.quadCamera);
    this.blurMat.uniforms.uSrc!.value = this.maskB.texture;
    step.set(0, inv);
    r.setRenderTarget(this.maskA);
    r.render(this.quadScene, this.quadCamera);
    r.setRenderTarget(before);
  }

  /** An enemy went out of sight here: a mark in its colour that fades. */
  lastSeen(x: number, z: number, radius: number): void {
    const mesh = new THREE.Mesh(G.band, basic(FOE, 0.7));
    mesh.scale.setScalar(radius);
    mesh.position.set(x, FOG_HEIGHT + 0.03, z);
    this.group.add(mesh);
    this.ghosts.push({ mesh, t: 0 });
  }

  /** `team`: whose eyes the fog is drawn for, or null to lift it (demo, between rounds). */
  update(state: MatchState, team: 0 | 1 | null, pose: (u: { id: number; x: number; z: number }) => { x: number; z: number }, dt: number): void {
    const eyes = team === null ? [] : watchers(state, team);
    const on = eyes.length > 0;
    this.level = Math.max(0, Math.min(1, this.level + (on ? 1 : -1) * dt * FOG_FADE));
    this.sheet.visible = this.level > 0;
    const u = this.mat.uniforms;
    u.uOpacity!.value = this.level * FOG_OPACITY;
    if (on) {
      const m = this.maskMat.uniforms;
      let n = 0;
      for (const eye of eyes) {
        const p = pose(eye);
        const reach = Math.min(sightRange(eye), NO_LIMIT);
        // Up on a perch it looks down from above: no wall cuts its sight (the sim's rule, vision.ts eyeSees).
        this.eyes[n++]!.set(p.x, p.z, reach, overWalls(eye) ? 1 : 0);
      }
      m.uEyeCount!.value = n;
      let nb = 0;
      let nc = 0;
      const blockers = state.obstacles.filter(blocksSight);
      if (blockers.length > MAX_BOXES) {
        const near = (o: { x: number; z: number }) => Math.min(...eyes.map((e) => Math.hypot(o.x - e.x, o.z - e.z)));
        blockers.sort((p, q) => near(p) - near(q));
      }
      for (const o of blockers) {
        if (o.shape === "box" && nb < MAX_BOXES) {
          this.boxes[nb]!.set(o.x, o.z, Math.cos(o.rot), Math.sin(o.rot));
          this.half[nb++]!.set(o.halfWidth, o.halfDepth);
        } else if (o.shape === "circle" && nc < MAX_CIRCLES) this.circles[nc++]!.set(o.x, o.z, o.radius);
      }
      m.uBoxCount!.value = nb;
      m.uCircleCount!.value = nc;
      if (this.ready) this.drawMask();
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i]!;
      g.t += dt;
      const k = g.t / GHOST_LIFE;
      g.mesh.material.opacity = 0.7 * (1 - k) * (team === null ? 0 : 1);
      g.mesh.scale.setScalar(g.mesh.scale.x * (1 + dt * 0.25));
      if (k >= 1 || team === null) {
        discard(this.group, g.mesh);
        this.ghosts.splice(i, 1);
      }
    }
  }

  /** Frees the mask's targets and passes (the sheet goes with the scene). */
  dispose(): void {
    this.maskA.dispose();
    this.maskB.dispose();
    freeMaterial(this.maskMat);
    freeMaterial(this.blurMat);
    this.quad.geometry.dispose();
  }
}
