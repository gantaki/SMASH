// The Ticker (hybrid: the model is the game's, the Spine blast stays). Thrown, it tumbles along its arc with sparks of
// patina behind it; landing, a click and dust. Lying, its fuse is a dim ring of 12 dashes on the floor round it. Awake,
// the ring is lit and burns down a whole dash a tick, the ticks coming quicker as the fuse runs out, each a small ring
// of light: a count you can read, not a strobe. Its key throws brass sparks as it runs. Kicked on: sparks the way it
// flies. The blast: brass cogs thrown up that fall and bounce, a ring of dark-green smoke that hangs, a stain.
// The model's own fuse light (Units.ts) is red, close to the enemy's colour; the ring here is in her palette.

import * as THREE from "three";
import { getChampion, type CompanionDef } from "@smash/content";
import type { CompanionUnit, SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import type { FloorMesh } from "../earth.ts";
import { smokeTexture } from "../light.ts";
import { FUSE_DASHES, dustAt, flare, fuseRing, puff, ring, setU, stain, tonesOf, type BrassPool, type Tones } from "./parts.ts";

/** The fuse ring's size (its dashes at 0.8 of it), its brightness lying and awake. */
const FUSE = { scale: 0.85, dim: 0.5, lit: 1, tickFade: 6 };
/** How the ticks quicken: the dashes left go as the fuse left to this power (1: evenly). */
const QUICKEN = 1.5;
/** The blast: cogs, their size, speed out and up, seconds; smoke puffs in a ring; the stain's radius and seconds. */
const BLAST = { cogs: 10, size: [0.1, 0.17], out: [1.5, 4], up: [5, 8], life: [1, 1.3], smoke: 8, stain: 1.4, stainLife: 1.8 };

interface Mine {
  tones: Tones;
  fuse: FloorMesh;
  mode: string;
  left: number;
  tick: number;
}

export class Ticker {
  private readonly mines = new Map<number, Mine>();

  constructor(
    private readonly kit: Kit,
    private readonly cogs: BrassPool,
  ) {}

  private mine(c: CompanionUnit, t: Tones): Mine {
    let m = this.mines.get(c.id);
    if (m) return m;
    const fuse = fuseRing(t);
    fuse.scale.setScalar(FUSE.scale);
    fuse.visible = false;
    this.kit.group.add(fuse);
    m = { tones: t, fuse, mode: "", left: FUSE_DASHES, tick: 0 };
    this.mines.set(c.id, m);
    return m;
  }

  /** A mine of hers, every frame it is on the field. */
  frame(c: CompanionUnit, def: CompanionDef, ctx: FxCtx, dt: number): void {
    const owner = ctx.state.units.find((u) => u.id === c.owner);
    if (owner?.kind !== "champion") return;
    const t = tonesOf(getChampion(owner.champion));
    const m = this.mine(c, t);
    const hidden = ctx.hidden.has(c.id);
    const p = ctx.pos(c);
    const cmd = def.command;
    const fuseTime = cmd.kind === "chase" ? cmd.fuse : 1;
    const was = m.mode;
    m.mode = c.dead ? "dead" : c.mode;
    if (m.mode === "go" && !hidden && dt > 0) {
      // Its arc as the model draws it (Units.ts): highest half way, by how far it still has to go.
      const left = Math.hypot(c.tx - c.x, c.tz - c.z);
      const y = Math.min(1.6, 0.25 + left * 0.3) + 0.35;
      if (was !== "go") flare(this.kit, p.x, y, p.z, 0.8, 0.08, t.hot);
      this.kit.particles.emit(p.x, y, p.z, { spd: 0.3, col: t.rgb.light, col2: t.rgb.main, life: 0.35, size: 0.2 });
    }
    if (was === "go" && m.mode === "arm" && !hidden) {
      // Landed: a click and dust.
      ring(this.kit, t, "brass", p.x, p.z, 0.2, 0.7, 0.2, 0.1, 0.6);
      dustAt(this.kit, p.x, p.z, 5, 0.3, 1.4, 0.25);
    }
    const lying = m.mode === "arm" || (m.mode === "kicked" && c.armLeft > 0);
    const awake = m.mode === "chase" || (m.mode === "kicked" && c.armLeft <= 0);
    const f = m.fuse;
    f.visible = (lying || awake) && !hidden;
    f.position.set(p.x, 0.04, p.z);
    if (awake) {
      // Whole dashes: as many lit as the fuse has left, going quicker toward the end.
      const left = Math.max(0, Math.ceil(FUSE_DASHES * Math.max(0, c.modeTime / fuseTime) ** QUICKEN - 1e-3));
      if (left < m.left) {
        m.tick = 1;
        if (!hidden) ring(this.kit, t, "patina", p.x, p.z, 0.35, 1.0, 0.2, 0.08, 0.6);
      }
      m.left = left;
      setU(f, "uLit", 1);
      setU(f, "uA", FUSE.lit);
      // Its key throws brass sparks as it runs.
      if (!hidden && dt > 0 && Math.random() < 0.6) {
        const bx = p.x - Math.sin(c.face) * 0.4;
        const bz = p.z - Math.cos(c.face) * 0.4;
        this.kit.particles.emit(bx, 0.55, bz, { spd: 1, vy: 1, col: t.rgb.hot, col2: t.rgb.brass, life: 0.2, size: 0.12, grav: 4 });
      }
    } else {
      m.left = FUSE_DASHES;
      setU(f, "uLit", 0);
      setU(f, "uA", FUSE.dim);
    }
    setU(f, "uN", m.left);
    m.tick = Math.max(0, m.tick - dt * FUSE.tickFade);
    setU(f, "uTick", m.tick);
  }

  /** Mines no longer on the field: their rings go. */
  retain(alive: ReadonlySet<number>): void {
    for (const [id, m] of this.mines) if (!alive.has(id)) m.fuse.visible = false;
  }

  /** It woke and picked its prey: a tick, sparks up. */
  chase(c: CompanionUnit, ctx: FxCtx): void {
    const m = this.mines.get(c.id);
    if (!m || ctx.hidden.has(c.id)) return;
    const p = ctx.pos(c);
    ring(this.kit, m.tones, "patina", p.x, p.z, 0.35, 1.2, 0.22, 0.12, 0.7);
    this.kit.particles.emit(p.x, 0.8, p.z, { n: 8, spd: 2, vy: 2, col: m.tones.rgb.hot, col2: m.tones.rgb.main, life: 0.3, size: 0.2 });
  }

  /** Kicked on by her Kickback: sparks the way it flies, dust where it lay. */
  kick(e: Extract<SimEvent, { t: "companionKick" }>, t: Tones): void {
    this.kit.particles.emit(e.x, 0.6, e.z, { n: 20, spd: 6, dx: e.dx, dz: e.dz, cone: 0.4, col: t.rgb.hot, col2: t.rgb.brass, life: 0.3, size: 0.3 });
    dustAt(this.kit, e.x, e.z, 4, 0.2, 1.6, 0.25);
    ring(this.kit, t, "brass", e.x, e.z, 0.2, 0.8, 0.2, 0.1, 0.6);
  }

  /** It went off (the Spine blast is drawn by the view). */
  blast(e: Extract<SimEvent, { t: "companionBlast" }>, t: Tones): void {
    const m = this.mines.get(e.unit);
    if (m) m.fuse.visible = false;
    for (let i = 0; i < BLAST.cogs; i++) {
      const a = rand(0, TAU);
      const sp = rand(BLAST.out[0]!, BLAST.out[1]!);
      this.cogs.add(new THREE.Vector3(e.x, 0.5, e.z), new THREE.Vector3(Math.cos(a) * sp, rand(BLAST.up[0]!, BLAST.up[1]!), Math.sin(a) * sp), rand(BLAST.size[0]!, BLAST.size[1]!), rand(BLAST.life[0]!, BLAST.life[1]!), t);
    }
    for (let i = 0; i < BLAST.smoke; i++) {
      const a = (i / BLAST.smoke) * TAU;
      this.kit.puff(e.x + Math.cos(a) * 0.8, 0.5, e.z + Math.sin(a) * 0.8, { v: new THREE.Vector3(Math.cos(a) * 1.6, 0.6, Math.sin(a) * 1.6), life: rand(1.3, 1.7), s0: 0.8, s1: 2.2, tint: t.dark, opacity: 0.3, delay: rand(0, 0.06), map: smokeTexture() });
    }
    puff(this.kit, t, e.x, 0.8, e.z, 0, 0, 0.25, 1.6, 0.8, 2.4);
    this.kit.particles.emit(e.x, 0.5, e.z, { n: 30, spd: 8, up: 0.6, col: t.rgb.hot, col2: t.rgb.light, life: 0.4, size: 0.24, drag: 3 });
    stain(this.kit, t, e.x, e.z, BLAST.stain, BLAST.stainLife, 0.4);
  }

  clear(): void {
    for (const m of this.mines.values()) {
      m.fuse.visible = false;
      m.mode = "";
    }
  }

  warm(c: CompanionUnit, t: Tones): void {
    const m = this.mine(c, t);
    m.fuse.visible = true;
    ring(this.kit, t, "brass", 0, 0, 0.2, 0.7, 0.2);
    stain(this.kit, t, 0, 0, 1, 1, 0.4);
  }
}
