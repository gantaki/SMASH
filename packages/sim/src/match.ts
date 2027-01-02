// The tick: phases, input, systems in a fixed order, round and match flow.

import { ABILITY_SLOTS, rules, training, type AbilitySlot, type Tuning } from "@smash/content";
import { arenaShape, labFits } from "./floor.ts";
import { advanceDawn, cancelAction, pressDenial, tryCast } from "./abilities.ts";
import { coverOwner, strikeDown } from "./combat.ts";
import { botInput } from "./bot.ts";
import { planWalk } from "./botWalk.ts";
import { updateCompanion } from "./companions.ts";
import type { Ctx } from "./context.ts";
import type { SimEvent } from "./events.ts";
import { startSuddenDeath, stopSuddenDeath, updateOrb, updateRifts, updateSuddenDeath } from "./hazards.ts";
import { updateCenter, updateEssences, updateShards } from "./objectives.ts";
import { seenBy } from "./vision.ts";
import { updateObstacles } from "./obstacles.ts";
import { updateEcho } from "./echo.ts";
import { updateGusts } from "./gust.ts";
import { updateStitches } from "./stitch.ts";
import { updateSpheres } from "./spheres.ts";
import { updateDomes, updateGrounds, updateClouds, updateProjectiles, updateTraps, updateZones } from "./projectiles.ts";
import { createRng } from "./rng.ts";
import { updateBumpers, updatePortalsAndPads, updateSurfaces, layoutIdOf, layoutObstacles } from "./surfaces.ts";
import { buildObstacles, dummyPost, emptyInput, kitAbility, magazineOf, onField, resetChampion, resetCompanion, startRound, type ChampionUnit, type MatchState, type PlayerInput, type Team } from "./state.ts";
import { hasStatus, removeStatus } from "./status.ts";
import { recordStats } from "./stats.ts";
import { TICK_DT } from "./tick.ts";
import { collide, updateChampion } from "./units.ts";

const finite = (v: number): number => (Number.isFinite(v) ? v : 0);

/** How far past 1 a move's length may be before it is cut back (a numerical tolerance, not balance). */
const MOVE_LENGTH_SLACK = 1e-9;

/** Time to the next release or the end of a committed action. A wall or a player letting
 * go can change a move's duration. Recheck it each tick without renewing the deadline. */
function actionRemaining(state: MatchState, u: ChampionUnit): number {
  if (state.phase === "countdown") return state.phaseTime;
  const move = u.dash ?? u.scurry ?? u.roll ?? u.brace ?? u.maw ?? u.melt ?? u.heave ?? u.yank ?? u.possess;
  const flight = u.leap ? u.leap.duration - u.leap.t : 0;
  return Math.max(u.cast?.time ?? 0, u.channel?.time ?? 0, u.forced?.time ?? 0, move?.time ?? 0, flight, u.recovery);
}

function botDecides(ctx: Ctx, u: ChampionUnit): PlayerInput {
  const input = botInput(ctx, u);
  return ctx.state.botWalks ? { ...input, move: planWalk(ctx.state, u.slot, input.move) } : input;
}

