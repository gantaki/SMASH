// Building blocks for effects drawn as light (docs/VFX_GUIDE.md §0: no cel bands, no ink): a ray-marched ball of fire, a
// ribbon of flame, a ring of light on the floor, cracks of fire in the floor and its char, soft smoke. Fire is one
// palette everywhere: white-hot, flame yellow, the champion's two particle colours.
// Ray-marched volumes march from the middle of each step, not from a random offset per pixel: that offset hides the
// slices but leaves a grain that shimmers as the volume moves.

import * as THREE from "three";
import { TAU, rand, shareTexture, type RGB } from "../gfx.ts";
import { HOT, NOISE, color, type Kit } from "./kit.ts";

/** The flame yellow between white-hot and a champion's first particle colour. */
export const YELLOW = "#ffc23a";

/** The fire palette as uniforms: white-hot, yellow, the champion's two colours. */
export function firePalette(col: [RGB, RGB]): Record<string, THREE.IUniform> {
  return { uCore: { value: HOT.clone() }, uYel: { value: new THREE.Color(YELLOW) }, uMid: { value: color(col[0]) }, uEdge: { value: color(col[1]) } };
}

/** The palette uniforms, noise, and `fireCol(v)`: the colour of fire `v` deep (0 at its edge, about 1.3 at its heart). */
export const FIRE_HEAD = /* glsl */ `
uniform vec3 uCore, uYel, uMid, uEdge;
${NOISE}
vec3 fireCol(float v) {
  vec3 c = mix(uEdge, uMid, smoothstep(0.08, 0.4, v));
  c = mix(c, uYel, smoothstep(0.5, 0.85, v));
  return mix(c, uCore, smoothstep(1.0, 1.35, v));
}`;

/** Position in the mesh's own space. */
export const LOCAL_VERT = /* glsl */ `varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * The march through a box (uMin, uMax in the mesh's own space) from the camera (uCam, same space): it sums
 * `shade(v)` wherever `field(p)` is positive. The fragment shader defines `field` and `shade` before this.
 */
export const marchMain = (steps: number): string => /* glsl */ `
uniform vec3 uCam, uMin, uMax; uniform float uGain;
varying vec3 vL;
void main() {
  vec3 ro = uCam, rd = normalize(vL - uCam);
  vec3 a = (uMin - ro) / rd, b = (uMax - ro) / rd;
  vec3 lo = min(a, b), hi = max(a, b);
  float t0 = max(max(max(lo.x, lo.y), lo.z), 0.0), t1 = min(min(hi.x, hi.y), hi.z);
  if (t1 <= t0) discard;
  const int N = ${steps};
  float dt = (t1 - t0) / float(N);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < N; i++) {
    float v = field(ro + rd * (t0 + (float(i) + 0.5) * dt));
    if (v > 0.0) acc += shade(v) * smoothstep(0.0, 0.3, v) * dt;
  }
  gl_FragColor = vec4(acc * uGain, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * A box mesh that ray-marches `frag` (which defines `field` and `shade`, then `marchMain`) between `min` and `max`, in
 * its own space. Additive; the camera is brought into its space before every draw.
 */
export function marched(frag: string, uniforms: Record<string, THREE.IUniform>, min: THREE.Vector3, max: THREE.Vector3): THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: frag,
    uniforms: { uCam: { value: new THREE.Vector3() }, uMin: { value: min }, uMax: { value: max }, uGain: { value: 1 }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const size = max.clone().sub(min);
  const mid = max.clone().add(min).multiplyScalar(0.5);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z).translate(mid.x, mid.y, mid.z), mat);
  mesh.renderOrder = 4;
  mesh.onBeforeRender = (_r, _s, camera) => {
    const c = mat.uniforms.uCam!.value as THREE.Vector3;
    mesh.worldToLocal(c.copy(camera.position));
  };
  return mesh;
}

