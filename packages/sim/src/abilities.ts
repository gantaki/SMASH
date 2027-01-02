// Ability pipeline: tryCast → (wind-up) → fire → behaviour for the ability's kind.
// To add a mechanic: add a kind to packages/content/src/types.ts and one entry to `behaviors` below.

import { closeSeam, startThreads, stepTarget, pinBlink, plantPins } from "./stitch.ts";
import {
  ABILITY_SLOTS,
  OBSTACLES,
  COOLDOWN_SLOTS,
  arena,
  botDifficulty,
  getChampion,
  immaterialOf,
  rules,
  type Ability,
  type AbilityKind,
  type AbilitySlot,
  type BlinkAbility,
  type ChargeSpec,
  type OnHit,
} from "@smash/content";
import {
  applyOnHit,
  heal,
  breakVeil,
  cancelCast,
  carry,
  damageObstacle,
  damageStructuresInArea,
  endMovement,
  hittables,
  movable,
  pushCrates,
  sendCrate,
  raiseWall,
  removeObstacle,
  targetPos,
} from "./combat.ts";
import { blowCompanion, commandCompanion, kickCompanion, nearestRepeater, placeDouble, pushCompanion, repeatersOf, raiseEffigy, effigySpot, effigyTakes, tossCompanion } from "./companions.ts";
import { payBlood } from "./blood.ts";
import { lunge, possessedBy, possessPress } from "./possess.ts";
import { cancelRiddenCast } from "./bat.ts";
import { throwVein, veinCatch } from "./vein.ts";
import { playChord } from "./melody.ts";
import { bigGulp, hitch, lash, mouthPress, openMaw, spitOut } from "./mouth.ts";
import { jarPress } from "./jar.ts";
import { burstOnHit, burstingSpirit, hangingSpirit, rushSpirit, spiritHost, spiritOf } from "./spirit.ts";
import { isImmaterial } from "./immaterial.ts";
import type { Ctx } from "./context.ts";
import { recordRelease, recordSpend } from "./stats.ts";
import type { DenyReason } from "./events.ts";
import { arenaShape, wallDistance } from "./floor.ts";
import { startGust } from "./gust.ts";
import { hitsSolid, segmentHitsObstacle, obstacleDistance, placeCircle, reach, resolveSolid } from "./geometry.ts";
import { TAU, angleDiff, segmentDistance } from "./math.ts";
import { huntPress, openWhistle } from "./hunt.ts";
import { dropFromPerch, leapAgain, leapReach, leapsOffWall, leavePerch, allyLanding, companionLanding, recastOpen, topLanding } from "./perch.ts";
import { spawnFan, spawnProjectile, spawnZone } from "./projectiles.ts";
import { abilityOf, spotlightBlink, allyNearCursor, champions, chargeShareOf, companionOf, enemiesOf, isDouble, kitAbility, liesAsCover, onField, magazineOf, type ChampionUnit, type CompanionUnit, type MatchState, type Obstacle, type Unit } from "./state.ts";
import { powerReady, abilityBlocked, applyStatus, applyStatuses, blocked, cleanse, endRoll, freeMovement, hasStatus, jinxFizzle, removeStatus, statFactor, statusOf } from "./status.ts";
import { seenBy, visibleTo } from "./vision.ts";
import { gateOf } from "./surfaces.ts";

export { abilityOf, kitAbility };

const DEG = Math.PI / 180;
/** Extra angle when testing obstacles against a cone (they are tested by their centre). */
const CONE_OBSTACLE_SLACK = 0.4;
/** Extra reach when a charge's path is tested against the caster's resting companion (as DASH_PAD in units.ts). */
const PUSH_PAD = 0.2;
/** Closer to a fault line than this counts as on it (numerical). */
const LINE_EPS = 0.05;
/** Ring places of a hall of mirrors this close to as near the cursor are a tie (numerical): the first in the ring's order wins. */
const MIRROR_EPS = 1e-6;
/** Room a blink to the caster's companion leaves between the caster and the companion's ring (numerical: beside it, not on it). */
const BESIDE_GAP = 0.2;
/** A carried body's own clock runs this much longer than the hold (numerical: the throw ends the hold, never the clock). */
const HOLD_SLACK = 0.1;

type AbilityOf<K extends AbilityKind> = Extract<Ability, { kind: K }>;
type Behavior<K extends AbilityKind> = (ctx: Ctx, u: ChampionUnit, a: AbilityOf<K>, slot: AbilitySlot) => void;

/** A counter is up (a Backflip, a Fake Out): the champion stands and waits for the blow, and no button of its own works, R included. */
const inCounter = (u: ChampionUnit): boolean => !!u.fakeOut || hasStatus(u, "counter");

/**
 * A wind-up out of reach (in the air, gone) goes through (ADR 0067): it has paid nothing yet, so called off or switched
 * for another button it would be a dodge for free.
 */
const committed = (u: ChampionUnit): boolean => !!u.cast && isImmaterial(u);

/** Without a new press this is the ordinary idle check, also used by bots and held LMB.
 * Readiness, cost, and slot-specific blocks are separate checks and must pass before switching. */
export function canAct(ctx: Pick<Ctx, "state">, u: ChampionUnit, fresh?: AbilitySlot): boolean {
  if (ctx.state.phase !== "fight" || u.dead || u.forced || u.leap || u.dash || u.scurry || u.possess || u.brace || u.roll || u.maw || u.inside >= 0 || u.melt || u.heave || u.yank || inCounter(u)) return false;
  if (blocked(u, "abilities") && blocked(u, "basic")) return false;
  const active = u.cast ?? u.channel ?? u.burst;
  if (!active) return u.recovery <= 0;
  if (committed(u)) return false;
  if (!fresh || rules.castPriority[fresh] <= rules.castPriority[active.slot]) return false;

  // The wind-up is unpaid. Once a channel or volley fires, its cost and any hits already out stand.
  const lock = active.slot === "ultimate" ? rules.ultimateCommit : 0;
  if (u.cast) return u.cast.total - u.cast.time + 1e-9 >= lock;
  const a = abilityOf(u, active.slot);
  if (u.channel && a?.kind === "channel") return u.recovery <= 0 && a.duration - u.channel.time + 1e-9 >= lock;
  if (u.burst && a?.kind === "projectile" && a.burst) {
    // Recovery covers the whole volley. Only its normal post-shot part is protected.
    const elapsed = (a.burst.count - u.burst.left) * a.burst.interval - u.burst.timer;
    return elapsed + 1e-9 >= Math.max(lock, a.recovery ?? afterCast(u, active.slot, a));
  }
  return false;
}

/** Commit the switch only after the new action has passed all checks, including Jinx.
 * Manual C has its own cooldown. A switch neither bypasses a status nor consumes that cooldown. */
function replaceAction(ctx: Ctx, u: ChampionUnit): void {
  if (u.cast) cancelCast(ctx, u, "replaced");
  if (u.channel) {
    u.channel = null;
    ctx.events.push({ t: "channelEnd", unit: u.id });
  }
  if (u.burst) {
    u.burst = null;
    u.recovery = 0;
  }
}

/** Unit vector from the caster toward its aim point (its facing when the cursor is on top of it). */
function aimDir(u: ChampionUnit): { x: number; z: number } {
  const dx = u.aim.x - u.x;
  const dz = u.aim.z - u.z;
  const d = Math.hypot(dx, dz);
  return d > 0.05 ? { x: dx / d, z: dz / d } : { x: Math.sin(u.face), z: Math.cos(u.face) };
}

/**
 * Where an ability with `companionPush` would send the caster's companion as things stand: a smash knocks it away
 * from the caster when it lies inside the circle, a charge sends it along its path when that path runs into it.
 * Null when it would not go (not lying as cover, out of reach, an ability without the push). The smash goes by this
 * when it lands; the client draws the companion's path from it while the ability winds up.
 */
export function companionPushOf(state: MatchState, u: ChampionUnit, a: Ability): { unit: CompanionUnit; nx: number; nz: number; distance: number } | null {
  if ((a.kind !== "smash" && a.kind !== "dash") || !a.companionPush) return null;
  const c = companionOf(state, u);
  if (!c || !liesAsCover(c) || getChampion(u.champion).companion?.command.kind !== "roll") return null;
  const aim = aimDir(u);
  if (a.kind === "smash") {
    if (Math.hypot(c.x - (u.x + aim.x * a.distance), c.z - (u.z + aim.z * a.distance)) >= smashRadius(u, a) + c.radius * rules.areaBodyFactor) return null;
    // Sent at the cursor, a cue aimed past the ball: the cursor moved to the right sends it to the right. (Sent straight
    // away from him, it went the other way: the circle moved right, so it lay further left in it.) A cursor short of
    // it, or behind it, counts as half its roll ahead along the aim, so the way it goes never jumps.
    const tx = u.aim.x - c.x;
    const tz = u.aim.z - c.z;
    const ahead = tx * aim.x + tz * aim.z;
    const lift = Math.max(0, a.companionPush / 2 - ahead);
    const dx = tx + aim.x * lift;
    const dz = tz + aim.z * lift;
    const d = Math.hypot(dx, dz);
    return { unit: c, nx: d > 0.05 ? dx / d : aim.x, nz: d > 0.05 ? dz / d : aim.z, distance: a.companionPush };
  }
  // A charge reaches as far as it is held so far while it is wound up, and as far as it could be held before.
  const winding = u.cast && abilityOf(u, u.cast.slot) === a;
  const length = chargedReach(a, winding ? castChargeShare(state, u) : 1);
  const { vx, vz, total } = dashVector(state, u, a.minRange, a.maxRange, a.duration, length);
  const to = { x: u.x + vx * total, z: u.z + vz * total };
  if (segmentDistance(c, u, to) >= u.radius + c.radius + PUSH_PAD) return null;
  return { unit: c, nx: aim.x, nz: aim.z, distance: a.companionPush };
}

/**
 * Where a blink takes its caster: to the aim, within its range; or, with `toCompanion` and the caster's companion out
 * within that range, beside the companion (`folded`): clear of its gate's ring, on the side of it the cursor is on
 * (the caster's own side when the cursor is on the companion). The wind-up's telegraph is drawn from this too.
 */