function applyInput(ctx: Ctx, u: ChampionUnit, input: PlayerInput): void {
  let mx = finite(input.move.x);
  let mz = finite(input.move.z);
  const l = Math.hypot(mx, mz);
  // Only past a rounding error: a vector already cut to length 1 can measure a hair over it, and cutting it again moves
  // its last digit, so a guest replaying the move a snapshot gave it (ADR 0061) would drift from the host that cut it.
  if (l > 1 + MOVE_LENGTH_SLACK) {
    mx /= l;
    mz /= l;
  }
  u.move = { x: mx, z: mz };
  u.aim = { x: finite(input.aim.x), z: finite(input.aim.z) };
  u.held = input.held.filter((s, i, all) => ABILITY_SLOTS.includes(s) && all.indexOf(s) === i);
  const phase = ctx.state.phase;
  if (phase !== "fight" && phase !== "countdown") {
    u.buffer = [];
    return;
  }
  if (input.cancel) {
    u.buffer = [];
    cancelAction(ctx, u);
  }
  if (input.press.length) {
    // Fresh edges supersede the previous intent. A stable sort breaks equal tiers by input order.
    // R runs independently after the winning cast has reserved its energy.
    const until = ctx.state.tick + Math.round(rules.pressGrace / ctx.dt);
    const buffer: ChampionUnit["buffer"] = [];
    for (const slot of input.press) {
      if (!ABILITY_SLOTS.includes(slot) || buffer.some((b) => b.slot === slot)) continue;
      const ex = input.ex.includes(slot);
      buffer.push({ slot, ex, until, ability: kitAbility(u, slot, ex)?.id ?? "" });
    }
    // A command alone leaves the queued cast intact and cannot make it a new press.
    if (buffer.length === 1 && buffer[0]!.slot === "companion") {
      const queued = u.buffer.find((b) => b.slot !== "companion");
      if (queued) buffer.unshift(queued);
    }
    if (buffer.length > 1) buffer.sort((a, b) => rules.castPriority[b.slot] - rules.castPriority[a.slot]);
    u.buffer = buffer;
  }
  if (u.buffer.length) {
    let started = false;
    const waiting: ChampionUnit["buffer"] = [];
    for (const b of u.buffer) {
      const command = b.slot === "companion";
      if (started && !command) continue;
      // Changing the button (e.g. filling a mouth) cannot turn an old click into another ability.
      if (u.dead || ctx.state.tick > b.until || kitAbility(u, b.slot, b.ex)?.id !== b.ability) continue;
      if (tryCast(ctx, u, b.slot, b.ex, input.press.includes(b.slot))) {
        if (!command) {
          started = true;
          waiting.length = 0;
        }
        continue;
      }
      const denial = pressDenial(ctx, u, b.slot, b.ex);
      if (!denial) continue;
      const left = (b.until - ctx.state.tick) * ctx.dt;
      if (denial.reason === "busy" || denial.reason === "cooldown") {
        const action = actionRemaining(ctx.state, u);
        const remaining = denial.reason === "busy" ? action : denial.time;
        if (remaining <= left + 1e-9) {
          // A timer can have a floating-point residue at its exact deadline. Preserve the
          // edge until that timer clears without shortening any existing combat timings.
          if (left === 0 && remaining > 0) b.until++;
          // Keep one next action. Lower tiers can still start now if this one cannot.
          if (b.until > ctx.state.tick && (command || (!waiting.length && action <= left + 1e-9))) waiting.push(b);
          continue;
        }
        if (denial.reason === "busy") continue;
      }
      if (b.slot === "primary" && input.holdPrimary) continue;
      ctx.events.push({ t: "pressDenied", unit: u.id, slot: b.slot, ex: b.ex, reason: denial.reason, time: denial.time });
    }
    u.buffer = waiting;
  } else if (input.holdPrimary && !u.perch) {
    // Held, the basic attack repeats as its base version: an EX is a press of its own.
    // (Not up on a perch, where the button lets go of the wall: that takes a press of its own.)
    tryCast(ctx, u, "primary");
  }
}

function dummyInput(state: MatchState, u: ChampionUnit): PlayerInput {
  const input = emptyInput();
  input.aim = { x: u.x + Math.sin(u.face), z: u.z + Math.cos(u.face) };
  const t = state.training;
  if (t.dummyAttacks) {
    // The range's "Shoots": the nearest player it can see within its shot's reach, aimed at where it stands (no lead:
    // a shot to learn to step out of). Held, the shot repeats as soon as it is ready. Only at a player: an ally dummy
    // has none across, so it never shoots, and the dummy across leaves the ally dummy alone.
    const shot = kitAbility(u, "primary");
    const reach = shot?.kind === "projectile" ? shot.range : 0;
    const target = championsOf(state)
      .filter((c) => c.team !== u.team && c.controller === "human" && onField(c) && seenBy(state, u, c) && Math.hypot(c.x - u.x, c.z - u.z) <= reach)
      .sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z))[0];
    if (target) {
      input.aim = { x: target.x, z: target.z };
      input.holdPrimary = true;
    }
  }
  if (!t.dummyMoves) return input;
  // A move shorter than 1 walks slower: the dummy keeps to its own pace, under a champion's.
  input.move = { x: (t.dummyDir * training.dummy.strafeSpeed) / rules.movement.speed, z: 0 };
  return input;
}

