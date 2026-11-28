// Pyra's Meteor, drawn in code (no Spine): any falling ground AoE that does not leave a zone behind.
// Fall: a molten rock with glowing cracks and an ink outline, a banded flame trail along its path, the ground under it
// warming up. Impact: a white flash, a cel-shaded fireball dome that burns away from the inside out, shockwaves,
// bouncing debris, inked smoke puffs and glowing cracks in the floor that cool before the tiles drop.
// Purely cosmetic, so Math.random is fine here.

import * as THREE from "three";
import type { Particles } from "./Particles.ts";
import { G, TAU, rand, type RGB } from "./gfx.ts";

/** The ink of the character outlines (toon.ts), so the rock reads as part of the same drawing. */
const INK = 0x2e1519;
const HOT = new THREE.Color("#fff3c4");
/**
 * Where the rock comes from, relative to the impact point: high, to the right and toward the camera (which always
 * sits on +z), so the whole fall stays in frame and reads as a dive from the upper right. From the far side it would
 * spend most of its fall above the top of the screen.
 */
const FROM = new THREE.Vector3(5, 14, 6);
const BACK = FROM.clone().normalize();
const ROCK_SIZE = 0.95;
/** The flame starts a little behind the rock, so the rock itself stays visible at its head. */
const TRAIL = { width: 1.05, length: 10, behind: 0.55 };
/** Seconds: the fireball, the cracks in the floor (shorter than the floor's crumble), the smoke. */
const DOME_TIME = 0.6;
const CRATER_TIME = 1.4;

const NOISE = /* glsl */ `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
`;

