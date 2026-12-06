// Moonring: a small moon swells in her hand through the wind-up and is thrown down at the point; the circle is the
// plain telegraph of a delayed area (Fx). Where it closes a low wall of moonlight rises in a ring (state.rings): what
// holds the enemies caught in it, dust rising along its foot. It sinks away when the hold is over. Everyone one circle
// caught holds a ring of their own at the same place: they are drawn as one wall.

import type { Ability, AbilitySlot } from "@smash/content";
import { statusTime, unitById, type MoonRing, type SimEvent } from "@smash/sim";
import { TAU, rand } from "../../gfx.ts";
import type { FxCtx } from "../kits.ts";
import { GLOWS, MoonGlow, SILVER, WHITE, drop, dust, flare, gather, ringWall, setRing, type RingWall } from "./parts.ts";
import { aimDir, codeOf, count, hand, kitHas, unitOf, type Kit, type Part } from "./own.ts";

const CODE = "lune_moonring";
const SLOT: AbilitySlot = "e";
/** The moon in her hand: its glow (m) from `hand0` to `hand1` over the wind-up. */
const BALL = { core: 0.35, hand0: 0.3, hand1: 0.9 };
/**
 * The ring's wall: how far out its box reaches past the ring (m), how high (m), steps marched (Collapse's: one program
 * for both), its width (m), gain, roughness and rise; how long it takes to rise and to sink (s).
 */
const WALL = { pad: 0.5, h: 0.8, steps: 28, w: 0.35, gain: 0.26, rough: 0.35, rise: 0.8, up: 0.15, down: 0.2 };

interface Held {
  wall: RingWall;
  t: number;
  x: number;
  z: number;
  seen: boolean;
}

/** One wall for the rings of one circle: they share their middle and their size. */
const wallKey = (r: MoonRing): string => `${r.x.toFixed(3)},${r.z.toFixed(3)},${r.radius}`;

export class Moonring implements Part {
  private readonly hands = new Map<number, { g: MoonGlow; seen: boolean }>();
  private readonly walls = new Map<string, Held>();

  constructor(private readonly kit: Kit) {}

  claims(e: SimEvent): boolean {
    return e.t === "abilityFire" && codeOf(e.abilityId) === CODE;
  }

  event(e: SimEvent, c: FxCtx): void {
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
    // The rings: a wall of moonlight where each circle closed, rising, held, sinking as the longest hold runs out.
    const left = new Map<string, number>();
    for (const ring of c.state.rings) {
      const t = unitById(c.state, ring.target);
      const key = wallKey(ring);
      left.set(key, Math.max(left.get(key) ?? 0, t ? statusTime(t, "ringed") : 0));
    }
    for (const ring of c.state.rings) {
      const key = wallKey(ring);
      let h = this.walls.get(key);
      if (!h) {
        const wall = ringWall(ring.radius + WALL.pad, WALL.h, WALL.steps, { rough: WALL.rough, rise: WALL.rise, pal: GLOWS });
        wall.position.set(ring.x, 0, ring.z);
        kit.group.add(wall);
        h = { wall, t: 0, x: ring.x, z: ring.z, seen: false };
        this.walls.set(key, h);
      }
      if (h.seen) continue;
      h.seen = true;
      h.t += dt;
      setRing(h.wall, ring.radius, Math.min(1, h.t / WALL.up) * Math.min(1, (left.get(key) ?? 0) / WALL.down), WALL.w, WALL.gain, c.time);
      if (dt > 0 && count(36, dt)) {
        const a = rand(0, TAU);
        dust(kit, ring.x + Math.cos(a) * ring.radius, 0.08, ring.z + Math.sin(a) * ring.radius, { spd: 0, vy: 0.8, drag: 0.5, life: 0.6, size: 0.13, col: SILVER });
      }
    }
    for (const [key, h] of this.walls) {
      if (h.seen) {
        h.seen = false;
        continue;
      }
      this.dropWall(key, h);
      dust(kit, h.x, 0.3, h.z, { n: 12, spd: 1.8, vy: 0.4, life: 0.5, col: WHITE });
    }
  }

  private dropWall(key: string, h: Held): void {
    drop(h.wall);
    h.wall.geometry.dispose();
    this.walls.delete(key);
  }

  clear(): void {
    for (const h of this.hands.values()) h.g.dispose();
    this.hands.clear();
    for (const [key, h] of this.walls) this.dropWall(key, h);
  }

  warm(): void {
    this.kit.group.add(new MoonGlow(BALL.hand1, BALL.core).group, ringWall(1, WALL.h, WALL.steps, { rough: WALL.rough, rise: WALL.rise, pal: GLOWS }));
  }
}