/**
 * A ball of fire: radius 1 in its own space (scale the mesh), its flames streaming back along −z, `tail` radii long.
 * uAge (0 to 1) burns it away from the outside in and cools it toward the dark red; uFlow is how fast it streams.
 */
const BALL_FRAG = /* glsl */ `
uniform float uTime, uAge, uSeed, uTail, uFlow;
${FIRE_HEAD}
float field(vec3 p) {
  float pz = p.z < 0.0 ? p.z / uTail : p.z;
  float r = length(vec3(p.xy, pz));
  float n = fbm(p * 2.3 + vec3(uSeed, uSeed * 0.7, uTime * uFlow));
  return (1.0 - r) * 1.6 + (n - 0.5) * 1.35 - uAge * 1.5;
}
vec3 shade(float v) { return mix(fireCol(v), uEdge * 0.55, smoothstep(0.35, 0.95, uAge)); }
`;

export interface FireBallOpts {
  tail?: number;
  steps?: number;
  gain?: number;
  flow?: number;
}

export type FireBall = THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;

export function fireBall(col: [RGB, RGB], o: FireBallOpts = {}): FireBall {
  const tail = o.tail ?? 1;
  const m = marched(
    BALL_FRAG + marchMain(o.steps ?? 24),
    { ...firePalette(col), uTime: { value: 0 }, uAge: { value: 0 }, uSeed: { value: rand(0, 40) }, uTail: { value: tail }, uFlow: { value: o.flow ?? 2.5 } },
    new THREE.Vector3(-1, -1, -tail),
    new THREE.Vector3(1, 1, 1),
  );
  m.material.uniforms.uGain!.value = o.gain ?? 1;
  return m;
}

/**
 * A ribbon of flame from uHead back along uDir for uLen metres, turned to the camera about its own line. With uAmp
 * above 0 it winds around that line as a helix: uAmp metres out at the middle of a path uSpan long from uOrigin, none
 * at its ends, uTwist turns over the path, starting at angle uPhase (several ribbons with spread phases braid).
 */
const RIBBON_VERT = /* glsl */ `
uniform vec3 uHead, uDir, uOrigin; uniform float uLen, uW, uTaper, uAmp, uSpan, uPhase, uTwist;
varying vec2 vUv;
void main() {
  vUv = uv;
  float u = 1.0 - uv.y;
  vec3 c = uHead - uDir * u * uLen;
  if (uAmp > 0.0) {
    float s = clamp(dot(c - uOrigin, uDir) / uSpan, 0.0, 1.0);
    vec3 across = cross(vec3(0.0, 1.0, 0.0), uDir);
    across = dot(across, across) < 1e-4 ? vec3(1.0, 0.0, 0.0) : normalize(across);
    float a = uPhase + uTwist * 6.2831853 * s;
    c += uAmp * sin(3.14159265 * s) * (cos(a) * across + sin(a) * 0.7 * vec3(0.0, 1.0, 0.0));
  }
  vec3 side = normalize(cross(uDir, normalize(cameraPosition - c)));
  float w = uW * pow(max(1.0 - u, 0.0), uTaper) + 0.01;
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * (uv.x - 0.5) * w, 1.0);
}`;
const RIBBON_FRAG = /* glsl */ `
uniform float uTime, uSeed, uGain, uFade, uDist, uLen, uHeadSoft;
varying vec2 vUv;
${FIRE_HEAD}
void main() {
  float u = 1.0 - vUv.y;
  float a = abs(vUv.x - 0.5) * 2.0;
  // The noise is pinned to the path travelled (uDist), not to the head: the flames stay where they were left.
  float n = fbm(vec3((uDist - u * uLen) * 1.6, vUv.x * 2.5, uTime * 2.2 + uSeed));
  float v = (1.0 - u) * (1.0 - a * a) * 1.4 + (n - 0.5) * 0.9;
  // A ribbon whose head is in the open (not inside a ball of fire) fades in over its first metres.
  if (uHeadSoft > 0.0) v *= smoothstep(0.0, uHeadSoft / max(uLen, 0.01), u);
  // Feather the sides even where a bright tongue of flame reaches the edge of the strip.
  float coverage = (1.0 - smoothstep(0.62, 1.0, a)) * smoothstep(0.04, 0.44, v) * uFade;
  vec3 c = fireCol(v * 0.93);
  c = mix(uEdge, c, smoothstep(0.14, 0.83, v));
  gl_FragColor = vec4(c, 0.47 * coverage);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= coverage * uGain;
}`;