const championsOf = (state: MatchState): ChampionUnit[] => state.units.filter((u): u is ChampionUnit => u.kind === "champion");

function updateTraining(ctx: Ctx): void {
  const { state } = ctx;
  for (const u of state.units) {
    if (u.kind !== "champion") continue;
    if (u.dead) {
      if (u.deadTime < training.respawn) continue;
      // Back where it stood (the dummy: at its post).
      const spawn = u.controller === "dummy" ? dummyPost(u) : { x: u.x, z: u.z };
      const energy = u.energy;
      const { cooldowns, exCooldowns, spent, chargeLocks } = u;
      resetChampion(u, spawn.x, spawn.z, u.face);
      u.energy = energy;
      u.cooldowns = cooldowns;
      u.exCooldowns = exCooldowns;
      u.spent = spent;
      u.chargeLocks = chargeLocks;
      ctx.events.push({ t: "respawn", unit: u.id });
    } else if (u.hp < u.maxHp && state.roundTime - u.lastHurtAt > training.dummy.regenDelay) {
      u.hp = u.healCap = u.maxHp;
    }
  }
}

function endRound(ctx: Ctx, winner: Team | -1): void {
  const { state } = ctx;
  state.phase = "roundEnd";
  state.phaseTime = rules.roundEndDelay;
  if (winner !== -1) state.score[winner]++;
  ctx.events.push({ t: "roundEnd", winner, score: [state.score[0], state.score[1]] });
  ctx.events.push({ t: "phase", phase: "roundEnd", round: state.round });
}

function updatePhase(ctx: Ctx): void {
  const { state, dt } = ctx;
  if (state.phase === "countdown") {
    state.phaseTime -= dt;
    const n = Math.ceil(state.phaseTime);
    if (n !== state.lastCount && n >= 1) {
      state.lastCount = n;
      ctx.events.push({ t: "countdown", n });
    }
    if (state.phaseTime <= 0) {
      state.phase = "fight";
      ctx.events.push({ t: "phase", phase: "fight", round: state.round });
    }
  } else if (state.phase === "fight") {
    state.roundTime += dt;
    updateOrb(ctx);
  } else if (state.phase === "roundEnd") {
    state.phaseTime -= dt;
    if (state.phaseTime > 0) return;
    const [a, b] = state.score;
    if (a >= rules.roundsToWin || b >= rules.roundsToWin) {
      state.phase = "matchEnd";
      state.winner = a > b ? 0 : 1;
      ctx.events.push({ t: "matchEnd", winner: state.winner, score: [a, b] });
      ctx.events.push({ t: "phase", phase: "matchEnd", round: state.round });
    } else {
      state.round++;
      startRound(state);
      ctx.events.push({ t: "phase", phase: "countdown", round: state.round });
    }
  }
}

export interface StepOptions {
  /** A bot whose slot has an input plays it instead of deciding (a player's prediction, ADR 0061). */
  botsPlayInputs?: boolean;
}

/**
 * Advances the match by one fixed tick (TICK_DT). Mutates `state` in place and returns what happened.
 * `inputs[slot]` is used for human-controlled champions (the slot is the player's index in config.players; in a duel
 * it is the team); bots and the training dummy make their own. With `opts.botsPlayInputs`, a bot given an input plays
 * it instead of deciding: a player's prediction carries the server's bots on with their last command, as it does the
 * other players, so their minds run on the server only (ADR 0061).
 * Deterministic: the same state and inputs always give the same result.
 */
