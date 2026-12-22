// What a round is fought over besides the orb: the dais in the middle, where a team alone charges its energy, the
// shards away from it, which give a little health or energy to whoever walks out for them, and the essence a fallen
// champion leaves for its team-mates.

import { rules } from "@smash/content";
import { addEnergy, restore } from "./combat.ts";
import type { Ctx } from "./context.ts";
import { champions, offGround, onField, unitById, type ChampionUnit, type Essence, type MatchState, type Shard, type Team } from "./state.ts";
import { arenaOf, arenaShape, wallDistance } from "./floor.ts";
import { daisRadius } from "./surfaces.ts";

/** Who stands on the dais. `team`: the one team that has champions on it, or -1 (nobody there, or both: contested). */
export interface CenterHold {
  team: Team | -1;
  contested: boolean;
  /** The champions charging: those of `team` on the dais, each at the full rate. */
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
  const on = radius > 0 || everywhere ? champions(state).filter((u) => !u.dead && u.inside < 0 && u.controller !== "dummy" && (everywhere ? u.controller === "human" : Math.hypot(u.x, u.z) <= radius)) : [];
  const teams = new Set(on.map((u) => u.team));
  if (teams.size !== 1) return { team: -1, contested: teams.size > 1, holders: [] };
  return { team: on[0]!.team, contested: false, holders: on };
}

/**
 * Energy a second the champion is getting from the dais right now: the whole rate for every champion of the holding
 * team that stands on it, not shared between them.
 */
export function centerIncome(state: MatchState, u: ChampionUnit): number {
  if (state.phase !== "fight") return 0;
  return centerHold(state).holders.includes(u) ? rules.energy.center.perSecond : 0;
}

export function updateCenter(ctx: Ctx): void {
  const each = rules.energy.center.perSecond * ctx.dt;
  for (const u of centerHold(ctx.state).holders) {
    addEnergy(u, each);
    // Count the exact ticks paid out, even at full energy. The training lab has no dais.
    if (ctx.state.config.mode !== "training") {
      const p = ctx.state.stats.players.find((row) => row.unit === u.id);
      if (p) p.centerTicks++;
    }
  }
}

/**
 * Does the champion take the shard? A health shard only if it can use the whole of it: one scratch must not let the
 * side that is ahead walk it away from the side that needs it. An energy shard whenever the bar is not full: the last
 * few points before the ultimate are the ones that matter most, and what does not fit is lost.
 */
export const shardUseful = (u: ChampionUnit, s: Shard): boolean =>
  s.kind === "health" ? u.maxHp - u.hp >= rules.shards.health : u.energy < rules.energy.max;

export function updateShards(ctx: Ctx): void {
  const { state, events } = ctx;
  const cfg = rules.shards;
  for (const s of state.shards) {
    // Sudden death's void has come to it, or one of the Press's walls: gone, and none comes back there (hazards.ts, press.ts).
    const press = arenaOf(state).press;
    const crushed = !!press && !!state.press && Math.abs(press.axis === "x" ? s.x : s.z) + cfg.radius > state.press.half;
    const voided = crushed || (state.suddenDeath.active && Math.hypot(s.x, s.z) + cfg.radius > state.suddenDeath.voidRadius);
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
    const amount = s.kind === "health" ? restore(taker, cfg.health) : Math.min(cfg.energy, rules.energy.max - taker.energy);
    if (s.kind === "energy") addEnergy(taker, cfg.energy);
    events.push({ t: "shardTake", id: s.id, kind: s.kind, unit: taker.id, amount, x: s.x, z: s.z });
  }
}

// ---------- the essence of the fallen (rules.essence) ----------

/** How far from an essence's centre a team-mate's body takes it: wider the more energy it holds. */
export const essenceRadius = (e: Pick<Essence, "energy">): number =>
  rules.essence.radius + rules.essence.radiusPerStep * (e.energy / rules.essence.step);

/** Does the team-mate take it? Whenever it can use any of it: health it is missing, or room in its bar for the energy. */
export const essenceUseful = (u: ChampionUnit, e: Essence): boolean =>
  u.team === e.team && (u.hp < u.maxHp || (e.energy > 0 && u.energy < rules.energy.max));

/** Who could take an essence of `team`: its champions on the field, standing, not the training dummy. */
const takers = (state: MatchState, team: Team): ChampionUnit[] =>
  champions(state).filter((u) => u.team === team && !u.dead && onField(u) && u.controller !== "dummy");

/**
 * A champion has fallen: while a team-mate of its still stands, its essence lies where it died (where its holder stands
 * when it died inside one), with its energy rounded up to a step. When nobody of its team is left the round is over and
 * nothing is left lying.
 */
export function dropEssence(ctx: Ctx, u: ChampionUnit): void {
  const { state, events } = ctx;
  if (state.phase !== "fight" || takers(state, u.team).length === 0) return;
  const cfg = rules.essence;
  // Rounded up (Battlerite's): a little energy is a whole step. The tolerance keeps 50.0000001 from being 75.
  const steps = Math.ceil(u.energy / cfg.step - 1e-6);
  const energy = Math.min(rules.energy.max, Math.max(0, steps) * cfg.step);
  const holder = u.inside >= 0 ? unitById(state, u.inside) : undefined;
  const at = holder ?? u;
  const e: Essence = { id: state.nextId++, team: u.team, from: u.id, energy, x: at.x, z: at.z };
  state.essences.push(e);
  events.push({ t: "essenceDrop", id: e.id, team: e.team, from: u.id, energy, x: e.x, z: e.z });
}

export function updateEssences(ctx: Ctx): void {
  const { state, events } = ctx;
  if (state.essences.length === 0) return;
  const shape = arenaShape(state);
  state.essences = state.essences.filter((e) => {
    const r = essenceRadius(e);
    // Gone untaken where the arena has gone: sudden death's void, or past the Press's wall where it stands now.
    const voided = (state.suddenDeath.active && Math.hypot(e.x, e.z) + r > state.suddenDeath.voidRadius) || wallDistance(shape, e.x, e.z).distance < 0;
    if (voided) {
      events.push({ t: "essenceVoid", id: e.id, x: e.x, z: e.z });
      return false;
    }
    // The first team-mate on the ground to touch it takes it; in the same tick, the one whose centre is nearest.
    let taker: ChampionUnit | null = null;
    let best = Infinity;
    for (const u of takers(state, e.team)) {
      if (offGround(u) || !essenceUseful(u, e)) continue;
      const d = Math.hypot(u.x - e.x, u.z - e.z);
      if (d < r + u.radius && d < best) {
        taker = u;
        best = d;
      }
    }
    if (!taker) return true;
    const health = restore(taker, rules.essence.health);
    const before = taker.energy;
    addEnergy(taker, e.energy);
    events.push({ t: "essenceTake", id: e.id, team: e.team, unit: taker.id, health, energy: taker.energy - before, x: e.x, z: e.z });
    return false;
  });
}