export function blinkTarget(state: MatchState, u: ChampionUnit, a: AbilityOf<"blink">): { x: number; z: number; folded: boolean; pin?: number; swapped?: boolean } {
  if (a.needleStep) {
    const target = stepTarget(state, u, a);
    if (target) return target;
  }
  const spirit = a.swapCompanion ? spiritOf(state, u) : undefined;
  if (
    a.swapCompanion &&
    spirit &&
    Math.hypot(spirit.x - u.x, spirit.z - u.z) <= a.swapCompanion.range &&
    Math.hypot(u.aim.x - spirit.x, u.aim.z - spirit.z) <= a.swapCompanion.snap
  ) {
    const host = spiritHost(state, spirit);
    if (spirit.mode === "hang") {
      const p = placeCircle(state, { x: spirit.x, z: spirit.z }, u.radius);
      if (p) return { x: p.x, z: p.z, folded: false, swapped: true };
    } else if (host && host !== u && onField(host)) {
      // Beside whoever it sits on, on the side she comes from.
      const d = Math.hypot(u.x - host.x, u.z - host.z);
      const off = host.radius + u.radius + BESIDE_GAP;
      const nx = d > 0.05 ? (u.x - host.x) / d : Math.sin(host.face);
      const nz = d > 0.05 ? (u.z - host.z) / d : Math.cos(host.face);
      const p = placeCircle(state, { x: host.x + nx * off, z: host.z + nz * off }, u.radius);
      if (p) return { x: p.x, z: p.z, folded: false };
    }
  }
  const pet = a.toCompanion ? companionOf(state, u) : undefined;
  if (a.toCompanion && pet && !pet.dead && Math.hypot(pet.x - u.x, pet.z - u.z) <= a.toCompanion.range) {
    const cmd = getChampion(u.champion).companion?.command;
    // Its gate, once it hangs over it; on its way there, the companion itself.
    const gate = pet.mode === "gate" ? gateOf(state, u.id) : undefined;
    const cx = gate ? gate.a.x : pet.x;
    const cz = gate ? gate.a.z : pet.z;
    let dx = u.aim.x - cx;
    let dz = u.aim.z - cz;
    if (Math.hypot(dx, dz) < 0.05) {
      dx = u.x - cx;
      dz = u.z - cz;
    }
    const d = Math.hypot(dx, dz);
    const nx = d > 0.05 ? dx / d : Math.sin(u.face);
    const nz = d > 0.05 ? dz / d : Math.cos(u.face);
    const off = (cmd?.kind === "gate" ? cmd.radius : pet.radius) + u.radius + BESIDE_GAP;
    const p = placeCircle(state, { x: cx + nx * off, z: cz + nz * off }, u.radius);
    return { x: p?.x ?? u.x, z: p?.z ?? u.z, folded: !!p };
  }
  const reached = reach(state, u, u.aim, a.maxRange);
  const p = placeCircle(state, reached, u.radius, undefined, (pos) => Math.hypot(pos.x - u.x, pos.z - u.z) <= a.maxRange + 1e-4);
  return { x: p?.x ?? u.x, z: p?.z ?? u.z, folded: false };
}

/**
 * The charges a button with charges (AbilityCommon.uses) holds right now: those not spent. Null for a button
 * without charges. Its base version says how many it has; an EX of it spends the same ones.
 */
export function chargesLeft(u: ChampionUnit, slot: AbilitySlot): number | null {
  const n = kitAbility(u, slot)?.uses;
  return n ? Math.max(0, n - u.spent[slot]) : null;
}

/**
 * Seconds until a press could start the slot's ability for its cooldowns: the button's, and an EX's own as well. A
 * button with a charge left is waiting for nothing; with none, for the next one to come back.
 */
function cooldownLeft(u: ChampionUnit, slot: AbilitySlot, a: Ability): number {
  const own = slotCooldown(u, slot);
  return a.exCooldown ? Math.max(own, u.exCooldowns[slot]) : own;
}

/** Base button availability, including any Jinx lock independent of its charge recovery. */
export function slotCooldown(u: ChampionUnit, slot: AbilitySlot): number {
  return Math.max(u.chargeLocks?.[slot] ?? 0, chargesLeft(u, slot) ? 0 : u.cooldowns[slot]);
}

function emptyRecall(u: ChampionUnit, a: Ability): boolean {
  return a.kind === "groundAoe" && !!a.unravel && !a.unravel.extras && !u.sewing?.pins.length;
}

/** Cooldown over and enough energy for the slot's ability as a press would start it (`ex`: its EX version). */
export function isReady(u: ChampionUnit, slot: AbilitySlot, ex = false): boolean {
  const a = kitAbility(u, slot, ex);
  if (!a) return false;
  if (emptyRecall(u, a)) return false;
  return cooldownLeft(u, slot, a) <= 0 && (!a.energyCost || u.energy >= a.energyCost);
}

/** Energy a wind-up in progress will take when it fires: it is not there to be spent on anything else meanwhile. */
const reserved = (u: ChampionUnit): number => (u.cast ? (abilityOf(u, u.cast.slot)?.energyCost ?? 0) : 0);

/**
 * What a cone lands right now: the empowered blow when the caster is empowered and the cone has one, and then the
 * ambush of the veil that empowered it, if that veil brings its own (VeilAbility.ambush).
 */
export function coneOnHit(u: ChampionUnit, a: AbilityOf<"cone">): { onHit: OnHit; empowered: boolean } {
  if (!a.empoweredOnHit || !powerReady(u)) return { onHit: a.onHit, empowered: false };
  const slot = u.weapon.power;
  const giver = slot ? abilityOf(u, slot) : undefined;
  return { onHit: (giver?.kind === "veil" ? giver.ambush : undefined) ?? a.empoweredOnHit, empowered: true };
}

/**
 * The wind-up a press of `a` would start now: an empowered smash or cone strike has its own, longer one
 * (SmashAbility.empoweredCastTime, ConeAbility.empoweredCastTime).
 */
export function windUpOf(u: ChampionUnit, a: Ability, state?: MatchState): number {
  if (a.kind === "cone" && a.frenzyCastTime !== undefined && hasStatus(u, "frenzy")) return a.frenzyCastTime;
  if ((a.kind === "smash" || a.kind === "cone") && a.empoweredOnHit && a.empoweredCastTime !== undefined && powerReady(u)) return a.empoweredCastTime;
  // A chain's last swing has its own wind-up (ConeAbility.combo.castTime); an empowered strike is not part of the chain.
  if (a.kind === "cone" && a.combo?.castTime !== undefined && comboLast(u, a.combo) && !(a.empoweredOnHit && powerReady(u))) return a.combo.castTime;
  if (a.kind === "projectile" && a.selfSpiritCastTime !== undefined && state) {
    const pet = spiritOf(state, u);
    if (pet && spiritHost(state, pet) === u) return a.selfSpiritCastTime;
  }
  return a.castTime ?? 0;
}

/**
 * The circle a smash lands on: the charged one's (SmashAbility.empoweredRadius) while the caster is empowered. Its
 * telegraph reads the same, and the charge cannot come or go during the wind-up (its clock stands while one runs).
 */
export function smashRadius(u: ChampionUnit, a: AbilityOf<"smash">): number {
  return a.empoweredOnHit && a.empoweredRadius && powerReady(u) ? a.empoweredRadius : a.radius;
}

/**
 * A blow that brings one of its dealer's buttons back sooner (OnHit.cutsCooldown): once a blow, however many it hit,
 * and only when it hit an enemy champion (a double is not one).
 */
function cutCooldown(ctx: Ctx, u: ChampionUnit, onHit: OnHit, hitChampion: boolean): void {
  if (!onHit.cutsCooldown || !hitChampion) return;
  const { slot, seconds, byCompanion } = onHit.cutsCooldown;
  // Within the ring of its own companion standing as cover (Grakk's Standard), it takes more off.
  const pet = byCompanion ? companionOf(ctx.state, u) : undefined;
  const near = !!pet && !!byCompanion && liesAsCover(pet) && Math.hypot(pet.x - u.x, pet.z - u.z) < byCompanion.radius + u.radius * rules.areaBodyFactor;
  u.cooldowns[slot] = Math.max(0, u.cooldowns[slot] - (near ? byCompanion!.seconds : seconds));
}

/** The next swing of a chain is its last (ConeAbility.combo): the one that lands the chain's own blow. */
export const comboLast = (u: ChampionUnit, combo: NonNullable<AbilityOf<"cone">["combo"]>): boolean => u.weapon.chain + 1 >= combo.every;

/** One swing of a chain (ConeAbility.combo): counted, and true when it is the one that ends it. */
function comboSwing(u: ChampionUnit, combo: NonNullable<AbilityOf<"cone">["combo"]>): boolean {
  const w = u.weapon;
  w.chain = w.chain + 1 >= combo.every ? 0 : w.chain + 1;
  w.idle = 0;
  return w.chain === 0;
}

function unveil(ctx: Ctx, u: ChampionUnit, a: Ability): void {
  if (a.kind === "veil") return;
  breakVeil(ctx, u);
}

/**
 * Whether a press of the champion's command would summon a split double (the `double` command's `split`): it moves
 * the champion too, so it waits out the champion's own action and is refused while it cannot move.
 */
function splitSummon(state: MatchState, u: ChampionUnit): boolean {
  const cmd = getChampion(u.champion).companion?.command;
  const pet = companionOf(state, u);
  return cmd?.kind === "double" && !!cmd.split && !!pet && pet.dead;
}

/** The champion is in an action of its own that keeps it from starting another: what canAct waits on, a stun aside. */
const ownAction = (u: ChampionUnit): boolean =>
  !!(u.cast || u.burst || u.channel || u.dash || u.scurry || u.possess || u.brace || u.roll || u.maw || u.leap || u.forced || u.melt || u.heave || u.yank) || u.recovery > 0;

/** Extra checks for a new command after slot cooldown and status checks. An open whistle is free.
 * Commands can accompany a cast, but cannot spend the energy it reserves. A split moves its owner too. */
export function canCommand(state: MatchState, u: ChampionUnit, price: number): boolean {
  if (state.phase !== "fight" || u.dead || u.forced || u.brace || inCounter(u)) return false;
  if (splitSummon(state, u) && (ownAction(u) || blocked(u, "move"))) return false;
  if (u.energy < price + reserved(u)) return false;
  const pet = companionOf(state, u);
  return !!pet && pet.respawn <= 0;
}

/**
 * Whom an effigy raised now would stand for (EffigyAbility): where it would rise, toward `aim`, the nearest enemy
 * champion within its link that the caster's side sees (effigyTakes). Null with nobody to take: the ability does not
 * start then.
 */
export function effigyVictim(state: MatchState, u: ChampionUnit, a: AbilityOf<"effigy">, aim: { x: number; z: number } = u.aim): ChampionUnit | null {
  return effigyTakes(state, u.team, effigySpot(state, u, a, aim), a.link);
}

/**
 * Called after a failed start. Busy actions and cooldowns can be queued within the input window.
 * Other refusals are immediate. A missing ability or a repeat of the active slot drops silently.
 */
export function pressDenial(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot, ex = false): { reason: DenyReason; time: number } | null {
  const a = kitAbility(u, slot, ex);
  if (!a || u.dead) return null;
  // Inside another unit there is nothing to press but the way out (mouth.ts mouthPress).
  if (u.inside >= 0) return null;
  // A press near the end of the countdown can open the fight.
  if (ctx.state.phase === "countdown") return { reason: "busy", time: 0 };
  if (ctx.state.phase !== "fight") return null;
  if (u.cast?.slot === slot || u.burst?.slot === slot || u.channel?.slot === slot) return null;
  // A second leap or a seam can be free even with the base button on cooldown.
  if (recastOpen(u, slot) || u.sewing?.seam?.slot === slot) {
    return { reason: abilityBlocked(u, slot, a) ? "blocked" : "busy", time: 0 };
  }
  if (a.energyCost && u.energy < a.energyCost) return { reason: "energy", time: 0 };
  if (emptyRecall(u, a)) return { reason: "blocked", time: 0 };
  // An empty drum says so, though the reload it is under is what blocks the button.
  if (((a.kind === "projectile" && a.magazine) || (a.kind === "buff" && a.spendsMagazine)) && u.ammo <= 0) return { reason: "reload", time: 0 };
  if (abilityBlocked(u, slot, a)) return { reason: "blocked", time: 0 };
  // An effigy with nobody in sight to name: refused, not kept waiting for somebody to walk into view.
  if (a.kind === "effigy" && !effigyVictim(ctx.state, u, a)) return { reason: "blocked", time: 0 };
  const cd = cooldownLeft(u, slot, a);
  if (cd > 0) return { reason: "cooldown", time: cd };
  if (a.kind === "companionCommand") {
    const pet = companionOf(ctx.state, u);
    if (pet && pet.respawn > 0) return { reason: "cooldown", time: pet.respawn };
    if (u.energy < (a.energyCost ?? 0) + reserved(u)) return { reason: "energy", time: 0 };
    if (u.forced || u.brace) return { reason: "busy", time: 0 };
    if (splitSummon(ctx.state, u)) {
      if (blocked(u, "move")) return { reason: "blocked", time: 0 };
      if (ownAction(u)) return { reason: "busy", time: 0 };
    }
    return null;
  }
  if (blocked(u, "abilities") && blocked(u, "basic")) return { reason: "blocked", time: 0 };
  return { reason: "busy", time: 0 };
}