export function step(state: MatchState, inputs: readonly (PlayerInput | null)[], opts: StepOptions = {}): SimEvent[] {
  if (state.phase === "matchEnd") return [];
  const ctx: Ctx = { state, events: [], rng: createRng(state.rng), dt: TICK_DT };
  const dt = ctx.dt;
  state.tick++;
  updatePhase(ctx);

  const champs = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  const before = state.units.map((u) => ({ x: u.x, z: u.z }));
  // The range's free buttons and energy: ready before this tick's presses are tried. The player's only: a bot
  // sparring partner plays by the rules of a match.
  if (state.config.mode === "training") {
    const t = state.training;
    if (t.dummyMoves && champs.some((u) => u.controller === "dummy" && !u.dead)) {
      t.dummyTime -= TICK_DT;
      if (t.dummyTime <= 0) {
        t.dummyTime = training.dummy.strafeInterval;
        t.dummyDir = t.dummyDir === 1 ? -1 : 1;
      }
    }
    for (const u of champs) {
      if (u.dead || u.controller === "bot") continue;
      if (state.training.freeCooldowns) freeButtons(u);
      if (state.training.freeEnergy) u.energy = rules.energy.max;
    }
  }

  for (const u of champs) {
    if (u.dead) continue;
    const input =
      u.controller === "human" ? (inputs[u.slot] ?? emptyInput()) : u.controller === "bot" ? ((opts.botsPlayInputs ? inputs[u.slot] : null) ?? botDecides(ctx, u)) : dummyInput(state, u);
    applyInput(ctx, u, input);
  }
  for (const u of champs) updateChampion(ctx, u);
  for (const u of state.units) if (u.kind === "companion") updateCompanion(ctx, u);
  // Winds round their casters blow before bodies are separated from what is solid.
  updateGusts(ctx);
  updateSurfaces(ctx);
  collide(ctx);
  updateBumpers(ctx);
  updatePortalsAndPads(ctx);
  updateObstacles(ctx);
  state.units.forEach((u, i) => {
    if (u.kind !== "champion") return;
    u.vx = (u.x - before[i]!.x) / dt;
    u.vz = (u.z - before[i]!.z) / dt;
  });
  for (const u of champs) {
    if (u.cover && !coverOwner(ctx, u)) delete u.cover;
    if (u.dawn) advanceDawn(ctx, u);
  }
  updateProjectiles(ctx);
  updateStitches(ctx);
  // Before the ground effects: a cloud laid this tick has given its first heal and starts its clock on the next.
  updateClouds(ctx);
  updateGrounds(ctx);
  updateTraps(ctx);
  updateZones(ctx);
  updateDomes(ctx);
  updateSpheres(ctx);
  if (state.phase === "fight") {
    updateRifts(ctx);
    updateSuddenDeath(ctx);
    if (state.echo) updateEcho(ctx);
    updateCenter(ctx);
    updateShards(ctx);
    updateEssences(ctx);
  }

  if (state.config.mode === "training") updateTraining(ctx);
  else if (state.phase === "fight") {
    // A team is out when all of its champions are down; both at once is a draw.
    const standing = ([0, 1] as const).map((team) => champs.some((u) => u.team === team && !u.dead));
    if (!standing[0] && !standing[1]) endRound(ctx, -1);
    else if (!standing[0] || !standing[1]) endRound(ctx, standing[0] ? 0 : 1);
  }
  if (state.config.mode !== "training") recordStats(state, ctx.events);

  state.rng = ctx.rng.state();
  return ctx.events;
}

// ---------- training mode commands ----------

export type TrainingCommand =
  | { t: "resetCooldowns" }
  | { t: "fillEnergy" }
  /** Every button but the basic attack ready at every tick, on or off. */
  | { t: "toggleFreeCooldowns" }
  /** The energy bar always full, on or off. */
  | { t: "toggleFreeEnergy" }
  /** The player strikes the opponent (the dummy or a sparring bot) down on the spot (to try what a death looks like). */
  | { t: "killDummy" }
  | { t: "toggleDummyMove" }
  /** The dummy shoots at the player whenever the player stands within its shot's reach, on or off. */
  | { t: "toggleDummyAttack" }
  | { t: "toggleSuddenDeath" }
  | { t: "resetArena" }
  /** Switches between the arena's own layout and the mechanics lab (surfaces, bumpers, barrels, portals, pads). */
  | { t: "toggleLab" }
  | { t: "setTuning"; tuning: Partial<Tuning> };

