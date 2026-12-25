// Atrax's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): each ability's effect in a file beside this one,
// wired here to the view through ChampionFx. An ability is his when its `vfx.code` is one of LATCH_CODES (codes.ts);
// positions, reach and durations are read from the sim's state and events and the ability's data. He has no Spine
// effects: these replace the view's placeholders for his line, perch and landings (plain rings and dust).

import { abilityById, getChampion, type Ability } from "@smash/content";
import { powerReady, abilityOf, type MatchState, type Unit } from "@smash/sim";
import * as THREE from "three";
import type { RGB } from "../../gfx.ts";
import type { ChampionFxFactory } from "../kits.ts";
import { flourish } from "../Flourish.ts";
import { Fang } from "./Fang.ts";
import { Silk } from "./Silk.ts";
import { Spray } from "./Spray.ts";
import type { LatchCode } from "./codes.ts";

const DEG = Math.PI / 180;
/** His throwing hand (the right): ahead of him, to his side, its height (m); the line's head in flight (the view's 1.15). */
const HAND = { ahead: 0.4, side: 0.3, y: 1.3 };
const SHOT_Y = 1.15;
/** Where a line stuck: up a wall, on an enemy's body (m). */
const STUCK_Y = { wall: 1.15, body: 0.9 };

const codeOf = (id: string | null | undefined): string | undefined => (id ? abilityById(id)?.vfx?.code : undefined);
const is = (a: Ability | undefined, code: LatchCode): boolean => a?.vfx?.code === code;
const isAny = (id: string | null | undefined, ...codes: LatchCode[]): boolean => {
  const c = codeOf(id);
  return !!c && (codes as string[]).includes(c);
};
const unitOf = (s: MatchState, id: number): Unit | undefined => s.units.find((u) => u.id === id);
/** Whether a champion's kit has an ability drawn by `code`. */
const kitHas = (champion: string, code: LatchCode): boolean => Object.values(getChampion(champion).abilities).some((a) => a.vfx?.code === code);