/**
 * Starts an ability if possible. Returns true if it started (or fired, for instant abilities). `ex`: its EX version,
 * where the slot has one (a slot without one plays its ability as ever). An EX that cannot be paid for does not
 * start, and the base version is not played in its place: the player asked for the other one.
 */
export function tryCast(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot, ex = false, fresh = false): boolean {
  if (spotlightBlink(u)) return false;
  const replacement = fresh ? slot : undefined;
  const a = kitAbility(u, slot, ex);
  if (!a) return false;
  // Hidden in its own jar: its key again is the way out, nothing else is pressed (jar.ts).
  const hidden = jarPress(ctx, u, slot);
  if (hidden !== null) return hidden;
  // Inside a body it lunged into: its key again lets it out, and in its bat the basic attack fires its usual projectile (possess.ts).
  const possessing = possessPress(ctx, u, slot);
  if (possessing !== null) return possessing;
  // A press a mouth answers by itself: the way out for whoever is inside one, letting a Big Gulp go.
  const mouth = mouthPress(ctx, u, slot);
  if (mouth !== null) return mouth;
  // Up on a perch (status `perch`), the basic attack's button lets go of the wall: a drop beside it, not a blow.
  if (slot === "primary" && u.perch) {
    if (!canAct(ctx, u) || abilityBlocked(u, slot, a)) return false;
    dropFromPerch(ctx, u);
    return true;
  }
  // Under the floor with a melt that may be cut short (MeltAbility.recastAfter): its own button again rises at once.
  if (u.melt && u.melt.slot === slot) {
    const m = abilityOf(u, slot);
    if (m?.kind !== "melt" || m.recastAfter === undefined || m.duration - u.melt.time < m.recastAfter) return false;
    u.melt.time = 0;
    return true;
  }
  // Her whistle (hunt.ts): the command key again inside its window. Held as a command is: not while what blocks the
  // button (a stun, a silence, a net) holds her, nor while she is thrown or braced.
  if (u.whistle && slot === "companion" && (u.dead || u.forced || u.brace || abilityBlocked(u, slot, a))) return false;
  const hunt = huntPress(ctx, u, slot);
  if (hunt !== null) return hunt;
  if (u.sewing?.seam?.slot === slot && a.kind === "groundAoe" && a.seam) {
    if (!canAct(ctx, u, replacement) || abilityBlocked(u, slot, a)) return false;
    if (jinxFizzle(ctx, u, slot, a.id)) delete u.sewing.seam;
    else {
      replaceAction(ctx, u);
      closeSeam(ctx, u, a);
    }
    return true;
  }
  // A second press inside a leap's recast window (LeapAbility.recast): the second leap of the version in play, on
  // the cooldown the first one started and with nothing more to pay.
  const again = recastOpen(u, slot);
  if (again) {
    if (!canAct(ctx, u, replacement) || abilityBlocked(u, slot, again)) return false;
    // Jinxed: a second leap is a start like any other. It is lost, and its window with it.
    if (jinxFizzle(ctx, u, slot, again.id)) {
      u.recast = null;
      return true;
    }
    replaceAction(ctx, u);
    leapAgain(ctx, u, slot, again);
    return true;
  }
  if (!isReady(u, slot, ex)) return false;
  if (abilityBlocked(u, slot, a)) return false;
  if (a.kind === "companionCommand") {
    if (!canCommand(ctx.state, u, a.energyCost ?? 0)) return false;
    // Jinxed: the command is lost (nothing is paid), and the press is spent.
    if (jinxFizzle(ctx, u, slot, a.id)) return true;
    fire(ctx, u, slot);
    return true;
  }
  if (!canAct(ctx, u, replacement)) return false;
  // A shot from a drum needs a round in it (an empty one is being reloaded, and the status says so); so does a buff
  // that is paid for with the rounds left.
  if (((a.kind === "projectile" && a.magazine) || (a.kind === "buff" && a.spendsMagazine)) && u.ammo <= 0) return false;
  // An effigy needs somebody in sight to name.
  if (a.kind === "effigy" && !effigyVictim(ctx.state, u, a)) return false;
  // Jinxed (status `jinx`): the ability it would start now is lost instead, and the press is spent. Not a basic attack.
  if (jinxFizzle(ctx, u, slot, a.id)) return true;
  replaceAction(ctx, u);
  // Acting again, she is back at once: frames after a way out are for getting away, not for a free blow (ADR 0047).
  u.reappear = null;
  // From here on the slot plays this version: the wind-up, the blow and whatever follows read it through abilityOf.
  u.ex = u.ex.filter((s) => s !== slot);
  if (a !== kitAbility(u, slot)) u.ex.push(slot);
  // Only the fade scales with practice wind-up settings. The time spent absent stays fixed.
  const absent = a.kind === "blink" ? a.spotlight?.hidden ?? 0 : 0;
  const castTime = Math.max(0, windUpOf(u, a, ctx.state) - absent) * ctx.state.tuning.castTime + absent;
  // Where the cursor is at the press: what fixes its place now and goes off later reads it (a hall of mirrors).
  u.castAt = { x: u.aim.x, z: u.aim.z };
  unveil(ctx, u, a);
  // Held to charge: the wind-up also lasts as long as the key is held (to its full charge), however short it is.
  const charged = chargeOf(a) !== undefined;
  if (castTime > 0 || charged) {
    u.cast = { slot, ...(slot === "primary" && hasStatus(u, "frenzy") ? { heavy: true } : {}), time: castTime, total: castTime, ...(charged ? { charge: { held: 0, released: false } } : {}) };
    ctx.events.push({ t: "castStart", unit: u.id, slot, abilityId: a.id });
  } else {
    fire(ctx, u, slot);
  }
  return true;
}

/**
 * The player aborts their own wind-up, channel, bristle or shield stance or flight. Nothing was paid for a wind-up (costs are paid on fire), so the
 * only price is the time spent and the cancel's own cooldown. A cancelled channel keeps what it already cost; a flight
 * cut short comes down where it is, its cooldown spent.
 */
export function cancelAction(ctx: Ctx, u: ChampionUnit): boolean {
  if (spotlightBlink(u) || committed(u)) return false;
  const host = possessedBy(ctx.state, u);
  if (!u.dead && u.cancelLock <= 0 && host?.kind === "companion" && cancelRiddenCast(ctx, host, u, "cancelled")) {
    u.cancelLock = rules.cancelCast.cooldown;
    u.buffer = [];
    return true;
  }
  const bristling = hasStatus(u, "bristle") || hasStatus(u, "block");
  const flying = hasStatus(u, "hover");
  if (u.dead || u.cancelLock > 0 || (!u.cast && !u.channel && !u.burst && !bristling && !flying)) return false;
  if (flying && !u.cast) {
    // Down at once, where she is (over a crate, she is pushed off it as at the end of any flight).
    removeStatus(ctx, u, "hover", "broken");
  } else if (bristling && !u.cast) {
    // The quills (or the shield) come down early: the stance is given up (its cooldown is not).
    removeStatus(ctx, u, hasStatus(u, "bristle") ? "bristle" : "block", "broken");
  } else if (u.burst) {
    // The rest of a volley is dropped; what has been fired stays fired.
    // The rest of the volley's wait goes, the moment after a cast (rules.afterCast) does not: no other ability in the
    // same instant as the cancel.
    const volley = abilityOf(u, u.burst.slot);
    u.recovery = Math.min(u.recovery, volley ? afterCast(u, u.burst.slot, volley) : 0);
    u.burst = null;
  } else if (u.cast) cancelCast(ctx, u, "cancelled");
  else {
    u.channel = null;
    ctx.events.push({ t: "channelEnd", unit: u.id });
  }
  u.cancelLock = rules.cancelCast.cooldown;
  u.buffer = [];
  return true;
}

/**
 * The moment after an ability with no `recovery` of its own fires before another can start (rules.afterCast): short
 * for the basic attack itself (a blow longer than a shot), the same for everything else, its EX included.
 */
export function afterCast(u: ChampionUnit, slot: AbilitySlot, a: Ability): number {
  if (slot !== "primary" || getChampion(u.champion).abilities.primary !== a) return rules.afterCast.other;
  return a.kind === "cone" || a.kind === "smash" ? rules.afterCast.basicMelee : rules.afterCast.basicRanged;
}

/** The wind-up is over (or there was none): pay the cost and run the behaviour. */
export function fire(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): void {
  const a = abilityOf(u, slot);
  // The last pin may have expired during the wind-up. Leave the cooldown untouched.
  if (!a || emptyRecall(u, a)) return;
  unveil(ctx, u, a);
  if (a.energyCost) {
    recordSpend(ctx.state, u.id, slot, Math.min(u.energy, a.energyCost));
    u.energy = Math.max(0, u.energy - a.energyCost);
  }
  if (chargesLeft(u, slot) !== null) {
    // A charge is spent; the clock toward the next one back starts if none was running (units.ts `recharge`).
    u.spent[slot] += 1;
    if (u.cooldowns[slot] <= 0) u.cooldowns[slot] = a.cooldown * ctx.state.tuning.cooldown;
  } else if (a.cooldown > 0) {
    const setup = ctx.state.config.players[u.slot]!;
    // A share of the whole cycle, not flat seconds: a flat delay halved a fast basic attack and barely touched a slow one.
    const botDelay = u.controller === "bot" && slot === "primary" ? botDifficulty[setup.difficulty ?? "normal"].primarySlack * ((a.castTime ?? 0) + a.cooldown) : 0;
    u.cooldowns[slot] = a.cooldown * ctx.state.tuning.cooldown + botDelay;
  }
  // The order the cooldown buttons were used in, the latest first: what an Encore gives back (EncoreAbility).
  if (COOLDOWN_SLOTS.includes(slot)) u.recent = [slot, ...u.recent.filter((s) => s !== slot)];
  if (a.exCooldown) u.exCooldowns[slot] = a.exCooldown * ctx.state.tuning.cooldown;
  if (a.kind !== "companionCommand") {
    u.recovery = a.recovery ?? afterCast(u, slot, a);
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    if (Math.hypot(dx, dz) > 0.01) u.face = Math.atan2(dx, dz);
  }
  recordRelease(ctx.state, u, slot, a);
  const empowered = a.kind === "cone" && coneOnHit(u, a).empowered;
  // Count at release, before the behavior spends rounds. Several shots can arrive in one snapshot.
  const drum = (a.kind === "projectile" && a.magazine) || (a.kind === "buff" && a.spendsMagazine);
  ctx.events.push({ t: "abilityFire", unit: u.id, slot, abilityId: a.id, x: u.x, z: u.z, aimX: u.aim.x, aimZ: u.aim.z, empowered,
    ...(a.kind === "projectile" && a.charge && u.chargeShare >= 1 - 1e-9 ? { fullDraw: true } : {}),
    ...(drum ? { ammoBefore: u.ammo } : {}) });
  // Before the behaviour: a shield that comes with a nova is already up if the nova runs into a counter.
  applyStatuses(ctx, u, a.self, { source: u, slot });
  (behaviors[a.kind] as Behavior<AbilityKind>)(ctx, u, a, slot);
  // A wind-up's way is made (a blink, a switch): frames after it, if it has some, while the champion comes back.
  const spec = immaterialOf(a);
  if (spec?.phase === "windup" && spec.after && !u.dead && u.inside < 0) u.reappear = { slot, time: spec.after };
}