const VERT = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vV;
void main() {
  vP = position;
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/** Dark crust in two cel bands, lava in the cracks (pulsing), a hot rim on the silhouette. */
const ROCK_FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uCrust; uniform vec3 uLava; uniform vec3 uHot;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE}
void main() {
  float n = fbm(vP * 2.4);
  float crack = 1.0 - smoothstep(0.0, 0.07, abs(n - 0.5));
  float lit = dot(vN, normalize(vec3(-0.3, 0.8, 0.5)));
  vec3 col = uCrust * (lit > 0.15 ? 1.0 : 0.55);
  float pulse = 0.8 + 0.2 * sin(uTime * 14.0 + n * 25.0);
  if (crack > 0.3) col = (crack > 0.75 ? uHot : uLava) * pulse;
  float rim = 1.0 - max(dot(vN, vV), 0.0);
  if (rim > 0.72) col = mix(col, uLava, 0.75);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** A flame cone in hard bands: white-hot at the head, ability colour, dark red licks at the tail. */
const TRAIL_FRAG = /* glsl */ `
uniform float uTime; uniform float uFade; uniform vec3 uCore; uniform vec3 uMid; uniform vec3 uEdge;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE}
void main() {
  float along = vP.y;
  float n = fbm(vec3(vP.x * 2.2, along * 7.0 - uTime * 9.0, vP.z * 2.2));
  float facing = abs(dot(vN, vV));
  float d = (1.0 - along) * (0.35 + 0.9 * facing) + (n - 0.5) * 0.9;
  if (d < 0.2) discard;
  vec3 col = d > 0.78 ? uCore : d > 0.45 ? uMid : uEdge;
  gl_FragColor = vec4(col, uFade);
  #include <colorspace_fragment>
}`;

/** The fireball: cel bands by heat, and it burns away where the noise falls under a rising threshold, edged in ink. */
const DOME_FRAG = /* glsl */ `
uniform float uAge; uniform vec3 uHot; uniform vec3 uMid; uniform vec3 uDark; uniform vec3 uInk;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE}
void main() {
  float n = fbm(vP * 2.6 + vec3(0.0, -uAge * 2.5, 0.0));
  float cut = uAge * 1.2 - 0.15;
  if (n < cut) discard;
  float heat = max(dot(vN, vV), 0.0) * 0.5 + (n - 0.5) * 1.4 - uAge * 1.1 + vP.y * 0.2;
  vec3 col = heat > 0.5 ? uHot : heat > 0.12 ? uMid : uDark;
  if (uAge > 0.08 && n - cut < 0.05) col = uInk;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function rockGeometry(detail: number, rough: number, phase: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // A function of the position, so the copies of a vertex on neighbouring faces move together.
    const d = Math.sin(v.x * 3.1 + phase) * Math.sin(v.y * 2.7 + 1.9 * phase) * Math.sin(v.z * 3.7 + 0.3) + 0.5 * Math.sin(v.x * 7.3 - v.z * 5.1 + phase);
    v.multiplyScalar(1 + rough * d);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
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

interface Textures {
  glow: THREE.Texture;
  puff: THREE.Texture;
  cracks: THREE.Texture;
}

let textures: Textures | null = null;
function tex(): Textures {
  if (textures) return textures;
  const glow = canvas(128, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.35, "rgba(255,255,255,0.45)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  });
  // A cartoon smoke puff: flat body, a lighter lobe, an ink edge. Tinted by the sprite's colour.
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
  // Jagged cracks running out from the centre, with a broken ring: drawn white, tinted lava.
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
  return (textures = { glow, puff, cracks });
}

const color = (c: RGB): THREE.Color => new THREE.Color().setRGB(c[0], c[1], c[2]);

interface Fall {
  group: THREE.Group;
  rock: THREE.Group;
  trail: THREE.Mesh;
  trailMat: THREE.ShaderMaterial;
  glow: THREE.Sprite;
  spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Local clock: advanced every frame for a smooth fall, pulled back to the sim's when it drifts. */
  t: number;
  col: [RGB, RGB];
  spin: THREE.Vector3;
}

interface Chunk {
  obj: THREE.Group;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
  life: number;
  size: number;
  col: [RGB, RGB];
}

interface Puff {
  sprite: THREE.Sprite;
  v: THREE.Vector3;
  t: number;
  life: number;
  s0: number;
  s1: number;
  o: number;
}

/** Anything else that plays out over time and then goes: flashes, waves, the dome, the crater, the flare. */
interface Fade {
  obj: THREE.Object3D;
  mats: THREE.Material[];
  t: number;
  dur: number;
  step: (k: number) => void;
}

export class Meteor {
  readonly group = new THREE.Group();
  private readonly falls = new Map<number, Fall>();
  private readonly chunks: Chunk[] = [];
  private readonly puffs: Puff[] = [];
  private readonly fades: Fade[] = [];
  /** Always in the scene, so a meteor does not change the light count (and recompile every material) mid-fight. */
  private readonly light = new THREE.PointLight(0xff8a3a, 0, 26, 1.5);
  private flashT = 1;
  private readonly rockGeo = rockGeometry(2, 0.16, 0.7);
  private readonly chunkGeos = [0.4, 1.3, 2.2].map((ph) => rockGeometry(0, 0.25, ph));
  private readonly trailGeo = new THREE.CylinderGeometry(0, 1, 1, 24, 16, true).translate(0, 0.5, 0);
  private readonly beamGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0);
  private readonly domeGeo = new THREE.SphereGeometry(1, 40, 20, 0, TAU, 0, Math.PI / 2);
  private readonly inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  private readonly rockMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: ROCK_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uCrust: { value: new THREE.Color("#4a2a24") },
      uLava: { value: new THREE.Color("#ff6a1a") },
      uHot: { value: HOT.clone() },
    },
  });

  /**
   * The falling rock is drawn over its own trail: the trail streams back toward the camera and would hide it.
   * Ink first, then the body, both without the depth test (the rock is high in the air, nothing stands in front of it).
   */
  private readonly rockTopMat = this.rockMat.clone();
  private readonly inkTopMat = this.inkMat.clone();

  constructor(private readonly particles: Particles) {
    this.group.add(this.light);
    this.rockTopMat.uniforms = this.rockMat.uniforms;
    // Transparent (at full opacity) so they go in the same pass as the trail, where renderOrder puts them after it.
    for (const m of [this.rockTopMat, this.inkTopMat]) {
      m.depthTest = false;
      m.transparent = true;
    }
  }

  private rock(geo: THREE.BufferGeometry, size: number, onTop = false): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(geo, onTop ? this.rockTopMat : this.rockMat);
    const ink = new THREE.Mesh(geo, onTop ? this.inkTopMat : this.inkMat);
    ink.scale.setScalar(1.09);
    if (onTop) {
      ink.renderOrder = 3;
      body.renderOrder = 4;
    }
    g.add(body, ink);
    g.scale.setScalar(size);
    return g;
  }

  // ---------- the fall ----------

  /** Draws the rock of ground effect `id` at sim time `t` of its `delay`. Fx calls it every frame while it falls. */
  fall(id: number, x: number, z: number, radius: number, t: number, delay: number, dt: number, col: [RGB, RGB]): void {
    let f = this.falls.get(id);
    if (!f) this.falls.set(id, (f = this.makeFall(x, z, col, t)));
    f.t += dt;
    if (Math.abs(f.t - t) > 0.1) f.t = t;
    const k = Math.min(1, f.t / delay);
    // Accelerates into the ground.
    const left = 1 - (0.55 * k + 0.45 * k * k);
    const rx = x + FROM.x * left;
    const ry = FROM.y * left + ROCK_SIZE * 0.6;
    const rz = z + FROM.z * left;
    f.rock.position.set(rx, ry, rz);
    f.rock.rotation.x += f.spin.x * dt;
    f.rock.rotation.y += f.spin.y * dt;
    f.rock.rotation.z += f.spin.z * dt;
    f.trail.position.set(rx + BACK.x * TRAIL.behind, ry + BACK.y * TRAIL.behind, rz + BACK.z * TRAIL.behind);
    // Longer as it speeds up, and never through the floor.
    f.trail.scale.set(TRAIL.width, TRAIL.length * (0.6 + 0.4 * k), TRAIL.width);
    f.trailMat.uniforms.uFade!.value = Math.min(1, k * 6);
    f.glow.position.set(rx, ry, rz);
    f.glow.scale.setScalar(4.2 + Math.sin(f.t * 40) * 0.25);
    f.spot.scale.setScalar(radius * (0.35 + 0.65 * k));
    f.spot.material.opacity = 0.1 + 0.55 * k * k;
    if (dt > 0) {
      // Embers shed behind the rock, and the air above the spot shimmering with heat.
      this.particles.emit(rx, ry, rz, { n: 4, spd: 1.6, dx: BACK.x, dz: BACK.z, cone: 0.6, vy: BACK.y * 7, col: f.col[0], col2: f.col[1], life: 0.5, size: 0.7, jit: 0.5, drag: 1.5 });
      if (Math.random() < k) this.particles.emit(x + rand(-1, 1) * radius * 0.5, 0.2, z + rand(-1, 1) * radius * 0.5, { spd: 0.2, vy: 2.5, col: f.col[0], col2: f.col[1], life: 0.4, size: 0.3 });
      if (Math.random() < dt * 10) this.puff(rx + BACK.x * 3, ry + BACK.y * 3, rz + BACK.z * 3, BACK.clone().multiplyScalar(2), 0.7, 0.7, 1.6, 0x7a6460, 0.6);
    }
    this.light.position.set(rx, Math.max(1.5, ry), rz);
    this.light.intensity = Math.max(this.light.intensity, 30 + 220 * k * k);
  }

  private makeFall(x: number, z: number, col: [RGB, RGB], t: number): Fall {
    const group = new THREE.Group();
    const rock = this.rock(this.rockGeo, ROCK_SIZE, true);
    const trailMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: TRAIL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uFade: { value: 0 },
        uCore: { value: HOT.clone() },
        uMid: { value: color(col[0]) },
        uEdge: { value: color(col[1]) },
      },
    });
    const trail = new THREE.Mesh(this.trailGeo, trailMat);
    trail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), BACK);
    trail.renderOrder = 2;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex().glow, color: color(col[0]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
    const spot = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ map: tex().glow, color: color(col[0]), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    spot.position.set(x, 0.05, z);
    group.add(rock, trail, glow, spot);
    this.group.add(group);
    return { group, rock, trail, trailMat, glow, spot, t, col, spin: new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-3, 3)) };
  }

  /** The ground effect is gone (burst, round over, rewound): drop its rock. */
  end(id: number): void {
    const f = this.falls.get(id);
    if (!f) return;
    this.group.remove(f.group);
    f.trailMat.dispose();
    f.glow.material.dispose();
    f.spot.material.dispose();
    this.falls.delete(id);
  }

  // ---------- the cast and the impact ----------

  /** The caster calls it down: a beam of fire shoots up into the sky. */
  flare(x: number, z: number, col: [RGB, RGB]): void {
    const mat = new THREE.MeshBasicMaterial({ color: color(col[0]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beam = new THREE.Mesh(this.beamGeo, mat);
    beam.position.set(x, 0, z);
    this.fade(beam, [mat], 0.5, (k) => {
      beam.scale.set(0.45 * (1 - k) + 0.05, 4 + 26 * Math.sqrt(k), 0.45 * (1 - k) + 0.05);
      mat.opacity = 0.9 * (1 - k);
    });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      this.particles.emit(x + Math.cos(a) * 0.7, 0.3 + i * 0.12, z + Math.sin(a) * 0.7, { spd: 0.6, vy: 9 + i * 0.3, col: col[0], col2: col[1], life: 0.55, size: 0.45, drag: 1 });
    }
  }

  impact(id: number, x: number, z: number, r: number, col: [RGB, RGB]): void {
    this.end(id);
    this.flashT = 0;
    this.light.position.set(x, 2.5, z);

    // White flash at the core.
    const flashMat = new THREE.MeshBasicMaterial({ color: HOT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const flash = new THREE.Mesh(G.sphere, flashMat);
    flash.position.set(x, 0.3, z);
    this.fade(flash, [flashMat], 0.18, (k) => {
      flash.scale.setScalar(r * (0.25 + 0.75 * Math.sqrt(k)));
      flashMat.opacity = 1 - k;
    });

    // The fireball.
    const domeMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: DOME_FRAG,
      uniforms: {
        uAge: { value: 0 },
        uHot: { value: HOT.clone() },
        uMid: { value: color(col[0]) },
        uDark: { value: color(col[1]) },
        uInk: { value: new THREE.Color(INK) },
      },
    });
    const dome = new THREE.Mesh(this.domeGeo, domeMat);
    dome.position.set(x, 0, z);
    dome.rotation.y = rand(0, TAU);
    this.fade(dome, [domeMat], DOME_TIME, (k) => {
      const grow = 1 - (1 - Math.min(1, k * 2.5)) ** 3;
      const s = r * (0.35 + 0.6 * grow);
      dome.scale.set(s, s * (0.7 + 0.25 * k), s);
      domeMat.uniforms.uAge!.value = k;
    });

    // Shockwaves on the ground: a fast thick one and a slow thin one.
    this.wave(x, z, r * 0.5, r * 1.9, 0.38, G.band, col[0], 0.95);
    this.wave(x, z, r * 0.8, r * 2.6, 0.65, G.ring, [1, 0.9, 0.7], 0.7);

    // Cracks glowing in the floor, cooling down (gone before the tiles crumble), over a dark scorch.
    const scorchMat = new THREE.MeshBasicMaterial({ color: 0x1a0a06, transparent: true, opacity: 0.55, depthWrite: false });
    const scorch = new THREE.Mesh(G.circle, scorchMat);
    scorch.position.set(x, 0.022, z);
    scorch.scale.setScalar(r * 0.85);
    scorch.renderOrder = -1;
    this.fade(scorch, [scorchMat], CRATER_TIME, (k) => (scorchMat.opacity = 0.55 * (1 - k * k)));
    const crackMat = new THREE.MeshBasicMaterial({ map: tex().cracks, color: color(col[0]), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const cracks = new THREE.Mesh(G.circle, crackMat);
    cracks.position.set(x, 0.03, z);
    cracks.rotation.y = rand(0, TAU);
    cracks.scale.setScalar(r * 1.05);
    const lava = color(col[0]);
    const cool = color(col[1]);
    this.fade(cracks, [crackMat], CRATER_TIME, (k) => {
      crackMat.color.copy(HOT).lerp(lava, Math.min(1, k * 4)).lerp(cool, Math.max(0, k * 1.5 - 0.5));
      crackMat.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    });

    // Debris.
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.25, 0.25);
      const sp = rand(4, 9);
      const size = rand(0.18, 0.42);
      const obj = this.rock(this.chunkGeos[i % this.chunkGeos.length]!, size);
      obj.position.set(x + Math.cos(a) * 0.6, 0.5, z + Math.sin(a) * 0.6);
      this.group.add(obj);
      this.chunks.push({ obj, v: new THREE.Vector3(Math.cos(a) * sp, rand(6, 11), Math.sin(a) * sp), spin: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), t: 0, life: rand(0.9, 1.3), size, col });
    }

    // Smoke: a ring rolling outward and a column rising.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rand(-0.2, 0.2);
      const v = new THREE.Vector3(Math.cos(a) * rand(4, 6), rand(0.3, 1), Math.sin(a) * rand(4, 6));
      this.puff(x + Math.cos(a) * r * 0.6, 0.4, z + Math.sin(a) * r * 0.6, v, rand(0.7, 1), 0.9, 2, 0xa48c80, 0.75);
    }
    // The column rises once the fireball has burnt through, and stays light enough to see the fight through it.
    for (let i = 0; i < 5; i++) {
      const v = new THREE.Vector3(rand(-0.5, 0.5), rand(2.5, 4), rand(-0.5, 0.5));
      this.puff(x + rand(-0.8, 0.8), 1.5 + i * 0.4, z + rand(-0.8, 0.8), v, rand(1.1, 1.5), 1.1, 2.6, 0x806a64, 0.65, DOME_TIME * 0.6);
    }

    // Embers.
    const p = this.particles;
    p.emit(x, 0.5, z, { n: 80, spd: 10, up: 1.3, vy: 3, col: col[0], col2: col[1], life: 1, size: 0.55, drag: 1.4, grav: 8, jit: 1.5 });
    p.emit(x, 1, z, { n: 30, spd: 2, vy: 7, col: [1, 0.95, 0.75], col2: col[0], life: 0.7, size: 0.4, drag: 1, jit: r * 0.6 });
  }

  // ---------- helpers ----------

  private fade(obj: THREE.Object3D, mats: THREE.Material[], dur: number, step: (k: number) => void): void {
    step(0);
    this.group.add(obj);
    this.fades.push({ obj, mats, t: 0, dur, step });
  }

  private wave(x: number, z: number, r0: number, r1: number, dur: number, geo: THREE.BufferGeometry, col: RGB, opacity: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: color(col), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 0.08, z);
    this.fade(m, [mat], dur, (k) => {
      m.scale.setScalar(r0 + (r1 - r0) * (1 - (1 - k) ** 2));
      mat.opacity = opacity * (1 - k);
    });
  }

  private puff(x: number, y: number, z: number, v: THREE.Vector3, life: number, s0: number, s1: number, tint: number, o: number, delay = 0): void {
    const mat = new THREE.SpriteMaterial({ map: tex().puff, color: tint, transparent: true, depthWrite: false, opacity: o, rotation: rand(0, TAU) });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(s0);
    sprite.visible = delay <= 0;
    this.group.add(sprite);
    this.puffs.push({ sprite, v, t: -delay, life, s0, s1, o });
  }

  update(dt: number, time: number): void {
    this.rockMat.uniforms.uTime!.value = time;
    for (const f of this.falls.values()) f.trailMat.uniforms.uTime!.value = time;
    this.flashT += dt;
    this.light.intensity = this.flashT < 0.5 ? 420 * (1 - this.flashT / 0.5) ** 2 : 0;

    for (let i = this.fades.length - 1; i >= 0; i--) {
      const f = this.fades[i]!;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.step(k);
      if (k >= 1) {
        this.group.remove(f.obj);
        for (const m of f.mats) m.dispose();
        this.fades.splice(i, 1);
      }
    }

    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]!;
      c.t += dt;
      c.v.y -= 22 * dt;
      c.obj.position.addScaledVector(c.v, dt);
      if (c.obj.position.y < c.size && c.v.y < 0) {
        // One heavy bounce, then it skids.
        c.obj.position.y = c.size;
        c.v.set(c.v.x * 0.5, -c.v.y * 0.3, c.v.z * 0.5);
        c.spin.multiplyScalar(0.5);
      }
      c.obj.rotation.x += c.spin.x * dt;
      c.obj.rotation.y += c.spin.y * dt;
      c.obj.rotation.z += c.spin.z * dt;
      const k = c.t / c.life;
      c.obj.scale.setScalar(c.size * Math.min(1, (1 - k) * 4));
      if (dt > 0 && k < 0.7) this.particles.emit(c.obj.position.x, c.obj.position.y, c.obj.position.z, { spd: 0.3, col: c.col[0], col2: c.col[1], life: 0.3, size: 0.35 });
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
    for (const id of [...this.falls.keys()]) this.end(id);
    for (const f of this.fades) {
      this.group.remove(f.obj);
      for (const m of f.mats) m.dispose();
    }
    for (const c of this.chunks) this.group.remove(c.obj);
    for (const p of this.puffs) {
      this.group.remove(p.sprite);
      p.sprite.material.dispose();
    }
    this.fades.length = this.chunks.length = this.puffs.length = 0;
    this.flashT = 1;
  }
}
