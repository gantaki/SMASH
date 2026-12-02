// Fog of war on the floor: everything no eye of the viewer's team has a line to is darkened. The rule itself is the
// sim's (vision.ts); this only draws it, per pixel, from the same eyes and the same sight-blocking obstacles.

import * as THREE from "three";
import type { ArenaShape } from "@smash/content";
import { blocksSight, sightRange, wallReach, watchers, type MatchState } from "@smash/sim";
import { FOE, G, basic, discard } from "./gfx.ts";

const MAX_EYES = 6;
// Enough for the arena's walls and everything four Cairns can have standing at once (a Colosseum is ten pieces, plus
// two raised walls each): 6 + 4 × 12 = 54. Past the limit the nearest blockers to the eyes are drawn first.
const MAX_BOXES = 64;
const MAX_CIRCLES = 6;
/** How dark the fog is, and how fast it comes and goes when it is switched on or off (kill cam, round end). */
const FOG_OPACITY = 0.68;
const FOG_FADE = 4;
const FOG_HEIGHT = 0.035;
/** An eye's reach when nothing limits it: further than any two points of the arena are apart (a uniform cannot be infinite). */
const NO_LIMIT = 1e4;
/** The mark left where an enemy went out of sight. */
const GHOST_LIFE = 1.4;

const vertex = /* glsl */ `
varying vec2 vPos;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPos = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragment = /* glsl */ `
// xy: where the eye is; z: how far it reaches (a blinded unit sees only so far; otherwise further than the arena is wide).
uniform vec3 uEyes[${MAX_EYES}];
uniform int uEyeCount;
uniform vec4 uBoxes[${MAX_BOXES}];
uniform vec2 uHalf[${MAX_BOXES}];
uniform int uBoxCount;
uniform vec3 uCircles[${MAX_CIRCLES}];
uniform int uCircleCount;
uniform float uOpacity;
uniform vec3 uColor;
uniform float uBlur;
varying vec2 vPos;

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

float dark(vec2 p) {
  for (int i = 0; i < ${MAX_EYES}; i++) {
    if (i >= uEyeCount) break;
    if (distance(uEyes[i].xy, p) <= uEyes[i].z && !cut(uEyes[i].xy, p)) return 0.0;
  }
  return 1.0;
}

void main() {
  float k;
  if (uBlur > 0.0) {
    // Taps on a golden-angle spiral over a disc uBlur meters wide: the shadow's edge fades over that width.
    k = 0.0;
    for (int i = 0; i < 24; i++) {
      float a = float(i) * 2.39996;
      float r = sqrt((float(i) + 0.5) / 24.0) * uBlur;
      k += dark(vPos + r * vec2(cos(a), sin(a)));
    }
    k = smoothstep(0.0, 1.0, k / 24.0);
  } else {
    // Four taps inside the pixel: a soft edge on the shadow.
    vec2 dx = dFdx(vPos) * 0.3;
    vec2 dy = dFdy(vPos) * 0.3;
    k = (dark(vPos + dx + dy) + dark(vPos - dx + dy) + dark(vPos + dx - dy) + dark(vPos - dx - dy)) * 0.25;
  }
  if (k <= 0.0) discard;
  gl_FragColor = vec4(uColor, k * uOpacity);
}`;

interface Ghost {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  t: number;
}

export class Fog {
  readonly group = new THREE.Group();
  private readonly mat: THREE.ShaderMaterial;
  private readonly sheet: THREE.Mesh;
  private readonly eyes = Array.from({ length: MAX_EYES }, () => new THREE.Vector3());
  private readonly boxes = Array.from({ length: MAX_BOXES }, () => new THREE.Vector4());
  private readonly half = Array.from({ length: MAX_BOXES }, () => new THREE.Vector2());
  private readonly circles = Array.from({ length: MAX_CIRCLES }, () => new THREE.Vector3());
  private readonly ghosts: Ghost[] = [];
  private level = 0;
  /** Preview knob (dev): how dark the fog is at full strength. */
  opacity = FOG_OPACITY;

  /** `shape`: the arena wall's outline, which the sheet of fog covers. */
  constructor(shape: ArenaShape) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uEyes: { value: this.eyes },
        uEyeCount: { value: 0 },
        uBoxes: { value: this.boxes },
        uHalf: { value: this.half },
        uBoxCount: { value: 0 },
        uCircles: { value: this.circles },
        uCircleCount: { value: 0 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color(0x04060b) },
        uBlur: { value: 0 },
      },
    });
    // A circle's sheet is the unit circle; a polygon's has its corners where the wall's are (CircleGeometry starts at
    // +x and turns toward -z once laid flat, so a quarter turn back puts the first corner half a side past +z).
    const sheet = shape.kind === "circle" ? G.circle : new THREE.CircleGeometry(1, shape.sides, Math.PI / shape.sides - Math.PI / 2).rotateX(-Math.PI / 2);
    this.sheet = new THREE.Mesh(sheet, this.mat);
    this.sheet.scale.setScalar(wallReach(shape));
    this.sheet.position.y = FOG_HEIGHT;
    // Under the telegraphs and markers, which lie on the floor too.
    this.sheet.renderOrder = -1;
    this.group.add(this.sheet);
  }

  /** An enemy went out of sight here: a mark in its colour that fades. */
  lastSeen(x: number, z: number, radius: number): void {
    const mesh = new THREE.Mesh(G.band, basic(FOE, 0.7));
    mesh.scale.setScalar(radius);
    mesh.position.set(x, FOG_HEIGHT + 0.03, z);
    this.group.add(mesh);
    this.ghosts.push({ mesh, t: 0 });
  }

  /** `team`: whose eyes the fog is drawn for, or null to lift it (demo, kill cam, between rounds). */
  update(state: MatchState, team: 0 | 1 | null, pose: (u: { id: number; x: number; z: number }) => { x: number; z: number }, dt: number): void {
    const eyes = team === null ? [] : watchers(state, team);
    const on = eyes.length > 0;
    this.level = Math.max(0, Math.min(1, this.level + (on ? 1 : -1) * dt * FOG_FADE));
    this.sheet.visible = this.level > 0;
    const u = this.mat.uniforms;
    u.uOpacity!.value = this.level * this.opacity;
    if (on) {
      const n = Math.min(eyes.length, MAX_EYES);
      for (let i = 0; i < n; i++) {
        const p = pose(eyes[i]!);
        this.eyes[i]!.set(p.x, p.z, Math.min(sightRange(eyes[i]!), NO_LIMIT));
      }
      u.uEyeCount!.value = n;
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
      u.uBoxCount!.value = nb;
      u.uCircleCount!.value = nc;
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
}