export type Ribbon = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

/** `headSoft`: metres over which its head fades in (0: a hard head, for one hidden in a ball of fire). */
export function ribbon(col: [RGB, RGB], width: number, taper = 0.6, gain = 1, headSoft = 0): Ribbon {
  const mat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    uniforms: {
      ...firePalette(col),
      uHead: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector3(0, 0, -1) },
      uOrigin: { value: new THREE.Vector3() },
      uAmp: { value: 0 },
      uSpan: { value: 1 },
      uPhase: { value: 0 },
      uTwist: { value: 0 },
      uLen: { value: 0.01 },
      uW: { value: width },
      uTaper: { value: taper },
      uTime: { value: 0 },
      uSeed: { value: rand(0, 40) },
      uGain: { value: gain },
      uFade: { value: 1 },
      uDist: { value: 0 },
      uHeadSoft: { value: headSoft },
    },
    transparent: true,
    depthWrite: false,
    // A little of the floor drops out under the light, as for a swing (kit.ts).
    premultipliedAlpha: true,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, 28), mat);
  // Its vertices are placed in the shader: the geometry's own bounds mean nothing.
  m.frustumCulled = false;
  m.renderOrder = 3;
  return m;
}

/** Points a ribbon: head, direction it travels (unit), length shown, distance travelled so far. */
export function aimRibbon(r: Ribbon, head: THREE.Vector3, dir: THREE.Vector3, len: number, dist: number, time: number): void {
  const u = r.material.uniforms;
  (u.uHead!.value as THREE.Vector3).copy(head);
  (u.uDir!.value as THREE.Vector3).copy(dir);
  u.uLen!.value = Math.max(0.01, len);
  u.uDist!.value = dist;
  u.uTime!.value = time;
}

/** Winds a ribbon around the path from `origin` (length `span`, along its uDir) as a helix (see RIBBON_VERT). */
export function helixRibbon(r: Ribbon, origin: THREE.Vector3, span: number, amp: number, phase: number, twist: number): void {
  const u = r.material.uniforms;
  (u.uOrigin!.value as THREE.Vector3).copy(origin);
  u.uSpan!.value = Math.max(0.01, span);
  u.uAmp!.value = amp;
  u.uPhase!.value = phase;
  u.uTwist!.value = twist;
}

/**
 * A ring of light on the floor at radius uK (share of the plane's half size), uWid wide. It varies only around the
 * ring, slowly: no flicker in time, no bands across it.
 */
const RING_FRAG = /* glsl */ `
uniform float uK, uWid, uA, uSeed;
varying vec3 vL;
${FIRE_HEAD}
void main() {
  float l = length(vL.xz);
  float d = (l - uK) / uWid;
  vec2 dir = vL.xz / max(l, 0.001);
  float n = noise(vec3(dir * 2.5, uSeed));
  // A narrow yellow crest cools to the signature edge on both sides.
  float g = exp(-d * d * 1.45) * (0.8 + 0.35 * n);
  vec3 c = mix(uEdge, uMid, smoothstep(0.25, 0.92, g));
  c = mix(c, uYel, smoothstep(0.89, 1.16, g));
  gl_FragColor = vec4(c, g * uA);
  #include <colorspace_fragment>
}`;

const flatSquare = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