/**
 * The ability in `slot` (its base version) starts at once, as if it were pressed, but nothing is asked of it and
 * nothing paid: no cooldown, energy, wind-up or recovery, and its own cooldown is left as it was. What climbing out of
 * a jar starts (the `jar` command's `hide.outSlot`, ADR 0059). Instant kinds only: one with a wind-up is not started.
 */
export function playFree(ctx: Ctx, u: ChampionUnit, slot: AbilitySlot): void {
  const a = kitAbility(u, slot);
  if (!a || a.kind === "companionCommand" || (a.castTime ?? 0) > 0 || u.dead) return;
  u.ex = u.ex.filter((s) => s !== slot);
  ctx.events.push({ t: "abilityFire", unit: u.id, slot, abilityId: a.id, x: u.x, z: u.z, aimX: u.aim.x, aimZ: u.aim.z, empowered: false });
  applyStatuses(ctx, u, a.self, { source: u, slot });
  (behaviors[a.kind] as Behavior<AbilityKind>)(ctx, u, a, slot);
}

/** Outbound distance at release, also used by the wind-up indicator. */
export function discRange(u: ChampionUnit, a: AbilityOf<"projectile">): number {
  return a.magneticReturn?.toCursor || a.thrown ? Math.min(a.range, Math.max(u.radius, Math.hypot(u.aim.x - u.x, u.aim.z - u.z))) : a.range;
}

/**
 * One shot of a projectile ability, at the cursor as it is now. `onHit`: what this shot lands in place of the
 * ability's own (the last of a volley, ProjectileAbility.burst.last). `rounds`: how many projectiles its fan is this
 * time (a drum unloaded at once fires what is left in it).
 */
export function shoot(ctx: Ctx, u: ChampionUnit, a: AbilityOf<"projectile">, onHit?: OnHit, rounds?: number, slot?: AbilitySlot): void {
  // Her doubles repeat a shot from a slot their command names (the `double` command): the same shot, from where each
  // stands, at his cursor, for its share of the damage. Of the lot, only the first to reach a target shoves it.
  const cmd = slot ? getChampion(u.champion).companion?.command : undefined;
  // (A plain shot: a fan is not repeated.)
  const doubles = slot && !a.fan && cmd?.kind === "double" && cmd.repeats.includes(slot) ? repeatersOf(ctx.state, u) : [];
  const shove = doubles.length > 0 && (onHit ?? a.onHit).knockback ? ctx.state.nextId++ : undefined;
  const release = u.burst?.release ?? ctx.state.tick;
  const opts = { release, offset: a.magneticReturn || a.thrown ? 0 : rules.projectile.muzzleOffset, hook: a.hook, throughCompanion: a.throughCompanion, throughAlly: a.throughAlly, tether: a.tether, allyCooldown: a.allyCooldown, allyHeal: a.allyHeal, stopsOnAlly: a.stopsOnAlly, jump: a.jump?.radius, chain: a.jump?.chain, abilityId: a.id, shove };
  let shot = onHit ? { ...a, onHit } : a;
  // The tune his basic attack made, played and spent (ProjectileAbility.chord).
  const tones = a.chord ? playChord(ctx, u) : 0;
  if (a.chord && tones > 0) {
    shot = { ...shot, onHit: { ...shot.onHit, damage: shot.onHit.damage + a.chord.damage * tones } };
    if (opts.allyHeal) opts.allyHeal += a.chord.heal * tones;
  }
  const spec = a.magneticReturn?.toCursor || a.thrown ? { ...shot, range: discRange(u, a) } : shot;
  for (const c of doubles) {
    const copy = { ...spec, onHit: { ...spec.onHit, damage: spec.onHit.damage * c.echo } };
    c.face = Math.atan2(u.aim.x - c.x, u.aim.z - c.z);
    spawnProjectile(ctx, c, copy, u.aim.x - c.x, u.aim.z - c.z, { release, offset: rules.projectile.muzzleOffset, abilityId: a.id, shove });
  }
  if (a.magneticReturn?.cross) {
    const salvo = ctx.state.nextId++;
    for (const side of [-1, 1]) {
      const disc = spawnProjectile(ctx, u, spec, u.aim.x - u.x, u.aim.z - u.z, { ...opts, salvo });
      disc.disc!.arcSide = side;
    }
  } else if (a.fan) spawnFan(ctx, u, spec, rounds === undefined ? a.fan : { ...a.fan, count: rounds }, u.aim.x - u.x, u.aim.z - u.z, opts);
  else spawnProjectile(ctx, u, spec, u.aim.x - u.x, u.aim.z - u.z, opts);
  // His companion curled up somewhere answers with a volley of its own, from where it lies.
  const pet = a.companionEcho ? companionOf(ctx.state, u) : undefined;
  if (a.companionEcho && pet && liesAsCover(pet)) {
    const echo = a.companionEcho;
    spawnFan(ctx, pet, echo.projectile, echo.fan, u.aim.x - u.x, u.aim.z - u.z, { release, offset: rules.projectile.companionMuzzleOffset, abilityId: a.id });
    ctx.events.push({ t: "companionAttack", unit: pet.id, target: -1, heavy: true, x: pet.x, z: pet.z });
  }
}

/**
 * A leap's blow where it leaves the ground (LeapAbility.takeoff), or a buff's as it goes on (BuffAbility.blast):
 * whoever stands round the caster is thrown away from the spot.
 */
function takeOff(ctx: Ctx, u: ChampionUnit, spec: NonNullable<AbilityOf<"leap">["takeoff"]>, abilityId: string): void {
  const { radius, onHit, cratePush } = spec;
  for (const t of hittables(ctx, u.team)) {
    const pos = targetPos(ctx, t);
    if (Math.hypot(pos.x - u.x, pos.z - u.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, u, u.x, u.z, { metric: abilityId });
  }
  damageStructuresInArea(ctx, u.x, u.z, radius, onHit.damage, u);
  if (cratePush) pushCrates(ctx, u.x, u.z, radius, cratePush, u);
  ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius, abilityId });
}

/**
 * A blink's puff where the caster stands now (BlinkAbility.departure): not a hit (nothing to counter, nothing to give
 * it away), only what it leaves on the enemies inside.
 */
function blinkPuff(ctx: Ctx, u: ChampionUnit, a: BlinkAbility, puff: NonNullable<BlinkAbility["departure"]>, landing = false): void {
  const { radius, status } = puff;
  for (const t of enemiesOf(ctx.state, u.team)) {
    if (Math.hypot(t.x - u.x, t.z - u.z) < radius + t.radius * rules.areaBodyFactor) applyStatuses(ctx, t, status, { source: u });
  }
  ctx.events.push({ t: "puff", unit: u.id, x: u.x, z: u.z, radius, abilityId: a.id, ...(landing ? { landing } : {}) });
}

