// Gochu's Crab Ramen: any falling ground AoE that leaves a zone behind. A cast-iron pot of boiling broth tumbles down,
// steaming and spilling; it lands with a crown splash of broth, flung noodles and a burst of steam, then sinks into
// its own puddle. While the puddle lasts, bubbles swell and pop in it and steam rises.

import * as THREE from "three";
import { G, TAU, rand, type RGB } from "../gfx.ts";
import { NOISE, burnMat, celMat, color, inkMat, inked, shader, tex, type Kit } from "./kit.ts";
import { flareAt } from "./light.ts";

/** Where the pot comes from, relative to the impact point: like the Meteor, in frame and toward the camera. */
const FROM = new THREE.Vector3(2.5, 13, 4);
const POT_SIZE = 1.05;
const IRON = 0x34282e;
const CREAM = new THREE.Color("#fff1dc");
const NOODLE = 0xffe2a6;
const STEAM = 0xf4ece6;
/** Seconds for the landed pot to sink into the puddle. */
const SINK_TIME = 1.4;

/** Broth: swirling bands of the broth colour with a lighter fat sheen and dark chili flecks, simmering. */
const BROTH_FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uBroth; uniform vec3 uSheen; uniform vec3 uChili;
varying vec3 vP;
${NOISE}
void main() {
  float n = fbm(vec3(vP.xz * 3.0, uTime * 0.9));
  float f = noise(vec3(vP.xz * 14.0, 1.0));
  vec3 col = n > 0.58 ? uSheen : uBroth;
  if (f > 0.8) col = uChili;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** The pot's outline from the middle of its bottom up to the lip, for a lathe. */
const PROFILE = [
  [0, 0],
  [0.62, 0],
  [0.86, 0.14],
  [0.96, 0.44],
  [0.93, 0.78],
  [1.02, 0.86],
  [0.95, 0.94],
  [0.86, 0.9],
].map(([x, y]) => new THREE.Vector2(x, y));

interface Fall {
  pot: THREE.Group;
  t: number;
  spin: number;
  col: [RGB, RGB];
}

interface Simmer {
  x: number;
  z: number;
  r: number;
  col: [RGB, RGB];
}

export class Ramen {
  private readonly falls = new Map<number, Fall>();
  private readonly simmers = new Map<number, Simmer>();
  private readonly potGeo = new THREE.LatheGeometry(PROFILE, 28);
  private readonly handleGeo = new THREE.TorusGeometry(0.2, 0.06, 6, 12);
  private readonly crownGeo = new THREE.CylinderGeometry(1.4, 1, 1, 40, 6, true).translate(0, 0.5, 0);
  private readonly noodleGeos = [0, 1, 2].map((i) => {
    const pts = Array.from({ length: 7 }, (_, k) => new THREE.Vector3(k * 0.28 - 0.84, Math.sin(k * 1.7 + i) * 0.18, Math.cos(k * 1.3 + i * 2) * 0.18));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.05, 5);
  });
  private readonly iron = celMat(IRON);
  private readonly ironInside = celMat(0x1e161a);
  private readonly noodle = celMat(NOODLE);
  private readonly bubbleMat = celMat(0xffb0c4);
  private readonly ink = inkMat();
  private brothMat: THREE.ShaderMaterial | null = null;

  constructor(private readonly kit: Kit) {
    this.iron.side = THREE.FrontSide;
    this.ironInside.side = THREE.BackSide;
  }

  private broth(hex: THREE.Color, col: [RGB, RGB]): THREE.ShaderMaterial {
    // One broth for every pot: there is one Gochu ultimate, and its colours never change mid-match.
    return (this.brothMat ??= shader(BROTH_FRAG, { uTime: { value: 0 }, uBroth: { value: hex }, uSheen: { value: color(col[0]) }, uChili: { value: color(col[1]) } }));
  }

  private makePot(hex: THREE.Color, col: [RGB, RGB]): THREE.Group {
    const pot = inked(this.potGeo, this.iron, this.ink, 1.07);
    pot.add(new THREE.Mesh(this.potGeo, this.ironInside));
    const broth = new THREE.Mesh(G.circle, this.broth(hex, col));
    broth.position.y = 0.8;
    broth.scale.setScalar(0.91);
    pot.add(broth);
    for (const side of [-1, 1]) {
      const h = inked(this.handleGeo, this.iron, this.ink, 1.15);
      h.position.set(side * 1.02, 0.66, 0);
      h.rotation.y = Math.PI / 2;
      pot.add(h);
    }
    pot.scale.setScalar(POT_SIZE);
    return pot;
  }

  /** Draws ground effect `id`'s falling pot at sim time `t` of its `delay`. */
  fall(id: number, x: number, z: number, t: number, delay: number, dt: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    let f = this.falls.get(id);
    if (!f) {
      const pot = this.makePot(color(hex), col);
      this.kit.group.add(pot);
      this.falls.set(id, (f = { pot, t, spin: rand(-2, 2), col }));
    }
    f.t += dt;
    if (Math.abs(f.t - t) > 0.1) f.t = t;
    const k = Math.min(1, f.t / delay);
    const left = 1 - k * k;
    const px = x + FROM.x * left;
    const py = FROM.y * left;
    const pz = z + FROM.z * left;
    f.pot.position.set(px, py, pz);
    // Tumbling a little, righting itself just before it lands.
    f.pot.rotation.set(Math.sin(f.t * 7) * 0.35 * left, f.pot.rotation.y + f.spin * dt, Math.cos(f.t * 5) * 0.3 * left);
    if (dt > 0) {
      if (Math.random() < dt * 9) this.kit.puff(px + rand(-0.4, 0.4), py + 1.2, pz + rand(-0.4, 0.4), { v: new THREE.Vector3(0, 1.5, 0), life: 0.6, s0: 0.6, s1: 1.4, tint: STEAM, opacity: 0.6 });
      this.kit.particles.emit(px, py + 0.9, pz, { n: 2, spd: 1.2, vy: 2, col: f.col[0], col2: f.col[1], life: 0.4, size: 0.3, grav: 6 });
    }
  }

  /** The pot hits the ground: splash, noodles, steam; the pot stays and sinks. */
  land(id: number, x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const f = this.falls.get(id);
    if (f) this.drop(id, f);
    const main = color(hex);

    const pot = this.makePot(main, col);
    const tilt = rand(0, TAU);
    kit.fade(pot, [], SINK_TIME, (k) => {
      // A bounce, then it settles at a tilt and sinks into the broth.
      const bounce = Math.max(0, Math.sin(Math.min(1, k * 4) * Math.PI)) * 0.4;
      pot.position.set(x, bounce - 1.3 * Math.max(0, k - 0.35) ** 1.5, z);
      pot.rotation.set(Math.cos(tilt) * 0.3 * Math.min(1, k * 3), tilt, Math.sin(tilt) * 0.3 * Math.min(1, k * 3));
    });

    // The crown of broth.
    const crownMat = burnMat(CREAM, main, color(col[1]), 3, THREE.DoubleSide);
    const crown = new THREE.Mesh(this.crownGeo, crownMat);
    crown.position.set(x, 0, z);
    kit.fade(crown, [crownMat], 0.5, (k) => {
      const grow = 1 - (1 - Math.min(1, k * 2.4)) ** 3;
      const w = r * (0.4 + 0.72 * grow);
      crown.scale.set(w, 2.5 * grow * (1 - 0.55 * k), w);
      crownMat.uniforms.uAge!.value = k;
    });
    // The iron meets the stone: a white-hot moment before the broth goes up, as big as the blow.
    flareAt(kit, tex().glow, x, 1.3, z, r * 2.5, 0.16, CREAM);
    flareAt(kit, tex().glow, x, 0.5, z, r * 3.4, 0.34, main);
    kit.wave(x, z, r * 0.4, r * 1.4, 0.35, main, 1);
    kit.wave(x, z, r * 0.6, r * 2, 0.55, CREAM, 0.6, false);

    // Noodles and broth flung out.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rand(-0.3, 0.3);
      const obj = inked(this.noodleGeos[i % this.noodleGeos.length]!, this.noodle, this.ink, 1.25);
      kit.chunk(obj, x, 1, z, new THREE.Vector3(Math.cos(a) * rand(3, 6), rand(7, 10), Math.sin(a) * rand(3, 6)), rand(0.8, 1.1), rand(0.9, 1.2), null, 0.12);
    }
    const p = kit.particles;
    p.emit(x, 0.8, z, { n: 110, spd: 10, up: 1.6, vy: 5.5, col: col[0], col2: col[1], life: 0.9, size: 0.45, grav: 13, drag: 0.8, jit: 0.8 });
    // Steam bursts up.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      kit.puff(x + Math.cos(a) * r * 0.4, 0.6, z + Math.sin(a) * r * 0.4, { v: new THREE.Vector3(Math.cos(a) * 3, rand(2, 3.5), Math.sin(a) * 3), life: rand(0.8, 1.1), s0: 0.9, s1: 2.2, tint: STEAM, opacity: 0.7, lift: 1 });
    }
  }

  /** Draws puddle `id`: bubbles and steam. Fx calls it every frame while the zone lasts. */
  simmer(id: number, x: number, z: number, r: number, dt: number, col: [RGB, RGB]): void {
    if (!this.simmers.has(id)) this.simmers.set(id, { x, z, r, col });
    if (dt <= 0) return;
    const kit = this.kit;
    if (Math.random() < dt * r * 2.2) {
      const a = rand(0, TAU);
      const d = Math.sqrt(Math.random()) * r * 0.85;
      const bx = x + Math.cos(a) * d;
      const bz = z + Math.sin(a) * d;
      const size = rand(0.14, 0.3);
      const bubble = inked(G.sphere, this.bubbleMat, this.ink, 1.12);
      bubble.position.set(bx, 0.05, bz);
      let popped = false;
      kit.fade(bubble, [], rand(0.4, 0.8), (k) => {
        bubble.scale.set(size * k, size * k * 0.75, size * k);
        if (k >= 1 && !popped) {
          popped = true;
          kit.wave(bx, bz, size * 0.6, size * 3, 0.2, col[0], 0.8, false, 0.06);
          kit.particles.emit(bx, 0.2, bz, { n: 4, spd: 1.2, vy: 2, col: col[0], col2: col[1], life: 0.3, size: 0.2, grav: 8 });
        }
      });
    }
    if (Math.random() < dt * r * 0.9) {
      kit.puff(x + rand(-1, 1) * r * 0.6, 0.4, z + rand(-1, 1) * r * 0.6, { v: new THREE.Vector3(rand(-0.3, 0.3), 0.8, rand(-0.3, 0.3)), life: rand(1, 1.4), s0: 0.6, s1: 1.6, tint: STEAM, opacity: 0.4, lift: 0.8 });
    }
  }

  update(): void {
    if (this.brothMat) this.brothMat.uniforms.uTime!.value = this.kit.time;
  }

  /** Falling pots of ground effects not in `alive` are gone without landing (round over, rewound). */
  retainFalls(alive: Set<number>): void {
    for (const [id, f] of this.falls) if (!alive.has(id)) this.drop(id, f);
  }

  retainSimmers(alive: Set<number>): void {
    for (const id of this.simmers.keys()) if (!alive.has(id)) this.simmers.delete(id);
  }

  private drop(id: number, f: Fall): void {
    this.kit.group.remove(f.pot);
    this.falls.delete(id);
  }

  clear(): void {
    for (const [id, f] of this.falls) this.drop(id, f);
    this.simmers.clear();
  }
}
