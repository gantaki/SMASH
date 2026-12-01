// The tick: phases, input, systems in a fixed order, round and match flow.

import { rules, training, type AbilitySlot, type Tuning } from "@smash/content";
import { cancelAction, releaseCharge, tryCast } from "./abilities.ts";
import { hurt } from "./combat.ts";
import { updatePockets, updateTilt } from "./carom.ts";
import { botInput } from "./bot.ts";
import { updateCompanion } from "./companions.ts";
import type { Ctx } from "./context.ts";
import type { SimEvent } from "./events.ts";
import { startSuddenDeath, stopSuddenDeath, updateOrb, updateRifts, updateSuddenDeath } from "./hazards.ts";
import { updateCenter, updateShards } from "./objectives.ts";
import { updateObstacles } from "./obstacles.ts";
import { updateGrounds, updateProjectiles, updateZones } from "./projectiles.ts";
import { createRng } from "./rng.ts";
import { updateBumpers, updatePortalsAndPads, updateSurfaces, layoutIdOf, layoutObstacles } from "./surfaces.ts";
import { buildObstacles, emptyInput, magazineOf, resetChampion, resetCompanion, startRound, type ChampionUnit, type MatchState, type PlayerInput, type Team } from "./state.ts";
import { hasStatus, removeStatus } from "./status.ts";
import { TICK_DT } from "./tick.ts";
import { collide, updateChampion } from "./units.ts";

const finite = (v: number): number => (Number.isFinite(v) ? v : 0);

function applyInput(ctx: Ctx, u: ChampionUnit, input: PlayerInput): void {
  let mx = finite(input.move.x);
  let mz = finite(input.move.z);
  const l = Math.hypot(mx, mz);
  if (l > 1) {
    mx /= l;
    mz /= l;
  }
  u.move = { x: mx, z: mz };
  u.aim = { x: finite(input.aim.x), z: finite(input.aim.z) };
  const phase = ctx.state.phase;
  if (phase !== "fight" && phase !== "countdown") {
    u.buffer = [];
    return;
  }
  if (input.cancel) cancelAction(ctx, u);
  // The cue let go: it strikes (CueStrikeAbility).
  if (u.charge && !input.holdPrimary) releaseCharge(ctx, u);
  if (input.press.length) {
    // All of this tick's presses, in order, in place of whatever was still waiting.
    const buffer: ChampionUnit["buffer"] = [];
    for (const slot of input.press) if (!buffer.some((b) => b.slot === slot)) buffer.push({ slot, time: ctx.state.tuning.inputBuffer, ex: input.ex.includes(slot) });
    u.buffer = buffer;
  }
  if (u.buffer.length) {
    // Each waiting press is tried in the order it was made: the first that can start does (and usually keeps the rest
    // waiting, busy with its wind-up); one that cannot does not hold back the ones after it.
    u.buffer = u.buffer.filter((b) => {
      if (u.dead || tryCast(ctx, u, b.slot, b.ex)) return false;
      // A press waits out the champion's own wind-up and volley, however long they are (a press during Lune's volley
      // with LMB held would otherwise run out before it ends and be lost to the next volley). Only the time it is kept
      // from acting by anything else (a cooldown, a stun, a channel) runs it down.
      if (!u.cast && !u.burst && u.recovery <= 0) b.time -= ctx.dt;
      return b.time > 0;
    });
  } else if (input.holdPrimary) {
    // Held, the basic attack repeats as its base version: an EX is a press of its own.
    tryCast(ctx, u, "primary");
  }
}

/** A frozen tick (hitstop): a human's presses are kept in the buffer, to be tried once the table runs again. */
function holdPresses(state: MatchState, inputs: readonly (PlayerInput | null)[]): void {
  for (const u of state.units) {
    if (u.kind !== "champion" || u.dead || u.controller !== "human") continue;
    const input = inputs[u.slot];
    if (!input) continue;
    for (const slot of input.press) if (!u.buffer.some((b) => b.slot === slot)) u.buffer.push({ slot, time: state.tuning.inputBuffer, ex: input.ex.includes(slot) });
  }
}