/** A ring of light on the floor going from radius r0 to r1 (shrinking if r1 < r0) over `dur`, fading out. */
export function ringWave(kit: Kit, x: number, z: number, r0: number, r1: number, dur: number, col: [RGB, RGB], width = 0.35, alpha = 1): void {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: RING_FRAG,
    uniforms: { ...firePalette(col), uK: { value: 0 }, uWid: { value: 0.1 }, uA: { value: 0 }, uSeed: { value: rand(0, 40) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(flatSquare, mat);
  m.position.set(x, 0.05, z);
  m.renderOrder = 2;
  kit.fade(m, [mat], dur, (k) => {
    const r = r0 + (r1 - r0) * (1 - (1 - k) ** 2);
    const half = r + width * 2;
    m.scale.setScalar(half);
    mat.uniforms.uK!.value = r / half;
    mat.uniforms.uWid!.value = width / half;
    mat.uniforms.uA!.value = alpha * (1 - k);
  });
}

/**
 * The floor under a blast, on a disc of radius uR: cracks running out from the middle and a hot heart (uWarm, uCrack),
 * cooling toward the dark red and fading (uCool). It breathes slowly, as a whole.
 */
const CRACKS_FRAG = /* glsl */ `
uniform float uTime, uR, uWarm, uCrack, uCool, uSeed, uGain;
varying vec3 vL;
${FIRE_HEAD}
void main() {
  vec2 p = vL.xz;
  float l = length(p);
  float r = l / uR;
  vec2 d = p / max(l, 0.001);
  float cr = fbm(vec3(d * 2.3 + uSeed, l * 0.5));
  float crack = (1.0 - smoothstep(0.0, 0.03 + 0.02 * r, abs(cr - 0.5))) * smoothstep(1.02, 0.15, r) * uCrack * (1.0 - 0.85 * uCool);
  float heart = exp(-r * r * 2.6) * uWarm * 0.45 * (1.0 - 0.7 * uCool);
  float v = max(crack * 1.1, heart) * (0.92 + 0.08 * sin(uTime * 5.0 + uSeed));
  vec3 c = mix(uEdge, uMid, smoothstep(0.1, 0.4, v));
  c = mix(c, uYel, smoothstep(0.4, 0.7, v));
  c = mix(c, uCore, smoothstep(0.7, 0.95, v));
  gl_FragColor = vec4(c * smoothstep(0.02, 0.15, v) * uGain + uEdge * heart * 0.25, 1.0);
  #include <colorspace_fragment>
}`;

/** A dark ragged disc of radius 1 under a blast (normal blending). */
const CHAR_FRAG = /* glsl */ `
uniform float uA, uSeed;
varying vec3 vL;
${NOISE}
void main() {
  float l = length(vL.xz);
  float n = fbm(vec3(vL.xz * 1.3, uSeed));
  gl_FragColor = vec4(0.07, 0.035, 0.02, smoothstep(1.0, 0.55, l + (n - 0.5) * 0.5) * uA * 0.6);
  #include <colorspace_fragment>
}`;

const disc = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2);

export type Cracks = THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;

/** Cracks of fire on a disc of radius `r`, at rest (uWarm, uCrack and uCool at 0): set them, add the mesh. */
export function cracks(col: [RGB, RGB], r: number, gain = 1): Cracks {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: CRACKS_FRAG,
    uniforms: { ...firePalette(col), uTime: { value: 0 }, uR: { value: 1 }, uWarm: { value: 0 }, uCrack: { value: 0 }, uCool: { value: 0 }, uSeed: { value: rand(0, 40) }, uGain: { value: gain } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(disc, mat);
  // The disc is radius 1 scaled to r: the shader works on the unit disc.
  m.scale.setScalar(r);
  m.renderOrder = 2;
  return m;
}

/** Where a blast hit: cracks that flare and cool over `dur`, over char that outlasts them. */
export function scorch(kit: Kit, x: number, z: number, r: number, dur: number, col: [RGB, RGB]): void {
  const c = cracks(col, r, 1.2);
  c.position.set(x, 0.03, z);
  const u = c.material.uniforms;
  u.uCrack!.value = 1;
  kit.fade(c, [c.material], dur, (k) => {
    u.uTime!.value = kit.time;
    u.uWarm!.value = 1 - 0.6 * k;
    u.uCool!.value = Math.max(0, (k - 0.12) / 0.88);
  });
  const charMat = new THREE.ShaderMaterial({
    vertexShader: LOCAL_VERT,
    fragmentShader: CHAR_FRAG,
    uniforms: { uA: { value: 1 }, uSeed: { value: rand(0, 40) } },
    transparent: true,
    depthWrite: false,
  });
  const ch = new THREE.Mesh(disc, charMat);
  ch.position.set(x, 0.02, z);
  ch.scale.setScalar(r * 1.1);
  ch.renderOrder = 1;
  kit.fade(ch, [charMat], dur * 1.3, (k) => (charMat.uniforms.uA!.value = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4));
}

let smokeTex: THREE.Texture | null = null;
/** Soft smoke: overlapping soft blobs, no edge. Tinted by the sprite's colour. */
export function smokeTexture(): THREE.Texture {
  if (smokeTex) return smokeTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 14; i++) {
    const x = 64 + rand(-18, 18);
    const y = 64 + rand(-18, 18);
    const r = rand(18, 34);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(255,255,255,.55)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (smokeTex = shareTexture(t));
}

let lava: THREE.Texture | null = null;
/** The glowing cracks of the lava rock, drawn once for the session: the warm-up's meteor uploads it for every other. */
function lavaCracks(): THREE.Texture {
  if (lava) return lava;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 256, 256);
  g.lineCap = "round";
  for (let i = 0; i < 26; i++) {
    let x = rand(0, 256);
    let y = rand(0, 256);
    let a = rand(0, TAU);
    g.strokeStyle = `rgb(255,${Math.floor(rand(120, 200))},60)`;
    for (let k = 0; k < 7; k++) {
      g.lineWidth = rand(1.5, 4);
      g.beginPath();
      g.moveTo(x, y);
      a += rand(-0.7, 0.7);
      x += Math.cos(a) * 12;
      y += Math.sin(a) * 12;
      g.lineTo(x, y);
      g.stroke();
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return (lava = shareTexture(map));
}

/** A crust of dark rock with lava glowing in its cracks (the emissive map), lit like any object: no ink, no bands. */
export function lavaRockMaterial(glow: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x3b2622, roughness: 0.95, emissive: 0xff6a1a, emissiveMap: lavaCracks(), emissiveIntensity: glow });
}

/** A soft additive glow that swells and fades over `dur`. */
export function flareAt(kit: Kit, glowMap: THREE.Texture, x: number, y: number, z: number, size: number, dur: number, c: THREE.ColorRepresentation = HOT): void {
  const mat = new THREE.SpriteMaterial({ map: glowMap, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(mat);
  s.position.set(x, y, z);
  kit.fade(s, [mat], dur, (k) => {
    s.scale.setScalar(size * (0.5 + 0.8 * k));
    mat.opacity = 1 - k;
  });
}


/**
 * A ring of low flames on the floor, ray-marched: flames uH high around radius uR (m), uW thick, under uLife (0 to 1).
 * Its own space is the floor around its centre, up to `rmax` out.
 */
const RING_FLAMES_FRAG = /* glsl */ `
uniform float uTime, uR, uW, uH, uLife, uSeed;
${FIRE_HEAD}
float field(vec3 p) {
  float r = length(p.xz);
  vec2 d = p.xz / max(r, 0.001);
  float h = uH * (0.55 + 0.6 * noise(vec3(d * 3.0, uTime * 1.5 + uSeed))) * uLife;
  if (h < 0.03) return -1.0;
  float y = p.y / h;
  float w = abs(r - uR) / (uW * (1.15 - 0.75 * clamp(y, 0.0, 1.0)));
  float n = fbm(vec3(d.x * uR * 1.4 + uSeed, p.y * 1.15 - uTime * 3.6, d.y * uR * 1.4));
  return (1.0 - y) + (n - 0.5) * (0.8 + 1.3 * clamp(y, 0.0, 1.2)) - w * w * 0.85 - 0.08;
}
vec3 shade(float v) { return fireCol(v); }
${marchMain(32)}`;

export type RingFlames = THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;

export function ringFlames(col: [RGB, RGB], rmax: number, height: number): RingFlames {
  const m = marched(
    RING_FLAMES_FRAG,
    { ...firePalette(col), uTime: { value: 0 }, uR: { value: 0.5 }, uW: { value: 0.45 }, uH: { value: height }, uLife: { value: 0 }, uSeed: { value: rand(0, 40) } },
    new THREE.Vector3(-rmax, 0, -rmax),
    new THREE.Vector3(rmax, height * 2.2, rmax),
  );
  m.material.uniforms.uGain!.value = 1.2;
  return m;
}

/** Seconds: a nova's ring of flames rushing out, then sinking. */
const NOVA_OUT = 0.22;
const NOVA_SINK = 0.38;

/**
 * A blast out from (x, z) to `radius`: a ring of low flames rushing out and sinking, a ring of light ahead of it,
 * light cracks and char under where it started, sparks thrown flat. Flame Shield, Flash Fire.
 */
export function flameNova(kit: Kit, x: number, z: number, radius: number, col: [RGB, RGB]): void {
  const rmax = radius + 0.8;
  const ring = ringFlames(col, rmax, 1.1);
  ring.position.set(x, 0, z);
  const u = ring.material.uniforms;
  kit.fade(ring, [ring.material], NOVA_OUT + NOVA_SINK, (k) => {
    const t = k * (NOVA_OUT + NOVA_SINK);
    u.uTime!.value = kit.time;
    u.uR!.value = 0.6 + (radius - 0.6) * (1 - (1 - Math.min(1, t / NOVA_OUT)) ** 2);
    u.uLife!.value = t < NOVA_OUT ? 1.1 : Math.max(0, 1 - (t - NOVA_OUT) / NOVA_SINK);
  }, [ring.geometry]);
  ringWave(kit, x, z, 0.5, rmax, 0.35, col, 0.35, 1);
  scorch(kit, x, z, radius * 0.75, 1.2, col);
  kit.particles.emit(x, 0.4, z, { n: 60, spd: 9, up: 0.3, col: [1, 0.95, 0.78], col2: col[0], life: 0.45, size: 0.4, drag: 2.2 });
}

/** A shell of heat (on a sphere): bright on its rim, flames licking up from its lower half, no edge anywhere. */
const SHELL_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main() {
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  vW = position;
  gl_Position = projectionMatrix * mv;
}`;
const SHELL_FRAG = /* glsl */ `
uniform float uTime, uA, uSeed;
varying vec3 vN; varying vec3 vV; varying vec3 vW;
${FIRE_HEAD}
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float n = fbm(vec3(vW.x * 2.2, vW.y * 2.0 - uTime * 2.4, vW.z * 2.2 + uSeed));
  float lick = smoothstep(0.35, 0.95, n + (0.2 - vW.y) * 0.9);
  // Keep the face and team ring clear through the centre of the shield.
  float g = (smoothstep(0.33, 0.96, rim) * 0.86 + lick * 0.6 * rim + 0.025) * uA;
  vec3 c = mix(uEdge, uMid, smoothstep(0.16, 0.58, g));
  c = mix(c, uYel, smoothstep(0.61, 1.0, g));
  gl_FragColor = vec4(c, min(1.0, g));
  #include <colorspace_fragment>
}`;

export type Shell = THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;

/** A shell of heat of radius 1 (scale it); `uA` is how strongly it burns. */
export function heatShell(col: [RGB, RGB]): Shell {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    uniforms: { ...firePalette(col), uTime: { value: 0 }, uA: { value: 0 }, uSeed: { value: rand(0, 40) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), mat);
  m.renderOrder = 4;
  return m;
}
