// Pyra's Meteor: any falling ground AoE that does not leave a zone behind.
// Fall: a molten rock with glowing cracks and an ink outline, a banded flame trail along its path, the ground under it
// warming up. Impact: a white flash, a cel-shaded fireball dome that burns away from the inside out, shockwaves,
// bouncing debris, inked smoke puffs and glowing cracks in the floor that cool before the tiles drop.

import * as THREE from "three";
import { G, TAU, rand, type RGB } from "../gfx.ts";
import { HOT, NOISE, burnMat, color, flatMat, inkMat, inked, rockGeometry, shader, tex, type Kit } from "./kit.ts";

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
/** Seconds: the fireball, the cracks in the floor (shorter than the floor's crumble). */
const DOME_TIME = 0.6;
const CRATER_TIME = 1.4;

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

export class Meteor {
  private readonly falls = new Map<number, Fall>();
  private readonly rockGeo = rockGeometry(2, 0.16, 0.7);
  private readonly chunkGeos = [0.4, 1.3, 2.2].map((ph) => rockGeometry(0, 0.25, ph));
  private readonly trailGeo = new THREE.CylinderGeometry(0, 1, 1, 24, 16, true).translate(0, 0.5, 0);
  private readonly beamGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0);
  private readonly domeGeo = new THREE.SphereGeometry(1, 40, 20, 0, TAU, 0, Math.PI / 2);
  private readonly ink = inkMat();
  private readonly rockMat = shader(ROCK_FRAG, {
    uTime: { value: 0 },
    uCrust: { value: new THREE.Color("#4a2a24") },
    uLava: { value: new THREE.Color("#ff6a1a") },
    uHot: { value: HOT.clone() },
  });
  /**
   * The falling rock is drawn over its own trail: the trail streams back toward the camera and would hide it.
   * Ink first, then the body, both without the depth test (the rock is high in the air, nothing stands in front of it),
   * and transparent (at full opacity) so they go in the same pass as the trail, where renderOrder puts them after it.
   */
  private readonly rockTopMat = this.rockMat.clone();
  private readonly inkTopMat = this.ink.clone();

  constructor(private readonly kit: Kit) {
    this.rockTopMat.uniforms = this.rockMat.uniforms;
    for (const m of [this.rockTopMat, this.inkTopMat]) {
      m.depthTest = false;
      m.transparent = true;
    }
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
    f.trail.scale.set(TRAIL.width, TRAIL.length * (0.6 + 0.4 * k), TRAIL.width);
    f.trailMat.uniforms.uTime!.value = this.kit.time;
    f.trailMat.uniforms.uFade!.value = Math.min(1, k * 6);
    f.glow.position.set(rx, ry, rz);
    f.glow.scale.setScalar(4.2 + Math.sin(f.t * 40) * 0.25);
    f.spot.scale.setScalar(radius * (0.35 + 0.65 * k));
    f.spot.material.opacity = 0.1 + 0.55 * k * k;
    const p = this.kit.particles;
    if (dt > 0) {
      // Embers shed behind the rock, and the air above the spot shimmering with heat.
      p.emit(rx, ry, rz, { n: 4, spd: 1.6, dx: BACK.x, dz: BACK.z, cone: 0.6, vy: BACK.y * 7, col: f.col[0], col2: f.col[1], life: 0.5, size: 0.7, jit: 0.5, drag: 1.5 });
      if (Math.random() < k) p.emit(x + rand(-1, 1) * radius * 0.5, 0.2, z + rand(-1, 1) * radius * 0.5, { spd: 0.2, vy: 2.5, col: f.col[0], col2: f.col[1], life: 0.4, size: 0.3 });
      if (Math.random() < dt * 10) {
        this.kit.puff(rx + BACK.x * 3, ry + BACK.y * 3, rz + BACK.z * 3, { v: BACK.clone().multiplyScalar(2), life: 0.7, s0: 0.7, s1: 1.6, tint: 0x7a6460, opacity: 0.6 });
      }
    }
    this.kit.glow(rx, Math.max(1.5, ry), rz, 0xff8a3a, 30 + 220 * k * k);
  }

  private makeFall(x: number, z: number, col: [RGB, RGB], t: number): Fall {
    const group = new THREE.Group();
    const rock = inked(this.rockGeo, this.rockTopMat, this.inkTopMat);
    rock.children[1]!.renderOrder = 3;
    rock.children[0]!.renderOrder = 4;
    rock.scale.setScalar(ROCK_SIZE);
    const trailMat = shader(
      TRAIL_FRAG,
      { uTime: { value: 0 }, uFade: { value: 0 }, uCore: { value: HOT.clone() }, uMid: { value: color(col[0]) }, uEdge: { value: color(col[1]) } },
      { transparent: true, side: THREE.DoubleSide },
    );
    const trail = new THREE.Mesh(this.trailGeo, trailMat);
    trail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), BACK);
    trail.renderOrder = 2;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex().glow, color: color(col[0]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
    const spot = new THREE.Mesh(G.circle, flatMat(color(col[0]), { additive: true, map: tex().glow }));
    spot.position.set(x, 0.05, z);
    group.add(rock, trail, glow, spot);
    this.kit.group.add(group);
    return { group, rock, trail, trailMat, glow, spot, t, col, spin: new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-3, 3)) };
  }

  /** The ground effect is gone (burst, round over, rewound): drop its rock. */
  end(id: number): void {
    const f = this.falls.get(id);
    if (!f) return;
    this.kit.group.remove(f.group);
    f.trailMat.dispose();
    f.glow.material.dispose();
    f.spot.material.dispose();
    this.falls.delete(id);
  }

  // ---------- the cast and the impact ----------

  /** The caster calls it down: a beam of fire shoots up into the sky. */
  flare(x: number, z: number, col: [RGB, RGB]): void {
    const mat = flatMat(color(col[0]), { additive: true });
    const beam = new THREE.Mesh(this.beamGeo, mat);
    beam.position.set(x, 0, z);
    this.kit.fade(beam, [mat], 0.5, (k) => {
      beam.scale.set(0.45 * (1 - k) + 0.05, 4 + 26 * Math.sqrt(k), 0.45 * (1 - k) + 0.05);
      mat.opacity = 0.9 * (1 - k);
    });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      this.kit.particles.emit(x + Math.cos(a) * 0.7, 0.3 + i * 0.12, z + Math.sin(a) * 0.7, { spd: 0.6, vy: 9 + i * 0.3, col: col[0], col2: col[1], life: 0.55, size: 0.45, drag: 1 });
    }
  }

  impact(id: number, x: number, z: number, r: number, col: [RGB, RGB]): void {
    const kit = this.kit;
    this.end(id);
    kit.flash(x, 2.5, z, 0xff8a3a, 420, 0.5);

    // White flash at the core.
    const flashMat = flatMat(HOT, { additive: true });
    const flash = new THREE.Mesh(G.sphere, flashMat);
    flash.position.set(x, 0.3, z);
    kit.fade(flash, [flashMat], 0.18, (k) => {
      flash.scale.setScalar(r * (0.25 + 0.75 * Math.sqrt(k)));
      flashMat.opacity = 1 - k;
    });

    // The fireball.
    const domeMat = burnMat(HOT, color(col[0]), color(col[1]));
    const dome = new THREE.Mesh(this.domeGeo, domeMat);
    dome.position.set(x, 0, z);
    dome.rotation.y = rand(0, TAU);
    kit.fade(dome, [domeMat], DOME_TIME, (k) => {
      const grow = 1 - (1 - Math.min(1, k * 2.5)) ** 3;
      const s = r * (0.35 + 0.6 * grow);
      dome.scale.set(s, s * (0.7 + 0.25 * k), s);
      domeMat.uniforms.uAge!.value = k;
    });

    // Shockwaves on the ground: a fast thick one and a slow thin one.
    kit.wave(x, z, r * 0.5, r * 1.9, 0.38, col[0], 0.95);
    kit.wave(x, z, r * 0.8, r * 2.6, 0.65, [1, 0.9, 0.7], 0.7, false);

    // Cracks glowing in the floor, cooling down (gone before the tiles crumble), over a dark scorch.
    kit.decal(x, z, r * 0.85, flatMat(0x1a0a06, { opacity: 0.55 }), CRATER_TIME, 0.022, 0.5);
    const crackMat = flatMat(HOT, { additive: true, map: tex().cracks });
    const lava = color(col[0]);
    const cool = color(col[1]);
    const cracks = kit.decal(x, z, r * 1.05, crackMat, CRATER_TIME, 0.03);
    cracks.renderOrder = 0;
    kit.fade(new THREE.Object3D(), [], CRATER_TIME, (k) => crackMat.color.copy(HOT).lerp(lava, Math.min(1, k * 4)).lerp(cool, Math.max(0, k * 1.5 - 0.5)));

    // Debris.
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.25, 0.25);
      const sp = rand(4, 9);
      const obj = inked(this.chunkGeos[i % this.chunkGeos.length]!, this.rockMat, this.ink);
      kit.chunk(obj, x + Math.cos(a) * 0.6, 0.5, z + Math.sin(a) * 0.6, new THREE.Vector3(Math.cos(a) * sp, rand(6, 11), Math.sin(a) * sp), rand(0.18, 0.42), rand(0.9, 1.3), col);
    }

    // Smoke: a ring rolling outward and, once the fireball has burnt through, a column light enough to see through.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rand(-0.2, 0.2);
      const v = new THREE.Vector3(Math.cos(a) * rand(4, 6), rand(0.3, 1), Math.sin(a) * rand(4, 6));
      kit.puff(x + Math.cos(a) * r * 0.6, 0.4, z + Math.sin(a) * r * 0.6, { v, life: rand(0.7, 1), s0: 0.9, s1: 2, tint: 0xa48c80, opacity: 0.75 });
    }
    for (let i = 0; i < 5; i++) {
      const v = new THREE.Vector3(rand(-0.5, 0.5), rand(2.5, 4), rand(-0.5, 0.5));
      kit.puff(x + rand(-0.8, 0.8), 1.5 + i * 0.4, z + rand(-0.8, 0.8), { v, life: rand(1.1, 1.5), s0: 1.1, s1: 2.6, tint: 0x806a64, opacity: 0.65, delay: DOME_TIME * 0.6 });
    }

    // Embers.
    const p = kit.particles;
    p.emit(x, 0.5, z, { n: 80, spd: 10, up: 1.3, vy: 3, col: col[0], col2: col[1], life: 1, size: 0.55, drag: 1.4, grav: 8, jit: 1.5 });
    p.emit(x, 1, z, { n: 30, spd: 2, vy: 7, col: [1, 0.95, 0.75], col2: col[0], life: 0.7, size: 0.4, drag: 1, jit: r * 0.6 });
  }

  update(): void {
    this.rockMat.uniforms.uTime!.value = this.kit.time;
  }

  /** Rocks of ground effects not in `alive` are gone without landing (round over, rewound). */
  retain(alive: Set<number>): void {
    for (const id of [...this.falls.keys()]) if (!alive.has(id)) this.end(id);
  }

  clear(): void {
    for (const id of [...this.falls.keys()]) this.end(id);
  }
}