/** Every button ready again, and a drum full and not being reloaded (the range's commands). */
function readyAgain(ctx: Ctx, u: ChampionUnit): void {
  u.chargeLocks = undefined;
  for (const k of Object.keys(u.cooldowns) as AbilitySlot[]) u.cooldowns[k] = u.exCooldowns[k] = u.spent[k] = 0;
  const mag = magazineOf(u.champion);
  if (mag) {
    u.ammo = mag.rounds;
    u.ammoIdle = 0;
    if (hasStatus(u, "reload")) removeStatus(ctx, u, "reload", "consumed");
  }
}

/**
 * The range's "No CD": every button but the basic attack is ready again. The basic attack keeps its own rhythm (its
 * cooldown, and a drum that runs dry and reloads), so how it plays is still what it is in a match. An EX's own timer
 * is no part of that rhythm: it is freed on every button (Fanfire is ready again as soon as the drum is).
 */
function freeButtons(u: ChampionUnit): void {
  u.chargeLocks = undefined;
  for (const k of Object.keys(u.cooldowns) as AbilitySlot[]) {
    if (k !== "primary") u.cooldowns[k] = u.spent[k] = 0;
    u.exCooldowns[k] = 0;
  }
}

/** Debug helpers for the practice range. Ignored outside training mode. */
export function trainingCommand(state: MatchState, cmd: TrainingCommand): SimEvent[] {
  if (state.config.mode !== "training") return [];
  const ctx: Ctx = { state, events: [], rng: createRng(state.rng), dt: TICK_DT };
  const champs = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  switch (cmd.t) {
    // The range's commands are the player's: a sparring bot plays by a match's rules.
    case "resetCooldowns":
      for (const u of champs) if (u.controller !== "bot") readyAgain(ctx, u);
      break;
    case "fillEnergy":
      for (const u of champs) if (u.controller !== "bot") u.energy = rules.energy.max;
      break;
    case "toggleFreeCooldowns":
      state.training.freeCooldowns = !state.training.freeCooldowns;
      if (state.training.freeCooldowns) for (const u of champs) if (u.controller !== "bot") freeButtons(u);
      break;
    case "killDummy": {
      const player = champs.find((u) => u.controller === "human");
      const dummy = player && champs.find((u) => u.team !== player.team && !u.dead);
      if (!player || !dummy) break;
      strikeDown(ctx, dummy, player);
      break;
    }
    case "toggleFreeEnergy":
      state.training.freeEnergy = !state.training.freeEnergy;
      if (state.training.freeEnergy) for (const u of champs) if (u.controller !== "bot") u.energy = rules.energy.max;
      break;
    case "toggleDummyMove":
      // Only the dummy strafes: a sparring bot walks where it likes.
      if (champs.some((u) => u.controller === "dummy")) state.training.dummyMoves = !state.training.dummyMoves;
      break;
    case "toggleDummyAttack":
      // Only the dummy: a sparring bot fights back anyway.
      if (champs.some((u) => u.controller === "dummy")) state.training.dummyAttacks = !state.training.dummyAttacks;
      break;
    case "toggleSuddenDeath":
      if (state.suddenDeath.active) stopSuddenDeath(state);
      else startSuddenDeath(ctx);
      break;
    case "toggleLab":
    case "resetArena": {
      if (cmd.t === "toggleLab") {
        // There is no lab to switch to on an arena too narrow for it: the range is reset on the arena it has.
        state.training.lab = !state.training.lab && labFits(arenaShape(state));
        state.obstacles = buildObstacles(layoutObstacles(layoutIdOf(state)), () => state.nextId++);
      }
      const tuning = state.tuning;
      const { dummyMoves, dummyAttacks, freeCooldowns, freeEnergy } = state.training;
      startRound(state);
      state.tuning = tuning;
      Object.assign(state.training, { dummyMoves, dummyAttacks, freeCooldowns, freeEnergy });
      for (const u of state.units) if (u.kind === "companion") resetCompanion(u, champs.find((c) => c.id === u.owner)!, true);
      break;
    }
    case "setTuning":
      Object.assign(state.tuning, cmd.tuning);
      break;
  }
  state.rng = ctx.rng.state();
  return ctx.events;
}
