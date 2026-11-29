// Lune's Maelstrom: any ground AoE that drags its targets in. While it pulls, a whirlpool turns on the ground,
// tighter and faster as the moment comes, with a low ring of water spinning at its rim and spray drawn inward.
// On the burst a water spout shoots up from the eye, a crown of water splashes out and breaks up, droplets rain.

import * as THREE from "three";
import { G, TAU, rand, type RGB } from "../gfx.ts";
import { INK, NOISE, burnMat, color, flatMat, ribbonMat, shader, type Kit } from "./kit.ts";

const FOAM = new THREE.Color("#f4f0ff");
const DEEP = new THREE.Color("#2a1b5c");

/**
 * The whirlpool, on a flat unit disc: spiral arms in hard bands (foam, the ability colour, deep water), an eye that
 * opens in the middle as `uK` goes to 1, an ink line around the eye, the rim fading out.
 */
const POOL_FRAG = /* glsl */ `
uniform float uTime; uniform float uK; uniform float uFade; uniform vec3 uFoam; uniform vec3 uMid; uniform vec3 uDeep; uniform vec3 uInk;
varying vec3 vP;
${NOISE}
void main() {
  vec2 p = vP.xz;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x) / 6.2831853;
  float n = noise(vec3(p * 4.0, uTime * 0.8));
  float s = fract(ang * 4.0 + log(r + 0.04) * (0.9 + uK * 0.8) + uTime * (0.8 + 2.2 * uK) + (n - 0.5) * 0.25);
  float eye = 0.08 + 0.2 * uK;
  vec3 col;
  float a = 0.8;
  if (r < eye) { col = uDeep * 0.6; a = 0.95; }
  else if (r < eye + 0.035) { col = uInk; a = 1.0; }
  else if (s < 0.14) col = uFoam;
  else if (s < 0.5) col = uMid;
  else { col = uDeep; a = 0.55; }
  a *= uFade * (1.0 - smoothstep(0.82, 1.0, r));
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

interface Pool {
  group: THREE.Group;
  disc: THREE.Mesh;
  wall: THREE.Mesh;
  poolMat: THREE.ShaderMaterial;
  wallMat: THREE.ShaderMaterial;
  t: number;
  col: [RGB, RGB];
  hex: THREE.Color;
}

export class Maelstrom {
  private readonly pools = new Map<number, Pool>();
  private readonly cyl = new THREE.CylinderGeometry(1, 1, 1, 48, 4, true);
  private readonly crownGeo = new THREE.CylinderGeometry(1.35, 1, 1, 48, 8, true).translate(0, 0.5, 0);

  constructor(private readonly kit: Kit) {}

  /** Draws ground effect `id`'s whirlpool at sim time `t` of its `delay`. Fx calls it every frame while it pulls. */
  swirl(id: number, x: number, z: number, radius: number, t: number, delay: number, dt: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    let p = this.pools.get(id);
    if (!p) this.pools.set(id, (p = this.make(x, z, col, hex, t)));
    p.t += dt;
    if (Math.abs(p.t - t) > 0.1) p.t = t;
    const k = Math.min(1, p.t / delay);
    const time = this.kit.time;
    p.poolMat.uniforms.uTime!.value = time;
    p.poolMat.uniforms.uK!.value = k;
    p.poolMat.uniforms.uFade!.value = Math.min(1, p.t / 0.15);
    p.disc.scale.setScalar(radius * (1.05 - 0.1 * k));
    // The rim wall rises and closes in a little.
    const h = 0.25 + 0.6 * k;
    p.wall.scale.set(radius * (0.95 - 0.12 * k), h, radius * (0.95 - 0.12 * k));
    p.wall.position.y = h / 2;
    p.wallMat.uniforms.uTime!.value = time;
    p.wallMat.uniforms.uFade!.value = 0.85 * Math.min(1, p.t / 0.15);
    if (dt > 0) {
      // Spray lifted at the rim and drawn around and in.
      const e = this.kit.particles;
      for (let i = 0; i < 3; i++) {
        const a = rand(0, TAU);
        const r = radius * rand(0.6, 0.95);
        e.emit(x + Math.cos(a) * r, rand(0.2, 0.9), z + Math.sin(a) * r, { spd: 3 + 4 * k, dx: -Math.sin(a) - Math.cos(a) * 0.6, dz: Math.cos(a) - Math.sin(a) * 0.6, cone: 0.1, vy: 0.6, col: [0.95, 0.94, 1], col2: p.col[0], life: 0.4, size: 0.3 });
      }
    }
    this.kit.glow(x, 1.5, z, p.hex, 40 + 80 * k);
  }

  private make(x: number, z: number, col: [RGB, RGB], hex: THREE.ColorRepresentation, t: number): Pool {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const main = color(hex);
    const poolMat = shader(
      POOL_FRAG,
      { uTime: { value: 0 }, uK: { value: 0 }, uFade: { value: 0 }, uFoam: { value: FOAM.clone() }, uMid: { value: main }, uDeep: { value: DEEP.clone() }, uInk: { value: new THREE.Color(INK) } },
      { transparent: true, side: THREE.DoubleSide },
    );
    const disc = new THREE.Mesh(G.circle, poolMat);
    disc.position.y = 0.045;
    const wallMat = ribbonMat(FOAM, color(col[0]), INK, { count: 7, twist: 0.25, speed: 1.6, width: 0.45 });
    const wall = new THREE.Mesh(this.cyl, wallMat);
    group.add(disc, wall);
    this.kit.group.add(group);
    return { group, disc, wall, poolMat, wallMat, t, col, hex: main };
  }

  /** The pull ends in a burst: spout, crown, droplets. */
  burst(id: number, x: number, z: number, r: number, col: [RGB, RGB], hex: THREE.ColorRepresentation): void {
    const kit = this.kit;
    const p = this.pools.get(id);
    if (p) this.drop(id, p);
    const main = color(hex);
    kit.flash(x, 2, z, main, 260, 0.45);

    // The spout: a column of water streaks shooting up from the eye, then falling back.
    const spoutMat = ribbonMat(FOAM, main, INK, { count: 4, twist: 1.6, speed: 3, width: 0.5 });
    const spout = new THREE.Mesh(this.cyl, spoutMat);
    spout.position.set(x, 0, z);
    kit.fade(spout, [spoutMat], 0.7, (k) => {
      const up = Math.min(1, k * 4);
      const h = 7 * (1 - (1 - up) ** 3) * (1 - 0.5 * Math.max(0, k - 0.5));
      const w = r * (0.32 - 0.12 * k);
      spout.scale.set(w, h, w);
      spout.position.y = h / 2;
      spoutMat.uniforms.uTime!.value = kit.time;
      spoutMat.uniforms.uFade!.value = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
    });

    // The crown: a wall of water flaring out and breaking up.
    const crownMat = burnMat(FOAM, main, DEEP, 3.2, THREE.DoubleSide);
    const crown = new THREE.Mesh(this.crownGeo, crownMat);
    crown.position.set(x, 0, z);
    kit.fade(crown, [crownMat], 0.55, (k) => {
      const grow = 1 - (1 - Math.min(1, k * 2.2)) ** 3;
      const w = r * (0.4 + 0.5 * grow);
      crown.scale.set(w, 1.8 * grow * (1 - 0.4 * k), w);
      crownMat.uniforms.uAge!.value = k;
    });

    kit.wave(x, z, r * 0.4, r * 1.6, 0.4, main, 0.9);
    kit.wave(x, z, r * 0.7, r * 2.2, 0.6, FOAM, 0.6, false);
    // The ground stays wet for a moment: the whirl's last turn, darkening.
    kit.decal(x, z, r * 0.9, flatMat(DEEP, { opacity: 0.45 }), 1.1, 0.022, 0.4);

    // Droplets: up and out, raining back down.
    const e = kit.particles;
    e.emit(x, 0.8, z, { n: 70, spd: 7, up: 1.6, vy: 6, col: [0.95, 0.94, 1], col2: col[0], life: 1, size: 0.4, grav: 14, drag: 0.6, jit: 0.6 });
    e.emit(x, 0.4, z, { n: 40, spd: 10, up: 0.3, col: col[0], col2: col[1], life: 0.5, size: 0.45, drag: 2.5, jit: r * 0.3 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + rand(-0.2, 0.2);
      kit.puff(x + Math.cos(a) * r * 0.55, 0.4, z + Math.sin(a) * r * 0.55, { v: new THREE.Vector3(Math.cos(a) * 4.5, rand(0.5, 1.4), Math.sin(a) * 4.5), life: rand(0.6, 0.9), s0: 0.8, s1: 1.8, tint: 0xd9d0ff, opacity: 0.7 });
    }
  }

  /** Pull effects that are gone without a burst (round over, rewound). */
  retain(alive: Set<number>): void {
    for (const [id, p] of this.pools) if (!alive.has(id)) this.drop(id, p);
  }

  private drop(id: number, p: Pool): void {
    this.kit.group.remove(p.group);
    p.poolMat.dispose();
    p.wallMat.dispose();
    this.pools.delete(id);
  }

  clear(): void {
    for (const [id, p] of this.pools) this.drop(id, p);
  }
}
