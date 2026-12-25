// Moonring: a small moon swells in her hand through the wind-up and is thrown down at the point; the circle is the
// plain telegraph of a delayed area (Fx). Where it goes off a pool of moonlight spreads on the floor for as long as its
// zone lasts (state.zones): streaks of light drifting slowly outward, silver dust rising off it now and then; it fades
// as the zone runs out. Its team edge is the plain one every zone has (Fx).

import type { AbilitySlot, Ability } from "@smash/content";
import type { SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { MoonGlow, SILVER, drop, dust, flare, gather, pullDisc, under, wave, type Fm } from "./parts.ts";
import { aimDir, codeOf, count, hand, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_moonring";
const SLOT: AbilitySlot = "e";
/** The moon in her hand: its glow (m) from `hand0` to `hand1` over the wind-up. */
const BALL = { core: 0.35, hand0: 0.3, hand1: 0.9 };
/**
 * The pool: strength, its dark pass, how fast its streaks drift outward, fade in and out (s), dust a second per metre
 * of radius.
 */
const POOL = { a: 0.32, under: 0.8, flow: 0.5, in: 0.2, out: 0.4, dust: 5 };

interface Pool {
  disc: Fm;
  t: number;
  seen: boolean;
}

export class Moonring implements Part {
  private readonly hands = new Map<number, { g: MoonGlow; seen: boolean }>();
  private readonly pools = new Map<number, Pool>();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return (e.t === "abilityFire" || e.t === "groundSpawn" || e.t === "groundBurst" || e.t === "zoneSpawn") && codeOf(e.abilityId) === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
    if (e.t === "groundSpawn" && codeOf(e.abilityId) === CODE) {
      wave(this.kit, e.x, e.z, e.radius, .32, .45, .16, .46);
      return;
    }
    // Moonring closes directly into its pool. A single silver crest replaces the explosive hit.
    if (e.t === "zoneSpawn" && codeOf(e.abilityId) === CODE) {
      // The pool spreads: a ring of light out to its edge (an area that acts on enemies: never hidden).
      wave(this.kit, e.x, e.z, 0.4, e.radius, 0.35, 0.3, 0.6);
      return;
    }
    if (e.t !== "abilityFire" || codeOf(e.abilityId) !== CODE) return;
    const u = unitOf(c.state, e.unit);
    if (!u || c.hidden.has(u.id)) return;
    const p = c.pos(u);
    const { dx, dz } = aimDir(u.x, u.z, e.aimX, e.aimZ);
    const h = hand(p.x, p.z, dx, dz);
    flare(this.kit, h.x, h.y, h.z, 1.1, 0.12);
  }

  /** The moon swelling in her hand. */
  cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
    if (a.vfx?.code !== CODE || c.hidden.has(unit) || !kitHas(unitOf(c.state, unit), SLOT, CODE)) return;
    let h = this.hands.get(unit);
    if (!h) {
      h = { g: new MoonGlow(BALL.hand0, BALL.core), seen: true };
      this.kit.group.add(h.g.group);
      this.hands.set(unit, h);
    }
    h.seen = true;
    const p = hand(x, z, dx, dz);
    h.g.group.position.set(p.x, p.y, p.z);
    h.g.size(BALL.hand0 + (BALL.hand1 - BALL.hand0) * k);
    if (dt > 0 && count(60, dt)) gather(this.kit, p.x, p.y, p.z, 0.45, 0.22, 0.13);
  }

  frame(c: FxCtx, dt: number): void {
    const kit = this.kit;
    for (const [id, h] of this.hands) {
      if (!h.seen) {
        h.g.dispose();
        this.hands.delete(id);
      } else h.seen = false;
    }
    // The pools: one for each of her zones on the floor, fading in, then out as the zone runs out.
    for (const z of c.state.zones) {
      if (codeOf(z.abilityId) !== CODE) continue;
      let pl = this.pools.get(z.id);
      if (!pl) {
        const disc = under(pullDisc(z.radius), POOL.under);
        disc.position.set(z.x, 0.04, z.z);
        kit.group.add(disc);
        this.pools.set(z.id, (pl = { disc, t: 0, seen: true }));
      }
      pl.seen = true;
      pl.t += dt;
      const u = pl.disc.material.uniforms;
      u.uA!.value = POOL.a * Math.min(1, pl.t / POOL.in) * Math.min(1, z.time / POOL.out);
      u.uOff!.value -= dt * POOL.flow;
      if (dt > 0 && count(POOL.dust * z.radius, dt)) {
        const a = rand(0, TAU);
        const r = Math.sqrt(rand(0, 1)) * z.radius * 0.9;
        dust(kit, z.x + Math.cos(a) * r, 0.08, z.z + Math.sin(a) * r, { spd: 0, vy: 0.7, drag: 0.5, life: 0.7, size: 0.12, col: SILVER });
      }
    }
    for (const [id, pl] of this.pools) {
      if (pl.seen) {
        pl.seen = false;
        continue;
      }
      drop(pl.disc);
      this.pools.delete(id);
    }
  }

  clear(): void {
    for (const h of this.hands.values()) h.g.dispose();
    this.hands.clear();
    for (const pl of this.pools.values()) drop(pl.disc);
    this.pools.clear();
  }

  warm(): void {
    this.kit.group.add(new MoonGlow(BALL.hand1, BALL.core).group, under(pullDisc(1), POOL.under));
  }
}