const behaviors: { [K in AbilityKind]: Behavior<K> } = {
  projectile(ctx, u, a, slot) {
    // A tongue is thrown by its own rule (it ends at the aim point and swallows what it reaches).
    if (a.tongue) return lash(ctx, u, a);
    // Its own spirit, if one is out, flies in the shot's place from where it is (ProjectileAbility.companionCharge).
    if (a.companionCharge && rushSpirit(ctx, u, a)) return;
    // Drawn back by holding its key (ShotCharge): as far and as hard as the share held; a full draw lands its own blow.
    if (a.charge) {
      const share = u.chargeShare;
      u.chargeShare = 1;
      const full = share >= 1 - 1e-9;
      const range = chargedReach(a, share)!;
      const onHit = full ? a.charge.full : { ...a.onHit, damage: a.charge.damage.min + (a.onHit.damage - a.charge.damage.min) * share };
      const pierce = full ? a.charge.fullPierce : a.pierce;
      shoot(ctx, u, { ...a, range, onHit, ...(pierce ? { pierce } : {}) }, undefined, undefined, slot);
      return;
    }
    if (a.magazine) {
      // From the drum: one round a shot, or all that is left at once. The last one out starts the reload.
      const rounds = a.unload ? u.ammo : 1;
      // A drum that runs hotter as it empties: this round's own damage, by how many have left it before.
      const heat = a.unload ? undefined : a.magazine.damage?.[a.magazine.rounds - u.ammo];
      shoot(ctx, u, a, heat === undefined ? undefined : { ...a.onHit, damage: heat }, a.unload ? rounds : undefined);
      u.ammo = Math.max(0, u.ammo - rounds);
      u.ammoIdle = 0;
      if (u.ammo <= 0) applyStatus(ctx, u, { id: "reload", duration: a.magazine.reload }, { source: u, slot });
      return;
    }
    shoot(ctx, u, a, a.burst?.count === 1 ? a.burst.last : undefined, undefined, slot);
    if (a.burst && a.burst.count > 1) {
      // The volley keeps its own clock (units.ts `volley`) until it ends or a fresh higher tier stops it.
      u.burst = { slot, release: ctx.state.tick, left: a.burst.count - 1, timer: a.burst.interval };
      u.recovery = Math.max(u.recovery, (a.burst.count - 1) * a.burst.interval);
    }
  },

  groundAoe(ctx, u, a, slot) {
    const p = reach(ctx.state, u, u.aim, a.maxRange);
    // Resolve at release, without a hostile ground hit or a projectile.
    if (a.allies?.bloom) {
      const bloom = a.allies.bloom;
      const full = u.chargeShare >= 1 - 1e-9;
      u.chargeShare = 1;
      const radius = full ? bloom.radius : a.radius;
      const amount = full ? bloom.heal : a.allies.heal;
      // Reduced healing never comes back as a shield.
      const available = amount * statFactor(u, "healingDealt");
      for (const t of champions(ctx.state)) {
        if (t.team !== u.team || !onField(t) || Math.hypot(t.x - p.x, t.z - p.z) >= radius + t.radius * rules.areaBodyFactor) continue;
        const healed = heal(ctx, t, amount, u);
        const overflow = Math.min(bloom.shield, available - healed);
        if (overflow > 0) applyStatus(ctx, t, { id: "shield", duration: bloom.duration, amount: overflow }, { source: u });
      }
      // Its own disc standing in the circle: healed too, and nothing over it becomes a shield.
      const pet = a.allies.companion ? companionOf(ctx.state, u) : undefined;
      if (pet && onField(pet) && pet.mode === "stand" && Math.hypot(pet.x - p.x, pet.z - p.z) < radius + pet.radius * rules.areaBodyFactor) heal(ctx, pet, amount, u);
      ctx.events.push({ t: "groundBurst", owner: u.id, id: ctx.state.nextId++, x: p.x, z: p.z, radius, abilityId: a.id, falling: false });
      return;
    }
    if (startThreads(ctx, u, a, slot, p)) return;
    const id = ctx.state.nextId++;
    ctx.state.grounds.push({
      release: ctx.state.tick, id,
      owner: u.id,
      team: u.team,
      x: p.x,
      z: p.z,
      radius: a.radius,
      delay: a.delay,
      t: 0,
      onHit: a.onHit,
      drag: a.drag ?? 0,
      cratePush: a.cratePush ?? 0,
      falling: !!a.falling,
      leaveZone: a.leaveZone ?? null,
      allies: a.allies ?? null,
      cloud: a.cloud?.duration ?? 0,
      abilityId: a.id,
    });
    ctx.events.push({ t: "groundSpawn", id, x: p.x, z: p.z, radius: a.radius, abilityId: a.id });
  },

  cone(ctx, u, a) {
    // Read before the buff is spent: which blow this is.
    const strike = coneOnHit(u, a);
    if (a.empoweredOnHit) u.weapon.power = null;
    // A chain counts every swing, hit or miss; its last lands the chain's own blow (an empowered strike is not one).
    const finisher = !!a.combo && !strike.empowered && comboSwing(u, a.combo);
    const onHit = finisher ? a.combo!.onHit : strike.onHit;
    // (The event calls the finisher empowered too: it is drawn and heard as the heavier blow.)
    const empowered = strike.empowered || finisher;
    let hitChampion = false;
    const half = a.halfAngleDeg * DEG;
    // Her own lantern in the gust is blown on along the aim.
    const pet = a.blowsCompanion ? companionOf(ctx.state, u) : undefined;
    if (pet && !pet.dead && a.blowsCompanion) {
      const dx = pet.x - u.x;
      const dz = pet.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d <= a.range + pet.radius && (d <= 0.3 || Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) <= half + Math.atan2(pet.radius, d))) {
        blowCompanion(ctx, u, Math.sin(u.face), Math.cos(u.face), a.blowsCompanion);
      }
    }
    // His jar standing in the cone is thrown over him, the way he faces turned round (the jar's `toss`).
    const jar = a.tossesCompanion ? companionOf(ctx.state, u) : undefined;
    if (jar && liesAsCover(jar)) {
      const dx = jar.x - u.x;
      const dz = jar.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d <= a.range + jar.radius && (d <= 0.3 || Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) <= half + Math.atan2(jar.radius, d))) {
        tossCompanion(ctx, u, -Math.sin(u.face), -Math.cos(u.face));
      }
    }
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      const dx = pos.x - u.x;
      const dz = pos.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d > a.range + pos.radius) continue;
      if (d > 0.3 && Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) > half + Math.atan2(pos.radius, d)) continue;
      if (applyOnHit(ctx, t, onHit, u, u.x, u.z, { directed: true, ability: a.id }) && t !== "orb") {
        ctx.events.push({ t: "meleeHit", source: u.id, target: t.id, abilityId: a.id, empowered });
        if (t.kind === "champion" && !isDouble(ctx.state, t)) hitChampion = true;
      }
    }
    cutCooldown(ctx, u, onHit, hitChampion);
    for (const o of ctx.state.obstacles) {
      if (!o.alive || obstacleDistance(o, u.x, u.z) > a.range) continue;
      const ox = o.x - u.x;
      const oz = o.z - u.z;
      if (Math.abs(angleDiff(Math.atan2(ox, oz), u.face)) > half + CONE_OBSTACLE_SLACK) continue;
      damageObstacle(ctx, o, onHit.damage, { by: u, x: u.x, z: u.z });
      if (o.kind === "crate" && o.alive && a.cratePush) {
        const d = Math.hypot(ox, oz) || 1;
        sendCrate(ctx, o, ox / d, oz / d, a.cratePush, u);
      }
    }
  },

  smash(ctx, u, a) {
    const aim = aimDir(u);
    const cx = u.x + aim.x * a.distance;
    const cz = u.z + aim.z * a.distance;
    // The charged blow, when it is ready: its own hit, on its own circle, and the buff is spent.
    const empowered = !!a.empoweredOnHit && powerReady(u);
    const radius = smashRadius(u, a);
    // Read before anything moves (the companion is knocked on from where it lay) and before the charge is spent (a
    // charged blow reaches it on the wider circle too).
    const push = companionPushOf(ctx.state, u, a);
    if (empowered) u.weapon.power = null;
    const onHit = empowered ? a.empoweredOnHit! : a.onHit;
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      const distance = Math.hypot(pos.x - cx, pos.z - cz);
      if (distance >= radius + pos.radius * rules.areaBodyFactor) continue;
      if (ctx.state.obstacles.some(o => o.alive && OBSTACLES[o.kind].tall && OBSTACLES[o.kind].body === "hard" && segmentHitsObstacle(o, u, pos, 0))) continue;
      const edge = empowered ? a.empoweredEdgeDamage : undefined;
      const hit = edge === undefined ? onHit : { ...onHit, damage: onHit.damage + (edge - onHit.damage) * Math.min(1, distance / radius) };
      if (applyOnHit(ctx, t, hit, u, u.x, u.z, { directed: true, ability: a.id }) && t !== "orb") ctx.events.push({ t: "meleeHit", source: u.id, target: t.id, abilityId: a.id, empowered });
    }
    damageStructuresInArea(ctx, cx, cz, radius, onHit.damage, u);
    if (a.cratePush) {
      // Batted away from the caster, not from the middle of the blow.
      for (const o of ctx.state.obstacles) {
        if (o.kind !== "crate" || !o.alive || obstacleDistance(o, cx, cz) >= radius) continue;
        const d = Math.hypot(o.x - u.x, o.z - u.z) || 1;
        sendCrate(ctx, o, (o.x - u.x) / d, (o.z - u.z) / d, a.cratePush, u);
      }
    }
    if (push) pushCompanion(ctx, u, push.nx, push.nz, push.distance);
    ctx.events.push({ t: "smash", unit: u.id, x: cx, z: cz, radius, abilityId: a.id, empowered });
  },

  blink(ctx, u, a, slot) {
    const p = blinkTarget(ctx.state, u, a);
    const fromX = u.x;
    const fromZ = u.z;
    if (a.needleStep) pinBlink(ctx, u, p, slot, a.needleStep.duration);
    if (a.takeoff) takeOff(ctx, u, a.takeoff, a.id);
    if (a.departure) blinkPuff(ctx, u, a, a.departure);
    ctx.events.push({ t: "blink", abilityId: a.id, unit: u.id, fromX, fromZ, toX: p.x, toZ: p.z, ...(p.swapped ? { swapped: true } : {}) });
    u.x = p.x;
    u.z = p.z;
    u.mvx = u.mvz = 0;
    if (p.swapped) {
      const hung = hangingSpirit(ctx.state, u);
      if (hung) {
        hung.x = hung.tx = fromX;
        hung.z = hung.tz = fromZ;
        ctx.events.push({ t: "companionSpirit", unit: hung.id, host: -1, x: fromX, z: fromZ });
      }
    }
    // Beside her companion's gate: should she come down in a ring after all, she steps out of it before it takes her.
    if (p.folded) u.inPortal = true;
    // The same puff where she lands (BlinkAbility.departure.atArrival).
    if (a.spotlight) spawnZone(ctx, u.id, u.team, u.x, u.z, a.spotlight, a.id);
    if (a.departure?.atArrival) blinkPuff(ctx, u, a, a.departure, true);
    if (a.arrival) {
      // She arrives in a blast: everyone around the point is thrown away from it.
      const { radius, onHit, cratePush } = a.arrival;
      for (const t of hittables(ctx, u.team)) {
        const pos = targetPos(ctx, t);
        if (Math.hypot(pos.x - u.x, pos.z - u.z) < radius + pos.radius * rules.areaBodyFactor) applyOnHit(ctx, t, onHit, u, u.x, u.z);
      }
      damageStructuresInArea(ctx, u.x, u.z, radius, onHit.damage, u);
      if (cratePush) pushCrates(ctx, u.x, u.z, radius, cratePush, u);
      ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius, abilityId: a.id });
    }
  },

  leap(ctx, u, a, slot) {
    // Off a wall (LeapAbility.offWall), from a perch or from beside something solid, it reaches further.
    const off = leapsOffWall(ctx.state, u, a);
    // Aimed at a stake (LeapAbility.ontoTop), it comes down on its top: asked before he lets go of the one he is on.
    const aimed = reach(ctx.state, u, u.aim, leapReach(a, off));
    const top = topLanding(ctx.state, u, a, aimed);
    // Aimed at its own companion (LeapAbility.toCompanion: Grakk's Standard), it goes to it, past its own range: read
    // off the cursor itself, which may be further than the leap's own reach.
    const back = top ? null : companionLanding(ctx.state, u, a, u.aim);
    const p = top ?? back ?? (a.toAlly ? allyLanding(ctx.state, u, a, u.aim)! : aimed);
    leavePerch(ctx, u);
    if (a.takeoff) takeOff(ctx, u, a.takeoff, a.id);
    // What it leaves where it takes off (LeapAbility.takeoffZone: Borza's caltrops).
    if (a.takeoffZone) spawnZone(ctx, u.id, u.team, u.x, u.z, a.takeoffZone, a.id);
    u.leap = { slot, x0: u.x, z0: u.z, x1: p.x, z1: p.z, t: 0, duration: a.duration, ...(off ? { offWall: true } : {}), ...(top ? { onto: top.id } : {}) };
    u.mvx = u.mvz = 0;
    // Allies close by ride along in its mouth (LeapAbility.hitch).
    if (a.hitch) hitch(ctx, u, a);
    // A second press is open from now (LeapAbility.recast).
    if (a.recast) u.recast = { slot, time: a.recast.window };
  },

  gust(ctx, u, a) {
    startGust(ctx, u, a);
  },

  nova(ctx, u, a) {
    if (a.wave) {
      u.dawn = { x: u.x, z: u.z, elapsed: 0, touched: [] };
      ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
      return;
    }
    if (a.deflect) ctx.state.deflectors.push({ id: ctx.state.nextId++, owner: u.id, team: u.team, radius: a.deflect.radius, time: a.deflect.duration });
    // A second burst round its own spirit (NovaAbility.companionBurst): whoever is in both takes the nearer.
    const second = a.companionBurst ? burstingSpirit(ctx.state, u) : undefined;
    const host = second && spiritHost(ctx.state, second);
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      const own = Math.hypot(pos.x - u.x, pos.z - u.z);
      const far = second ? Math.hypot(pos.x - second.x, pos.z - second.z) : Infinity;
      const reach = pos.radius * rules.areaBodyFactor;
      const inOwn = own < a.radius + reach;
      const inSecond = !!second && far < a.companionBurst!.radius + reach;
      if (!inOwn && !inSecond) continue;
      // (What her burst lands on the enemy her spirit sits on: spirit.ts.)
      const onHit = a.companionBurst ? burstOnHit(ctx.state, u, t, a.onHit) : a.onHit;
      // From the spirit: what it carries that walks its bearer (a fear) walks it away from the spirit, not from her.
      // (Not the one it sits on: it rides on their back, and they would run from it wherever they look.)
      if (second && inSecond && t !== host && (!inOwn || far < own)) applyOnHit(ctx, t, onHit, u, second.x, second.z, { walksFrom: second, impactId: a.id });
      else applyOnHit(ctx, t, onHit, u, u.x, u.z, { impactId: a.id });
    }
    damageStructuresInArea(ctx, u.x, u.z, a.radius, a.onHit.damage, u);
    if (a.cratePush) pushCrates(ctx, u.x, u.z, a.radius, a.cratePush, u);
    ctx.events.push({ t: "nova", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id });
    if (second && a.companionBurst) {
      damageStructuresInArea(ctx, second.x, second.z, a.companionBurst.radius, a.onHit.damage, u);
      ctx.events.push({ t: "nova", unit: second.id, x: second.x, z: second.z, radius: a.companionBurst.radius, abilityId: a.id });
    }
  },

  counter(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "counter", duration: a.duration }, { slot });
  },

  channel(_ctx, u, a, slot) {
    u.channel = { slot, time: a.duration, tick: 0 };
  },

  wall(ctx, u, a) {
    const p = reach(ctx.state, u, u.aim, a.maxRange);
    const dx = p.x - u.x;
    const dz = p.z - u.z;
    const facing = Math.hypot(dx, dz) > 0.2 ? Math.atan2(dx, dz) : u.face;
    raiseWall(ctx, u, a.id, p.x, p.z, facing, a.halfWidth, a.halfDepth, a.hp, a.duration);
    // The oldest one crumbles when there are too many.
    const mine = ctx.state.obstacles.filter((o) => o.kind === "wall" && o.owner === u.id && o.source === a.id);
    for (const old of mine.slice(0, Math.max(0, mine.length - a.maxActive))) {
      ctx.events.push({ t: "wallExpire", id: old.id, kind: old.kind, x: old.x, z: old.z });
      removeObstacle(ctx, old);
    }
  },

  dash(ctx, u, a, slot) {
    // Charged: as far as the key was held, toward the cursor (ChargeSpec); otherwise to the cursor.
    const length = chargedReach(a, u.chargeShare);
    const { vx, vz, total } = dashVector(ctx.state, u, a.minRange, a.maxRange, a.duration, length);
    u.dash = { slot, vx, vz, time: total, total, hit: false };
    u.mvx = u.mvz = 0;
  },

  brace(ctx, u, a, slot) {
    u.brace = { slot, time: a.duration };
    u.mvx = u.mvz = 0;
    ctx.events.push({ t: "status", unit: u.id, status: "brace", duration: a.duration, source: u.id });
  },

  ring(ctx, u, a) {
    const p = reach(ctx.state, u, u.aim, a.maxRange);
    // Wide enough for neighbouring pieces to meet.
    const halfWidth = a.radius * Math.tan(Math.PI / a.segments) + a.halfDepth;
    for (let k = 0; k < a.segments; k++) {
      const angle = (k * TAU) / a.segments;
      const x = p.x + Math.sin(angle) * a.radius;
      const z = p.z + Math.cos(angle) * a.radius;
      // Only inside the arena: near the edge the arena wall closes the ring.
      if (wallDistance(arenaShape(ctx.state), x, z).distance >= 0) raiseWall(ctx, u, a.id, x, z, angle, halfWidth, a.halfDepth, a.hp, a.duration);
    }
    const id = ctx.state.nextId++;
    ctx.state.arenas.push({ id, owner: u.id, x: p.x, z: p.z, radius: a.radius, time: a.duration, slamMultiplier: a.slamMultiplier });
    ctx.events.push({ t: "ringRaise", id, x: p.x, z: p.z, radius: a.radius, duration: a.duration, abilityId: a.id });
  },

  veil(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "veil", duration: a.duration }, { slot });
    // The slot is kept with the buff: the strike it empowers asks this veil what its ambush is (coneOnHit).
    u.weapon.power = slot;
  },

  hover(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "hover", duration: a.duration }, { slot });
  },

  buff(ctx, u, a) {
    const team = ctx.state.units.filter((t) => t.team === u.team && !t.dead && (t === u || Math.hypot(t.x - u.x, t.z - u.z) < a.radius + t.radius * rules.areaBodyFactor));
    // Paid for with the drum: every round left buys its share of the time, and the drum reloads.
    const mag = a.spendsMagazine ? magazineOf(u.champion) : undefined;
    const spent = mag ? u.ammo : 0;
    // Longer with a quarry near (BuffAbility.longerNear): an enemy in reach that has the status.
    const near = a.longerNear;
    // (Only one her side sees: the run does not tell her of a quarry hidden in the fog.)
    const longer = near && enemiesOf(ctx.state, u.team).some((e) => hasStatus(e, near.on) && Math.hypot(e.x - u.x, e.z - u.z) <= near.range + e.radius && visibleTo(ctx.state, u.team, e));
    const timed = mag && a.spendsMagazine ? a.status.map((s) => ({ ...s, duration: a.spendsMagazine!.perRound * spent })) : a.status;
    const status = longer ? timed.map((s) => ({ ...s, duration: near.duration })) : timed;
    // On one friend (BuffAbility.target): the one nearest the cursor, the caster among them.
    const on: Unit[] = a.target ? [allyNearCursor(ctx.state, u, u.aim, a.target.range)] : a.radius > 0 ? team : [u];
    // Its companion runs with it (BuffAbility.companion), wherever it is.
    const pet = a.companion ? companionOf(ctx.state, u) : undefined;
    if (pet && onField(pet) && !on.includes(pet)) on.push(pet);
    for (const t of on) {
      if (a.ward && t.kind === "champion" && t !== u) {
        const { share, range, duration } = a.ward;
        t.cover = { owner: u.id, share, range, end: ctx.state.roundTime + duration };
        continue;
      }
      if (a.cleanse) cleanse(ctx, t);
      if (a.frees) freeMovement(ctx, t);
      applyStatuses(ctx, t, status, { source: u });
    }
    if (mag) {
      u.ammo = 0;
      u.ammoIdle = 0;
      applyStatus(ctx, u, { id: "reload", duration: mag.reload }, { source: u, slot: "primary" });
    }
    if (a.plantPin) plantPins(ctx, u, u, 0, 1);
    if (a.blast) takeOff(ctx, u, a.blast, a.id);
    ctx.events.push({ t: "buff", unit: u.id, x: u.x, z: u.z, radius: a.radius, abilityId: a.id, ...(a.target ? { target: on[0]!.id } : {}) });
  },

  firewall(ctx, u, a) {
    const p = reach(ctx.state, u, u.aim, a.maxRange);
    const aim = aimDir(u);
    // Across the aim: the stripe stands between her and what she aims at.
    const ux = aim.z;
    const uz = -aim.x;
    const id = ctx.state.nextId++;
    ctx.state.firewalls.push({
      id,
      owner: u.id,
      team: u.team,
      x: p.x,
      z: p.z,
      ux,
      uz,
      halfLength: a.halfLength,
      halfWidth: a.halfWidth,
      time: a.duration,
      duration: a.duration,
      tickInterval: a.tickInterval,
      onTick: a.onTick,
      ...(a.once ? { touched: [] } : {}),
      ...(a.allies ? { allies: a.allies } : {}),
      ...(a.shotBoost ? { shotBoost: a.shotBoost } : {}),
      abilityId: a.id,
    });
    ctx.events.push({ t: "firewallSpawn", id, x: p.x, z: p.z, ux, uz, halfLength: a.halfLength, abilityId: a.id });
  },

  faultLine(ctx, u, a) {
    const aim = aimDir(u);
    const x0 = u.x + aim.x * u.radius;
    const z0 = u.z + aim.z * u.radius;
    const end = reach(ctx.state, { x: x0, z: z0 }, { x: x0 + aim.x * a.range, z: z0 + aim.z * a.range }, a.range);
    const len = Math.hypot(end.x - x0, end.z - z0);
    // One side of the line, fixed: who stands on the line itself is thrown this way, so the rule is deterministic.
    const sx = aim.z;
    const sz = -aim.x;
    /** Where on the line (x, z) is closest to, how far along it, and how far off it (signed: + on the `s` side). */
    const across = (x: number, z: number) => {
      const along = Math.max(0, Math.min(len, (x - x0) * aim.x + (z - z0) * aim.z));
      const px = x0 + aim.x * along;
      const pz = z0 + aim.z * along;
      return { px, pz, off: (x - px) * sx + (z - pz) * sz, end: Math.hypot(x - px, z - pz) };
    };
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      const c = across(pos.x, pos.z);
      if (c.end >= a.hitHalfWidth + pos.radius * rules.areaBodyFactor) continue;
      // Thrown straight away from the line: the blow comes from the nearest point on it (a hair to the other side for
      // whoever stands right on it).
      const ox = Math.abs(c.off) < LINE_EPS ? c.px - sx * LINE_EPS : c.px;
      const oz = Math.abs(c.off) < LINE_EPS ? c.pz - sz * LINE_EPS : c.pz;
      if (applyOnHit(ctx, t, a.onHit, u, ox, oz, { ability: a.id }) && t !== "orb") ctx.events.push({ t: "meleeHit", source: u.id, target: t.id, abilityId: a.id, empowered: false });
    }
    for (const o of ctx.state.obstacles) {
      if (!o.alive) continue;
      const c = across(o.x, o.z);
      if (c.end >= a.hitHalfWidth + o.radius) continue;
      // Thrown off the line to its side, as a body is.
      const side = c.off >= 0 ? 1 : -1;
      damageObstacle(ctx, o, a.onHit.damage, { by: u, x: o.x - sx * side, z: o.z - sz * side });
      if (o.kind === "crate" && o.alive && a.cratePush) sendCrate(ctx, o, sx * side, sz * side, a.cratePush, u);
    }
    ctx.events.push({ t: "faultLine", unit: u.id, x0, z0, x1: end.x, z1: end.z, abilityId: a.id });
    if (len < LINE_EPS) return;
    // The furrow opens behind the shock, once the shove has carried the bodies out of its line.
    const f = raiseWall(ctx, u, a.id, (x0 + end.x) / 2, (z0 + end.z) / 2, 0, len / 2, a.furrow.halfWidth, 0, a.furrow.duration, "furrow");
    // Its long side along the aim: the box's long axis is (cos rot, sin rot).
    f.rot = Math.atan2(aim.z, aim.x);
    f.alive = false;
    f.opens = a.furrow.opensAfter;
  },

  gravityWell(ctx, u, a) {
    if (a.blast) takeOff(ctx, u, a.blast, a.id);
    // Always `distance` away, in the direction of the aim (her facing when the cursor is on her).
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    const d = Math.hypot(dx, dz);
    const nx = d > 0.05 ? dx / d : Math.sin(u.face);
    const nz = d > 0.05 ? dz / d : Math.cos(u.face);
    const p = reach(ctx.state, u, { x: u.x + nx * a.distance, z: u.z + nz * a.distance }, a.distance);
    const id = ctx.state.nextId++;
    ctx.state.wells.push({
      id,
      owner: u.id,
      team: u.team,
      x: p.x,
      z: p.z,
      radius: a.radius,
      time: a.duration,
      abilityId: a.id,
      returns: !!a.returns,
      kept: [],
      throughGate: !!a.throughGate,
    });
    ctx.events.push({ t: "wellOpen", id, unit: u.id, x: p.x, z: p.z, radius: a.radius, duration: a.duration, abilityId: a.id });
  },

  scurry(ctx, u, a, slot) {
    // To its own companion lying as cover, aimed at it: the slide goes there and ends against it (ScurryAbility.toCompanion).
    const to = slideToCompanion(ctx.state, u, a);
    if (to) {
      u.scurry = { slot, ...to, dropped: 0 };
      u.mvx = u.mvz = 0;
      return;
    }
    // Held to slide: the cursor gives the direction only, the key let go of gives where it ends (units.ts).
    const { vx, vz, total } = dashVector(ctx.state, u, a.minRange, a.maxRange, a.duration, a.held ? a.maxRange : undefined);
    let dropped = 0;
    if (a.trail && a.trail.count > 0) {
      spawnZone(ctx, u.id, u.team, u.x, u.z, a.trail.zone, a.id);
      dropped = 1;
    }
    u.scurry = { slot, vx, vz, time: total, total, dropped, ...(a.held ? { least: (a.minRange / a.maxRange) * a.duration } : {}) };
    u.mvx = u.mvz = 0;
  },

  recoil(ctx, u, a, slot) {
    // The blast in front: a cone along the aim, like any melee arc.
    const aim = aimDir(u);
    const face = Math.atan2(aim.x, aim.z);
    const half = a.cone.halfAngleDeg * DEG;
    const inCone = (x: number, z: number, radius: number): boolean => {
      const dx = x - u.x;
      const dz = z - u.z;
      const d = Math.hypot(dx, dz);
      if (d > a.cone.range + radius) return false;
      return d <= 0.3 || Math.abs(angleDiff(Math.atan2(dx, dz), face)) <= half + Math.atan2(radius, d);
    };
    for (const t of hittables(ctx, u.team)) {
      const pos = targetPos(ctx, t);
      if (!inCone(pos.x, pos.z, pos.radius)) continue;
      if (applyOnHit(ctx, t, a.cone.onHit, u, u.x, u.z, { directed: true, ability: a.id }) && t !== "orb") ctx.events.push({ t: "meleeHit", source: u.id, target: t.id, abilityId: a.id, empowered: false });
    }
    for (const o of ctx.state.obstacles) {
      if (!o.alive || obstacleDistance(o, u.x, u.z) > a.cone.range) continue;
      const ox = o.x - u.x;
      const oz = o.z - u.z;
      if (Math.abs(angleDiff(Math.atan2(ox, oz), face)) > half + CONE_OBSTACLE_SLACK) continue;
      damageObstacle(ctx, o, a.cone.onHit.damage, { by: u, x: u.x, z: u.z });
      if (o.kind === "crate" && o.alive && a.cratePush) {
        const d = Math.hypot(ox, oz) || 1;
        sendCrate(ctx, o, ox / d, oz / d, a.cratePush, u);
      }
    }
    // Her own mine in the blast is kicked on, the way the barrels point.
    const pet = a.kicksCompanion ? companionOf(ctx.state, u) : undefined;
    if (pet && !pet.dead && inCone(pet.x, pet.z, pet.radius)) kickCompanion(ctx, u, aim.x, aim.z);
    // The drum is full again: a round in every chamber, whatever the reload still had to run.
    const mag = a.reloads ? magazineOf(u.champion) : undefined;
    if (mag) {
      if (u.ammo < mag.rounds) ctx.events.push({ t: "magazineFull", unit: u.id, idle: false });
      u.ammo = mag.rounds;
      u.ammoIdle = 0;
      removeStatus(ctx, u, "reload", "consumed");
    }
    // Then thrown back the other way: through the air, as a leap flies, over whatever stands behind her (RecoilAbility.arc),
    if (a.arc) {
      const back = reach(ctx.state, u, { x: u.x - aim.x * a.distance, z: u.z - aim.z * a.distance }, a.distance);
      const p = resolveSolid(ctx.state, back.x, back.z, u.radius);
      u.leap = { slot, x0: u.x, z0: u.z, x1: p.x, z1: p.z, t: 0, duration: a.duration };
      u.mvx = u.mvz = 0;
      return;
    }
    // or along the ground, as a scurry runs (it shares its motion and its stop at solid things).
    const speed = a.distance / a.duration;
    u.scurry = { slot, vx: -aim.x * speed, vz: -aim.z * speed, time: a.duration, total: a.duration, dropped: 0 };
    u.mvx = u.mvz = 0;
  },

  roll(ctx, u, a, slot) {
    // The spin on the spot comes first; where the roll goes is read from the aim when it ends (units.ts).
    const windup = a.windup * ctx.state.tuning.castTime;
    u.roll = { slot, phase: "spin", time: windup, vx: 0, vz: 0 };
    u.mvx = u.mvz = 0;
    applyStatus(ctx, u, { id: "guard", duration: windup + a.duration, amount: a.guard }, { source: u, slot });
  },

  bristle(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "bristle", duration: a.duration }, { slot });
    u.retaliate = { pending: false, timer: 0 };
  },

  block(ctx, u, a, slot) {
    applyStatus(ctx, u, { id: "block", duration: a.duration }, { slot });
  },

  companionCommand(ctx, u) {
    const pet = companionOf(ctx.state, u);
    if (pet && pet.respawn <= 0) {
      commandCompanion(ctx, pet, u, u.aim);
      // A hunter that answers a whistle: the key again sends it on (hunt.ts).
      openWhistle(u);
    }
  },

  trap(ctx, u, a) {
    const p = reach(ctx.state, u, u.aim, a.maxRange);
    const id = ctx.state.nextId++;
    ctx.state.traps.push({ id, owner: u.id, team: u.team, x: p.x, z: p.z, radius: a.radius, age: 0, armTime: a.armTime, duration: a.duration, revealRange: a.revealRange, onHit: a.onHit, abilityId: a.id });
    ctx.events.push({ t: "trapSet", id, owner: u.id, x: p.x, z: p.z, radius: a.radius, abilityId: a.id });
    // The oldest goes when there are too many.
    const mine = ctx.state.traps.filter((t) => t.owner === u.id && t.abilityId === a.id);
    for (const old of mine.slice(0, Math.max(0, mine.length - a.maxActive))) {
      ctx.state.traps = ctx.state.traps.filter((t) => t !== old);
      ctx.events.push({ t: "trapEnd", id: old.id, x: old.x, z: old.z, sprung: false, abilityId: old.abilityId });
    }
  },

  foldOver(ctx, u, a) {
    // The crease: across the aim, through the point; its far side is the one away from where she stands now. It waits
    // out its delay in the state (projectiles.ts folds it over).
    const p = reach(ctx.state, u, u.aim, a.maxRange);
    const aim = aimDir(u);
    const id = ctx.state.nextId++;
    const line = { x: p.x, z: p.z, ux: aim.z, uz: -aim.x, nx: aim.x, nz: aim.z, halfLength: a.halfLength, depth: a.depth };
    ctx.state.folds.push({ id, owner: u.id, team: u.team, ...line, delay: a.delay, t: 0, onHit: a.onHit, abilityId: a.id });
    ctx.events.push({ t: "foldSpawn", id, unit: u.id, ...line, abilityId: a.id });
  },

  switch(ctx, u, a, slot) {
    const { state } = ctx;
    // While his hall of mirrors stands he goes from mirror to mirror: the button is back sooner.
    const hall = u.mirrors > 0 ? ABILITY_SLOTS.map((s) => abilityOf(u, s)).find((b) => b?.kind === "mirrors") : undefined;
    if (hall?.kind === "mirrors") u.cooldowns[slot] = hall.switchCooldown * state.tuning.cooldown;
    const x = u.x;
    const z = u.z;
    const other = nearestRepeater(state, u, u.aim);
    if (other) {
      // The two trade places, at once; each goes on with what it was doing (a double still running runs on).
      u.x = other.x;
      u.z = other.z;
      other.x = x;
      other.z = z;
      if (other.mode === "double") {
        other.tx = x;
        other.tz = z;
      }
      u.mvx = u.mvz = 0;
      ctx.events.push({ t: "swap", unit: u.id, other: other.id, x, z, toX: u.x, toZ: u.z });
      return;
    }
    // Nobody to trade with: a short blink, and a still image of him stays where he was.
    const reached = reach(state, u, u.aim, a.maxRange);
    const p = resolveSolid(state, reached.x, reached.z, u.radius);
    u.x = p.x;
    u.z = p.z;
    u.mvx = u.mvz = 0;
    const image = placeDouble(ctx, u, x, z, a.image, 0);
    if (image) image.face = u.face;
    ctx.events.push({ t: "swap", unit: u.id, other: image?.id ?? -1, x, z, toX: u.x, toZ: u.z });
  },

  fakeOut(_ctx, u, a, slot) {
    u.fakeOut = { slot, time: a.duration };
  },

  mirrors(ctx, u, a) {
    const { state } = ctx;
    // Around where the cursor was at the press; he takes the place nearest where it is now.
    const c = reach(state, u, u.castAt, a.maxRange);
    const places: { x: number; z: number }[] = [];
    for (let k = 0; k < a.count; k++) {
      const angle = (k * TAU) / a.count;
      const x = c.x + Math.sin(angle) * a.radius;
      const z = c.z + Math.cos(angle) * a.radius;
      // No place inside something solid, or outside the arena.
      if (!hitsSolid(state, x, z, u.radius)) places.push({ x, z });
    }
    if (places.length === 0) return;
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - u.aim.x, p.z - u.aim.z);
    const mine = places.reduce((best, p) => (far(p) < far(best) - MIRROR_EPS ? p : best));
    const units: number[] = [];
    for (const p of places) {
      if (p === mine) {
        u.x = p.x;
        u.z = p.z;
        u.mvx = u.mvz = 0;
        units.push(u.id);
        continue;
      }
      const copy = placeDouble(ctx, u, p.x, p.z, a.duration, a.damage);
      if (!copy) continue;
      copy.face = Math.atan2(u.aim.x - p.x, u.aim.z - p.z);
      units.push(copy.id);
    }
    const dx = u.aim.x - u.x;
    const dz = u.aim.z - u.z;
    if (Math.hypot(dx, dz) > 0.01) u.face = Math.atan2(dx, dz);
    u.mirrors = a.duration;
    ctx.events.push({ t: "mirrors", unit: u.id, units, x: c.x, z: c.z, radius: a.radius, duration: a.duration, abilityId: a.id });
  },

  maw(_ctx, u, a, slot) {
    openMaw(u, a, slot);
  },

  gulp(ctx, u, a, slot) {
    bigGulp(ctx, u, a, slot);
  },

  spit(ctx, u, a) {
    spitOut(ctx, u, a);
  },

  melt(ctx, u, a, slot) {
    // Down into the puddle: nothing reaches her until she rises (units.ts `melt`), and she can only crawl.
    u.melt = { slot, time: a.duration };
    if (a.invulnerable !== false) applyStatus(ctx, u, { id: "invulnerable", duration: a.duration }, { source: u, slot });
    if (a.frees) freeMovement(ctx, u);
    ctx.events.push({ t: "melt", unit: u.id, x: u.x, z: u.z, duration: a.duration, abilityId: a.id });
  },

  effigy(ctx, u, a, slot) {
    if (!effigyVictim(ctx.state, u, a)) {
      // Whoever was to be taken is gone (dead, out of sight, out of reach) by the end of the wind-up: nothing rises,
      // and the energy is not spent.
      if (a.energyCost) {
        recordSpend(ctx.state, u.id, slot, -a.energyCost);
        u.energy = Math.min(rules.energy.max, u.energy + a.energyCost);
      }
      return;
    }
    raiseEffigy(ctx, u, a);
  },

  encore(ctx, u, a, slot) {
    // It flies as a shot does; what it is caught by, and what that gives back, is in projectiles.ts.
    // One that hits enemies too carries what it does to them (EncoreAbility.onEnemy).
    const spec = { speed: a.speed, range: a.range, radius: a.radius, onHit: a.onEnemy?.onHit ?? TOUCH, visual: a.visual };
    const encore = { slot, emptyCooldown: a.emptyCooldown, ...(a.onEnemy ? { enemyCooldown: a.onEnemy.cooldown } : {}) };
    spawnProjectile(ctx, u, spec, u.aim.x - u.x, u.aim.z - u.z, { offset: rules.projectile.muzzleOffset, abilityId: a.id, encore });
  },

  possess(_ctx, u, a, slot) {
    lunge(u, a, slot);
  },

  vein(ctx, u, a, slot) {
    if (a.paysBlood && veinCatch(ctx.state, u, a)) payBlood(ctx, u);
    throwVein(ctx, u, a, slot);
  },

  slowDome(ctx, u, a) {
    const p = reach(ctx.state, u, u.aim, a.maxRange);
    const id = ctx.state.nextId++;
    ctx.state.domes.push({
      id,
      owner: u.id,
      team: u.team,
      x: p.x,
      z: p.z,
      radius: a.radius,
      time: a.duration,
      duration: a.duration,
      shotSpeed: a.shotSpeed,
      tickInterval: a.tickInterval,
      // At once, and then every interval.
      tick: 0,
      status: a.status,
      abilityId: a.id,
    });
    ctx.events.push({ t: "domeSpawn", id, x: p.x, z: p.z, radius: a.radius, duration: a.duration, abilityId: a.id });
  },

  rewind(ctx, u, a) {
    // Read before anybody moves: who is near him is decided by where they stand now.
    const near = ctx.state.units.filter(
      (t): t is ChampionUnit => t.kind === "champion" && t.team === u.team && onField(t) && (t === u || Math.hypot(t.x - u.x, t.z - u.z) < a.radius + t.radius * rules.areaBodyFactor),
    );
    for (const t of near) {
      const fromX = t.x;
      const fromZ = t.z;
      // The oldest sample kept is the one from `seconds` ago (or from the start of the round, if that is nearer).
      const then = t.past[0];
      let health = 0;
      if (then) {
        // Whatever was carrying it (a shove, a leap, a charge) ends: it stands where it stood then, or beside what
        // stands there now.
        endMovement(ctx, t);
        const p = resolveSolid(ctx.state, then.x, then.z, t.radius);
        t.x = p.x;
        t.z = p.z;
        // An undo, not a heal: the health it had, and the most a heal could bring it back to, as they were. Never
        // less than it has now: what it gained since is not taken away.
        health = Math.max(0, then.hp - t.hp);
        t.hp += health;
        t.healCap = Math.max(t.healCap, then.healCap);
        // From here on, "then" is now.
        t.past = [{ x: t.x, z: t.z, hp: t.hp, healCap: t.healCap }];
      }
      cleanse(ctx, t);
      ctx.events.push({ t: "rewind", unit: u.id, target: t.id, fromX, fromZ, toX: t.x, toZ: t.z, health, abilityId: a.id });
    }
  },

  heave(ctx, u, a, slot) {
    const half = a.halfAngleDeg * DEG;
    const inCone = (x: number, z: number, radius: number): boolean => {
      const dx = x - u.x;
      const dz = z - u.z;
      const d = Math.hypot(dx, dz);
      if (d > a.range + radius) return false;
      return d <= 0.3 || Math.abs(angleDiff(Math.atan2(dx, dz), u.face)) <= half + Math.atan2(radius, d);
    };
    // The sweep of his arms bats the orb and the crates in the cone, as a blow of the throw would (the shove rule).
    const orb = ctx.state.orb;
    if (orb.alive && inCone(orb.x, orb.z, orb.radius)) applyOnHit(ctx, "orb", a.onHit, u, u.x, u.z);
    for (const o of ctx.state.obstacles) {
      if (!o.alive || obstacleDistance(o, u.x, u.z) > a.range) continue;
      const ox = o.x - u.x;
      const oz = o.z - u.z;
      if (Math.abs(angleDiff(Math.atan2(ox, oz), u.face)) > half + CONE_OBSTACLE_SLACK) continue;
      damageObstacle(ctx, o, a.onHit.damage, { by: u, x: u.x, z: u.z });
      if (o.kind === "crate" && o.alive && a.cratePush) {
        const d = Math.hypot(ox, oz) || 1;
        sendCrate(ctx, o, ox / d, oz / d, a.cratePush, u);
      }
    }
    // The catch: the nearest enemy champion in the cone that can be moved (not one in the air, floating, or that no
    // control takes hold of). Nobody there: a miss, and the cost is spent.
    let best: ChampionUnit | null = null;
    let bestD = Infinity;
    for (const t of enemiesOf(ctx.state, u.team)) {
      if (t.kind !== "champion" || t.leap || !movable(t) || !inCone(t.x, t.z, t.radius)) continue;
      const d = Math.hypot(t.x - u.x, t.z - u.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    // (A tick of slack on the catch's own clock: his throw ends the hold, not the clock.)
    if (!best || !carry(ctx, best, u, a.hold + HOLD_SLACK)) return;
    u.heave = { slot, target: best.id, time: a.hold };
    // Nothing stops him while he spins it.
    applyStatus(ctx, u, { id: "unstoppable", duration: a.hold }, { source: u, slot });
    ctx.events.push({ t: "heaveGrab", unit: u.id, target: best.id, abilityId: a.id });
  },
};

/** What a shot that only allies catch lands on anything: nothing. */
const TOUCH: OnHit = { damage: 0 };

/** The undo a champion's side has, if any champion of its team has one in its kit (RewindAbility): whose history is kept. */
export function rewindOf(state: MatchState, team: 0 | 1): Extract<Ability, { kind: "rewind" }> | undefined {
  for (const t of state.units) {
    if (t.kind !== "champion" || t.team !== team) continue;
    const kit = getChampion(t.champion).abilities;
    for (const slot of ABILITY_SLOTS) {
      const a = kit[slot];
      if (a?.kind === "rewind") return a;
    }
  }
  return undefined;
}

/**
 * A scurry's way to its caster's own companion lying as cover (ScurryAbility.toCompanion), when the cursor is on it and
 * it is in reach: the velocity at the scurry's own speed and the time to come up against it; null otherwise (and when
 * the caster is up against it already).
 */
export function slideToCompanion(state: MatchState, u: ChampionUnit, a: Extract<Ability, { kind: "scurry" }>): { vx: number; vz: number; time: number; total: number } | null {
  const spec = a.toCompanion;
  const pet = spec ? companionOf(state, u) : undefined;
  if (!spec || !pet || !liesAsCover(pet)) return null;
  const dx = pet.x - u.x;
  const dz = pet.z - u.z;
  const d = Math.hypot(dx, dz);
  if (d > spec.reach || Math.hypot(u.aim.x - pet.x, u.aim.z - pet.z) > spec.snap) return null;
  const length = d - u.radius - pet.radius - CONTACT_GAP;
  if (length < MIN_SLIDE) return null;
  const speed = a.maxRange / a.duration;
  const total = length / speed;
  return { vx: (dx / d) * speed, vz: (dz / d) * speed, time: total, total };
}

/** Meters left between two bodies set against each other, and the least slide worth starting: numerical tolerances. */
const CONTACT_GAP = 0.05;
const MIN_SLIDE = 0.3;

/** Velocity and duration for ground dashes (`dash`, `scurry` and `roll`) aimed at `u.aim` within `[minRange, maxRange]`. */
export function dashVector(
  state: MatchState,
  u: ChampionUnit,
  minRange: number,
  maxRange: number,
  duration: number,
  /** A charged dash's own length (ChargeSpec); the cursor then gives only the direction. */
  length?: number,
): { vx: number; vz: number; total: number } {
  const p = length === undefined ? reach(state, u, u.aim, maxRange) : u.aim;
  let dx = p.x - u.x;
  let dz = p.z - u.z;
  let d = Math.hypot(dx, dz);
  if (d < 0.2) {
    dx = Math.sin(u.face);
    dz = Math.cos(u.face);
    d = 1;
  }
  const dist = length ?? Math.max(minRange, Math.min(maxRange, d));
  const speed = maxRange / duration;
  return { vx: (dx / d) * speed, vz: (dz / d) * speed, total: dist / speed };
}

/** What an ability is charged by holding its key, if it is (ChargeSpec): a charge (dash) can be, and a drawn shot (ShotCharge). */
export const chargeOf = (a: Ability): ChargeSpec | undefined => (a.kind === "dash" || a.kind === "projectile" ? a.charge : a.kind === "groundAoe" ? a.allies?.bloom : undefined);

/** How far a charged move goes for the share of its charge held. */
export const chargedLength = (minRange: number, maxRange: number, share: number): number => minRange + (maxRange - minRange) * Math.max(0, Math.min(1, share));

/**
 * How far a held ability reaches for the share of its charge held (a charge's path, a drawn shot's flight), or
 * undefined for one that is not held. What it does and what its wind-up's telegraph shows read this one rule.
 */
export function chargedReach(a: Ability, share: number): number | undefined {
  if (a.kind === "dash") return a.charge ? chargedLength(a.minRange, a.maxRange, share) : undefined;
  if (a.kind === "projectile") return a.charge ? chargedLength(a.charge.range.min, a.range, share) : undefined;
  return undefined;
}

/** Where a charge being wound up stands now (0..1): what the wind-up's telegraph and a bot read. 1 for a wind-up that is not charged. */
export function castChargeShare(state: MatchState, u: ChampionUnit): number {
  const c = u.cast;
  const a = c ? abilityOf(u, c.slot) : undefined;
  const spec = a ? chargeOf(a) : undefined;
  return c?.charge && spec ? chargeShareOf(c.charge, spec.time) : 1;
}

/**
 * Seconds until a wind-up fires, as far as anyone can tell now: its time left, and for a charge still held, at least
 * what is left of its full charge (it may be let go sooner). `cast.time` alone runs below 0 while a charge is held.
 */
export function castTimeLeft(u: ChampionUnit): number {
  const c = u.cast;
  if (!c) return 0;
  const a = c.charge && !c.charge.released ? abilityOf(u, c.slot) : undefined;
  const spec = a ? chargeOf(a) : undefined;
  return Math.max(0, c.time, spec && c.charge ? spec.time - c.charge.held : 0);
}

/**
 * How full a wind-up is (0..1), for the interface: a charged one shows its charge (how far it will go), any other the
 * share of its wind-up gone by.
 */
export function castProgress(state: MatchState, u: ChampionUnit): number {
  const c = u.cast;
  if (!c) return 0;
  if (c.charge) return castChargeShare(state, u);
  return c.total > 0 ? Math.max(0, Math.min(1, 1 - c.time / c.total)) : 1;
}

/** What is left of a wave `d` meters from its middle (NovaAbility.wave.falloff): 1 close by, `min` at its edge. */
function waveShare(a: AbilityOf<"nova">, d: number): number {
  const f = a.wave?.falloff;
  if (!f) return 1;
  return 1 - (1 - f.min) * Math.max(0, Math.min(1, (d - f.from) / Math.max(a.radius - f.from, 1e-6)));
}

/** A blow at `share` of itself: its damage, and how long each of its statuses lasts. */
const lessened = (onHit: OnHit, share: number): OnHit =>
  share >= 1 ? onHit : { ...onHit, damage: onHit.damage * share, ...(onHit.status ? { status: onHit.status.map((s) => ({ ...s, duration: s.duration * share })) } : {}) };

/** A released wave stays where it began and crosses each target once, even if the caster moves. */
export function advanceDawn(ctx: Ctx, u: ChampionUnit): void {
  const w = u.dawn;
  const a = abilityOf(u, "ultimate");
  if (!w || a?.kind !== "nova" || !a.wave) return;
  w.elapsed = Math.min(w.elapsed + ctx.dt, a.wave.duration);
  const radius = a.radius * w.elapsed / a.wave.duration;
  for (const t of hittables(ctx, u.team)) {
    const id = t === "orb" ? -1 : t.id;
    const p = targetPos(ctx, t);
    const d = Math.hypot(p.x - w.x, p.z - w.z);
    if (w.touched.includes(id) || d > radius + p.radius * rules.areaBodyFactor) continue;
    w.touched.push(id);
    applyOnHit(ctx, t, lessened(a.onHit, waveShare(a, d)), u, w.x, w.z, { ability: a.id });
  }
  if (w.elapsed >= a.wave.duration) {
    damageStructuresInArea(ctx, w.x, w.z, a.radius, (d) => a.onHit.damage * waveShare(a, d), u);
    if (a.cratePush) pushCrates(ctx, w.x, w.z, a.radius, a.cratePush, u);
    delete u.dawn;
  }
}