export const latchFx: ChampionFxFactory = (kit) => {
  const fang = new Fang(kit);
  const silk = new Silk(kit);
  const spray = new Spray(kit);
  /** The hook a unit's next quick strike swings: the left first, as the view's model does (Units.ts, `alternate`). */
  const nextHand = new Map<number, 1 | -1>();
  /** Where a unit's line stuck, while it reels him in. */
  const stuck = new Map<number, THREE.Vector3>();
  /** Whether a unit's leap in the air went off a wall (the landing event no longer carries it). */
  const offWall = new Map<number, boolean>();
  const hand = new THREE.Vector3();
  const end = new THREE.Vector3();

  const handAt = (x: number, z: number, face: number): THREE.Vector3 => {
    const fx = Math.sin(face);
    const fz = Math.cos(face);
    return hand.set(x + fx * HAND.ahead - fz * HAND.side, HAND.y, z + fz * HAND.ahead + fx * HAND.side);
  };

  return {
    claims(e, c) {
      switch (e.t) {
        case "stakeDrive":
          return true;
        case "abilityFire":
          return isAny(e.abilityId, "latch_fang", "latch_silkspray", "latch_backflip");
        case "buff":
          return isAny(e.abilityId, "latch_frenzy");
        case "leapLand":
          return isAny(e.abilityId, "latch_pounce");
        case "tether":
          return isAny(e.abilityId, "latch_dragline");
        case "touchDown":
          return isAny(e.abilityId, "latch_dragline", "latch_pounce", "latch_backflip");
        case "vault":
          return isAny(e.abilityId, "latch_backflip");
        case "perch": {
          const u = unitOf(c.state, e.unit);
          return u?.kind === "champion" && kitHas(u.champion, "latch_dragline");
        }
        case "counter": {
          const u = unitOf(c.state, e.unit);
          return u?.kind === "champion" && kitHas(u.champion, "latch_backflip");
        }
        default:
          return false;
      }
    },

    event(e, c) {
      const s = c.state;
      switch (e.t) {
        case "stakeDrive":
          silk.land(e.x, e.z, 1.4, false, c.palette(e.unit).col, c.palette(e.unit).hex);
          flourish(kit, "latch", e.x, .08, e.z, 1.68, 0, .46);
          return;
        case "abilityFire": {
          if (isAny(e.abilityId, "latch_backflip") && c.seen(e.unit, e.x, e.z)) {
            flourish(kit, "latch", e.x, .32, e.z, 2, Math.atan2(e.aimX - e.x, e.aimZ - e.z), .32, true);
            return;
          }
          const a = abilityById(e.abilityId);
          if (a?.kind !== "cone" || c.hidden.has(e.unit)) return;
          const { col, hex } = c.palette(e.unit);
          const dx = e.aimX - e.x;
          const dz = e.aimZ - e.z;
          const d = Math.hypot(dx, dz) || 1;
          if (is(a, "latch_fang")) {
            let h: 1 | -1 = 1;
            if (!e.empowered) {
              h = nextHand.get(e.unit) ?? -1;
              nextHand.set(e.unit, h === 1 ? -1 : 1);
            }
            fang.strike(e.x, e.z, dx / d, dz / d, a.range, e.empowered, h);
          } else if (is(a, "latch_silkspray")) spray.fire(e.x, e.z, dx / d, dz / d, a.range, a.halfAngleDeg * DEG, col, hex);
          return;
        }
        case "meleeHit": {
          // The heavy Fang's X, burnt over each enemy it hits (Frenzy's strikes too: all of them are heavy).
          if (!e.empowered || !isAny(e.abilityId, "latch_fang") || c.hidden.has(e.target)) return;
          const t = unitOf(s, e.target);
          if (!t) return;
          const p = c.pos(t);
          fang.mark(t.id, p.x, p.z);
          return;
        }
        case "buff": {
          if (!isAny(e.abilityId, "latch_frenzy") || c.hidden.has(e.unit)) return;
          const { col, hex } = c.palette(e.unit);
          spray.frenzy(e.x, e.z, col, hex);
          return;
        }
        case "tether": {
          if (!isAny(e.abilityId, "latch_dragline")) return;
          const u = unitOf(s, e.unit);
          if (!u) return;
          stuck.set(u.id, new THREE.Vector3(e.x, e.perch ? STUCK_Y.wall : STUCK_Y.body, e.z));
          if (!c.seen(u.id, e.x, e.z)) return;
          const { col } = c.palette(u.id);
          silk.stick(e.x, e.z, e.perch, col);
          return;
        }
        case "perch":
          stuck.delete(e.unit);
          return;
        case "leapLand": {
          if (!isAny(e.abilityId, "latch_pounce")) return;
          const wall = offWall.get(e.unit) ?? false;
          offWall.delete(e.unit);
          if (c.hidden.has(e.unit)) return;
          const { col, hex } = c.palette(e.unit);
          silk.land(e.x, e.z, e.radius, wall, col, hex);
          return;
        }
        case "touchDown": {
          stuck.delete(e.unit);
          if (!isAny(e.abilityId, "latch_dragline", "latch_pounce", "latch_backflip") || c.hidden.has(e.unit)) return;
          silk.touch(e.x, e.z);
          return;
        }
        case "counter": {
          const u = unitOf(s, e.unit);
          if (u?.kind !== "champion" || !kitHas(u.champion, "latch_backflip")) return;
          const by = unitOf(s, e.attacker);
          const p = c.pos(u);
          const b = by ? c.pos(by) : { x: p.x, z: p.z - 3 };
          silk.tear(p.x, p.z, b.x, b.z, c.palette(u.id).col);
          return;
        }
        default:
          return;
      }
    },

    projectile(p, x, z, _dx, _dz, c) {
      if (codeOf(p.abilityId) !== "latch_dragline") return false;
      const o = unitOf(c.state, p.owner);
      if (!o || o.dead || c.hidden.has(o.id)) return true;
      const { col, hex } = c.palette(o.id);
      const q = c.pos(o);
      silk.line(o.id, handAt(q.x, q.z, o.face), end.set(x, SHOT_Y, z), col, hex);
      return true;
    },

    cast(unit, x, z, dx, dz, a, k, c, dt) {
      if (c.hidden.has(unit)) return;
      if (is(a, "latch_silkspray")) spray.windUp(x, z, dx, dz, k, c.palette(unit).col, dt);
      else if (is(a, "latch_fang")) {
        // The heavy strike's wind-up (the sim holds the charge through it): both hooks raised and crossed, red.
        const u = unitOf(c.state, unit);
        if (u?.kind === "champion" && powerReady(u)) fang.windUp(x, z, dx, dz, k, dt);
      }
    },

    frame(c, dt) {
      for (const u of c.state.units) {
        if (u.kind !== "champion" || u.dead) continue;
        const hidden = c.hidden.has(u.id);
        const p = c.pos(u);
        // Armed (any landing, a Frenzy): a steady red glow on his hooks, until the heavy strike's wind-up takes over.
        if (!hidden && powerReady(u) && !(u.cast && is(abilityOf(u, u.cast.slot), "latch_fang")) && kitHas(u.champion, "latch_fang")) fang.armed(u.id, p.x, p.z, u.face);
        // Reeled in along his line: the thread held taut from his hand to where it stuck.
        const at = stuck.get(u.id);
        if (u.reel && at && is(abilityOf(u, u.reel.slot), "latch_dragline")) {
          if (!hidden) {
            const { col, hex } = c.palette(u.id);
            silk.line(u.id, handAt(p.x, p.z, u.face), at, col, hex);
          }
        } else if (at && !u.reel) stuck.delete(u.id);
        // In the air: a Pounce, or the vault out of a struck Backflip.
        if (u.leap && !u.leap.pad) {
          const a = abilityOf(u, u.leap.slot);
          if (is(a, "latch_pounce") || is(a, "latch_backflip")) {
            offWall.set(u.id, !!u.leap.offWall);
            const { col, hex } = c.palette(u.id);
            const l = u.leap;
            silk.fly(u.id, l.x0, l.z0, l.x1, l.z1, Math.min(1, l.t / l.duration), hidden, col, hex, c.time);
          }
        }
      }
      silk.frame();
      fang.frame(dt, (id) => {
        const u = unitOf(c.state, id);
        return u && !u.dead && !c.hidden.has(id) ? c.pos(u) : undefined;
      });
    },

    clear() {
      silk.clear();
      fang.clear();
      nextHand.clear();
      stuck.clear();
      offWall.clear();
    },

    warm() {
      // Every part once, with made-up input, on this module's own kit (the warm-up's, never drawn): each shader and
      // texture compiles and uploads before the fight (docs/PERFORMANCE.md §1).
      const col: [RGB, RGB] = [
        [0.94, 0.86, 0.68],
        [0.42, 0.31, 0.16],
      ];
      const hex = "#c7a36a";
      const dt = 0.3;
      fang.warm();
      silk.line(1, new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(5, 1.15, 0), col, hex);
      silk.stick(5, 0, true, col);
      silk.fly(1, 0, 0, 4, 0, 0.5, false, col, hex, 0);
      silk.land(4, 0, 1.8, false, col, hex);
      silk.land(4, 0, 1.8, true, col, hex);
      silk.touch(4, 0);
      silk.tear(0, 0, 3, 0, col);
      spray.windUp(0, 0, 0, 1, 0.5, col, dt);
      spray.fire(0, 0, 0, 1, 8, 0.44, col, hex);
      spray.frenzy(0, 0, col, hex);
      // Let go of what is held: a line going slack, a strand fading (the same materials, kept by the fade).
      silk.frame();
      silk.frame();
    },
  };
};
