// Anchor (code `haul_anchor`, on the companion): iron on stone. Whirled overhead on the chain of his harpoon (index.ts
// holds the chain on its eye while it winds up), then thrown along the ground crown first: behind it a groove scored in
// the floor, dark with pale chipped lips, short orange sparks and stone dust kicked up from under its crown. Where it
// strikes a body: a clang (a pale flash, a ring of ice running out, sparks the way it flew) and a little seawater shed
// off the body. Where it stops and lies: a dent with cracks under it, held while it lies as cover, and the groove goes,
// smoothly, from where it began to where the Anchor lies, in a second. Normal blend but for the flash and the ring.

import * as THREE from "three";
import { anchor } from "@smash/content";
import { rand, rgb } from "../../gfx.ts";
import { tex, type Kit } from "../kit.ts";
import { flareAt, smokeTexture } from "../light.ts";
import { dent, eraseGroove, groove } from "./marks.ts";
import { shed, type FloorMesh, type Spray } from "./water.ts";

/** The groove: its half width (m), how much longer than the throw it is laid (m), how long it takes to go (s). */
const GROOVE = { half: 0.17, extra: 0.3, gone: 1 };
/** Where its crown meets the floor, ahead of its middle (m); sparks and dust puffs a second from under it. */
const CROWN = 0.45;
const SPARKS = 180;
const DUST_RATE = 30;
/** The dent under it as it lies: radius (m); it lasts as long as its cover and holds most of that. */
const DENT = { r: 0.95, hold: 0.85 };
const COVER = anchor.command.kind === "roll" ? anchor.command.coverTime : 6;
const SPARK: [ReturnType<typeof rgb>, ReturnType<typeof rgb>] = [rgb("#fff3d6"), rgb("#ff9a46")];
const TUSK = 0xf1ead6;
const ICE = 0x8fb3c9;
const DUST = 0xbfae92;

interface Throw {
  groove: FloorMesh | null;
  x0: number;
  z0: number;
  len: number;
  x: number;
  z: number;
}

export class AnchorThrow {
  private readonly throws = new Map<number, Throw>();

  constructor(
    private readonly kit: Kit,
    private readonly spray: Spray,
  ) {}

  /**
   * Anchor `id`, drawn at (x, z), is thrown this frame: along (dx, dz) (unit) with `left` metres to go, or still whirled
   * (`rolling` false).
   */
  hold(id: number, x: number, z: number, dx: number, dz: number, left: number, rolling: boolean, dt: number): void {
    let t = this.throws.get(id);
    if (!t) this.throws.set(id, (t = { groove: null, x0: x, z0: z, len: 0, x, z }));
    t.x = x;
    t.z = z;
    if (!rolling) return;
    if (!t.groove) {
      // Laid from where it touches down, as long as the throw has to go and a little more.
      t.x0 = x;
      t.z0 = z;
      t.len = left + GROOVE.extra;
      const g = groove(t.len, GROOVE.half);
      g.position.set(x, 0.03, z);
      g.rotation.y = Math.atan2(dx, dz);
      this.kit.group.add(g);
      t.groove = g;
    }
    t.groove.visible = true;
    t.groove.material.uniforms.uK!.value = Math.min(1, Math.hypot(x - t.x0, z - t.z0) / t.len);
    if (dt <= 0) return;
    const fx = x + dx * CROWN;
    const fz = z + dz * CROWN;
    // Sparks thrown back from under its crown, and stone dust.
    this.kit.particles.emit(fx, 0.08, fz, { n: Math.floor(SPARKS * dt + Math.random()), spd: 5, dx: -dx, dz: -dz, cone: 0.7, up: 0.9, col: SPARK[0], col2: SPARK[1], life: 0.22, size: 0.13, grav: 12 });
    for (let n = Math.floor(DUST_RATE * dt + Math.random()); n-- > 0; ) {
      this.kit.puff(fx, 0.2, fz, { map: smokeTexture(), tint: DUST, opacity: 0.22, s0: 0.5, s1: 0.9, life: 0.7, v: new THREE.Vector3(-dx * 1.2 + rand(-0.5, 0.5), 0.4, -dz * 1.2 + rand(-0.5, 0.5)) });
    }
  }

  /** Anchor `id` rolls on hidden in the fog this frame: its groove is hidden with it (a throw first seen there has none). */
  hide(id: number): void {
    const g = this.throws.get(id)?.groove;
    if (g) g.visible = false;
  }

  /** The Anchors still thrown (by id); the others have ended: lying as cover where `lying` says, or gone. */
  retain(alive: ReadonlySet<number>, lying: (id: number) => { x: number; z: number } | null): void {
    for (const [id, t] of this.throws) {
      if (alive.has(id)) continue;
      this.throws.delete(id);
      const at = lying(id);
      if (at) {
        dent(this.kit, at.x, at.z, DENT.r, COVER, DENT.hold);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + rand(-0.3, 0.3);
          this.kit.puff(at.x + Math.cos(a) * 0.4, 0.2, at.z + Math.sin(a) * 0.4, { map: smokeTexture(), tint: DUST, opacity: 0.32, s0: 0.5, s1: 1.2, life: 0.6, v: new THREE.Vector3(Math.cos(a) * 2, 0.3, Math.sin(a) * 2) });
        }
      }
      if (t.groove) eraseGroove(this.kit, t.groove, GROOVE.gone);
    }
  }

  /** It struck a body at (x, z), flying along (dx, dz) (unit): a clang, and a little water off the body. */
  clang(x: number, z: number, dx: number, dz: number): void {
    const hx = x - dx * 0.4;
    const hz = z - dz * 0.4;
    const glow = tex().glow;
    flareAt(this.kit, glow, hx, 0.7, hz, 1.8, 0.18, TUSK);
    flareAt(this.kit, glow, x, 1.1, z, 1.1, 0.2, ICE);
    this.kit.wave(hx, hz, 0.3, 1.9, 0.32, ICE, 0.5, false);
    this.kit.particles.emit(hx, 0.7, hz, { n: 18, spd: 6, dx, dz, cone: 0.9, up: 0.6, col: SPARK[0], col2: SPARK[1], life: 0.28, size: 0.14, grav: 10 });
    shed(this.spray, x, 0.9, z, 10, 0.3, [0.8, 1.8], [1, 2.6], [0.04, 0.07], dx * 1.2, 0, dz * 1.2);
  }

  clear(): void {
    for (const t of this.throws.values()) {
      if (!t.groove) continue;
      t.groove.removeFromParent();
      t.groove.material.dispose();
      t.groove.geometry.dispose();
    }
    this.throws.clear();
  }

  /** Every material once (vfx/warm.ts): a throw, its clang, where it lies. */
  warm(): void {
    this.hold(-1, 0, 0, 0, 1, 6, true, 0.016);
    this.clang(0, 2, 0, 1);
    this.retain(new Set(), () => ({ x: 0, z: 2 }));
  }
}
