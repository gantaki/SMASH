// Six-Shooter and its EX, Fanfire (hybrid: the Spine muzzle flashes and hits stay). Each bullet's halo runs its real
// path, thicker and brighter round by round as the drum heats (its own damage, 3 up to 10); the barrel glows patina
// between shots and cools; powder smoke gathers at the muzzle and hangs in a thread along each path. Empty: the six
// casings drop from her hand, hot brass under gravity, and the drum shows at her feet, its chambers lighting one by
// one with a click as the reload runs, a turn a round, a ring when it closes. A drum filled at once (a pause, the
// Kickback) clicks full: all six lit together. Fanfire: powder gathers in her hand through the wind-up; every round
// left goes at once, six halos fanned along their real paths, smoke thick at the muzzle.

import * as THREE from "three";
import { getChampion, type ProjectileAbility } from "@smash/content";
import { magazineOf, statusOf, type ChampionUnit, type Projectile, type SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import type { Kit } from "../kit.ts";
import { tex } from "../kit.ts";
import { SHOT_Y, chamberAt, drum, dustAt, flare, muzzle, puff, ring, setU, tonesOf, type BrassPool, type Tones } from "./parts.ts";
import type { FloorMesh } from "../earth.ts";
import type { Shots, ShotLook } from "./shots.ts";

/** The muzzle: metres along the aim (the Spine flash's offset). */
const MUZZLE = 0.9;
/** Barrel heat: added by a shot (base and at the drum's hottest), lost a second; the glow's size and opacity at full heat. */
const HEAT = { shot: 0.12, perK: 0.18, cool: 0.7, size: [0.16, 0.26], opacity: 0.6, off: 0.62 };
/** The drum: its opacity counting, seconds it takes to close (ring) and to show full (a refill). */
const DRUM = { a: 0.75, close: 0.35, flash: 0.25, full: 0.45 };
/** Casings out of her hand: speed sideways, up, seconds they lie. */
const CASING = { side: [0.6, 1.8], up: [1.2, 3], life: [1, 1.3], size: 1 };
/** Powder gathered in her hand through Fanfire's wind-up. */
const GATHER = { off: 0.6, size: [0.15, 0.35], opacity: 0.8 };

interface Gun {
  tones: Tones;
  count: number;
  heat: number;
  glow: THREE.Sprite;
  hand: THREE.Sprite;
  drum: FloorMesh;
  mode: "off" | "reload" | "close" | "full";
  t: number;
  /** Chambers filled so far in this reload (for the clicks). */
  filled: number;
  /** Where a full click waits to be shown: when her Kickback slide ends. */
  pendingFull: boolean;
  ammo: number;
  lastSlot: string;
  gathering: boolean;
}

const eio3 = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export class SixShooter {
  private readonly guns = new Map<number, Gun>();

  constructor(
    private readonly kit: Kit,
    private readonly shots: Shots,
    private readonly casings: BrassPool,
  ) {}

  private gun(u: ChampionUnit): Gun {
    let g = this.guns.get(u.id);
    if (g) return g;
    const tones = tonesOf(getChampion(u.champion));
    const count = magazineOf(u.champion)?.rounds ?? 6;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex().glow, color: tones.main, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    const hand = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex().glow, color: tones.hot, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.renderOrder = hand.renderOrder = 9;
    glow.visible = hand.visible = false;
    const d = drum(tones, "patina", count);
    d.visible = false;
    this.kit.group.add(glow, hand, d);
    g = { tones, count, heat: 0, glow, hand, drum: d, mode: "off", t: 0, filled: 0, pendingFull: false, ammo: u.ammo, lastSlot: "", gathering: false };
    this.guns.set(u.id, g);
    return g;
  }

  /** She pressed a button (what she pressed last decides what a reload drops). */
  note(u: ChampionUnit, slot: string): void {
    this.gun(u).lastSlot = slot;
  }

  /** A shot of hers left: the base (one round) or the EX (all of them). */
  fire(u: ChampionUnit, e: Extract<SimEvent, { t: "abilityFire" }>, ex: boolean): void {
    const g = this.gun(u);
    const dx0 = e.aimX - e.x;
    const dz0 = e.aimZ - e.z;
    const d = Math.hypot(dx0, dz0) || 1;
    const dx = dx0 / d;
    const dz = dz0 / d;
    const m = muzzle(e.x, e.z, dx, dz, MUZZLE);
    if (ex) {
      for (let i = 0; i < 4; i++) puff(this.kit, g.tones, m.x, m.y, m.z, dx, dz, 0.3, 1.5, 0.4, 1.8);
      g.heat = 1;
      return;
    }
    // This round's heat: its own damage against the drum's hottest (the sim has just taken it out of the drum).
    const k = this.heatOf(u, g.count - u.ammo - 1);
    puff(this.kit, g.tones, m.x, m.y, m.z, dx, dz, 0.12 + 0.2 * k, 1.2, 0.25, 0.9 + 0.6 * k);
    g.heat = Math.min(1, g.heat + HEAT.shot + HEAT.perK * k);
  }

  /** Round `i` of the drum (0 the first out): its damage against the hottest, 0 to 1. */
  private heatOf(u: ChampionUnit, i: number): number {
    const dmg = magazineOf(u.champion)?.damage;
    if (!dmg?.length) return 1;
    return (dmg[Math.max(0, Math.min(dmg.length - 1, i))] ?? 0) / Math.max(...dmg);
  }

  /** A reload began: unless the rounds went into her spring (Overwind), the casings drop from her hand. */
  reload(u: ChampionUnit, c: FxCtx): void {
    const g = this.gun(u);
    if (g.lastSlot !== "primary" || c.hidden.has(u.id)) return;
    const p = c.pos(u);
    const fdx = Math.sin(u.face);
    const fdz = Math.cos(u.face);
    const hand = muzzle(p.x, p.z, fdx, fdz, 0.45);
    hand.y = 1.05;
    // Out to her right.
    const sx = fdz;
    const sz = -fdx;
    for (let i = 0; i < g.count; i++) {
      const sp = rand(CASING.side[0]!, CASING.side[1]!);
      this.casings.add(hand.clone().add(new THREE.Vector3(rand(-0.06, 0.06), 0, rand(-0.06, 0.06))), new THREE.Vector3(sx * sp + rand(-0.4, 0.4), rand(CASING.up[0]!, CASING.up[1]!), sz * sp + rand(-0.4, 0.4)), CASING.size, rand(CASING.life[0]!, CASING.life[1]!), g.tones);
    }
  }

  /** Her Kickback refills the drum: it clicks full where she lands. */
  refillOnLanding(u: ChampionUnit): void {
    this.gun(u).pendingFull = true;
  }

  /** A bullet of hers in flight (the base or the EX). */
  fly(p: Projectile, x: number, z: number, dx: number, dz: number, owner: ChampionUnit, ex: boolean, distance?: number): void {
    const g = this.gun(owner);
    const a = getChampion(owner.champion).abilities.primary as ProjectileAbility | undefined;
    const dmg = magazineOf(owner.champion)?.damage;
    const k = Math.min(1, p.onHit.damage / (dmg?.length ? Math.max(...dmg) : p.onHit.damage || 1));
    const len = p.visual.length ?? a?.visual.length ?? 1;
    const look: ShotLook = ex
      ? { pal: "patina", width: 0.11, gain: 1.1, len, smoke: p.id % 2 ? 0 : 0.18, w0: 0.1, w1: 0.6, rise: 0.5, life: 1.2, burn: 0 }
      : { pal: "patina", width: 0.19 + 0.1 * k, gain: 1.12 + 0.39 * k, len, smoke: 0.06 + 0.2 * k, w0: 0.08, w1: 0.35 + 0.35 * k, rise: 0.5, life: 1.1, burn: 0 };
    this.shots.fly(p, x, z, dx, dz, g.tones, look, 1, distance);
  }

  /** Every frame of Fanfire's wind-up: powder gathers in her hand. */
  gather(u: ChampionUnit, x: number, z: number, dx: number, dz: number, k: number, c: FxCtx, dt: number): void {
    const g = this.gun(u);
    g.gathering = !c.hidden.has(u.id);
    if (!g.gathering) return;
    const hp = muzzle(x, z, dx, dz, GATHER.off);
    g.hand.position.copy(hp);
    g.hand.scale.setScalar(GATHER.size[0]! + (GATHER.size[1]! - GATHER.size[0]!) * k);
    g.hand.material.opacity = GATHER.opacity * k;
    if (dt > 0) this.kit.particles.emit(hp.x, hp.y, hp.z, { spd: 0.5, col: g.tones.rgb.hot, col2: g.tones.rgb.main, life: 0.15, size: 0.12 + 0.18 * k, jit: 0.25 });
  }

  /** Every frame: the barrel's heat, the hand's powder, the drum. */
  frame(u: ChampionUnit, c: FxCtx, dt: number): void {
    const g = this.gun(u);
    const hidden = c.hidden.has(u.id) || u.dead;
    const p = c.pos(u);
    const fdx = Math.sin(u.face);
    const fdz = Math.cos(u.face);
    // The barrel cools between shots.
    g.heat = Math.max(0, g.heat - dt * HEAT.cool);
    g.glow.visible = !hidden && g.heat > 0.02;
    if (g.glow.visible) {
      muzzle(p.x, p.z, fdx, fdz, HEAT.off, g.glow.position);
      g.glow.scale.setScalar(HEAT.size[0]! + HEAT.size[1]! * g.heat);
      g.glow.material.opacity = HEAT.opacity * g.heat;
    }
    g.hand.visible = g.gathering;
    g.gathering = false;

    // The drum. Thrown back by the Kickback (along the ground or through the air): it clicks full where she lands.
    const thrown = !!u.scurry || !!u.leap;
    const st = statusOf(u, "reload");
    const full = u.ammo >= g.count && g.ammo < g.count;
    g.ammo = u.ammo;
    if (st) {
      if (g.mode !== "reload") {
        g.mode = "reload";
        g.t = 0;
        g.filled = 0;
      }
    } else if (g.mode === "reload") {
      // Its time ran out: it closes with a ring. Filled at once by a Kickback: it clicks full where she lands.
      if (thrown) {
        g.mode = "off";
        g.pendingFull = true;
      } else {
        g.mode = "close";
        g.t = 0;
        if (!hidden) ring(this.kit, g.tones, "patina", p.x, p.z, 0.9, 1.5, 0.25, 0.2, 0.4);
      }
    } else if (full && !g.pendingFull) {
      // Topped up after a pause.
      if (thrown) g.pendingFull = true;
      else this.full(g, p.x, p.z, hidden);
    }
    if (g.pendingFull && !thrown) {
      g.pendingFull = false;
      this.full(g, p.x, p.z, hidden);
    }
    g.t += dt;
    const d = g.drum;
    d.position.set(p.x, 0.05, p.z);
    const turn = TAU / g.count;
    if (g.mode === "reload" && st) {
      const q = Math.min(1, 1 - st.time / Math.max(st.total, 1e-3)) * g.count;
      const i = Math.min(g.count - 1, Math.floor(q));
      setU(d, "uN", q);
      setU(d, "uRot", -(i + eio3((q - Math.floor(q)) * 2.5)) * turn);
      setU(d, "uA", Math.min(1, g.t / 0.08) * DRUM.a);
      setU(d, "uFlash", 0);
      // A click as each chamber takes its round.
      while (g.filled < Math.min(g.count, Math.floor(q + 1e-3))) {
        const cp = chamberAt(d, g.filled, g.count);
        if (!hidden) flare(this.kit, cp.x, cp.y, cp.z, 0.45, 0.08, g.tones.hot);
        g.filled++;
      }
    } else if (g.mode === "close") {
      setU(d, "uN", g.count);
      setU(d, "uA", DRUM.a * Math.max(0, 1 - g.t / DRUM.close));
      setU(d, "uFlash", 0.8 * Math.max(0, 1 - g.t / DRUM.flash));
      if (g.t >= DRUM.close) g.mode = "off";
    } else if (g.mode === "full") {
      setU(d, "uN", g.count);
      setU(d, "uRot", -eio3(g.t / 0.12) * (turn / 2));
      setU(d, "uA", g.t < 0.15 ? 1 : Math.max(0, 1 - (g.t - 0.15) / (DRUM.full - 0.15)));
      setU(d, "uFlash", 0.9 * Math.max(0, 1 - g.t / DRUM.flash));
      if (g.t >= DRUM.full) g.mode = "off";
    }
    d.visible = g.mode !== "off" && !hidden;
  }

  /** All six at once: the drum clicks full. */
  private full(g: Gun, x: number, z: number, hidden: boolean): void {
    g.mode = "full";
    g.t = 0;
    if (hidden) return;
    flare(this.kit, x, 0.3, z, 1.2, 0.1, g.tones.hot);
    dustAt(this.kit, x, z, 5, 0.4, 1.6, 0.22);
  }

  clear(): void {
    for (const g of this.guns.values()) {
      g.mode = "off";
      g.heat = 0;
      g.pendingFull = false;
      g.glow.visible = g.hand.visible = g.drum.visible = false;
    }
  }

  /** The warm-up: every part built once. */
  warm(u: ChampionUnit): void {
    const g = this.gun(u);
    g.glow.visible = g.hand.visible = g.drum.visible = true;
    ring(this.kit, g.tones, "patina", 0, 0, 0.9, 1.5, 0.25);
    flare(this.kit, 0, SHOT_Y, 0, 0.45, 0.08, g.tones.hot);
    puff(this.kit, g.tones, 0, SHOT_Y, 0, 1, 0, 0.2, 1, 0.3, 1);
  }
}
