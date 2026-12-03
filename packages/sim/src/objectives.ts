// What a round is fought over besides the orb: the dais in the middle, where a team alone charges its energy, and
// the shards away from it, which give a little health or energy to whoever walks out for them.

import { rules } from "@smash/content";
import { addEnergy, restore } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { champions, offGround, type ChampionUnit, type MatchState, type Shard, type Team } from "./state.ts";
import { daisRadius } from "./surfaces.ts";

/** Who stands on the dais. `team`: the one team that has champions on it, or -1 (nobody there, or both: contested). */
export interface CenterHold {
  team: Team | -1;
  contested: boolean;
  /** The champions the energy is shared between: those of `team` on the dais. */
  holders: ChampionUnit[];
}

/**
 * The dais is held by a team while its champions are the only ones on it. Living champions count, by where their
 * centre is; companions do not, and neither does the training dummy (the range would never charge). A champion inside
 * another unit (swallowed: UnitBase.inside) stands on nothing and holds nothing.
 * The training range's lab has no dais: there the whole floor charges, so that what costs energy can be tried.
 */
export function centerHold(state: MatchState): CenterHold {
  const radius = daisRadius(state);
  const everywhere = radius <= 0 && state.config.mode === "training";
  const on = radius > 0 || everywhere ? champions(state).filter((u) => !u.dead && u.inside < 0 && u.controller !== "dummy" && (everywhere || Math.hypot(u.x, u.z) <= radius)) : [];
  const teams = new Set(on.map((u) => u.team));
  if (teams.size !== 1) return { team: -1, contested: teams.size > 1, holders: [] };
  return { team: on[0]!.team, contested: false, holders: on };
}

/** Energy a second the champion is getting from the dais right now: the team's rate, shared between its holders. */
export function centerIncome(state: MatchState, u: ChampionUnit): number {
  if (state.phase !== "fight") return 0;
  const hold = centerHold(state);
  return hold.holders.includes(u) ? rules.energy.center.perSecond / hold.holders.length : 0;
}

export function updateCenter(ctx: Ctx): void {
  const hold = centerHold(ctx.state);
  if (hold.holders.length === 0) return;
  const each = (rules.energy.center.perSecond / hold.holders.length) * ctx.dt;
  for (const u of hold.holders) addEnergy(u, each);
}

/**
 * Can the champion use the whole of the shard? Only then does it take it: a shard is left lying by a champion that is
 * missing less than it gives, so that one scratch does not let the side that is ahead walk a health shard away from
 * the side that needs it, and nothing of a shard is ever wasted.
 */
export const shardUseful = (u: ChampionUnit, s: Shard): boolean =>
  s.kind === "health" ? u.maxHp - u.hp >= rules.shards.health : rules.energy.max - u.energy >= rules.shards.energy;

export function updateShards(ctx: Ctx): void {
  const { state, events } = ctx;
  const cfg = rules.shards;
  for (const s of state.shards) {
    // Sudden death's void has come to it: gone, and none comes back there while the void lasts (hazards.ts).
    const voided = state.suddenDeath.active && Math.hypot(s.x, s.z) + cfg.radius > state.suddenDeath.voidRadius;
    if (voided) {
      if (s.alive) {
        s.alive = false;
        s.nextAt = state.roundTime + cfg.respawn;
        events.push({ t: "shardVoid", id: s.id, kind: s.kind, x: s.x, z: s.z });
      }
      continue;
    }
    if (!s.alive) {
      if (state.roundTime < s.nextAt) continue;
      s.alive = true;
      events.push({ t: "shardSpawn", id: s.id, kind: s.kind, x: s.x, z: s.z });
    }
    // The first champion on the ground to touch it takes it; in the same tick, the one whose centre is nearest.
    let taker: ChampionUnit | null = null;
    let best = Infinity;
    for (const u of champions(state)) {
      if (u.dead || u.controller === "dummy" || offGround(u) || !shardUseful(u, s)) continue;
      const d = Math.hypot(u.x - s.x, u.z - s.z);
      if (d < cfg.radius + u.radius && d < best) {
        taker = u;
        best = d;
      }
    }
    if (!taker) continue;
    s.alive = false;
    s.nextAt = state.roundTime + cfg.respawn;
    if (s.kind === "health") restore(taker, cfg.health);
    else addEnergy(taker, cfg.energy);
    events.push({ t: "shardTake", id: s.id, kind: s.kind, unit: taker.id, amount: s.kind === "health" ? cfg.health : cfg.energy, x: s.x, z: s.z });
  }
}