function dummyInput(state: MatchState, u: ChampionUnit): PlayerInput {
  const input = emptyInput();
  input.aim = { x: u.x + Math.sin(u.face), z: u.z + Math.cos(u.face) };
  const t = state.training;
  if (!t.dummyMoves) return input;
  t.dummyTime -= TICK_DT;
  if (t.dummyTime <= 0) {
    t.dummyTime = training.dummy.strafeInterval;
    t.dummyDir = t.dummyDir === 1 ? -1 : 1;
  }
  input.move = { x: t.dummyDir, z: 0 };
  return input;
}

function updateTraining(ctx: Ctx): void {
  const { state } = ctx;
  for (const u of state.units) {
    if (u.kind !== "champion") continue;
    if (u.dead) {
      if (u.deadTime < training.respawn) continue;
      // Back where it stood (the dummy: at its post).
      const spawn = u.controller === "dummy" ? training.dummy.spawn : { x: u.x, z: u.z };
      const energy = u.energy;
      const cooldowns = u.cooldowns;
      resetChampion(u, spawn.x, spawn.z, u.face);
      u.energy = energy;
      u.cooldowns = cooldowns;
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

/**
 * Advances the match by one fixed tick (TICK_DT). Mutates `state` in place and returns what happened.
 * `inputs[slot]` is used for human-controlled champions (the slot is the player's index in config.players; in a duel
 * it is the team); bots and the training dummy make their own.
 * Deterministic: the same state and inputs always give the same result.
 */
export function step(state: MatchState, inputs: readonly (PlayerInput | null)[]): SimEvent[] {
  if (state.phase === "matchEnd") return [];
  const ctx: Ctx = { state, events: [], rng: createRng(state.rng), dt: TICK_DT };
  const dt = ctx.dt;
  state.tick++;
  // Hitstop (rules.carom.hitstop): the table holds still for a moment on a big impact. Presses made meanwhile wait.
  if (state.hitstop > 0) {
    state.hitstop = Math.max(0, state.hitstop - dt);
    holdPresses(state, inputs);
    return [];
  }
  updatePhase(ctx);

  const champs = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  const before = state.units.map((u) => ({ x: u.x, z: u.z }));
  // The range's free buttons and energy: ready before this tick's presses are tried.
  if (state.config.mode === "training") {
    for (const u of champs) {
      if (u.dead) continue;
      if (state.training.freeCooldowns) freeButtons(u);
      if (state.training.freeEnergy) u.energy = rules.energy.max;
    }
  }

  for (const u of champs) {
    if (u.dead) continue;
    const input =
      u.controller === "human" ? (inputs[u.slot] ?? emptyInput()) : u.controller === "bot" ? botInput(ctx, u) : dummyInput(state, u);
    applyInput(ctx, u, input);
  }
  for (const u of champs) updateChampion(ctx, u);
  for (const u of state.units) if (u.kind === "companion") updateCompanion(ctx, u);
  updateSurfaces(ctx);
  updateTilt(ctx);
  collide(ctx);
  updateBumpers(ctx);
  updatePortalsAndPads(ctx);
  updateObstacles(ctx);
  updatePockets(ctx);
  state.units.forEach((u, i) => {
    if (u.kind !== "champion") return;
    u.vx = (u.x - before[i]!.x) / dt;
    u.vz = (u.z - before[i]!.z) / dt;
  });
  updateProjectiles(ctx);
  updateGrounds(ctx);
  updateZones(ctx);
  if (state.phase === "fight") {
    updateRifts(ctx);
    updateSuddenDeath(ctx);
    updateCenter(ctx);
    updateShards(ctx);
  }

  if (state.config.mode === "training") updateTraining(ctx);
  else if (state.phase === "fight") {
    // A team is out when all of its champions are down; both at once is a draw.
    const standing = ([0, 1] as const).map((team) => champs.some((u) => u.team === team && !u.dead));
    if (!standing[0] && !standing[1]) endRound(ctx, -1);
    else if (!standing[0] || !standing[1]) endRound(ctx, standing[0] ? 0 : 1);
  }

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
  /** The player strikes the dummy down on the spot (to try what a death looks like). */
  | { t: "killDummy" }
  | { t: "toggleDummyMove" }
  | { t: "toggleSuddenDeath" }
  | { t: "resetArena" }
  /** Switches between the arena's own layout and the mechanics lab (surfaces, bumpers, barrels, portals, pads). */
  | { t: "toggleLab" }
  | { t: "setTuning"; tuning: Partial<Tuning> };

/** Every button ready again, and a drum full and not being reloaded (the range's commands). */
function readyAgain(ctx: Ctx, u: ChampionUnit): void {
  for (const k of Object.keys(u.cooldowns) as AbilitySlot[]) u.cooldowns[k] = 0;
  const mag = magazineOf(u.champion);
  if (mag) {
    u.ammo = mag.rounds;
    u.ammoIdle = 0;
    if (hasStatus(u, "reload")) removeStatus(ctx, u, "reload", "consumed");
  }
}

/**
 * The range's "No CD": every button but the basic attack is ready again. The basic attack keeps its own rhythm (its
 * cooldown, and a drum that runs dry and reloads), so how it plays is still what it is in a match.
 */
function freeButtons(u: ChampionUnit): void {
  for (const k of Object.keys(u.cooldowns) as AbilitySlot[]) if (k !== "primary") u.cooldowns[k] = 0;
}

/** Debug helpers for the practice range. Ignored outside training mode. */
export function trainingCommand(state: MatchState, cmd: TrainingCommand): SimEvent[] {
  if (state.config.mode !== "training") return [];
  const ctx: Ctx = { state, events: [], rng: createRng(state.rng), dt: TICK_DT };
  const champs = state.units.filter((u): u is ChampionUnit => u.kind === "champion");
  switch (cmd.t) {
    case "resetCooldowns":
      for (const u of champs) readyAgain(ctx, u);
      break;
    case "fillEnergy":
      for (const u of champs) u.energy = rules.energy.max;
      break;
    case "toggleFreeCooldowns":
      state.training.freeCooldowns = !state.training.freeCooldowns;
      if (state.training.freeCooldowns) for (const u of champs) freeButtons(u);
      break;
    case "killDummy": {
      const player = champs.find((u) => u.controller === "human");
      const dummy = champs.find((u) => u.controller === "dummy" && !u.dead);
      if (!player || !dummy) break;
      // Just what it has left, whatever the range's damage multiplier makes of it, from where the player stands;
      // a second, heavier blow if something took part of the first.
      const scale = 1 / Math.max(state.tuning.damage, 1e-3);
      const from = { x: player.x, z: player.z };
      hurt(ctx, dummy, dummy.hp * scale, player, { from });
      if (!dummy.dead) hurt(ctx, dummy, dummy.maxHp * 10 * scale, player, { from });
      break;
    }
    case "toggleFreeEnergy":
      state.training.freeEnergy = !state.training.freeEnergy;
      if (state.training.freeEnergy) for (const u of champs) u.energy = rules.energy.max;
      break;
    case "toggleDummyMove":
      state.training.dummyMoves = !state.training.dummyMoves;
      break;
    case "toggleSuddenDeath":
      if (state.suddenDeath.active) stopSuddenDeath(state);
      else startSuddenDeath(ctx);
      break;
    case "toggleLab":
    case "resetArena": {
      if (cmd.t === "toggleLab") {
        state.training.lab = !state.training.lab;
        state.obstacles = buildObstacles(layoutObstacles(layoutIdOf(state)), () => state.nextId++);
      }
      const tuning = state.tuning;
      const { dummyMoves, freeCooldowns, freeEnergy } = state.training;
      startRound(state);
      state.tuning = tuning;
      Object.assign(state.training, { dummyMoves, freeCooldowns, freeEnergy });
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
