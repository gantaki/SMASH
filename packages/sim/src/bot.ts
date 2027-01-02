// Bot AI. Bots play through the same PlayerInput as humans: no cheating, same cooldowns and wind-ups.
// Movement comes from the champion's BotProfile; ability usage is decided per ability *kind*,
// so a new champion built from existing kinds gets a working bot for free.

import {
  ABILITY_SLOTS,
  COOLDOWN_SLOTS,
  OBSTACLES,
  STATUSES,
  STATUS_IDS,
  arena,
  botDifficulty,
  getChampion,
  rules,
  type Ability,
  type AbilitySlot,
  type BotDifficultyConfig,
  type CompanionDef,
} from "@smash/content";
import { abilityOf, canAct, castChargeShare, castTimeLeft, chargeOf, chargedLength, companionPushOf, effigyVictim, isReady, kitAbility } from "./abilities.ts";
import { breakable, shoveDistance } from "./combat.ts";
import { shoveOutcome } from "./preview.ts";
import { shoveImpacts } from "./solids.ts";
import { possessedBy } from "./possess.ts";
import { powerReady, abilityBlocked, blocked, doomOf, hasStatus, inBlockArc, isMobility, litDistance, statusTime } from "./status.ts";
import type { Ctx } from "./context.ts";
import { inJar } from "./jar.ts";
import { outsideZone, riftDanger } from "./hazards.ts";
import { casterIsThere, lyingWeapon } from "./projectiles.ts";
import { blocker, clearLine, hitsSolid, obstaclePenetration, polylineDistance } from "./geometry.ts";
import { seamPath } from "./stitch.ts";
import { TAU, segmentDistance, type Vec2 } from "./math.ts";
import { bloodMax } from "./blood.ts";
import { tonesOf } from "./melody.ts";
import { essenceUseful, shardUseful } from "./objectives.ts";
import { arenaOf, arenaShape, wallDistance } from "./floor.ts";
import { daisRadius, gateOf, portalsOf } from "./surfaces.ts";
import { seenBy, visibleTo } from "./vision.ts";
import { leapReach, perchable } from "./perch.ts";
import { pressTarget } from "./press.ts";
import { burstOf, coverSpot, escapeSpot, isMelee, isOpen, kiteWay, pickFoe, readyShove, slamSide, takeStance, temperOf, trickShot } from "./botMind.ts";
import { champions, companionOf, lanternCharges, doublesOf, emptyInput, isDouble, liesAsCover, onField, isEffigy, unitById, type BotState, type ChampionUnit, type CompanionUnit, type Gate, type MatchState, type Obstacle, type PlayerInput, type Unit } from "./state.ts";

const EDGE_MARGIN = 3.5;
/** Room a bot keeps from where the Press's walls are about to come (press.ts), past the wall's own margin. */
const PRESS_MARGIN = 0.8;
/** A dash through bodies ends this far past the enemy (meters). */
const PASS_BEYOND = 1.4;
/** A disc that takes a share of its side's hurt is set this far ahead of the bot (meters), once the enemy is this near. */
const SUN_AHEAD = 1.5;
const SUN_NEAR = 7;
/** A lunge into a body goes at an enemy this much inside its reach (meters), or out of trouble into a friend when hurt this far (a share of health). */
const LUNGE_SHORT = 1;
const LUNGE_HURT = 0.45;
/** A friend this near the enemy is worth walking them to. */
const PUPPET_FRIEND = 9;
/** Inside an enemy the bot picks a way out this far behind them, seen from where it came (meters): past them, off their aim. */
const OUT_AWAY = 5;
/** A heal paid for in blood is made with this many charges short at most, unless a friend is below this share of health. */
const BLOOD_SHORT = 1;
const BLOOD_DIRE = 0.35;
/** An enemy this near can be hit while a vein holds; and the bot ties itself when it is owed this many times what its friend is. */
const VEIN_ENEMY = 10;
const VEIN_SELF = 0.6;
/** How deep inside a slow circle round itself the enemy has to stand, as a share of its radius. */
const RITE_INSIDE = 0.55;
/** It goes into its bat with the enemy this near the bat; in it: how near the enemy it flies, and it gets out when the bat has less than this share of its health. */
const BAT_NEAR = 6;
const BAT_CLOSE = 4.5;
const BAT_FAR = 8;
const BAT_SPENT = 0.25;
/** A boulder the bot charges rolls this far past the enemy it was sent at (meters). */
const ROLL_OVERSHOOT = 1.5;
/** How near the point a held slide was aimed at the bot lets go (numerical: it moves a step a tick). */
const SLIDE_SLACK = 0.4;
/** How far off the circle its companion would be swung round on (bent as far as it bends) the enemy may stand for the bot to hook it (metres: their bodies). */
const FLING_SLACK = 1;
/** Slack on a charge's planned share (numerical: the hold grows a tick at a time). */
const CHARGE_SLACK = 0.02;
const OBSTACLE_MARGIN = 1.1;
const RIFT_MARGIN = 1.3;
/** How far clear of a portal's ring a bot keeps, beyond its own radius. */
const PORTAL_MARGIN = 0.6;
const AIM_ERROR_SCALE = 0.22;
/** A blast that only shields its caster is raised against a shot about to land this often (of the shots it sees coming). */
const NOVA_SHIELD_CHANCE = 0.35;
const DEG = Math.PI / 180;
const CANCEL_SLACK = 0.6;
/** Knocking its companion on: how far inside the blow's reach it must lie, and how well bot, companion and enemy must line up (cosine). */
const PUSH_REACH_SLACK = 0.3;
/** How much further than a shove's distance a bot still counts a wall as behind its target: the target is walking. */
const WALL_BEHIND_SLACK = 0.3;

/**
 * True if `target`, knocked straight away from `from` by `dist` meters, would be slammed: the shove's own forecast
 * (shoveOutcome: the same path, the same solids), a little further than the distance. The light already on the target
 * counts (its meters and whether they make the shove strong); adrift and the floor do not. Wood (a bump) and a bumper do
 * not count, and a weak shove slams nobody, wall or no wall (rules.impact.minShove). `carried`: what carries or throws
 * the body (a charge's carry, a throw over the bot), which is strong whatever its distance.
 */
export function wallBehind(state: MatchState, from: Vec2, target: Unit, dist: number, carried = false): boolean {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const d = Math.hypot(dx, dz) || 1;
  const reach = carried ? dist : litDistance(target, dist);
  return shoveImpacts(reach, carried) && shoveOutcome(state, target, dx / d, dz / d, reach + WALL_BEHIND_SLACK, true).slam;
}

/** A shove is worth as much into fire or out of the zone as into a wall: this far round a rift counts, and one about to erupt within this many seconds. */
const FIRE_PAD = 0.3;
const FIRE_SOON = 0.4;

/** True if a shove of `target` straight away from `from` ends badly for it: a slam (`wallBehind`), a burning rift, or outside sudden death's zone. */
function badLanding(state: MatchState, from: Vec2, target: Unit, dist: number, carried = false): boolean {
  if (wallBehind(state, from, target, dist, carried)) return true;
  if (!state.rifts.length && !state.suddenDeath.active) return false;
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const d = Math.hypot(dx, dz) || 1;
  const end = shoveOutcome(state, target, dx / d, dz / d, dist, carried);
  if (outsideZone(state, end.x, end.z) && !outsideZone(state, target.x, target.z)) return true;
  return !!riftDanger(state, end.x, end.z, FIRE_PAD, FIRE_SOON);
}
const PUSH_ALIGN = 0.94;
const CANCEL_RATE = 12;
/** Energy above which a bot stops paying for companion commands and saves for the ultimate. */
const COMMAND_ENERGY_CAP = 60;
/** Energy above which a bot pays for an EX version only when it buys a slam. */
const EX_ENERGY_CAP = 60;
/** Meters past the enemy a bot throws a weapon that comes back (ProjectileSpec.thrown): it returns through them. */
const THROW_PAST = 1.5;
/** Further than this from the enemy, a bristle stance is raised in its EX version (its answer reaches). */
const EX_BRISTLE_RANGE = 4.5;
/** An EX blink arrives this far short of touching the enemy. */
const EX_BLINK_GAP = 0.5;
/** A veil is raised some way off: the enemy counts as in front of a wall with this much to spare on the ambush's shove. */
const EX_VEIL_SLACK = 1.5;
/** An EX burst round the bot is pressed with the enemy this far inside its reach: it has a wind-up to walk out in. */
const EX_NOVA_SLACK = 0.5;
/** Fog of war: an enemy out of sight for this long gives itself away by sound, and the bot learns where it is now. */
const HEARING = 2.5;
/** How hard a bot outside the dais leans toward it (rules.energy.center): enough to drift there while it fights, not to walk off a fight. */
const CENTER_PULL = 0.4;
/**
 * A bot goes for a shard it can use from this close, and only while it is out of the fight: the enemy out of sight,
 * or further than `SHARD_SAFE` and than the bot's own reach (`SHARD_DISENGAGED` past its keep range). Badly hurt
 * (below `SHARD_HURT` of its health) it leaves a fight for a health shard once the enemy is `SHARD_SAFE` away.
 * On its way it walks at the shard (`SHARD_PULL`) and what else it wanted only nudges it (`SHARD_REST`). A fallen
 * team-mate's essence (rules.essence) is a shard of health to it, whatever energy it holds besides.
 */
const SHARD_REACH = 8;
const SHARD_SAFE = 5;
/** ...and a melee bot on its way to an enemy it sees only from this close. */
const SHARD_NEAR = 3.5;
const SHARD_DISENGAGED = 1.5;
const SHARD_HURT = 0.4;
const SHARD_PULL = 2;
const SHARD_REST = 0.25;
/** Going round what stands between a bot and a shard: how far clear of its end or its side the bot aims, beyond its own radius. */
const ROUND_CLEARANCE = 0.8;
/** How many times what is found in the way joins what is gone round (wayTo), and how close to a turn a bot has made it. */
const WAY_ROUNDS = 4;
const WAY_NEAR = 0.25;
/** Room a body wants beside it in a gap it is to walk through, and how long it walks to a turn at most before it looks for the way again (s). */
const WAY_SLACK = 0.1;
const WAY_KEEP = 1.5;
/** How hard a ranged bot heads round what hides the enemy: over its lean toward the dais and off whatever it brushes. */
const ROUND_PULL = 2.5;
/** A shot with a wind-up at least this long is a heavy one to line up: fired eagerly at an enemy who cannot step aside. */
const SLOW_SHOT = 0.7;
/** A drum is unloaded at once (a blast that shoves hardest up close) from this close, with at least this many rounds in it. */
const UNLOAD_RANGE = 3.6;
const UNLOAD_ROUNDS = 2;
/** A fan that does not shove is a shotgun: worth its quarter of the bar from this close, where most of it lands. */
const SHOTGUN_RANGE = 5;
/** Meters: a shot that holds (a net or a root) is loosed eagerly at an enemy this close, coming in. */
const NET_RANGE = 5;
/**
 * A sleeping enemy is not woken by a stray hit: the bot holds its blows until the sleep is about to end anyway (this
 * many seconds left), or until a shove would throw the sleeper into something solid.
 */
const WAKE_SLACK = 0.3;
/** A lantern goes between the bot and an ally this close; alone, this far behind the bot, away from the enemy. */
const LANTERN_ALLY_RANGE = 7;
const LANTERN_BEHIND = 1.5;
/**
 * How often, of the ticks it could, a bot feeds a fresh lantern with the enemy near (it would rather shoot them). With
 * a basic shot thrown nearly standing the enemy is seldom out of reach, and at 0.5 the bot fed in none of sixteen test
 * matches.
 */
const LANTERN_FRESH_FEED = 0.8;
/** A channel that heals is worth the whole bar when someone of its side inside it could take back this much health (heal cap). */
const VIGIL_WORTH = 20;
/**
 * A heal that has to be landed (GroundAoeAbility.allies) is thrown at a friend, the bot included, who could take back
 * at least this share of it (heal cap): a charge is not spent on a scratch.
 */
const LANDED_HEAL_SHARE = 0.75;
/** A channel that ends in a sleep is started with the enemy this many meters inside its edge. */
const VIGIL_DEEP = 2.5;
/** A shield the cursor puts on a friend (BuffAbility.target) goes on one with an enemy this close (meters), when it is hurt. */
const SHIELD_THREAT = 3.5;
/** ...and hurt means below this share of its health. */
const SHIELD_HURT = 0.8;
/** A double is sent this far out to the side of the enemy. */
const DOUBLE_FLANK = 4;
/** A split double (a step to either side, across the aim): the bot splits facing the enemy, once it is this close. */
const DOUBLE_SPLIT_RANGE = 10;
/**
 * A mouth (Champion.mouth). An open maw is turned to a shot this many seconds before it lands (it is up at once), and
 * to a swing this long before it falls.
 */
const MAW_LEAD = 0.45;
const MAW_SWING = 0.35;
/** A leap that takes its allies along, alone: a way out with its shield when the bot is below this share of its health with an enemy this close. */
const HITCH_ESCAPE_HEALTH = 0.6;
const HITCH_ESCAPE_RANGE = 4;
/** An ally below this share of its health with an enemy this close is taken out of the fight with the tongue. */
const RESCUE_HEALTH = 0.35;
const RESCUE_THREAT = 5;
/** With an ally in its mouth the bot leaps away from an enemy closer than this, then spits the ally out on the far side. */
const RESCUE_LEAP = 6;
/** A rider is sent to whoever of its side was hit within this many seconds. */
const RIDE_AFTER_HIT = 1;
/** Its own rider is licked off and spat at an enemy within this range, when the bot itself has not been hit for a second. */
const BUBBLE_RANGE = 8;
/** Full of a Big Gulp: the ways out tried all round for one that ends in something solid, and how long it holds them first (ticks of damage). */
const GULP_DIRECTIONS = 16;
const GULP_HOLD_TICKS = 2;
/** Its own candle over the enemy is set off at once by a shot that snuffs it (OnHit.snuffsDoom) when it is fed this many times, or the bot is this hurt. */
const CANDLE_FED = 3;
const CANDLE_HURT = 0.5;
/**
 * A jinx is thrown at an enemy this close whose escape is ready: the button it is most likely to press next. Inside the
 * range a ranged bot keeps (at 5.5 m, under it, the jinx was all but never thrown), short of the jinx's own reach.
 */
const JINX_RANGE = 7.5;
/** A jinx thrown at an enemy in reach whatever their escape: this often (a second). */
const JINX_POKE = 0.3;
/** A short-fused candle is worth its quarter of the bar from this close: little time to find a cleanse before it goes off. */
const SHORT_FUSE_RANGE = 6;
/** A melee bot goes for an effigy from this close. */
const EFFIGY_MELEE_REACH = 4;
/** A dive this close to the bot is sunk under (a charge, a roll, a leap coming down). */
const MELT_REACH = 3.5;
/** Further than this from the enemy, a line to a wall near them (and the leap off it) is worth its button. */
const LINE_MIN = 5;
/** A leap's second press is kept for the way out until this little of its window is left, while the landing's strike is unspent. */
const RECAST_LAST = 0.4;
/** A stake is thrown this far behind the enemy: a wall at their back for the line and the leap, and in their way out. */
const STAKE_BEHIND = 1.5;
/** A jar goes down this far behind the bot; the bot goes into it below this share of its health. */
const JAR_BEHIND = 2;
const JAR_HURT = 0.5;
/** Seconds a bot stays in its jar to heal; it comes out sooner, once a third of that is over, with the enemy this close. */
const JAR_STAY = 1.5;
const JAR_MEET = 3;
/** A wave that thins out with the way (NovaAbility.wave.falloff) is let go at an enemy within this share of its radius. */
const WAVE_NEAR = 0.65;
/** A frenzy (a buff that shuts every other button) is started this close to the enemy, and no further. */
const FRENZY_REACH = 4;
/**
 * A bot with a gate pair of its own: it keeps this far from the ring it left behind (whoever steps into the far one
 * comes out there), sends its companion only from further than `GATE_APART` from the enemy (the two rings are no use
 * side by side), and lays the far ring `GATE_BESIDE` clear of the enemy's side.
 */
const GATE_KEEP = 4;
const GATE_APART = 5;
const GATE_BESIDE = 0.5;
/** A shot aimed through a ring passes this far inside its edge at least (the bot's aim is not exact). */
const GATE_AIM_MARGIN = 0.3;
/** A crease is drawn with the enemy at least this far from the bot, so that the line lies between them. */
const FOLD_NEAR = 1;
/** A fork goes on an ally this close; alone, in front of the bot toward the enemy, this far at least and inside its own hum. */
const FORK_ALLY_RANGE = 7;
const FORK_MIN = 1.5;
const FORK_SHORT = 2;
const FORK_HUM_SLACK = 0.5;
/** A button is worth giving back (an encore) with more than this many seconds of cooldown left on it. */
const ENCORE_WORTH = 3;
/** A cooldown counts toward a buff that runs cooldowns faster with more than this many seconds left on it; that many of them make it worth its quarter of the bar. */
const TEMPO_WORTH = 2;
const TEMPO_BUTTONS = 2;
/** A grab is started with the enemy this far inside its reach: they move during the wind-up. */
const GRAB_SLACK = 0.5;
/** A catch held overhead is aimed along the best of this many directions. */
const THROW_AIMS = 16;
/** A melee enemy this close to a ranged bot, on its way in, is answered with whatever holds or moves them. */
const PEEL_RANGE = 6;
/** How much readier a bot is to press its buttons: going for the kill, at an enemy with nothing left to answer with, and backing off. */
const URGE = { finish: 2.2, open: 1.5, backOff: 0.6 } as const;
/** A dive at an enemy who still has a way out waits for it to be spent: how eager it is meanwhile (the least and the most patient bot). */
const DIVE_WAIT: readonly [number, number] = [1, 0.35];
/** ...and how eager at one who cannot get away: slowed, held, in a wind-up, or out of escapes. */
const DIVE_NOW = 4;
/** A chasing bot cuts the corner: it walks to where the enemy will be in at most this many seconds. */
const CUT_OFF = 0.6;
/** A basic swing wound up in at most this long (seconds) is quick. */
const QUICK_SWING = 0.4;
/** Up close the bot is waiting for the blow: the share of its reaction time it needs to answer one. */
const EXPECTED = 0.2;
/** Feints: wind-ups at least this long, from at least this far, called off with this share of it left; how often, and the rest after one (seconds). */
const FEINT = { castTime: 0.45, range: 4, left: 0.35, chance: 0.35, rest: 7 } as const;
/** In the countdown and after a round a bot shifts about as a player does with nothing to do: seconds between changes of mind. */
const IDLE_SHIFT: readonly [number, number] = [0.25, 1.1];
/** Slots tried for offence, most valuable first. */
const OFFENCE_ORDER: readonly AbilitySlot[] = ["ultimate", "e", "q", "secondary", "mobility", "primary"];

interface Target {
  /** A unit's id, when the target is a unit: the enemy the bot tracks is led by the velocity the bot has made out. */
  id?: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
}

/** Places to turn at when walking round `o`, `clear` metres off its sides: past a wall's corners, or all round a pillar. */
function turnsRound(o: Obstacle, clear: number): Vec2[] {
  if (o.shape === "box") {
    const co = Math.cos(o.rot);
    const si = Math.sin(o.rot);
    const along = o.halfWidth + clear;
    const across = o.halfDepth + clear;
    return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, c]) => ({ x: o.x + a! * along * co - c! * across * si, z: o.z + a! * along * si + c! * across * co }));
  }
  // The corners of an octagon whose sides clear it.
  const r = (o.radius + clear) / Math.cos(Math.PI / 8);
  return Array.from({ length: 8 }, (_, k) => ({ x: o.x + Math.sin((k * TAU) / 8) * r, z: o.z + Math.cos((k * TAU) / 8) * r }));
}

/**
 * Where to walk to get to `goal`: straight at it when nothing stands in the way, otherwise at the first turn of the
 * shortest way round what does. Several things that stand together (the Mill Quay's guardian and its two hedges) are gone
 * round as one: whatever is found in the way of going round the first joins it. No way found: straight on.
 */
export function wayTo(state: MatchState, from: ChampionUnit, goal: Vec2): Vec2 {
  const body = from.radius + WAY_SLACK;
  const touches = (o: Obstacle, at: Vec2): boolean => !!obstaclePenetration(o, at.x, at.z, body);
  /** What stands in the way of a body walking from `a` to `b`; one it stands against already, at either end, is only brushed. */
  const between = (a: Vec2, b: Vec2): Obstacle | null => {
    const o = blocker(state, a, b, undefined, true);
    if (o) return o;
    const wide = blocker(state, a, b, body, true);
    return wide && !touches(wide, a) && !touches(wide, b) ? wide : null;
  };
  const first = between(from, goal);
  if (!first) return goal;
  const shape = arenaShape(state);
  const inWay = new Set<Obstacle>([first]);
  for (let round = 0; round < WAY_ROUNDS; round++) {
    const met = new Set<Obstacle>();
    const nodes: { at: Vec2; cost: number; turn: Vec2; done: boolean }[] = [];
    for (const o of inWay) {
      for (const at of turnsRound(o, from.radius + ROUND_CLEARANCE)) {
        if (wallDistance(shape, at.x, at.z).distance <= arena.wallMargin + from.radius) continue;
        const taken = state.obstacles.find((q) => q.alive && !OBSTACLES[q.kind].groundOnly && obstaclePenetration(q, at.x, at.z, from.radius));
        if (taken) met.add(taken);
        else if (Math.hypot(at.x - from.x, at.z - from.z) > WAY_NEAR) nodes.push({ at, cost: Infinity, turn: at, done: false });
      }
    }
    /** Nothing in the way of walking from `a` to `b`; whatever is, is remembered. */
    const open = (a: Vec2, b: Vec2): boolean => {
      const o = between(a, b);
      if (o) met.add(o);
      return !o;
    };
    for (const n of nodes) if (open(from, n.at)) n.cost = Math.hypot(n.at.x - from.x, n.at.z - from.z);
    // Dijkstra: the nearest turn first, each step remembering the first turn of its way.
    let best: Vec2 | null = null;
    let bestCost = Infinity;
    for (;;) {
      const n = nodes.reduce<(typeof nodes)[number] | null>((a, q) => (!q.done && q.cost < (a?.cost ?? bestCost) ? q : a), null);
      if (!n) break;
      n.done = true;
      const end = n.cost + Math.hypot(goal.x - n.at.x, goal.z - n.at.z);
      if (end < bestCost && open(n.at, goal)) {
        best = n.turn;
        bestCost = end;
      }
      for (const q of nodes) {
        const cost = n.cost + Math.hypot(q.at.x - n.at.x, q.at.z - n.at.z);
        if (q.done || cost >= q.cost || cost >= bestCost || !open(n.at, q.at)) continue;
        q.cost = cost;
        q.turn = n.turn;
      }
    }
    if (best) return best;
    const known = inWay.size;
    for (const o of met) inWay.add(o);
    if (inWay.size === known) break;
  }
  return goal;
}

function findSlot(b: ChampionUnit, pred: (a: Ability) => boolean): AbilitySlot | null {
  for (const s of ABILITY_SLOTS) {
    const a = kitAbility(b, s);
    if (a && pred(a) && isReady(b, s)) return s;
  }
  return null;
}

/**
 * Where `t` will be in `time` seconds, as far as the bot leads it, with no aim error: for a friend, who is not trying
 * to be missed (a heal thrown at them lands round them anyway).
 */
function leadPoint(D: BotDifficultyConfig, t: Target, time: number): Vec2 {
  return { x: t.x + t.vx * time * D.lead, z: t.z + t.vz * time * D.lead };
}

/**
 * Aim point leading the target by `time` seconds, with the bot's current aim error. The enemy the bot tracks is led by
 * the velocity the bot has made out of its walk (`trackEnemy`), not by the one it has this tick: a turn is seen late.
 */
function leadAim(b: ChampionUnit, ai: BotState, D: BotDifficultyConfig, t: Target, time: number): Vec2 {
  const tracked = t.id !== undefined && t.id === ai.trackId;
  // The two velocities only, not a copy of the whole unit: this runs for every shot a bot weighs, every tick.
  const vx = tracked ? ai.trackVx : t.vx;
  const vz = tracked ? ai.trackVz : t.vz;
  const px = t.x + vx * time * D.lead;
  const pz = t.z + vz * time * D.lead;
  const dx = px - b.x;
  const dz = pz - b.z;
  const d = Math.hypot(dx, dz) || 1;
  const e = ai.aimError * d * AIM_ERROR_SCALE;
  return { x: px - (dz / d) * e, z: pz + (dx / d) * e };
}

/**
 * The enemy's walk as the bot makes it out: its velocity followed with a lag of `D.tracking` seconds, so that a bot
 * leads a strafing enemy the way they were going a moment ago and a sudden turn throws its aim off, as it would a
 * player's. A new enemy (or one seen again) is taken as it moves now.
 */
function trackEnemy(ai: BotState, D: BotDifficultyConfig, p: Target & { id: number }, dt: number): void {
  if (ai.trackId !== p.id) {
    ai.trackId = p.id;
    ai.trackVx = p.vx;
    ai.trackVz = p.vz;
    return;
  }
  const k = D.tracking > 0 ? Math.min(1, dt / D.tracking) : 1;
  ai.trackVx += (p.vx - ai.trackVx) * k;
  ai.trackVz += (p.vz - ai.trackVz) * k;
}

/** Seconds from pressing the button to the effect reaching a target `dist` away. */
function timeToHit(a: Ability, dist: number, castScale: number, speedScale: number): number {
  const cast = (a.castTime ?? 0) * castScale;
  switch (a.kind) {
    case "projectile":
    case "encore":
      return cast + dist / (a.speed * speedScale);
    case "groundAoe":
      return cast + a.delay;
    case "leap":
      return cast + a.duration;
    case "dash":
    case "scurry":
      return cast + (dist / a.maxRange) * a.duration;
    case "roll":
      return a.windup * castScale + (dist / a.maxRange) * a.duration;
    default:
      return cast;
  }
}

/**
 * Where to aim a shot of `range` so that it goes into one ring of the gate pair and comes out of the other at `t`:
 * at the target's image on this side of the pair (the target moved back by what the pair moves a traveller), when
 * the straight line to that image runs through the ring before it gets there and nothing stands on either leg.
 * `dx`, `dz`: the way the shot flies (before and after the pair). Null when there is no such line.
 */
function throughGate(state: MatchState, b: ChampionUnit, t: Target, pair: Gate, range: number): { aim: Vec2; dx: number; dz: number; length: number } | null {
  for (const [from, to] of [
    [pair.b, pair.a],
    [pair.a, pair.b],
  ] as const) {
    const ox = to.x - from.x;
    const oz = to.z - from.z;
    const ix = t.x - ox;
    const iz = t.z - oz;
    const length = Math.hypot(ix - b.x, iz - b.z);
    if (length < 0.5 || length > range) continue;
    const dx = (ix - b.x) / length;
    const dz = (iz - b.z) / length;
    // Where the line passes nearest the ring's middle, and where it enters the ring before that.
    const mid = (from.x - b.x) * dx + (from.z - b.z) * dz;
    const off = Math.hypot(b.x + dx * mid - from.x, b.z + dz * mid - from.z);
    const r = pair.radius - GATE_AIM_MARGIN;
    if (off >= r) continue;
    const enter = mid - Math.sqrt(r * r - off * off);
    if (enter <= 0 || enter >= length) continue;
    const entry = { x: b.x + dx * enter, z: b.z + dz * enter };
    if (!clearLine(state, b, entry) || !clearLine(state, { x: entry.x + ox, z: entry.z + oz }, t)) continue;
    return { aim: { x: ix, z: iz }, dx, dz, length };
  }
  return null;
}

/**
 * Where to throw a line that reels the bot in (ProjectileAbility.tether) so that a leap from the perch reaches the
 * enemy: the nearest point of a tall obstacle (a stake among them) the line would meet first, within
 * `jump` meters of the enemy and nearer to them than the bot is. Null when there is no such wall.
 */
function lineSpot(state: MatchState, b: ChampionUnit, p: Vec2, range: number, jump: number): Vec2 | null {
  const d = Math.hypot(p.x - b.x, p.z - b.z);
  const pick: { at: Vec2 | null } = { at: null };
  let bestD = Math.min(jump, d - 1.5);
  const consider = (at: Vec2, free: boolean) => {
    const far = Math.hypot(at.x - p.x, at.z - p.z);
    if (far >= bestD || Math.hypot(at.x - b.x, at.z - b.z) > range - 0.5 || !free) return;
    bestD = far;
    pick.at = at;
  };
  for (const o of state.obstacles) {
    // Only what is tall takes the line (`perchable`).
    if (!perchable(o)) continue;
    // The point of it nearest to the enemy.
    let at: Vec2 = { x: o.x, z: o.z };
    if (o.shape === "box") {
      const co = Math.cos(o.rot);
      const si = Math.sin(o.rot);
      const lx = Math.max(-o.halfWidth, Math.min(o.halfWidth, (p.x - o.x) * co + (p.z - o.z) * si));
      const lz = Math.max(-o.halfDepth, Math.min(o.halfDepth, -(p.x - o.x) * si + (p.z - o.z) * co));
      at = { x: o.x + lx * co - lz * si, z: o.z + lx * si + lz * co };
    }
    // A hedge lets shots through (`blocker` skips it) but catches the line: free if nothing else stands before it.
    const first = blocker(state, b, at);
    consider(at, first === o || (!first && !!OBSTACLES[o.kind].shotsPass));
  }
  return pick.at;
}

/**
 * Where to throw a catch held overhead (HeaveAbility): the direction in which the throw runs into something solid
 * soonest (`shoveOutcome`), or, with nothing in reach, toward the nearest stretch of the arena wall.
 */
function throwAim(state: MatchState, b: ChampionUnit, held: Unit, distance: number): Vec2 {
  let best: Vec2 | null = null;
  let bestRun = Infinity;
  for (let k = 0; k < THROW_AIMS; k++) {
    const ang = (k / THROW_AIMS) * Math.PI * 2;
    const dx = Math.sin(ang);
    const dz = Math.cos(ang);
    const out = shoveOutcome(state, held, dx, dz, distance);
    const run = Math.hypot(out.x - held.x, out.z - held.z);
    if (out.slam && run < bestRun) {
      bestRun = run;
      best = { x: b.x + dx * distance, z: b.z + dz * distance };
    }
  }
  if (best) return best;
  const wall = wallDistance(arenaShape(state), b.x, b.z);
  return { x: b.x - wall.nx * distance, z: b.z - wall.nz * distance };
}

/** A structure the bot cannot shoot down stands in the way (anything but a crate or a raised wall). */
const walledOff = (o: Obstacle | null): boolean => !!o && !breakable(o);

/**
 * What a bot does this tick: its choices (`decide`), then the keys it holds to charge (ChargeSpec), as a player would:
 * pressed, then held until the charge is as long as the move it planned.
 */
export function botInput(ctx: Ctx, b: ChampionUnit): PlayerInput {
  // What this bot sees, asked once a unit while it decides: nothing it decides moves a unit (the input is applied after).
  seen = new Map();
  try {
    return choose(ctx, b);
  } finally {
    seen = null;
  }
}

/** Whether the deciding bot sees `u`, remembered for the rest of its decision (`botInput`). */
let seen: Map<number, boolean> | null = null;
function botSees(state: MatchState, b: ChampionUnit, u: Unit): boolean {
  if (!seen) return seenBy(state, b, u);
  let v = seen.get(u.id);
  if (v === undefined) seen.set(u.id, (v = seenBy(state, b, u)));
  return v;
}

function choose(ctx: Ctx, b: ChampionUnit): PlayerInput {
  const input = decide(ctx, b);
  holdUnderJinx(ctx, b, input);
  holdAgainstParry(ctx, b, input);
  holdCharges(ctx.state, b, input);
  planFeint(ctx, b, input);
  // In a fake-out stance with no double to have been, it would step toward its aim when struck: it looks away from
  // what it was aiming at (the enemy) and holds its blows until the stance is over.
  if (b.fakeOut && !b.cast && doublesOf(ctx.state, b).every((c) => c.echo <= 0)) {
    input.press = [];
    input.ex = [];
    input.aim = { x: 2 * b.x - input.aim.x, z: 2 * b.z - input.aim.z };
  }
  return input;
}

/**
 * A heavy blow about to be wound up is now and then only for show: called off before it goes, against an enemy who
 * still has something to spend on it (a dodge, a parry). It costs the bot the wind-up and nothing else.
 */
function planFeint(ctx: Ctx, b: ChampionUnit, input: PlayerInput): void {
  const ai = ctx.state.bots[b.slot];
  const slot = input.press[0];
  if (!ai || !slot || b.cast) return;
  ai.feint = false;
  const a = kitAbility(b, slot, input.ex.includes(slot));
  if (slot === "primary" || slot === "ultimate" || !a || a.kind !== "projectile" || a.charge || (a.castTime ?? 0) < FEINT.castTime) return;
  const foe = unitById(ctx.state, ai.foe);
  if (foe?.kind !== "champion" || ai.feintRest > 0 || b.cancelLock > 0 || ai.stance === "finish" || isOpen(foe)) return;
  if (Math.hypot(foe.x - b.x, foe.z - b.z) < FEINT.range || !botSees(ctx.state, b, foe)) return;
  const D = botDifficulty[ctx.state.config.players[b.slot]!.difficulty ?? "normal"];
  if (ctx.rng.next() >= FEINT.chance * D.wit * temperOf(ctx.state, b.slot).guile) return;
  ai.feint = true;
  ai.feintRest = FEINT.rest;
}

/** Nothing to fight yet, or no longer: shifting about on the spot, as a player waiting for the count does. */
function idle(ctx: Ctx, b: ChampionUnit, ai: BotState, input: PlayerInput): PlayerInput {
  if (ctx.state.phase === "matchEnd") return input;
  ai.strafeTime -= ctx.dt;
  if (ai.strafeTime <= 0) {
    ai.strafeTime = ctx.rng.range(...IDLE_SHIFT);
    const angle = ctx.rng.range(0, TAU);
    // Standing still half of the time.
    const goes = ctx.rng.next() < 0.5 ? 1 : 0;
    ai.kiteX = Math.sin(angle) * goes;
    ai.kiteZ = Math.cos(angle) * goes;
  }
  input.move = { x: ai.kiteX, z: ai.kiteZ };
  return input;
}

/**
 * Jinxed (status `jinx`): the next ability the bot starts is lost. Whether it sees that in time is rolled once a jinx,
 * the likelier the harder the bot; one that does keeps to its basic attack until the jinx is off.
 */
function holdUnderJinx(ctx: Ctx, b: ChampionUnit, input: PlayerInput): void {
  const ai = ctx.state.bots[b.slot];
  if (!ai) return;
  if (!hasStatus(b, "jinx")) {
    ai.jinxSeen = ai.jinxHold = false;
    return;
  }
  if (!ai.jinxSeen) {
    ai.jinxSeen = true;
    ai.jinxHold = ctx.rng.next() < botDifficulty[ctx.state.config.players[b.slot]!.difficulty ?? "normal"].dodge;
  }
  if (!ai.jinxHold) return;
  input.press = input.press.filter((s) => s === "primary");
  input.ex = input.ex.filter((s) => s === "primary");
}

/** What lands as a direct blow, which a parry or an open maw turns (a ground strike or a landing comes from below). */
const DIRECT_KINDS: ReadonlySet<Ability["kind"]> = new Set(["projectile", "cone", "smash", "dash", "roll", "recoil", "heave", "gulp", "channel", "nova", "spit"]);

/**
 * The nearest enemy holds a parry (`counter`: Backflip, Wax Seal), an open maw or a shield turned to the bot: a person stops swinging into it until
 * it is over. Whether the bot sees it in time is rolled once a stance, the likelier the harder the bot; one that does
 * holds every direct blow (it still moves, and still uses what does not hit the enemy directly).
 */
function holdAgainstParry(ctx: Ctx, b: ChampionUnit, input: PlayerInput): void {
  const ai = ctx.state.bots[b.slot];
  if (!ai) return;
  const foe = champions(ctx.state)
    .filter((c) => c.team !== b.team && onField(c) && botSees(ctx.state, b, c))
    .reduce<ChampionUnit | null>((best, c) => (!best || Math.hypot(c.x - b.x, c.z - b.z) < Math.hypot(best.x - b.x, best.z - b.z) ? c : best), null);
  // A raised shield (BlockAbility) is the same to whoever stands in front of it: nothing goes in.
  if (!foe || !(hasStatus(foe, "counter") || foe.maw || inBlockArc(foe, { from: b }))) {
    ai.parrySeen = ai.parryHold = false;
    return;
  }
  if (!ai.parrySeen) {
    ai.parrySeen = true;
    ai.parryHold = ctx.rng.next() < botDifficulty[ctx.state.config.players[b.slot]!.difficulty ?? "normal"].dodge;
  }
  if (!ai.parryHold) return;
  const direct = (s: AbilitySlot) => {
    const a = kitAbility(b, s, input.ex.includes(s));
    if (!a) return false;
    // Does the line from `from` toward the aim, `length(distance to the aim)` long, meet the enemy (`reach`: what it
    // carries beside it)?
    const meets = (from: Vec2, length: (toward: number) => number, reach: number) => {
      const toward = Math.hypot(input.aim.x - from.x, input.aim.z - from.z);
      const k = length(toward) / (toward || 1);
      return segmentDistance(foe, from, { x: from.x + (input.aim.x - from.x) * k, z: from.z + (input.aim.z - from.z) * k }) < foe.radius + reach;
    };
    // An Encore with an enemy side (EncoreAbility.onEnemy) is a shot into the stance only when its line runs through
    // the enemy; thrown to an ally or the Fork past it, it is still thrown.
    if (a.kind === "encore") return !!a.onEnemy && meets(b, () => a.range, a.radius);
    // A slide that shoves (ScurryAbility.shoves) strikes whom it reaches on the way; one away from the enemy is a way out.
    if (a.kind === "scurry") return (!!a.shoves || !!a.through) && meets(b, (d) => Math.min(Math.max(d, a.minRange), a.maxRange), b.radius);
    // A companion sent rolling with a blow (Rosmar's anchor) strikes whom it meets on its line from where it lies.
    if (a.kind === "companionCommand") {
      const def = getChampion(b.champion).companion;
      const cmd = def?.command;
      if (!def || cmd?.kind !== "roll") return false;
      const pet = companionOf(ctx.state, b);
      return meets(pet && !pet.dead ? pet : b, (d) => Math.min(Math.max(d, cmd.minRange), cmd.maxRange), def.radius);
    }
    return DIRECT_KINDS.has(a.kind);
  };
  input.press = input.press.filter((s) => !direct(s));
  input.ex = input.ex.filter((s) => input.press.includes(s));
}

function holdCharges(state: MatchState, b: ChampionUnit, input: PlayerInput): void {
  const held = new Set(input.held);
  // A charge pressed now is held from the press.
  for (const slot of input.press) {
    const a = kitAbility(b, slot, input.ex.includes(slot));
    if (a && chargeOf(a)) held.add(slot);
    if (a?.kind === "companionCommand" && rollCharge(b)) held.add(slot);
  }
  // A charge wound up: held until it reaches the length the bot aims at (the aim's distance, as before charges).
  const c = b.cast;
  const a = c?.charge && !c.charge.released ? abilityOf(b, c.slot) : undefined;
  // A shot drawn by holding its key (ShotCharge): drawn in full, its hardest and furthest (and only a full draw shoves).
  if (c && a?.kind === "projectile" && a.charge && castChargeShare(state, b) < 1) held.add(c.slot);
  if (c && a?.kind === "groundAoe" && a.allies?.bloom) {
    const bloom = a.allies.bloom;
    // A tap is enough for light wounds. Save the longer cast for a badly hurt ally or a group.
    const missing = champions(state).reduce((sum, t) => t.team === b.team && onField(t)
      && Math.hypot(t.x - input.aim.x, t.z - input.aim.z) <= bloom.radius
      ? sum + Math.min(bloom.heal, t.healCap - t.hp) : sum, 0);
    if (missing >= bloom.heal) held.add(c.slot);
  }
  if (c && a?.kind === "dash" && a.charge) {
    const want = Math.max(a.minRange, Math.min(a.maxRange, Math.hypot(input.aim.x - b.x, input.aim.z - b.z)));
    if (chargedLength(a.minRange, a.maxRange, castChargeShare(state, b)) < want - CHARGE_SLACK * (a.maxRange - a.minRange)) held.add(c.slot);
  }
  // A slide held to go on (ScurryAbility.held): pressed, then held while the point it was aimed at is still ahead.
  for (const slot of input.press) if (kitAbility(b, slot, input.ex.includes(slot))?.kind === "scurry") held.add(slot);
  const S = b.scurry;
  const slide = S ? abilityOf(b, S.slot) : undefined;
  if (S && slide?.kind === "scurry" && slide.held) {
    const speed = Math.hypot(S.vx, S.vz);
    const ahead = speed > 1e-6 ? ((input.aim.x - b.x) * S.vx + (input.aim.z - b.z) * S.vz) / speed : 0;
    if (ahead > SLIDE_SLACK) held.add(S.slot);
  }
  // Its boulder curling up: held until its roll reaches past the nearest enemy.
  const pet = companionOf(state, b);
  const cmd = rollCharge(b);
  if (pet && !pet.dead && pet.chargeHold && !pet.chargeHold.released && cmd) {
    const foes = champions(state).filter((u) => u.team !== b.team && !u.dead);
    const near = foes.reduce<number>((best, u) => Math.min(best, Math.hypot(u.x - pet.x, u.z - pet.z)), Infinity);
    const want = Math.max(cmd.minRange, Math.min(cmd.maxRange, near + ROLL_OVERSHOOT));
    if (pet.travel < want) held.add("companion");
  }
  input.held = [...held];
}

/** The bot's shot that grounds (no blink, leap or dash for a while), when its kit has one ready. */
function groundShot(b: ChampionUnit): Extract<Ability, { kind: "projectile" }> | undefined {
  const slot = findSlot(b, (a) => a.kind === "projectile" && !!a.onHit.status?.some((st) => st.id === "ground"));
  const a = slot ? kitAbility(b, slot) : undefined;
  return a?.kind === "projectile" ? a : undefined;
}

/** The enemy's mobility button is off cooldown: it has a way out of a hook. */
function escapeReady(p: ChampionUnit): boolean {
  const a = kitAbility(p, "mobility");
  return !!a && isMobility(a) && p.cooldowns.mobility <= 0;
}

/** The bot's companion command, when it is a roll charged by the held key. */
function rollCharge(b: ChampionUnit): Extract<CompanionDef["command"], { kind: "roll" }> | undefined {
  const cmd = getChampion(b.champion).companion?.command;
  return cmd?.kind === "roll" && cmd.charge ? cmd : undefined;
}

/**
 * Full of a Big Gulp (GulpAbility), there is one thing left to do: carry them toward something solid and let go that
 * way. Returns the input, or null when the bot is not full of one.
 */
function carryGulp(ctx: Ctx, b: ChampionUnit, input: PlayerInput): PlayerInput | null {
  const { state } = ctx;
  const m = b.mouth;
  const c = m?.content;
  if (!m || c?.kind !== "gulp" || state.phase !== "fight" || b.dead) return null;
  const a = abilityOf(b, c.slot);
  const kb = a?.kind === "gulp" ? a.release.knockback : undefined;
  if (a?.kind !== "gulp" || !kb) return input;
  // A way out that ends in something solid for an enemy it holds, tried all round from where it faces.
  const foe = champions(state).find((t) => t.inside === b.id && t.team !== b.team);
  const own = getChampion(b.champion).stats.radius;
  let out: Vec2 | null = null;
  for (let k = 0; foe && k < GULP_DIRECTIONS && !out; k++) {
    const ang = b.face + ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2 * Math.PI) / GULP_DIRECTIONS;
    const nx = Math.sin(ang);
    const nz = Math.cos(ang);
    // (The body set down in front of it and thrown from there, as letting go does: mouth.ts letGo.)
    if (shoveOutcome(state, { ...foe, x: b.x + nx * (own + foe.radius), z: b.z + nz * (own + foe.radius) }, nx, nz, kb.distance).slam) out = { x: nx, z: nz };
  }
  // None in reach: toward the arena wall, and they are let go that way when the time is up.
  const wall = wallDistance(arenaShape(state), b.x, b.z);
  const way = out ?? { x: -wall.nx, z: -wall.nz };
  input.move = out ? { x: 0, z: 0 } : way;
  input.aim = { x: b.x + way.x * 4, z: b.z + way.z * 4 };
  if (out && m.total - m.time >= a.tickInterval * GULP_HOLD_TICKS) input.press = [c.slot];
  return input;
}

/** A landed heal is aimed at the reachable friend who can recover the most health, even while the enemy is hidden. */
function healAim(ctx: Ctx, b: ChampionUnit, a: Extract<Ability, { kind: "groundAoe" }>, difficulty: BotDifficultyConfig): Vec2 | null {
  if (!a.allies) return null;
  // At once and over time (a regen it leaves).
  const whole = a.allies.heal + (a.allies.status ?? []).reduce((sum, st) => sum + (st.id === "regen" ? (st.amount ?? 0) * st.duration : 0), 0);
  const worth = champions(ctx.state)
    .filter((t) => t.team === b.team && onField(t) && Math.hypot(t.x - b.x, t.z - b.z) < a.maxRange && t.healCap - t.hp >= whole * LANDED_HEAL_SHARE)
    .sort((x, y) => (y.healCap - y.hp) - (x.healCap - x.hp))[0];
  if (!worth || ctx.rng.next() >= ctx.dt * 4 * difficulty.rate) return null;
  return worth === b ? { x: b.x, z: b.z } : leadPoint(difficulty, worth, timeToHit(a, 0, ctx.state.tuning.castTime, ctx.state.tuning.projectileSpeed));
}

/** With no enemy champion to fight, the bot can still heal a friend or break a visible, occupied jar. */
function outOfSight(ctx: Ctx, b: ChampionUnit, input: PlayerInput, jar?: CompanionUnit): PlayerInput {
  const D = botDifficulty[ctx.state.config.players[b.slot]!.difficulty ?? "normal"];
  if (canAct(ctx, b)) {
    for (const slot of OFFENCE_ORDER) {
      const a = kitAbility(b, slot);
      if (a?.kind !== "groundAoe" || !a.allies || !isReady(b, slot) || abilityBlocked(b, slot, a)) continue;
      const aim = healAim(ctx, b, a, D);
      if (aim) return { ...input, press: [slot], aim };
    }
  }
  if (!jar || b.hide || b.inside >= 0) return input;
  const basic = kitAbility(b, "primary");
  const dx = jar.x - b.x;
  const dz = jar.z - b.z;
  const distance = Math.hypot(dx, dz) || 1;
  const obstruction = blocker(ctx.state, b, jar);
  const reach = basic?.kind === "projectile" || basic?.kind === "cone" ? basic.range :
    basic?.kind === "smash" ? basic.distance + basic.radius : EFFIGY_MELEE_REACH;
  if (obstruction || distance > reach + jar.radius * 0.5) {
    const next = obstruction ? wayTo(ctx.state, b, jar) : jar;
    const d = Math.hypot(next.x - b.x, next.z - b.z) || 1;
    input.move = { x: (next.x - b.x) / d, z: (next.z - b.z) / d };
  } else input.holdPrimary = true;
  if (!b.cast || b.cast.slot === "primary") input.aim = { x: jar.x, z: jar.z };
  return input;
}

function decide(ctx: Ctx, b: ChampionUnit): PlayerInput {
  const { state, rng, dt } = ctx;
  const input = emptyInput();
  input.aim = { ...b.aim };
  const gulping = carryGulp(ctx, b, input);
  if (gulping) return gulping;
  // The enemy this bot fights: the nearest one still standing, in a team fight weighed with who is nearly down and whom
  // its team-mates are on (pickFoe).
  // Fog of war: one it can see, if there is one.
  // (Not one inside another unit: swallowed, it is not on the field.)
  const standing = champions(state).filter((c) => c.team !== b.team && onField(c));
  const inSight = standing.filter((c) => botSees(state, b, c));
  const foes = inSight.length ? inSight : standing;
  const ai = state.bots[b.slot]!;
  const D = botDifficulty[state.config.players[b.slot]!.difficulty ?? "normal"];
  if (b.dead) return input;
  if (state.phase !== "fight") return idle(ctx, b, ai, input);
  const foe = pickFoe(state, b, foes, ai, D);
  ai.foe = foe?.id ?? -1;
  if (!foe) {
    const jar = state.units.find((u): u is CompanionUnit => u.kind === "companion" && u.team !== b.team && onField(u) && !!inJar(state, u) && botSees(state, b, u));
    return outOfSight(ctx, b, input, jar);
  }
  // An enemy with doubles out (the `double` command): the bot cannot tell which of them is the champion. Of those it
  // sees it takes one for it, by lot, and draws again whenever a double appears or is gone. A harder bot is no wiser.
  const looks = doublesOf(state, foe).filter((c) => botSees(state, b, c));
  const faces = [...(inSight.includes(foe) ? [foe] : []), ...looks];
  const key = looks.length ? faces.map((u) => u.id).join(",") : "";
  if (key !== ai.doubleKey) {
    ai.doubleKey = key;
    ai.doublePick = looks.length ? faces[rng.int(faces.length)]!.id : -1;
  }
  const taken = looks.find((c) => c.id === ai.doublePick);
  const sees = inSight.length > 0 || !!taken;
  if (sees || ai.lost >= HEARING) {
    ai.lastX = (taken ?? foe).x;
    ai.lastZ = (taken ?? foe).z;
    ai.lost = 0;
  }
  if (!sees) ai.lost += ctx.dt;
  // Out of sight, the bot plays against a memory: the place where the enemy was, standing still, doing nothing.
  // Taken in by a double, it plays against that: the enemy as it knows it, standing where the double stands.
  const p: ChampionUnit = taken
    ? { ...foe, x: taken.x, z: taken.z, vx: taken.vx, vz: taken.vz, mvx: 0, mvz: 0, leap: null, forced: taken.forced, status: taken.status }
    : sees
      ? foe
      : { ...foe, x: ai.lastX, z: ai.lastZ, vx: 0, vz: 0, mvx: 0, mvz: 0, cast: null, leap: null, forced: null, status: {} };

  trackEnemy(ai, D, p, dt);
  const profile = getChampion(b.champion).bot;
  const ranged = profile.style === "ranged";
  // Asleep for a while yet: any blow would wake it. Only a shove into something solid is worth that (WAKE_SLACK).
  const sleeper = statusTime(p, "sleep") > WAKE_SLACK;
  const press = (slot: AbilitySlot, aim: Vec2, ex = false): PlayerInput => {
    input.press = [slot];
    input.aim = aim;
    input.ex = ex ? [slot] : [];
    return input;
  };
  /** The slot's EX version, when it has one and it can be started now. */
  const exOf = (slot: AbilitySlot): Ability | null => {
    const a = kitAbility(b, slot, true);
    return a && a !== kitAbility(b, slot) && isReady(b, slot, true) && !abilityBlocked(b, slot, a) ? a : null;
  };
  /** A blink, a leap, a charge or a scurry toward `aim` (a recoil is aimed the other way). */
  const jump = (slot: AbilitySlot, aim: Vec2): PlayerInput | null => {
    const a = kitAbility(b, slot);
    if (a?.kind === "recoil") {
      // A recoil goes the other way from where it is aimed: aim at the mirror point of where the bot wants to go.
      const wx = aim.x - b.x;
      const wz = aim.z - b.z;
      const wl = Math.hypot(wx, wz);
      const ux = wl > 0.2 ? wx / wl : -Math.sin(b.face);
      const uz = wl > 0.2 ? wz / wl : -Math.cos(b.face);
      return press(slot, { x: b.x - ux * 3, z: b.z - uz * 3 });
    }
    // A melt that runs (Tenebra's Melt) goes nowhere by its aim: the bot walks on from under it, where it was going.
    const runs = a?.kind === "melt" && a.moveMultiplier > 1;
    if (a?.kind !== "blink" && a?.kind !== "leap" && a?.kind !== "dash" && a?.kind !== "scurry" && a?.kind !== "switch" && !runs) return null;
    return press(slot, aim);
  };

  const dx = p.x - b.x;
  const dz = p.z - b.z;
  const d = Math.hypot(dx, dz) || 0.001;
  const nx = dx / d;
  const nz = dz / d;

  // Hidden in its jar: out again once it has healed a while, or at once when the enemy comes up to the jar (to meet
  // them out of the steam), never sooner than the jar allows (jar.ts).
  // Inside a body it lunged into: out away from the enemy. From a friend at once when the enemy is out of reach of them;
  // from an enemy before its time only when it is hurt and a second one stands at hand (the hold is worth all of its time).
  if (b.possess?.phase === "in") {
    const out = { x: b.x - nx * OUT_AWAY, z: b.z - nz * OUT_AWAY };
    const host = possessedBy(state, b);
    if (host?.kind === "companion") {
      // In its bat: stay at ranged attacking distance and use its ordinary aimed projectile, not a close bite.
      if (host.hp < host.maxHp * BAT_SPENT) return press(b.possess.slot, out);
      const shot = kitAbility(b, "primary");
      const clear = clearLine(state, host, p);
      const pace = !clear || d > BAT_FAR ? 1 : d < BAT_CLOSE ? -1 : 0;
      const aim = shot?.kind === "projectile" ? leadAim(b, ai, D, p, (shot.castTime ?? 0) + d / shot.speed) : p;
      return { ...input, aim: { x: aim.x, z: aim.z }, move: { x: nx * pace, z: nz * pace },
        holdPrimary: clear && !sleeper && shot?.kind === "projectile" && d <= shot.range };
    }
    if (host && host.team !== b.team && hasStatus(host, "puppet")) {
      // Walking an enemy: to its friend, or alone away from the middle of the arena.
      const to = champions(state).find((t) => t.team === b.team && t !== b && onField(t));
      const wx = to ? to.x - b.x : b.x;
      const wz = to ? to.z - b.z : b.z;
      const wd = Math.hypot(wx, wz);
      return { ...input, aim: out, move: wd > 0.3 ? { x: wx / wd, z: wz / wd } : { x: 0, z: 0 } };
    }
    const leaves = host?.team === b.team
      ? d > b.radius * 6
      : b.hp < b.maxHp * LUNGE_HURT && champions(state).some((t) => t.team !== b.team && t !== host && onField(t) && Math.hypot(t.x - b.x, t.z - b.z) < b.radius * 6);
    return leaves && rng.next() < dt * 4 ? press(b.possess.slot, out) : { ...input, aim: out };
  }
  if (b.hide) {
    const stay = b.hide.time >= JAR_STAY || (d < JAR_MEET && b.hide.time >= JAR_STAY / 3);
    return stay && rng.next() < dt * 6 ? press(b.hide.slot, p) : input;
  }

  const temper = temperOf(state, b.slot);
  ai.think -= dt;
  ai.stanceTime -= dt;
  ai.stanceRest -= dt;
  ai.feintRest -= dt;
  if (ai.think <= 0) {
    ai.think = D.think * rng.range(0.7, 1.3);
    ai.aimError = rng.range(-1, 1) * D.aimError;
    takeStance(state, b, p, sees, ai, D, temper, rng);
  }
  const backingOff = ai.stance === "backOff";
  // The enemy has nothing to answer with (held, or its way out and its defence are both spent): the moment to go in.
  const open = isOpen(p);
  const urge = ai.stance === "finish" ? URGE.finish : backingOff ? URGE.backOff : open ? 1 + (URGE.open - 1) * D.wit : 1;
  const rate = D.rate * urge;
  /** How eager a way in is: at once at an enemy who cannot get away, held back while they still can. */
  const dive = backingOff ? 0 : ai.stance === "finish" || open || hasStatus(p, "slow") || !!p.cast ? 1 + (DIVE_NOW - 1) * D.wit : escapeReady(p) ? DIVE_WAIT[0] + (DIVE_WAIT[1] - DIVE_WAIT[0]) * temper.patience * D.wit : 1;
  /** A melee enemy on its way to a ranged bot, or on it. */
  const pressed = ranged && sees && isMelee(p) && d < PEEL_RANGE;
  // A wall stands between them (or hides the enemy): keep going round it the same way.
  const solid = blocker(state, b, p);
  // Only a bot whose basic attack is a shot can open what breaks (a crate, a wooden barrier, a raised wall): any
  // other goes round it, as round concrete.
  const shoots = kitAbility(b, "primary")?.kind === "projectile";
  const walled = !sees || (!!solid && !(shoots && breakable(solid)));
  if (!walled) ai.strafeTime -= dt;
  if (ai.strafeTime <= 0) {
    ai.strafe = ai.strafe === 1 ? -1 : 1;
    // Uneven, and now and then a quick double step: a steady strafe is led without a thought.
    ai.strafeTime = rng.next() < temper.guile * D.wit * 0.4 ? rng.range(0.15, 0.3) : rng.range(0.4, 1.4);
  }

  // ---------- movement ----------
  let fx = 0;
  let fz = 0;
  const los = clearLine(state, b, p);
  // Out of sight, or seen past something no shot goes through: round it to them, not into its face (a hedge hides them
  // and lets shots through, so `los` alone does not say so). The turn picked is walked to: looked for again on every
  // step, two ways about as long would have the bot dither between them. However near they are: backing off from
  // somebody no shot reaches, only to lose sight of them and come again, is a pendulum.
  let round: Vec2 | null = null;
  if (ranged && !pressed && walled) {
    if (ai.way) ai.way.time -= dt;
    if (!ai.way || ai.way.time <= 0 || Math.hypot(ai.way.x - b.x, ai.way.z - b.z) < WAY_NEAR || blocker(state, b, ai.way, undefined, true)) {
      const to = wayTo(state, b, p);
      if (to === p) delete ai.way;
      else ai.way = { x: to.x, z: to.z, time: WAY_KEEP };
    }
    round = ai.way ?? null;
  } else delete ai.way;
  if (round) {
    const rl = Math.hypot(round.x - b.x, round.z - b.z) || 1;
    fx += ((round.x - b.x) / rl) * ROUND_PULL;
    fz += ((round.z - b.z) / rl) * ROUND_PULL;
  } else if (ranged) {
    if (d > profile.keepRange.max + 1.5) {
      fx += nx;
      fz += nz;
    } else if (d < profile.keepRange.min + 1 && ai.stance !== "finish") {
      if (pressed) {
        // Off a diver, round the arena and not into its wall.
        const way = kiteWay(state, b, inSight.filter((c) => Math.hypot(c.x - b.x, c.z - b.z) < 9), ai, dt);
        const k = 1.3 + D.wit;
        fx += way.x * k;
        fz += way.z * k;
      } else {
        fx -= nx * 1.3;
        fz -= nz * 1.3;
      }
    }
    const s = los ? (pressed ? 1 - 0.7 * D.wit : 1) : 2.2;
    fx += -nz * ai.strafe * s;
    fz += nx * ai.strafe * s;
    if (!sees && d > profile.keepRange.min + 1) {
      fx += nx * 0.8;
      fz += nz * 0.8;
    }
  } else {
    if (d > profile.keepRange.max) {
      // At where they are going, not at where they are: an enemy who runs round is met, not followed.
      const ahead = sees ? Math.min(CUT_OFF, d / (2 * rules.movement.speed)) * D.wit : 0;
      const ax = dx + ai.trackVx * ahead;
      const az = dz + ai.trackVz * ahead;
      const al = Math.hypot(ax, az) || 1;
      fx += ax / al;
      fz += az / al;
    }
    const s = walled ? 1.4 : d > 4 ? 0.45 : 0.9;
    fx += -nz * ai.strafe * s;
    fz += nx * ai.strafe * s;
  }
  // With a shove ready, round the enemy until something hard is behind them.
  const shoveReach = sees && d < 6 && !backingOff && rng.next() < D.wit ? readyShove(b) : 0;
  if (shoveReach > 0) {
    const side = slamSide(state, b, p, shoveReach);
    if (side) {
      ai.strafe = side;
      fx += -nz * side * 0.5;
      fz += nx * side * 0.5;
    }
  }
  // Backing off: behind something tall if there is any near, or simply away, until its buttons are up again.
  if (backingOff) {
    const cover = isMelee(p) ? null : coverSpot(state, b, p);
    const to = cover ? wayTo(state, b, cover) : null;
    const tl = to ? Math.hypot(to.x - b.x, to.z - b.z) : 0;
    const way = to && tl > 0.2 ? { x: (to.x - b.x) / tl, z: (to.z - b.z) / tl } : to ? { x: 0, z: 0 } : kiteWay(state, b, [p], ai, dt);
    fx = fx * 0.2 + way.x * 2;
    fz = fz * 0.2 + way.z * 2;
  }
  // Stay away from the wall / the closing zone.
  const bc = Math.hypot(b.x, b.z) || 0.001;
  const zone = state.suddenDeath.active ? state.suddenDeath.zoneRadius : Infinity;
  const lim = zone - EDGE_MARGIN;
  const wall = wallDistance(arenaShape(state), b.x, b.z);
  // The dais is where energy comes from (or where the enemy has to be kept from getting it): lean toward it.
  if (bc > daisRadius(state) && daisRadius(state) > 0) {
    fx -= (b.x / bc) * CENTER_PULL;
    fz -= (b.z / bc) * CENTER_PULL;
  }
  // A shard close by that the bot can use, while it is out of the fight (or badly hurt and after health): go and
  // take it, round whatever stands in the way. The zone must not have passed over it.
  // A fallen team-mate's essence is taken the same way: it always has health in it, and its energy.
  let shard: Vec2 | null = null;
  const pickups = [
    ...state.shards.filter((s) => s.alive && shardUseful(b, s)).map((s) => ({ x: s.x, z: s.z, health: s.kind === "health" })),
    ...state.essences.filter((e) => essenceUseful(b, e)).map((e) => ({ x: e.x, z: e.z, health: true })),
  ];
  for (const s of pickups) {
    if (Math.hypot(s.x, s.z) >= zone) continue;
    const hurt = s.health && b.hp < b.maxHp * SHARD_HURT;
    if (!(d > SHARD_SAFE && (hurt || !sees || d > profile.keepRange.max + SHARD_DISENGAGED))) continue;
    // (A melee bot is always that far while it chases: it bends its way for one close by, it does not turn round for one.)
    if (!ranged && !hurt && sees && Math.hypot(s.x - b.x, s.z - b.z) > SHARD_NEAR) continue;
    if (!shard || Math.hypot(s.x - b.x, s.z - b.z) < Math.hypot(shard.x - b.x, shard.z - b.z)) shard = s;
  }
  if (shard && Math.hypot(shard.x - b.x, shard.z - b.z) < SHARD_REACH) {
    const to = wayTo(state, b, shard);
    const td = Math.hypot(to.x - b.x, to.z - b.z);
    if (td > 0.05) {
      fx = fx * SHARD_REST + ((to.x - b.x) / td) * SHARD_PULL;
      fz = fz * SHARD_REST + ((to.z - b.z) / td) * SHARD_PULL;
    }
  }
  // The nearer of the two pushes the harder: in along the wall's normal, or in toward the centre from the zone.
  const kWall = wall.distance < EDGE_MARGIN ? (EDGE_MARGIN - wall.distance) * 0.8 + 0.6 : 0;
  // Once the zone is small or gone, every bot is outside it and leans in alike; the void beyond pushes far harder.
  const voidLim = (state.suddenDeath.active ? state.suddenDeath.voidRadius : Infinity) - EDGE_MARGIN;
  const kZone = (bc > lim ? (bc - lim) * 0.8 + 0.6 : 0) + (bc > voidLim ? (bc - voidLim) * 1.6 + 1.2 : 0);
  if (kWall > 0 && kWall >= kZone) {
    fx += wall.nx * kWall;
    fz += wall.nz * kWall;
  } else if (kZone > 0) {
    fx -= (b.x / bc) * kZone;
    fz -= (b.z / bc) * kZone;
  }
  // Out of the way of the Press's walls, once the floor warns where they will pass: as hard as away from the void.
  const closing = pressTarget(state);
  if (closing) {
    const along = closing.axis === "x" ? b.x : b.z;
    const pressLim = closing.half - arena.wallMargin - b.radius - PRESS_MARGIN;
    if (Math.abs(along) > pressLim) {
      const k = (Math.abs(along) - pressLim) * 1.6 + 1.2;
      if (closing.axis === "x") fx -= Math.sign(along) * k;
      else fz -= Math.sign(along) * k;
    }
  }
  for (const o of state.obstacles) {
    const pen = obstaclePenetration(o, b.x, b.z, b.radius + OBSTACLE_MARGIN);
    if (pen) {
      fx += pen.nx;
      fz += pen.nz;
    }
  }
  // Portals: a bot does not walk into one by chance (it would come out somewhere it did not choose).
  for (const p of portalsOf(state)) {
    for (const end of [p.a, p.b]) {
      const dx = b.x - end.x;
      const dz = b.z - end.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4 && d < p.radius + b.radius + PORTAL_MARGIN) {
        fx += dx / d;
        fz += dz / d;
      }
    }
  }
  // Its own gate pair: it does not walk into a ring by chance either, and keeps away from the one it left behind.
  const myGate = gateOf(state, b.id);
  if (myGate) {
    for (const end of [myGate.a, myGate.b]) {
      const gx = b.x - end.x;
      const gz = b.z - end.z;
      const gd = Math.hypot(gx, gz);
      if (gd > 1e-4 && gd < (end === myGate.b ? GATE_KEEP : myGate.radius + b.radius + PORTAL_MARGIN)) {
        fx += gx / gd;
        fz += gz / gd;
      }
    }
  }
  // Rifts: get off a crack that is erupting or about to.
  const riftCfg = rules.rifts;
  for (const r of state.rifts) {
    const hot = r.phase === "erupt" || (r.phase === "warn" && r.total - r.time > D.reaction);
    if (!hot) continue;
    const pad = riftCfg.halfWidth + RIFT_MARGIN;
    if (polylineDistance(r.points, b.x, b.z) > pad) continue;
    // Numerical gradient of the distance field: the direction that leaves the crack fastest.
    const e = 0.3;
    const gx = polylineDistance(r.points, b.x + e, b.z) - polylineDistance(r.points, b.x - e, b.z);
    const gz = polylineDistance(r.points, b.x, b.z + e) - polylineDistance(r.points, b.x, b.z - e);
    const gl = Math.hypot(gx, gz);
    if (gl > 1e-4) {
      fx += (gx / gl) * 3;
      fz += (gz / gl) * 3;
    } else {
      fx += -nz * ai.strafe * 3;
      fz += nx * ai.strafe * 3;
    }
  }

  const acting = canAct(ctx, b);
  /** Where its way out takes the bot furthest from whoever is on it. */
  const wayOut = (): Vec2 => {
    const a = mobilitySlot ? kitAbility(b, mobilitySlot) : undefined;
    const near = inSight.filter((c) => Math.hypot(c.x - b.x, c.z - b.z) < 9);
    return escapeSpot(state, b, near.length ? near : [p], a && "maxRange" in a ? a.maxRange : 6);
  };
  // The guard a bot raises against a hit it sees coming: a counter stance, bracing, or a fake-out.
  const counterSlot = findSlot(b, (a) => a.kind === "counter" || a.kind === "brace" || a.kind === "fakeOut");
  /**
   * The guard, pressed. A fake-out is paid for in its EX version (the cloud that blinds whoever stands where it pops)
   * against an enemy close enough to be in it, or on its way in (`comes`: a charge, a roll): whatever the bar holds,
   * since an attacker on top of the bot is what the quarter is for.
   */
  const guard = (slot: AbilitySlot, comes = false): PlayerInput => {
    const ex = exOf(slot);
    return press(slot, p, ex?.kind === "fakeOut" && !!ex.cloud && (comes || d < ex.cloud.radius + p.radius));
  };
  // (A switch trades places with the bot's double, or blinks: either way it is somewhere else.)
  // (A melt that carries the bot faster than it walks is a way out as well: Tenebra's Melt. It walks on away from them.)
  const mobilitySlot = blocked(b, "mobility") ? null : findSlot(b, (a) => a.kind === "blink" || a.kind === "leap" || a.kind === "dash" || a.kind === "scurry" || a.kind === "recoil" || a.kind === "switch" || (a.kind === "melt" && a.moveMultiplier > 1));
  // A buff that guards (a share off every hit for a moment): raised against a blow it sees coming, like a counter.
  const guardSlot = findSlot(b, (a) => a.kind === "buff" && a.status.some((st) => st.id === "guard"));
  // (A raised shield is turned to a blow the same way: Grakk's Shield Wall.)
  const bristleSlot = findSlot(b, (a) => a.kind === "bristle" || a.kind === "block");
  const bristle = bristleSlot ? kitAbility(b, bristleSlot) : undefined;
  // The EX stance answers with a shot that reaches a ranged attacker: paid for against one, below the cap.
  const bristleEx = !!bristleSlot && !!exOf(bristleSlot) && d > EX_BRISTLE_RANGE && b.energy < EX_ENERGY_CAP;
  /** Seconds a bristle stance needs before it is up. */
  const bristleIn = (bristle?.castTime ?? 0) * state.tuning.castTime;
  const novaSlot = findSlot(b, (a) => a.kind === "nova");
  const hoverSlot = findSlot(b, (a) => a.kind === "hover");
  const wellSlot = findSlot(b, (a) => a.kind === "gravityWell");
  // An open maw: only with an empty mouth (abilityBlocked).
  const mawFound = findSlot(b, (a) => a.kind === "maw");
  const mawSlot = mawFound && !abilityBlocked(b, mawFound, kitAbility(b, mawFound)!) ? mawFound : null;
  // The melt that nothing reaches (Tenebra's Melt), sunk into under a blow, as well as a way out.
  const meltSlot = findSlot(b, (a) => a.kind === "melt" && a.invulnerable !== false);
  // The EX well gives the shots back: paid for while the bar is not being kept for the ultimate.
  const wellEx = !!wellSlot && !!exOf(wellSlot) && b.energy < EX_ENERGY_CAP;

  // ---------- dodge projectiles ----------
  ai.seen = ai.seen.filter((id) => state.projectiles.some((pr) => pr.id === id));
  for (const pr of state.projectiles) {
    // (A shot only the other side's champions catch is nothing to step out of; one that hits enemies too is.)
    // (Nor is a shot in the middle of a jump: it follows whom it is for.)
    if (pr.team === b.team || pr.hop || (pr.encore && pr.encore.enemyCooldown === undefined) || ai.seen.includes(pr.id)) continue;
    // (A thrown weapon lying on the floor is not on its way to anybody.)
    if (pr.disc?.weapon && pr.disc.phase === "pause") continue;
    const rx = b.x - pr.x;
    const rz = b.z - pr.z;
    const v2 = pr.vx * pr.vx + pr.vz * pr.vz;
    const tca = (rx * pr.vx + rz * pr.vz) / v2;
    if (tca < 0 || tca > 0.9) continue;
    const cx = pr.x + pr.vx * tca - b.x;
    const cz = pr.z + pr.vz * tca - b.z;
    if (Math.hypot(cx, cz) > pr.radius + b.radius + 0.4 || pr.age < D.reaction * 0.5) continue;
    ai.seen.push(pr.id);
    if (rng.next() > D.dodge) continue;
    const vl = Math.sqrt(v2);
    let px = -pr.vz / vl;
    let pz = pr.vx / vl;
    if (px * cx + pz * cz > 0) {
      px = -px;
      pz = -pz;
    }
    ai.dodgeX = px;
    ai.dodgeZ = pz;
    ai.dodgeTime = 0.35;
    // Still on its way in under fire: turn the quills to the shot, if they are up before it lands.
    if (bristleSlot && acting && tca > bristleIn && d > 3.5 && rng.next() < 0.5) return press(bristleSlot, { x: b.x - pr.vx, z: b.z - pr.vz }, bristleEx);
    // Its mouth opened toward the shot swallows it.
    if (mawSlot && acting && tca < MAW_LEAD && rng.next() < 0.7) return press(mawSlot, { x: b.x - pr.vx, z: b.z - pr.vz });
    if (tca < 0.3 && acting) {
      if (counterSlot && rng.next() < 0.6) return guard(counterSlot);
      if (guardSlot && rng.next() < 0.5) return press(guardSlot, p);
      // A gravity well in the shot's way swallows it (and whatever follows it for a while).
      if (wellSlot && rng.next() < 0.6) return press(wellSlot, { x: b.x - pr.vx, z: b.z - pr.vz }, wellEx);
      // A blast that turns shots away does the same, for a moment (Repulse).
      const nova = novaSlot ? kitAbility(b, novaSlot) : undefined;
      if (novaSlot && nova?.kind === "nova" && nova.deflect && tca < nova.deflect.duration && rng.next() < 0.6) return press(novaSlot, p);
      // One that only shields its caster (Flame Shield) takes the shot on the shield; more readily with the enemy in its
      // blast, which it then throws off too.
      const shields = nova?.kind === "nova" && !nova.deflect && !!nova.self?.some((st) => st.id === "shield");
      if (novaSlot && shields && rng.next() < (d < nova.radius + p.radius ? 0.7 : NOVA_SHIELD_CHANCE)) return press(novaSlot, p);
      if (mobilitySlot && rng.next() < 0.45) {
        const k = ranged ? -1 : 2;
        const away = jump(mobilitySlot, { x: b.x + px * 6 + nx * k, z: b.z + pz * 6 + nz * k });
        if (away) return away;
      }
    }
  }

  // ---------- react to the enemy winding up ----------
  // A wind-up is answered only after the bot's reaction time, the quicker for a blow it has been waiting for up close.
  ai.castFor = p.cast ? ai.castFor + dt : 0;
  if (p.cast && ai.castFor >= D.reaction * (d < 4 ? EXPECTED : 0.7)) {
    const first = !ai.castSeen;
    if (!ai.castSeen) {
      ai.castSeen = true;
      // (A quick melee fighter trades basic swings with another: a sidestep off every one of them only loses it its own. A
      // slow one, with time between its blows, steps off them.)
      const trading = !ranged && isMelee(p) && p.cast.slot === "primary" && d < 4 && (kitAbility(b, "primary")?.castTime ?? 0) <= QUICK_SWING;
      if (!trading && rng.next() < D.dodge * 0.8) {
        const s = rng.next() < 0.5 ? 1 : -1;
        ai.dodgeX = -nz * s;
        ai.dodgeZ = nx * s;
        ai.dodgeTime = 0.5;
      }
    }
    const enemyAbility = abilityOf(p, p.cast.slot);
    const threatening = enemyAbility && enemyAbility.kind !== "groundAoe" && d < 12;
    // Bristle at the first sight of a blow that has a side (a ground strike comes from below): the stance outlasts
    // the wind-up, so it need not be timed, only turned the right way.
    const fromBelow = enemyAbility?.kind === "groundAoe" || enemyAbility?.kind === "leap";
    const inReach = enemyAbility?.kind === "cone" ? d < enemyAbility.range + 1.5 : d < 12;
    // A swing from arm's length is the best of it: the answer lands whole, and the swinger is still there for the next one.
    const eager = enemyAbility?.kind === "cone" ? 1.4 : 0.45;
    if (bristleSlot && acting && first && enemyAbility && !fromBelow && inReach && rng.next() < D.dodge * eager) return press(bristleSlot, p, bristleEx);
    // (A fake-out is not raised against what comes from below: it does not turn it.)
    const turned = !(fromBelow && kitAbility(b, counterSlot ?? "q")?.kind === "fakeOut");
    if (counterSlot && acting && threatening && turned && castTimeLeft(p) < 0.2 && rng.next() < D.dodge * 0.4) return guard(counterSlot, enemyAbility?.kind === "dash" || enemyAbility?.kind === "roll");
    // A swing about to fall on the bot from in front: its mouth open toward it swallows the blow.
    const swingAtMaw = enemyAbility?.kind === "cone" ? d < enemyAbility.range + 1 : enemyAbility?.kind === "smash" ? d < enemyAbility.distance + enemyAbility.radius + 0.5 : false;
    if (mawSlot && acting && swingAtMaw && castTimeLeft(p) < MAW_SWING && rng.next() < D.dodge) return press(mawSlot, p);
    if (guardSlot && acting && threatening && castTimeLeft(p) < 0.2 && rng.next() < D.dodge * 0.4) return press(guardSlot, p);
    // A heavy shot is being wound up from a distance: put a wall in its way.
    const wallSlot = findSlot(b, (a) => a.kind === "wall") ?? wellSlot;
    const heavyShot = enemyAbility?.kind === "projectile" && p.cast.slot !== "primary";
    if (wallSlot && acting && heavyShot && d > 4.5 && rng.next() < D.dodge * dt * 12) return press(wallSlot, { x: b.x + nx * 2.4, z: b.z + nz * 2.4 });
    // A shove, a charge or a hook is coming: float through it.
    const moves =
      enemyAbility?.kind === "dash" || (enemyAbility && "onHit" in enemyAbility && (enemyAbility.onHit.knockback || enemyAbility.onHit.pull));
    if (hoverSlot && acting && moves && !blocked(b, "mobility") && d < 12 && castTimeLeft(p) < 0.2 && rng.next() < D.dodge * 0.5) return press(hoverSlot, p);
    // A blow from arm's length about to land (a swing, a smash, a blast, a charge): sink under it.
    const swing =
      enemyAbility?.kind === "cone"
        ? d < enemyAbility.range + 0.8
        : enemyAbility?.kind === "smash"
          ? d < enemyAbility.distance + enemyAbility.radius + 0.5
          : enemyAbility?.kind === "recoil"
            ? d < enemyAbility.cone.range + 0.8
            : enemyAbility?.kind === "dash" && d < enemyAbility.maxRange;
    if (meltSlot && acting && swing && p.cast.slot !== "primary" && castTimeLeft(p) < 0.2 && rng.next() < D.dodge) return press(meltSlot, p);
  } else if (!p.cast) ai.castSeen = false;
  // A dive reaches the bot (a charge or a roll on its way, a leap coming down on it): sink under it.
  if (meltSlot && acting && sees) {
    const lands = !!p.leap && !p.leap.pad && Math.hypot(p.leap.x1 - b.x, p.leap.z1 - b.z) < MELT_REACH && p.leap.duration - p.leap.t < 0.3;
    const runs = (!!p.dash || p.roll?.phase === "go") && d < MELT_REACH;
    if ((lands || runs) && rng.next() < D.dodge) return press(meltSlot, p);
  }
  // A channel grinding away next to the bot: every tick of it into the quills is answered.
  if (bristleSlot && acting && p.channel && d < 4 && rng.next() < D.dodge * dt * 8) return press(bristleSlot, p);
  // Someone is about to land on the bot: brace for it.
  if (p.leap && !p.leap.pad && counterSlot && acting && kitAbility(b, counterSlot)?.kind === "brace") {
    const lands = Math.hypot(p.leap.x1 - b.x, p.leap.z1 - b.z) < 3 && p.leap.duration - p.leap.t < 0.3;
    if (lands && rng.next() < D.dodge) return press(counterSlot, p);
  }

  // ---------- leave ground markers & hazard zones ----------
  for (const g of state.grounds) {
    if (g.team === b.team) continue;
    const gx = b.x - g.x;
    const gz = b.z - g.z;
    const gd = Math.hypot(gx, gz);
    if (gd >= g.radius + b.radius + 0.4 || g.t <= D.reaction) continue;
    const ex = gd > 0.05 ? gx / gd : 1;
    const ez = gd > 0.05 ? gz / gd : 0;
    fx += ex * 3;
    fz += ez * 3;
    if (acting && mobilitySlot && g.delay - g.t < 0.35 && rng.next() < D.dodge * 0.15) {
      const away = jump(mobilitySlot, { x: b.x + ex * 6, z: b.z + ez * 6 });
      if (away) return away;
    }
  }
  // A burning powder barrel: out of its blast, whoever lit it (it takes no side). The sooner it goes, the harder.
  for (const o of state.obstacles) {
    if (!o.lit || !o.alive) continue;
    const ox = b.x - o.x;
    const oz = b.z - o.z;
    const od = Math.hypot(ox, oz);
    if (od >= rules.barrel.radius + b.radius + 0.6) continue;
    const ex = od > 0.05 ? ox / od : 1;
    const ez = od > 0.05 ? oz / od : 0;
    const soon = 1 - o.hp / rules.barrel.lightAt;
    fx += ex * (2 + 3 * soon);
    fz += ez * (2 + 3 * soon);
  }
  // A crease about to fold the floor over: off its far side by the nearer way, over the line or out the back.
  for (const f of state.folds) {
    if (f.team === b.team || f.t <= D.reaction) continue;
    const along = (b.x - f.x) * f.ux + (b.z - f.z) * f.uz;
    const beyond = (b.x - f.x) * f.nx + (b.z - f.z) * f.nz;
    if (Math.abs(along) >= f.halfLength + b.radius || beyond <= -0.4 || beyond >= f.depth + b.radius + 0.4) continue;
    const out = beyond < f.depth / 2 ? -1 : 1;
    fx += f.nx * out * 3;
    fz += f.nz * out * 3;
  }
  for (const z of state.zones) {
    if (z.team === b.team) continue;
    const zx = b.x - z.x;
    const zz = b.z - z.z;
    const zd = Math.hypot(zx, zz);
    if (zd >= z.radius + b.radius + 0.5) continue;
    const ex = zd > 0.05 ? zx / zd : 1;
    const ez = zd > 0.05 ? zz / zd : 0;
    fx += ex * 2.8;
    fz += ez * 2.8;
  }

  // ---------- ranged champions peel when the enemy is on top of them ----------
  const shoveSlot = findSlot(b, (a) => a.kind === "cone" && !!a.onHit.knockback);
  const gustSlot = findSlot(b, (a) => a.kind === "gust");
  const recoilSlot = blocked(b, "mobility") ? null : findSlot(b, (a) => a.kind === "recoil");
  const recoil = recoilSlot ? kitAbility(b, recoilSlot) : undefined;
  if (sees && recoilSlot && recoil?.kind === "recoil" && acting) {
    // Its own mine lying between the bot and the enemy: kicked on at them.
    const mine = companionOf(state, b);
    const kick = getChampion(b.champion).companion?.command;
    if (recoil.kicksCompanion && kick?.kind === "chase" && kick.kick && mine && !mine.dead && (mine.mode === "arm" || mine.mode === "chase")) {
      const mx = mine.x - b.x;
      const mz = mine.z - b.z;
      const md = Math.hypot(mx, mz);
      if (md > 0.05 && md < recoil.cone.range && d < md + kick.kick.distance && (mx * nx + mz * nz) / md > PUSH_ALIGN && rng.next() < dt * 6) return press(recoilSlot, p);
    }
    // The blast itself: at an enemy inside the cone, eagerly with something solid behind them.
    if (d < recoil.cone.range + p.radius - 0.4) {
      const kb = recoil.cone.onHit.knockback;
      const slam = !!kb && shoveOutcome(state, p, nx, nz, kb.distance).slam;
      if ((slam || !sleeper) && rng.next() < D.dodge * dt * (slam ? 16 : 6)) return press(recoilSlot, p);
    }
  }
  if (sees && ranged && d < 3.3 && acting) {
    const cone = shoveSlot ? kitAbility(b, shoveSlot) : undefined;
    const gust = gustSlot ? kitAbility(b, gustSlot) : undefined;
    if (shoveSlot && cone?.kind === "cone" && d < cone.range) {
      // A sleeper next to the bot is no threat: it is only shoved off into something solid.
      const slams = !!cone.onHit.knockback && badLanding(state, b, p, cone.onHit.knockback.distance);
      if ((slams || !sleeper) && rng.next() < D.dodge * dt * 10) return press(shoveSlot, p);
    } else if (gustSlot && gust?.kind === "gust" && d < gust.radius + p.radius) {
      // A wind round it blows the enemy off it for a while: a sleeper is no threat, and blowing it away gains nothing.
      if (!sleeper && rng.next() < D.dodge * dt * 10) return press(gustSlot, p);
    } else if (novaSlot) {
      const a = kitAbility(b, novaSlot)!;
      const reachK = a.kind === "nova" && a.onHit.knockback ? a.onHit.knockback.distance : 0;
      const slams = reachK > 0 && badLanding(state, b, p, reachK);
      const rate = slams ? 16 : 8;
      if ((slams || !sleeper) && rng.next() < D.dodge * dt * rate) return press(novaSlot, p);
    }
    if (mobilitySlot && rng.next() < D.dodge * dt * 4 * (1 + D.wit)) {
      // Where there is room, and a wall in between if there is one: straight back is as often a corner.
      const away = jump(mobilitySlot, wayOut());
      if (away) return away;
    }
  }

  if (ai.dodgeTime > 0) {
    ai.dodgeTime -= dt;
    // A melee bot on its way in steps aside and on at once: a plain sidestep gives back the ground it has won.
    const on = !ranged && !isMelee(p) && !backingOff && d > 3.5 ? 0.35 + 0.65 * D.wit : 0.35;
    fx = fx * on + ai.dodgeX * 2.2 * (1.2 - on * 0.6);
    fz = fz * on + ai.dodgeZ * 2.2 * (1.2 - on * 0.6);
  }
  // The answering drum can be heard through fog. Sidestep only if the front is still coming.
  const wave = state.echo;
  if (wave && !wave.hit.includes(b.id)) {
    const reach = arenaOf(state).echo!.reach;
    const arrive = rules.echo.warn + rules.echo.travel * (1 + wave.dir * b.x / reach) / 2;
    if (Math.abs(b.x) < reach && Math.abs(b.z) < rules.echo.halfWidth + b.radius && state.roundTime - wave.at < arrive) {
      fx *= 0.25;
      fz = b.z === 0 ? (b.team === 0 ? 1 : -1) : Math.sign(b.z);
    }
  }
  const fl = Math.hypot(fx, fz);
  if (fl > 0.05) input.move = { x: fx / fl, z: fz / fl };

  // ---------- pick a target ----------
  let tgt: Target = p;
  let targetIsEnemy = true;
  const orb = state.orb;
  if (orb.alive) {
    const od = Math.hypot(orb.x - b.x, orb.z - b.z);
    if ((od < 12 && (d > 11 || orb.hp <= 15)) || (od < 3 && !ranged)) {
      tgt = { x: orb.x, z: orb.z, vx: 0, vz: 0, radius: orb.radius };
      targetIsEnemy = false;
    }
  }
  const enemyPet = companionOf(state, p);
  // (Only one the bot can see: a companion behind a wall is in the fog like its owner. A double is no companion to
  // the bot: it is the enemy, or it is not looked at.)
  if (enemyPet && !enemyPet.dead && !isDouble(state, enemyPet) && visibleTo(state, b.team, enemyPet) && Math.hypot(enemyPet.x - b.x, enemyPet.z - b.z) < 3.5 && (ranged || d > 4)) {
    tgt = enemyPet;
    targetIsEnemy = false;
  }
  // An effigy within the bot's reach, with a line to it. The enemy's (it stands for one of the bot's side) is broken.
  // The bot's own side's is struck in the enemy's place while the enemy itself cannot be: hidden, behind something, or
  // further than the bot reaches.
  const basic = kitAbility(b, "primary");
  const reach = ranged && basic?.kind === "projectile" ? basic.range - 1 : EFFIGY_MELEE_REACH;
  for (const e of state.units) {
    if (!isEffigy(e) || e.dead || Math.hypot(e.x - b.x, e.z - b.z) > reach || !clearLine(state, b, e)) continue;
    // Its own side's that stands for nobody carries nothing.
    if (e.team === b.team && e.kind === "companion" && e.target < 0) continue;
    if (e.team !== b.team ? visibleTo(state, b.team, e) : !sees || !!solid || d > reach) {
      tgt = e;
      targetIsEnemy = false;
    }
  }
  // Something better to shoot than the enemy: the powder barrel they stand by, the drum whose wave would take them. Not
  // every bot thinks of it, and none under a diver.
  if (shoots && sees && targetIsEnemy && !sleeper && !pressed && basic?.kind === "projectile" && ai.stance !== "finish") {
    const trick = trickShot(state, b, p, basic.range - 0.5);
    if (trick && !ai.trickSeen) {
      ai.trickSeen = true;
      ai.trick = rng.next() < D.wit;
    } else if (!trick) ai.trickSeen = ai.trick = false;
    if (trick && ai.trick) {
      tgt = { ...trick, vx: 0, vz: 0 };
      targetIsEnemy = false;
    }
  }
  // Nothing is thrown at a memory.
  const blind = !sees && targetIsEnemy;
  const td = Math.hypot(tgt.x - b.x, tgt.z - b.z);
  const castScale = state.tuning.castTime;
  const speedScale = state.tuning.projectileSpeed;

  // While winding up, keep tracking the target with the right lead for that ability.
  if (b.cast) {
    const a = abilityOf(b, b.cast.slot);
    if (a?.kind === "groundAoe" && a.spendsLight) {
      // Tracking back onto the target's centre would lose the intended wall angle.
      input.aim = { ...b.castAt };
      return input;
    }
    if (a?.kind === "groundAoe" && a.embroidery) {
      // Cross the predicted escape route twice with a bow tie.
      const to = leadAim(b, ai, D, tgt, castTimeLeft(b) + a.delay);
      const corner = b.sewing?.draw?.length ?? 0;
      const offset = a.radius * 3;
      input.aim = { x: to.x + (corner % 2 ? offset : -offset), z: to.z + (corner === 1 || corner === 2 ? offset : -offset) };
      return input;
    }
    if (a?.kind === "dash") {
      // Keep the charge on the enemy as they move, the same length as it was planned.
      const len = Math.max(a.minRange, Math.min(a.maxRange, Math.hypot(b.aim.x - b.x, b.aim.z - b.z)));
      const to = leadAim(b, ai, D, tgt, castTimeLeft(b));
      const tl = Math.hypot(to.x - b.x, to.z - b.z) || 1;
      input.aim = targetIsEnemy ? { x: b.x + ((to.x - b.x) / tl) * len, z: b.z + ((to.z - b.z) / tl) * len } : { ...b.aim };
      return input;
    }
    if (a?.kind === "blink" || a?.kind === "switch" || a?.kind === "foldOver") {
      // Where it goes was decided when it was pressed (away from a shot, or just short of the enemy; a crease, on the
      // bot's side of the enemy): it stays there through the wind-up instead of following the target.
      input.aim = { ...b.aim };
      return input;
    }
    if (a?.kind === "mirrors") {
      // The ring stands round where it was aimed at the press: the bot takes the place it drew then.
      const angle = (ai.mirrorPlace * TAU) / a.count;
      input.aim = { x: b.castAt.x + Math.sin(angle) * a.radius, z: b.castAt.z + Math.cos(angle) * a.radius };
      return input;
    }
    const own = companionOf(state, b);
    if (a?.kind === "projectile" && a.throughCompanion && own && onField(own) && Math.hypot(b.castAt.x - own.x, b.castAt.z - own.z) < own.radius + 0.5) {
      // A shot pressed at its own companion (to go through it, or to hook it) stays on it, not on the enemy. One that
      // hooks it to swing it round him is waited out standing: the swing's circle was chosen from where he stands.
      input.aim = { ...b.aim };
      if (a.throughCompanion.kind === "fling") input.move = { x: 0, z: 0 };
      return input;
    }
    if (a?.kind === "groundAoe" && a.allies) {
      // A heal pressed at a friend stays on that friend (the one nearest where it was pressed), not on the enemy.
      const friend = champions(state)
        .filter((t) => t.team === b.team && onField(t))
        .reduce<ChampionUnit | null>((best, t) => (!best || Math.hypot(t.x - b.castAt.x, t.z - b.castAt.z) < Math.hypot(best.x - b.castAt.x, best.z - b.castAt.z) ? t : best), null);
      input.aim = !friend || friend === b ? { ...b.aim } : leadPoint(D, friend, timeToHit(a, 0, 0, speedScale) + castTimeLeft(b));
      return input;
    }
    if (a?.kind === "leap" && a.toAlly) {
      // A flight to a friend is theirs, or the bot's own, whichever it was pressed at: the choice is made at take-off.
      const on = champions(state)
        .filter((t) => t.team === b.team && onField(t))
        .reduce<ChampionUnit>((best, t) => (Math.hypot(t.x - b.castAt.x, t.z - b.castAt.z) < Math.hypot(best.x - b.castAt.x, best.z - b.castAt.z) ? t : best), b);
      input.aim = { x: on.x, z: on.z };
      return input;
    }
    if (a?.kind === "spit" && b.mouth?.content.kind === "ally") {
      // A friend is spat out where the press said (away from the enemy), not at the target.
      input.aim = { ...b.aim };
      return input;
    }
    if (a?.kind === "smash" && td > a.distance + a.radius + tgt.radius * 0.5 && companionPushOf(state, b, a)) {
      // The blow is for its own Boulder, the enemy being out of the maul's reach: it stays where it was aimed and
      // is not called off. The bot stands still for it, so the Boulder still lies in the circle when the blow lands.
      input.aim = { ...b.aim };
      input.move = { x: 0, z: 0 };
      return input;
    }
    const left = a ? timeToHit(a, td, 0, speedScale) + castTimeLeft(b) : 0;
    input.aim = leadAim(b, ai, D, tgt, left);
    // Cancel a wind-up that can no longer connect: the target walked out of a melee arc or behind a wall.
    const wasted =
      (a?.kind === "cone" && td > a.range + tgt.radius + CANCEL_SLACK) ||
      (a?.kind === "heave" && td > a.range + tgt.radius + CANCEL_SLACK) ||
      (a?.kind === "smash" && td > a.distance + a.radius + tgt.radius + CANCEL_SLACK) ||
      (a?.kind === "projectile" && walledOff(blocker(state, b, tgt)));
    if (wasted && b.cancelLock <= 0 && rng.next() < D.dodge * dt * CANCEL_RATE) input.cancel = true;
    // A feint: a heavy blow wound up in plain sight and called off, for the enemy to spend their dodge on.
    if (ai.feint && b.cancelLock <= 0 && castTimeLeft(b) < b.cast.total * FEINT.left) {
      ai.feint = false;
      input.cancel = true;
    }
    return input;
  }
  // A catch held overhead goes where the bot aims when the hold ends: at the nearest solid thing within the throw.
  if (b.heave) {
    const a = abilityOf(b, b.heave.slot);
    const held = unitById(state, b.heave.target);
    const kb = a?.kind === "heave" ? a.onHit.knockback : undefined;
    if (held && kb) input.aim = throwAim(state, b, held, kb.distance);
    return input;
  }
  input.aim = { x: tgt.x, z: tgt.z };
  if (blind) return outOfSight(ctx, b, input);

  if (b.sewing?.seam && acting && targetIsEnemy) {
    const { slot, left } = b.sewing.seam;
    const a = abilityOf(b, slot);
    if (a?.kind === "groundAoe" && left < a.delay - D.reaction && !abilityBlocked(b, slot, a)) {
      const line = seamPath(state, b);
      if (line.some((q, i) => i > 0 && segmentDistance(p, line[i - 1]!, q) <= a.radius + p.radius * rules.areaBodyFactor)) return press(slot, input.aim);
    }
  }

  // ---------- a mouth (Champion.mouth) ----------
  const held = b.mouth?.content;
  const spit = kitAbility(b, "primary");
  if (held && spit?.kind === "spit" && acting && isReady(b, "primary") && !abilityBlocked(b, "primary", spit)) {
    if (held.kind === "ally") {
      // A friend taken out of a fight: carried off with a leap while the enemy is close, then set down on the far side.
      const away = { x: b.x - nx * 5, z: b.z - nz * 5 };
      const off = mobilitySlot && d < RESCUE_LEAP ? jump(mobilitySlot, away) : null;
      return off ?? press("primary", away);
    }
    // A shot, a crate or its own companion: at the target, when there is a line to it and it is in reach.
    const far = held.kind === "companion" ? spit.companion.range : 12;
    if (!blocker(state, b, tgt) && td < far - 1) return press("primary", leadAim(b, ai, D, tgt, timeToHit(spit, td, castScale, speedScale)));
  }
  const tongueSlot = findSlot(b, (a) => a.kind === "projectile" && !!a.tongue);
  const tongue = tongueSlot ? kitAbility(b, tongueSlot) : undefined;
  if (tongueSlot && tongue?.kind === "projectile" && acting && !abilityBlocked(b, tongueSlot, tongue)) {
    // An ally badly hurt with an enemy on it: taken out of the fight (and spat out on the far side, above).
    const rescue = champions(state).find(
      (t) => t.team === b.team && t !== b && onField(t) && t.hp < t.maxHp * RESCUE_HEALTH && Math.hypot(t.x - b.x, t.z - b.z) < tongue.range - 0.5 && standing.some((f) => Math.hypot(f.x - t.x, f.z - t.z) < RESCUE_THREAT),
    );
    if (rescue && clearLine(state, b, rescue) && rng.next() < dt * 4 * D.rate) return press(tongueSlot, { x: rescue.x, z: rescue.z });
    // Its own rider on it, an enemy in reach and nobody hitting the bot: licked off (aimed at its own feet), to spit at them.
    const rider = companionOf(state, b);
    const calm = state.roundTime - b.lastHurtAt > RIDE_AFTER_HIT;
    if (rider && !rider.dead && rider.inside === b.id && calm && targetIsEnemy && d < BUBBLE_RANGE && clearLine(state, b, p) && !hasStatus(p, "bubble") && rng.next() < dt * 1.5 * D.rate) {
      return press(tongueSlot, { x: b.x, z: b.z });
    }
  }

  // ---------- up on a perch, and a leap's second press ----------
  const leapSlot = ABILITY_SLOTS.find((s) => { const a = kitAbility(b, s); return a?.kind === "leap" && !a.toAlly; }) ?? null;
  const kitLeap = leapSlot ? kitAbility(b, leapSlot) : undefined;
  if (b.perch && acting) {
    // Off the wall at the enemy when the leap reaches them (it goes further from a perch, and its landing stuns); a
    // drop when they are within a bite. Otherwise it sits out its time up there.
    if (leapSlot && kitLeap?.kind === "leap" && isReady(b, leapSlot) && !blocked(b, "mobility") && d < leapReach(kitLeap, true) - 0.5) {
      return press(leapSlot, leadAim(b, ai, D, p, kitLeap.duration));
    }
    const bite = kitAbility(b, "primary");
    if (bite?.kind === "cone" && d < bite.range + 0.5) return press("primary", p);
    return input;
  }
  if (b.recast && acting && !blocked(b, "mobility") && b.hp < p.hp && (!powerReady(b) || b.recast.time < RECAST_LAST)) {
    // The second leap is the way out: taken when the bot is the one losing, once the bite its landing gave is spent
    // (or the window is about to close).
    if (rng.next() < dt * 8) return press(b.recast.slot, { x: b.x - nx * 6, z: b.z - nz * 6 });
  }

  // ---------- companion ----------
  const pet = companionOf(state, b);
  const cmdSlot = findSlot(b, (a) => a.kind === "companionCommand");
  const petDef = getChampion(b.champion).companion;
  if (pet && petDef) {
    // A companion is summoned by its command. It is paid from the first part of the bar; above the cap the bot saves
    // for the ultimate. One that is already out is left to finish what it is doing.
    const free = pet.dead && pet.respawn <= 0;
    // A command that bites or blows up would wake a sleeper.
    const wakes = (petDef.command.kind === "pounce" || petDef.command.kind === "roll" || petDef.command.kind === "chase") && hasStatus(p, "sleep");
    if (cmdSlot && free && !wakes && isReady(b, cmdSlot) && b.energy < COMMAND_ENERGY_CAP && rng.next() < dt * 0.9 * rate) {
      const cmd = petDef.command;
      if (cmd.kind === "sentry" && d < 12) return press(cmdSlot, { x: p.x - nz * 3 * ai.strafe, z: p.z + nx * 3 * ai.strafe });
      if (cmd.kind === "pounce" && d > 3 && d < cmd.maxRange) return press(cmdSlot, leadAim(b, ai, D, p, d / petDef.commandSpeed));
      // A boulder rolls straight: only with a clear run at the enemy.
      if (cmd.kind === "roll" && d > 2.5 && d < cmd.maxRange && clearLine(state, b, p)) {
        return press(cmdSlot, leadAim(b, ai, D, p, d / petDef.commandSpeed));
      }
      // A jar goes down just behind the bot, away from the enemy: cover to step behind, and a place to hide in.
      if (cmd.kind === "jar" && d < cmd.maxRange + 2) return press(cmdSlot, { x: b.x - nx * JAR_BEHIND, z: b.z - nz * JAR_BEHIND });
      // A post goes just behind the enemy: something for the next shove to drive them into.
      // A post with a ring (Grakk's Standard) goes down once the enemy is well inside where the ring will be, on their side.
      if (cmd.kind === "post" && cmd.aura) {
        if (d < cmd.aura.radius) return press(cmdSlot, { x: p.x + nx * 2.2, z: p.z + nz * 2.2 });
      } else if (cmd.kind === "post" && d > 2 && d < cmd.maxRange - 2.5) return press(cmdSlot, { x: p.x + nx * 2.2, z: p.z + nz * 2.2 });
      // A mine is thrown at the enemy's feet: on one who is held it lands for certain, and up close it is the way out.
      if (cmd.kind === "chase" && d < cmd.maxRange && (blocked(p, "move") || d < 5 || rng.next() < 0.3)) return press(cmdSlot, leadAim(b, ai, D, p, cmd.armTime * 0.5));
      // A well goes just behind the enemy, to drag them away from where they want to be (and toward the bot's crates).
      if (cmd.kind === "well" && d < cmd.maxRange - 1) return press(cmdSlot, { x: p.x + nx * 1.5, z: p.z + nz * 1.5 });
      // A circle goes round the bot itself when the enemy is on top of it (they leave over its line, or stay), or
      // round an enemy who is standing still: held, winding up, or simply not walking.
      if (cmd.kind === "circle") {
        if (d < MELT_REACH) return press(cmdSlot, { x: b.x, z: b.z });
        if (d < cmd.maxRange && (blocked(p, "move") || !!p.cast || Math.hypot(p.vx, p.vz) < 1)) return press(cmdSlot, { x: p.x, z: p.z });
      }
      // A stake goes just behind the enemy: in their way out, and a wall at their back for the line and the leap off it.
      if (cmd.kind === "stake" && d > 3 && d + STAKE_BEHIND < cmd.maxRange) return press(cmdSlot, { x: p.x + nx * STAKE_BEHIND, z: p.z + nz * STAKE_BEHIND });
      // A gate pair: the far ring beside the enemy, sent from far enough that the ring left behind is not in the fight.
      if (cmd.kind === "gate" && d > GATE_APART && d < cmd.maxRange) {
        const off = cmd.radius + p.radius + GATE_BESIDE;
        return press(cmdSlot, { x: p.x - nz * off * ai.strafe, z: p.z + nx * off * ai.strafe });
      }
      // A lantern lights the bot's side: between it and an ally close by, or just behind the bot, away from the enemy.
      // A rider goes on whoever of its side has just been hit: an ally in its reach, or the bot itself.
      if (cmd.kind === "ride" && !abilityBlocked(b, cmdSlot, kitAbility(b, cmdSlot)!)) {
        const hit = champions(state)
          .filter((t) => t.team === b.team && onField(t) && state.roundTime - t.lastHurtAt < RIDE_AFTER_HIT && Math.hypot(t.x - b.x, t.z - b.z) <= cmd.maxRange)
          .reduce<ChampionUnit | null>((worst, t) => (!worst || t.hp / t.maxHp < worst.hp / worst.maxHp ? t : worst), null);
        if (hit) return press(cmdSlot, { x: hit.x, z: hit.z });
      }
      if (cmd.kind === "lantern" && d < 12) {
        const ally = champions(state).find((t) => t.team === b.team && t !== b && !t.dead && Math.hypot(t.x - b.x, t.z - b.z) < LANTERN_ALLY_RANGE);
        return press(cmdSlot, ally ? { x: (b.x + ally.x) / 2, z: (b.z + ally.z) / 2 } : { x: b.x - nx * LANTERN_BEHIND, z: b.z - nz * LANTERN_BEHIND });
      }
      // A double goes out to the enemy's side: a second line of fire at them, and somebody else to be shot at.
      // Split, the bot faces the enemy: the two step apart across the line to it, two lines of fire side by side.
      if (cmd.kind === "double" && cmd.split) {
        if (d < DOUBLE_SPLIT_RANGE) return press(cmdSlot, { x: p.x, z: p.z });
      } else if (cmd.kind === "double" && d < cmd.maxRange + DOUBLE_FLANK) return press(cmdSlot, { x: p.x - nz * DOUBLE_FLANK * ai.strafe, z: p.z + nx * DOUBLE_FLANK * ai.strafe });
      // A fork stands where the bot's side fights: on an ally close by, or in front of the bot toward the enemy, near
      // enough that the bot stands in its hum and an enemy who comes in is inside its pulse.
      if (cmd.kind === "magnet" && d < cmd.maxRange && pet.dead) {
        return press(cmdSlot, { x: b.x - nz * ai.strafe * 3, z: b.z + nx * ai.strafe * 3 });
      }
      if (cmd.kind === "sanctuary" && d < SUN_NEAR && b.energy < rules.energy.max) return press(cmdSlot, { x: b.x + nx * Math.min(SUN_AHEAD, d / 2), z: b.z + nz * Math.min(SUN_AHEAD, d / 2) });
      // A bat is sent at the enemy: where they will be when it gets there.
      if (cmd.kind === "bat" && d < cmd.maxRange) return press(cmdSlot, leadAim(b, ai, D, p, d / petDef.commandSpeed));
      // A spirit is sent onto the enemy (it sits on it and weakens it), where the enemy will be when it gets there.
      if (cmd.kind === "spirit" && d < cmd.maxRange) return press(cmdSlot, leadAim(b, ai, D, p, d / petDef.commandSpeed));
      if (cmd.kind === "fork" && d < 12) {
        const ally = champions(state).find((t) => t.team === b.team && t !== b && !t.dead && Math.hypot(t.x - b.x, t.z - b.z) < FORK_ALLY_RANGE);
        const k = Math.min(cmd.maxRange, Math.max(FORK_MIN, Math.min(d - FORK_SHORT, cmd.aura.radius - FORK_HUM_SLACK)));
        return press(cmdSlot, ally ? { x: ally.x, z: ally.z } : { x: b.x + nx * k, z: b.z + nz * k });
      }
    }
    // Hurt, with its jar standing within a scuttle: into it, to heal and come out of the steam.
    const hideSlot = findSlot(b, (a) => a.kind === "scurry" && !!a.hidesInCompanion);
    if (hideSlot && acting && liesAsCover(pet) && isReady(b, hideSlot) && !blocked(b, "mobility") && b.hp < b.maxHp * JAR_HURT) {
      const jd = Math.hypot(pet.x - b.x, pet.z - b.z);
      const slide = kitAbility(b, hideSlot);
      if (slide?.kind === "scurry" && jd < slide.maxRange && rng.next() < dt * 3 * rate) return press(hideSlot, { x: pet.x, z: pet.z });
    }
    // Hook to the companion while it holds the enemy.
    const hookSlot = findSlot(b, (a) => a.kind === "projectile" && a.throughCompanion?.kind === "pullCaster");
    if (hookSlot && acting && !sleeper && !pet.dead && pet.mode === "engage" && pet.target === p.id && d > 6 && clearLine(state, b, pet) && rng.next() < dt * 2.5) {
      return press(hookSlot, { x: pet.x, z: pet.z });
    }
    // Its companion lying as cover with the enemy near the circle it would be swung round on (its distance from the
    // bot, bent as far as the swing bends): hooked, to be swung at them (the bot's aim, on the enemy, is the cursor at
    // the end of the latch).
    const flingSlot = findSlot(b, (a) => a.kind === "projectile" && a.throughCompanion?.kind === "fling");
    const flingA = flingSlot ? kitAbility(b, flingSlot, false) : undefined;
    const flung = flingA?.kind === "projectile" && flingA.throughCompanion?.kind === "fling" ? flingA.throughCompanion : undefined;
    if (flingSlot && flingA?.kind === "projectile" && flung && acting && sees && !b.yank && liesAsCover(pet)) {
      const pd = Math.hypot(pet.x - b.x, pet.z - b.z);
      // The radius the swing can end on (planFlight): bent from where it lies, held to the fling's reach.
      const minR = flung.stopDistance + pet.radius;
      const lo = Math.max(minR, Math.min(flung.range, pd - flung.bendIn));
      const hi = Math.max(minR, Math.min(flung.range, pd + flung.bendOut));
      const reach = d > lo - FLING_SLACK && d < hi + FLING_SLACK;
      if (reach && pd > flung.stopDistance + 1 && pd < flingA.range - 0.5 && clearLine(state, b, pet) && rng.next() < dt * 3 * rate) return press(flingSlot, { x: pet.x, z: pet.z });
    }
    // Its companion over a circle with the enemy inside: the shot that is stamped through it is fired at the companion.
    const stampSlot = findSlot(b, (a) => a.kind === "projectile" && a.throughCompanion?.kind === "stamp");
    const ring = petDef.command;
    if (stampSlot && ring.kind === "circle" && acting && sees && !pet.dead && pet.mode === "circle" && !hasStatus(p, "doom")) {
      const held = Math.hypot(p.x - pet.tx, p.z - pet.tz) < ring.radius - 0.4;
      const far = Math.hypot(pet.x - b.x, pet.z - b.z) > rules.projectile.companionArmDistance + 0.5;
      if (held && far && clearLine(state, b, pet) && rng.next() < dt * 5 * rate) return press(stampSlot, { x: pet.x, z: pet.z });
    }
    // Its own mine with the enemy inside its blast: set off with the shot that does that, if there is a line to it.
    const fuseSlot = findSlot(b, (a) => a.kind === "projectile" && a.throughCompanion?.kind === "detonate");
    const mineCmd = petDef.command;
    if (fuseSlot && mineCmd.kind === "chase" && acting && sees && !pet.dead && (pet.mode === "arm" || pet.mode === "chase" || pet.mode === "kicked")) {
      const near = Math.hypot(p.x - pet.x, p.z - pet.z) < mineCmd.radius;
      if (near && clearLine(state, b, pet) && rng.next() < dt * 4 * rate) return press(fuseSlot, { x: pet.x, z: pet.z });
    }
    // Its own fork with the enemy inside its pulse, and ready to be rung: rung with the shot that does that.
    const ringSlot = findSlot(b, (a) => a.kind === "projectile" && a.throughCompanion?.kind === "ring");
    const forkCmd = petDef.command;
    if (ringSlot && forkCmd.kind === "fork" && acting && sees && !pet.dead && pet.mode === "stand" && pet.ringLock <= 0) {
      const near = Math.hypot(p.x - pet.x, p.z - pet.z) < forkCmd.pulse.radius;
      const pd = Math.hypot(pet.x - b.x, pet.z - b.z);
      // A sleeper is rung awake only into something solid.
      const kb = forkCmd.pulse.onHit.knockback;
      const slam = !!kb && wallBehind(state, pet, p, kb.distance);
      if (near && (slam || !sleeper) && pd > rules.projectile.companionArmDistance + 0.3 && clearLine(state, b, pet) && rng.next() < dt * 6 * rate) return press(ringSlot, { x: pet.x, z: pet.z });
    }
    // Its companion lying between the bot and the enemy: knocked on at them with the blow that does that, when it is
    // in reach and the enemy is further along the same line, within the roll.
    const pushSlot = findSlot(b, (a) => a.kind === "smash" && !!a.companionPush);
    const smash = pushSlot ? kitAbility(b, pushSlot) : undefined;
    if (pushSlot && smash?.kind === "smash" && acting && sees && liesAsCover(pet)) {
      const bx = pet.x - b.x;
      const bz = pet.z - b.z;
      const bd = Math.hypot(bx, bz);
      const ex = p.x - pet.x;
      const ez = p.z - pet.z;
      const ed = Math.hypot(ex, ez);
      const inReach = bd > 0.05 && bd < smash.distance + smash.radius - PUSH_REACH_SLACK;
      if (inReach && ed > 0.05 && ed < smash.companionPush! + 1 && (bx * ex + bz * ez) / (bd * ed) > PUSH_ALIGN) {
        // Aimed at the enemy, not at the Boulder: the blow sends it at the cursor (companionPushOf). Should the circle
        // aimed that way miss it, at the Boulder itself: it then goes on along the same line, away from the bot.
        const pd = Math.hypot(p.x - b.x, p.z - b.z) || 1;
        const cx = b.x + ((p.x - b.x) / pd) * smash.distance;
        const cz = b.z + ((p.z - b.z) / pd) * smash.distance;
        const covers = Math.hypot(pet.x - cx, pet.z - cz) < smash.radius - PUSH_REACH_SLACK;
        return press(pushSlot, covers ? { x: p.x, z: p.z } : { x: pet.x, z: pet.z });
      }
    }
    // Its companion lying between the bot and the enemy, and a roll that sends it off: rolled into, at them.
    const launchSlot = findSlot(b, (a) => a.kind === "roll" && !!a.launchCompanion);
    const cmd = getChampion(b.champion).companion?.command;
    const launch = cmd?.kind === "post" ? cmd.launch : undefined;
    const rollA = launchSlot ? kitAbility(b, launchSlot) : undefined;
    if (launchSlot && launch && rollA?.kind === "roll" && acting && sees && liesAsCover(pet) && !blocked(b, "mobility")) {
      const bx = pet.x - b.x;
      const bz = pet.z - b.z;
      const bd = Math.hypot(bx, bz);
      const ex = p.x - pet.x;
      const ez = p.z - pet.z;
      const ed = Math.hypot(ex, ez);
      if (bd > 1.5 && bd < rollA.maxRange && ed > 0.05 && ed < launch.distance && (bx * ex + bz * ez) / (bd * ed) > PUSH_ALIGN && rng.next() < dt * 3) {
        return press(launchSlot, { x: pet.x + (bx / bd), z: pet.z + (bz / bd) });
      }
    }
  }

  if (!acting) return input;

  // ---------- offence, by ability kind ----------
  const inWay = blocker(state, b, tgt);
  // (What it means to shoot, a drum say, does not stand in its own way: trickShot has seen to the line.)
  const block = inWay && inWay.x === tgt.x && inWay.z === tgt.z ? null : inWay;
  const clear = !block;
  // Something that can be shot down stands in the way (a crate, a raised wall): shoot it.
  const shootable = !!block && breakable(block) && td < 12;
  // Held where it stands, by whatever status does that (a stun, a root, a sleep), or busy with its own wind-up.
  const controlled = blocked(p, "move") || !!p.forced || !!p.cast;
  // Asleep for a while yet: any damage would wake it. Only a shove into something solid is worth that.
  const asleep = targetIsEnemy && sleeper;
  // A line that reels the bot in: thrown at a wall (its own stake too) a leap away from an enemy who is
  // out of reach. From the perch the leap goes further, and its landing stuns.
  const lineSlot = findSlot(b, (a) => a.kind === "projectile" && !!a.tether);
  const line = lineSlot ? kitAbility(b, lineSlot) : undefined;
  if (lineSlot && line?.kind === "projectile" && kitLeap?.kind === "leap" && sees && targetIsEnemy && !asleep && d > LINE_MIN && !abilityBlocked(b, lineSlot, line)) {
    const spot = lineSpot(state, b, p, line.range, leapReach(kitLeap, true) - 1);
    if (spot && rng.next() < dt * 3 * rate) return press(lineSlot, spot);
  }
  // ---------- EX versions ----------
  // A quarter of the bar: spent when it buys a slam, or (below the cap, where the bar is not being kept for the
  // ultimate) what the base version cannot do at all. Only at the enemy champion: `block` is the line to the target.
  if (sees && targetIsEnemy) {
    for (const slot of ABILITY_SLOTS) {
      const a = exOf(slot);
      if (!a) continue;
      switch (a.kind) {
        case "groundAoe": {
          const kb = a.onHit.knockback;
          if (!a.spendsLight || !kb || d > a.maxRange + a.radius / 2 || rng.next() >= dt * 6 * rate) break;
          // Spend the shared healing cooldown on a wall angle or a finishing blow. Prefer a charged
          // lantern in the circle when several directions work. Keep the heal on open ground otherwise.
          const pet = companionOf(state, b);
          const cmd = getChampion(b.champion).companion?.command;
          let best: Vec2 | undefined;
          let score = -1;
          for (let k = 0; k < THROW_AIMS; k++) {
            const angle = k * TAU / THROW_AIMS;
            const dx = Math.sin(angle);
            const dz = Math.cos(angle);
            const aim = { x: p.x - dx * a.radius / 2, z: p.z - dz * a.radius / 2 };
            if (Math.hypot(aim.x - b.x, aim.z - b.z) > a.maxRange) continue;
            const charges = pet && cmd?.kind === "lantern" ? lanternCharges(pet, cmd, { ...aim, radius: a.radius }) : 0;
            const slam = shoveOutcome(state, p, dx, dz, kb.distance).slam;
            const damage = a.onHit.damage + charges * a.spendsLight + (slam ? rules.slam.damage : 0);
            if (!slam && (sleeper || p.hp > damage)) continue;
            if (damage > score) {
              best = aim;
              score = damage;
            }
          }
          if (best) return press(slot, best, true);
          break;
        }
        case "possess": {
          // Walking the enemy (Varga's Puppeteer): at one winding something heavy up, to cut it and be off with them; to bring
          // them to a friend close by; now and then otherwise. Below the cap, as the bar is for its R and its ultimate too.
          if (!a.enemy.puppet || sleeper || block || d > a.range - LUNGE_SHORT || b.energy >= EX_ENERGY_CAP) break;
          const friend = champions(state).some((t) => t.team === b.team && t !== b && onField(t) && Math.hypot(t.x - p.x, t.z - p.z) < PUPPET_FRIEND);
          if (rng.next() < dt * (p.cast && p.cast.slot !== "primary" ? 4 : friend ? 0.8 : 0.3) * rate) return press(slot, leadAim(b, ai, D, p, (a.castTime ?? 0) + d / (a.range / a.duration)), true);
          break;
        }
        case "projectile": {
          if (a.jump?.chain) {
            // A chord that goes on jumping (Trill's Arpeggio), in place of the plain one while the bar is not being kept:
            // when the first jump finds a friend with health to take back near the enemy, the readier the fuller its tune.
            const radius = a.jump.radius;
            if (block || sleeper || d > a.range - 1 || b.energy >= EX_ENERGY_CAP) break;
            const friend = champions(state).some((t) => t.team === b.team && onField(t) && t.healCap - t.hp >= (a.allyHeal ?? 0) * LANDED_HEAL_SHARE && Math.hypot(t.x - p.x, t.z - p.z) < radius);
            if (friend && rng.next() < dt * (0.5 + tonesOf(b)) * rate) return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
            break;
          }
          if (a.thrown) {
            // Its own weapon (Solara's Comet): thrown past an enemy out of its swing, so that it flies back through them;
            // eagerly at one who keeps away from it, below the cap.
            if (block || d < profile.keepRange.max + 1 || d > a.range - 0.5 || sleeper || b.energy >= EX_ENERGY_CAP) break;
            if (rng.next() < dt * 5 * rate) {
              const at = leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale));
              return press(slot, { x: at.x + nx * THROW_PAST, z: at.z + nz * THROW_PAST }, true);
            }
            break;
          }
          if (a.onHit.status?.some((st) => st.id === "bleed")) {
            // A shot that bleeds (Borza's Barbed Bolt): below the cap, at an enemy not bleeding yet; eagerly at one on
            // the run, whose wound bleeds the faster for it.
            if (block || d > a.range - 1 || hasStatus(p, "bleed") || sleeper || b.energy >= EX_ENERGY_CAP) break;
            const running = Math.hypot(p.mvx, p.mvz) > 1 && !blocked(p, "move");
            if (rng.next() < dt * (running ? 2 : 0.6) * rate) return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
            break;
          }
          if (a.onHit.status?.some((st) => st.id === "net" || st.id === "root")) {
            // A shot that holds (a net, a root): at an enemy coming in close, or now and then below
            // the cap; never at one held already.
            if (block || d > a.range - 1 || hasStatus(p, "net") || hasStatus(p, "root") || hasStatus(p, "stun") || sleeper) break;
            const chance = d < NET_RANGE ? dt * 3 * rate : b.energy < EX_ENERGY_CAP ? dt * 0.8 * rate : 0;
            if (rng.next() < chance) return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
            break;
          }
          if (a.unload) {
            // The drum unloaded at once is a shove, hardest up close: when it would end in something solid, or (below
            // the cap) to get an enemy that close off the bot.
            const blast = a.onHit.knockback;
            if (!blast || block || d > a.range - 1 || b.ammo < UNLOAD_ROUNDS) break;
            const slam = shoveOutcome(state, p, nx, nz, shoveDistance(blast, d)).slam;
            const chance = slam ? dt * 8 : d < UNLOAD_RANGE && b.energy < EX_ENERGY_CAP && !sleeper ? dt * 2 * rate : 0;
            if (rng.next() < chance) return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
            break;
          }
          if (a.fan && !a.onHit.knockback) {
            // A shotgun that does not shove: up close, where most of it lands, while the bar is not kept for the ultimate.
            if (asleep || block || d > SHOTGUN_RANGE || b.energy >= EX_ENERGY_CAP) break;
            // Weighed once a basic attack is ready again (every half second or so): about one shot in six goes as the fan.
            if (rng.next() < dt * 10 * rate) return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
            break;
          }
          // A doom on a shorter fuse: below the cap, from close (where there is little time to find a cleanse), or
          // eagerly when the bot is hurt and wants the health it drains back sooner.
          if (a.onHit.status?.some((st) => st.id === "doom")) {
            if (block || d > a.range - 1 || hasStatus(p, "doom") || sleeper) break;
            const hurt = b.hp < b.maxHp * CANDLE_HURT;
            const chance = hurt ? dt * 3 * rate : b.energy < EX_ENERGY_CAP && d < SHORT_FUSE_RANGE ? dt * 0.8 * rate : 0;
            if (rng.next() < chance) return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
            break;
          }
          // A shove shot, away or back toward the bot: when the body would end in something solid.
          const kb = a.onHit.knockback;
          if (!kb || block || d > a.range - 1) break;
          if (kb.over !== undefined) {
            // A hook that throws the catch over the bot: when what is solid is behind the bot, within the throw.
            if (wallBehind(state, p, b, kb.over, true) && rng.next() < dt * 6 * rate) return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
            break;
          }
          const dir = kb.toward ? -1 : 1;
          const limit = kb.toward ? Math.max(0, d - b.radius - p.radius) : Infinity;
          if (shoveOutcome(state, p, nx * dir, nz * dir, kb.distance, false, limit).slam && rng.next() < dt * 6 * rate) {
            return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
          }
          // A melee kit's hook: drag an enemy that keeps out of reach back into it (below the cap).
          if (kb.toward && !ranged && d > profile.keepRange.max + kb.distance && b.energy < EX_ENERGY_CAP && !sleeper && rng.next() < dt * 2 * rate) {
            return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)), true);
          }
          break;
        }
        case "blink": {
          // Arrive just short of the enemy, on the bot's side of them: the blast throws them on, into what is behind.
          const kb = a.arrival?.onHit.knockback;
          const gap = b.radius + p.radius + EX_BLINK_GAP;
          if (!kb || blocked(b, "mobility") || d < gap + 1 || d - gap > a.maxRange) break;
          if (shoveOutcome(state, p, nx, nz, kb.distance).slam && rng.next() < dt * 4 * rate) return press(slot, { x: p.x - nx * gap, z: p.z - nz * gap }, true);
          break;
        }
        case "dash": {
          const base = kitAbility(b, slot);
          // A slide that throws, the EX of a grab (Gochu's Crab Slide): at an enemy past the grab's reach and within
          // the slide's, eagerly when something solid stands behind the bot to throw them into.
          const over = a.onHit.knockback?.over;
          if (over !== undefined) {
            if (base?.kind !== "cone" || blocked(b, "mobility") || d <= base.range || d > a.maxRange + b.radius + p.radius) break;
            const slam = shoveOutcome(state, b, -nx, -nz, over, true).slam;
            if (rng.next() < (slam ? dt * 4 : b.energy < EX_ENERGY_CAP ? dt * 1.2 * rate : 0)) return press(slot, p, true);
            break;
          }
          // The longer charge, from where the base one does not reach.
          if (base?.kind !== "dash" || blocked(b, "mobility") || d <= base.maxRange || d > a.maxRange - 0.5) break;
          const carried = a.maxRange - d + (a.carry?.beyond ?? 0);
          const slam = shoveOutcome(state, p, nx, nz, carried, true).slam;
          const lands = controlled || hasStatus(p, "slow");
          const chance = slam && lands ? dt * 6 : b.energy < EX_ENERGY_CAP && (slam || (lands && !sleeper)) ? dt * 1.5 * rate : 0;
          if (rng.next() < chance) return press(slot, { x: b.x + nx * a.maxRange, z: b.z + nz * a.maxRange }, true);
          break;
        }
        case "leap": {
          // A leap that throws off whoever stands on the bot as it takes off: away from an enemy within its blow,
          // eagerly when they would be thrown into something solid.
          if (a.landing.onHit.knockback && a.landing.allies && !blocked(b, "mobility") && d < a.maxRange && !sleeper) {
            const friend = champions(state).find(t => t.team === b.team && t !== b && onField(t)
              && Math.hypot(t.x - b.x, t.z - b.z) <= a.maxRange && Math.hypot(t.x - p.x, t.z - p.z) < a.landing.radius);
            if (friend || (b.energy < EX_ENERGY_CAP && rng.next() < dt * 2 * rate))
              return press(slot, friend ? { x: friend.x, z: friend.z } : leadAim(b, ai, D, p, a.duration), true);
            break;
          }
          if (a.takeoff) {
            if (blocked(b, "mobility") || d > a.takeoff.radius + p.radius * rules.areaBodyFactor - 0.2) break;
            const kb = a.takeoff.onHit.knockback;
            const slam = !!kb && badLanding(state, b, p, kb.distance);
            if (rng.next() < (slam ? dt * 8 : dt * 3 * rate)) return press(slot, { x: b.x - nx * a.maxRange, z: b.z - nz * a.maxRange }, true);
            break;
          }
          // A leap that takes its allies along (Hitchhiker): a dive for two, when a friend stands close enough to ride
          // and the enemy is in reach of the landing, below the cap.
          // Alone, its landing's shield makes it the better way out from an enemy on top of a hurt bot.
          if (a.hitch) {
            if (blocked(b, "mobility") || b.energy >= EX_ENERGY_CAP) break;
            const friend = champions(state).some((t) => t !== b && t.team === b.team && onField(t) && Math.hypot(t.x - b.x, t.z - b.z) <= a.hitch!.radius + t.radius);
            if (friend && !b.mouth && !sleeper && d <= a.maxRange && rng.next() < dt * 2 * rate) return press(slot, leadAim(b, ai, D, p, a.duration), true);
            if (b.hp < b.maxHp * HITCH_ESCAPE_HEALTH && d < HITCH_ESCAPE_RANGE && rng.next() < dt * 3 * rate) return press(slot, { x: b.x - nx * a.maxRange, z: b.z - nz * a.maxRange }, true);
            break;
          }
          const base = kitAbility(b, slot);
          // A leap in place of another way in, that throws whoever it lands on (Solara's Sunfall): at an enemy held or
          // busy, or one the landing would throw into something solid. Half a bar is not spent on a maybe.
          if (base?.kind !== "leap" && a.landing.onHit.knockback) {
            if (blocked(b, "mobility") || sleeper || d < 3 || d > a.maxRange) break;
            const slam = shoveOutcome(state, p, nx, nz, a.landing.onHit.knockback.distance).slam;
            const at = leadAim(b, ai, D, p, (a.castTime ?? 0) + a.duration);
            // Down on the near side of them, so they fly on the way it came.
            if (rng.next() < dt * (slam ? 3 : controlled ? 2 : 0.4) * rate) return press(slot, { x: at.x - nx, z: at.z - nz }, true);
            break;
          }
          // A leap that is off a wall wherever it starts: from where the plain one does not reach, below the cap.
          if (base?.kind !== "leap" || !a.offWall?.always || ranged || blocked(b, "mobility") || sleeper) break;
          if (d > base.maxRange + 0.5 && d < leapReach(a, true) - 0.5 && b.energy < EX_ENERGY_CAP && rng.next() < dt * 1.5 * rate) {
            return press(slot, leadAim(b, ai, D, p, a.duration), true);
          }
          break;
        }
        case "veil": {
          // The ambush that throws, when the enemy stands in front of something to be thrown into.
          const kb = a.ambush?.knockback;
          if (kb && d >= 3.5 && d <= 10 && shoveOutcome(state, p, nx, nz, kb.distance + EX_VEIL_SLACK).slam && rng.next() < dt * 1.2 * rate) return press(slot, p, true);
          // An ambush that only puts a status on (a blind): below the cap, from a few steps off, at an enemy without it.
          const st = a.ambush?.status?.[0];
          if (!kb && st && d >= 3 && d <= 8 && !hasStatus(p, st.id) && b.energy < EX_ENERGY_CAP && rng.next() < dt * 1.2 * rate) return press(slot, p, true);
          break;
        }
        case "fakeOut": {
          // The bluff that blinds: against an enemy winding up a blow it turns, from inside the cloud it would leave.
          const blow = p.cast ? abilityOf(p, p.cast.slot) : undefined;
          const turned = !!blow && blow.kind !== "groundAoe" && blow.kind !== "leap";
          if (a.cloud && turned && d < a.cloud.radius + p.radius && rng.next() < dt * 8 * rate) return press(slot, p, true);
          // ...or one that simply stands on top of the bot: its next blow is not far off, and a ranged kit this
          // close has nothing better to buy with the quarter.
          if (a.cloud && !blow && d < a.cloud.radius + p.radius && rng.next() < dt * 3 * rate) return press(slot, p, true);
          break;
        }
        case "firewall": {
          // A field that also gives its own side something: below the cap, across
          // where the enemy stands, as the base field is laid.
          if (!a.allies || b.energy >= EX_ENERGY_CAP || d < 2.5 || d > a.maxRange + a.halfLength) break;
          if (rng.next() < dt * 1.5 * rate) return press(slot, { x: b.x + nx * Math.min(d * 0.55, a.maxRange), z: b.z + nz * Math.min(d * 0.55, a.maxRange) }, true);
          break;
        }
        case "buff": {
          // A buff that also runs its side's cooldowns faster (tempo): below the cap, when those in its reach are
          // waiting on enough buttons for it to matter.
          if (!a.status.some((st) => STATUSES[st.id].modifies?.cooldownRate === "more") || b.energy >= EX_ENERGY_CAP) break;
          const side = champions(state).filter((t) => t.team === b.team && !t.dead && (t === b || Math.hypot(t.x - b.x, t.z - b.z) < a.radius));
          const waiting = side.reduce((n, t) => n + COOLDOWN_SLOTS.filter((s) => t.cooldowns[s] > TEMPO_WORTH).length, 0);
          if (waiting >= TEMPO_BUTTONS && rng.next() < dt * 1.5 * rate) return press(slot, p, true);
          break;
        }
        case "nova": {
          // A wider burst that only holds (a fear): below the cap, at an enemy close by that the plain one would not
          // reach and this one does.
          const base = kitAbility(b, slot);
          if (base?.kind !== "nova" || a.onHit.knockback || !a.onHit.status?.length || b.energy >= EX_ENERGY_CAP || sleeper) break;
          const reach = p.radius * rules.areaBodyFactor;
          if (d > base.radius + reach && d < a.radius + reach - EX_NOVA_SLACK && rng.next() < dt * 3 * rate) return press(slot, p, true);
          break;
        }
        default:
          // A bristle stance is raised reactively above.
          break;
      }
    }
  }

  // Its lantern hangs with room to grow, and the enemy is out of reach (or asleep): the basic attack feeds it. A fresh
  // one (its light still at the base) is fed now and then with the enemy near too: a dust into it heals 1 more a second
  // for the rest of its time, worth more than the few points it would deal (and a summon every 14 s is not wasted).
  const lamp = petDef?.command;
  const dust = kitAbility(b, "primary");
  if (pet && !pet.dead && pet.mode === "lantern" && lamp?.kind === "lantern" && pet.light < lamp.light.max && dust?.kind === "projectile" && dust.throughCompanion?.kind === "feed") {
    const pd = Math.hypot(pet.x - b.x, pet.z - b.z);
    const free = isReady(b, "primary") && !abilityBlocked(b, "primary", dust);
    const reachable = pd < dust.range - 1 && pd > rules.projectile.companionArmDistance + 0.5 && clearLine(state, b, pet);
    const fresh = pet.light <= lamp.light.base && rng.next() < LANTERN_FRESH_FEED;
    if (free && reachable && (td > dust.range || asleep || fresh) && rng.next() < dt * 6) return press("primary", { x: pet.x, z: pet.z });
  }

  // Its own gate pair is open: a shot into one ring comes out of the other. The shove shot goes through when that
  // ends in something solid (the thrown body passes the pair too); the basic attack when there is no straight shot.
  if (myGate?.open && sees && targetIsEnemy && !asleep) {
    for (const slot of ["secondary", "primary"] as const) {
      const a = kitAbility(b, slot);
      if (a?.kind !== "projectile" || a.fan || !isReady(b, slot) || abilityBlocked(b, slot, a)) continue;
      const via = throughGate(state, b, p, myGate, a.range - 1);
      if (!via) continue;
      const kb = a.onHit.knockback;
      const worth = slot === "primary" ? !clear || d > a.range : !!kb && shoveOutcome(state, p, via.dx, via.dz, kb.distance).slam && rng.next() < dt * 6 * rate;
      if (!worth) continue;
      // Led as any shot is, the image moving as the enemy does.
      return press(slot, leadAim(b, ai, D, { id: p.id, x: via.aim.x, z: via.aim.z, vx: p.vx, vz: p.vz, radius: p.radius }, timeToHit(a, via.length, castScale, speedScale)));
    }
  }

  // A diver is on it: whatever holds or moves them goes off now, not when it comes up.
  if (pressed && !asleep && clear && targetIsEnemy) {
    const slot = "e" as const;
    const a = kitAbility(b, slot);
    if (a && isReady(b, slot) && !abilityBlocked(b, slot, a) && !blocked(p, "move") && (a.kind === "projectile" || (a.kind === "groundAoe" && !a.allies && d < a.maxRange)) && rng.next() < dt * 5 * D.wit) {
      return press(slot, leadAim(b, ai, D, p, timeToHit(a, d, castScale, speedScale)));
    }
  }

  for (const slot of OFFENCE_ORDER) {
    const a = kitAbility(b, slot);
    if (a?.kind === "groundAoe" && a.unravel && (b.sewing?.pins.length ?? 0) < a.unravel.hits) {
      if (!asleep && targetIsEnemy && d < a.maxRange && exOf(slot) && (controlled || p.hp < a.onHit.damage * a.unravel.hits))
        return press(slot, leadAim(b, ai, D, tgt, timeToHit(a, d, castScale, speedScale)), true);
      continue;
    }
    // A button a status forbids (a drum being reloaded, a silence) is not pressed.
    if (!a || !isReady(b, slot) || abilityBlocked(b, slot, a)) continue;
    const lead = (dist: number) => leadAim(b, ai, D, tgt, timeToHit(a, dist, castScale, speedScale));
    if (asleep) {
      // A sleeper is left asleep: only a shove that throws it into something solid is worth waking it for. A heal
      // channel does not touch it.
      const kb = "onHit" in a ? a.onHit.knockback : undefined;
      const slams = !!kb && (a.kind === "cone" || a.kind === "projectile") && badLanding(state, b, p, kb.distance);
      // Nor does a heal circle that deals nothing (Moonpollen: its blind is a touch, no damage).
      const gentle = a.kind === "groundAoe" && !!a.allies && a.onHit.damage <= 0;
      if (!slams && !gentle && !(a.kind === "channel" && a.allyTick)) continue;
    }
    switch (a.kind) {
      case "nova":
        if (a.wave?.falloff) {
          // Worth most up close: at once on whoever is near, and now and then on one further out than that.
          if (targetIsEnemy && (d < a.radius * WAVE_NEAR || (d < a.radius - 1 && rng.next() < dt * 0.4 * rate))) return press(slot, p);
          break;
        }
        if (a.wave && d < a.radius - 1) return press(slot, p);
        break;
      case "groundAoe": {
        if (a.allies) {
          const aim = healAim(ctx, b, a, D);
          if (aim) return press(slot, aim);
          break;
        }
        if (a.spheres) {
          // Round itself, and slow to go off (Varga's Blood Rite): with the enemy well inside, the readier when they are held.
          if (targetIsEnemy && d < a.radius * RITE_INSIDE && rng.next() < dt * (controlled ? 6 : 1) * urge) return press(slot, p);
          break;
        }
        if (!targetIsEnemy || d > a.maxRange - (slot === "ultimate" ? 0.5 : 0)) break;
        // Another sleep on one still asleep is wasted.
        if (hasStatus(p, "sleep") && a.onHit.status?.some((st) => st.id === "sleep")) break;
        // A polymorph takes the enemy's buttons away: not on one that is a frog already, and eagerly while it has its
        // way out or its defence ready (what the frog denies).
        const frogs = !!a.onHit.status?.some((st) => st.id === "frog");
        if (frogs && hasStatus(p, "frog")) break;
        const denies = frogs && (isReady(p, "mobility") || isReady(p, "q"));
        const chance = slot === "ultimate" ? dt * 0.7 * urge : dt * (denies ? 1.5 : 0.5) * rate;
        if (controlled || (slot !== "ultimate" && hasStatus(p, "slow")) || rng.next() < chance) return press(slot, lead(d));
        break;
      }
      case "projectile": {
        if (slot === "primary") {
          if ((clear || shootable) && td < a.range + 0.5) return press(slot, lead(td));
        } else if (a.onHit.snuffsDoom || a.onHit.status?.some((st) => st.id === "jinx")) {
          // A jinx. To set off the bot's own candle over the enemy once it is fed full, or when the bot wants its health
          // now; otherwise at an enemy close by whose escape is ready, the button they are about to want.
          if (!targetIsEnemy || !clear || d > a.range - 0.5) break;
          const lit = a.onHit.snuffsDoom ? doomOf(p, b.id) : undefined;
          const lined = !!lit && ((lit.fed ?? 0) >= CANDLE_FED || b.hp < b.maxHp * CANDLE_HURT);
          const escape = d < JINX_RANGE && p.cooldowns.mobility <= 0 && !hasStatus(p, "jinx");
          // Now and then at anyone in its reach too: whatever they press while it lasts fizzles.
          const poke = !a.onHit.snuffsDoom && !hasStatus(p, "jinx");
          if (rng.next() < (lined ? dt * 10 : escape ? dt * 1.5 * rate : poke ? dt * JINX_POKE * rate : 0)) return press(slot, lead(d));
        } else if (a.fan && a.fan.count * a.fan.spreadDeg >= 360) {
          // A ring of shots all round: only from where no gap between two of them is wide enough to stand in, and
          // at an enemy who will still be there when the wind-up is over.
          const sure = (a.radius + tgt.radius) / Math.sin((a.fan.spreadDeg / 2) * DEG) - 0.6;
          if (!targetIsEnemy || td > sure) break;
          const shove = a.onHit.knockback ? a.onHit.knockback.distance : 0;
          const held = controlled || hasStatus(p, "slow") || td < 2.5;
          // (Rounds are short: a full bar carried out of one is a bar wasted, so with the enemy in the ring it does not wait long.)
          const chance = !held ? dt * 0.8 * urge : shove && badLanding(state, b, p, shove) ? dt * 8 : dt * 5 * urge;
          if (rng.next() < chance) return press(slot, lead(td));
        } else if (a.jump) {
          // A chord that jumps to the other side (Aria): at the enemy when a friend who has health to take back (the bot
          // too) stands within its jump of them; at such a friend in reach, first in line, when an enemy stands within
          // its jump of them; now and then at the enemy for its blow alone.
          const jump = a.jump.radius;
          const owed = (t: ChampionUnit) => t.healCap - t.hp >= (a.allyHeal ?? 0) * LANDED_HEAL_SHARE;
          const friends = champions(state).filter((t) => t.team === b.team && onField(t) && owed(t));
          const foes = champions(state).filter((t) => t.team !== b.team && onField(t));
          if (targetIsEnemy && clear && td < a.range - 0.5 && friends.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < jump) && rng.next() < dt * 4 * rate) return press(slot, lead(td));
          const friend = friends
            .filter((t) => t !== b && Math.hypot(t.x - b.x, t.z - b.z) < a.range - 0.5 && foes.some((e) => Math.hypot(e.x - t.x, e.z - t.z) < jump) && clearLine(state, b, t))
            .sort((x, y) => (y.healCap - y.hp) - (x.healCap - x.hp))[0];
          if (friend && rng.next() < dt * 4 * rate) return press(slot, leadPoint(D, friend, timeToHit(a, Math.hypot(friend.x - b.x, friend.z - b.z), castScale, speedScale)));
          if (targetIsEnemy && clear && td < a.range - 1 && rng.next() < dt * (0.6 + 0.4 * tonesOf(b)) * rate) return press(slot, lead(td));
        } else if (a.onHit.pull) {
          // A hook that would run into the bot's own companion on the way drags the bot there instead: not thrown then,
          // unless the bot stands at it already. Then the hook flies on over it and the catch is dragged into it: thrown
          // eagerly while it lies there.
          const own = a.onHit.pull.slamsIntoCompanion && a.throughCompanion ? companionOf(state, b) : undefined;
          const inLine = !!own && !own.dead && segmentDistance(own, b, p) < a.radius + own.radius + rules.projectile.companionTouchPad;
          const over = inLine && casterIsThere(b, own!, a.throughCompanion!);
          if (inLine && !over) break;
          if (over && liesAsCover(own!) && targetIsEnemy && clear && d < a.range - 0.5 && rng.next() < dt * 6 * rate) return press(slot, lead(d));
          // The shot that grounds goes first against an enemy whose way out is ready, while it is in that shot's reach.
          const tangle = groundShot(b);
          if (tangle && escapeReady(p) && !hasStatus(p, "ground") && d < tangle.range - 0.5) break;
          // A pull is a gap closer. One that slams into the bot's companion is the kit's catch: thrown from nearer, and more readily.
          const catcher = !!a.onHit.pull.slamsIntoCompanion;
          if (targetIsEnemy && clear && d > (catcher ? 3 : 3.5) && d < a.range - 0.5 && rng.next() < dt * (catcher ? 2 : 1.1) * rate) return press(slot, lead(d));
        } else if (a.onHit.pin && targetIsEnemy && clear && td < a.range - 1) {
          // A nail (Long Quill): eagerly at an enemy with something hard within its reach behind them, now and then for
          // its damage alone.
          const eager = badLanding(state, b, p, a.onHit.pin.reach, true);
          if (rng.next() < dt * (eager ? 6 : 1.2) * rate) return press(slot, lead(td));
        } else if (a.charge && targetIsEnemy && clear && td < a.range - 1) {
          // A shot drawn by holding its key (Windlass): drawn in full at an enemy with a wall behind them (its full draw
          // shoves), now and then for its damage alone (held as long as the distance asks: holdCharges).
          const full = a.charge.full.knockback;
          const eager = !!full && badLanding(state, b, p, full.distance);
          if (rng.next() < dt * (eager ? 4 : 1) * rate) return press(slot, lead(td));
        } else if (a.onHit.knockback && targetIsEnemy && clear && td < a.range - 1) {
          // A shove shot: eagerly at an enemy on top of the bot, or with a wall behind them.
          const shove = a.onHit.knockback.distance;
          // (With a gate pair open, the thrown body may pass it: the forecast that follows the pair is asked too.)
          const eager = td < 4 || badLanding(state, b, p, shove) || (state.gates.length > 0 && shoveOutcome(state, p, nx, nz, shove).slam);
          if (rng.next() < dt * (eager ? 6 : 1.2) * rate) return press(slot, lead(td));
        } else if (a.onHit.status?.some((st) => st.id === "ground")) {
          // A shot that grounds: eagerly at an enemy whose blink, leap or dash is ready (it takes it off the table before
          // the hook), now and then at one whose is not, never at one already grounded.
          if (!targetIsEnemy || !clear || td > a.range - 0.5 || hasStatus(p, "ground")) break;
          if (rng.next() < dt * (escapeReady(p) ? 4 : 0.6) * rate) return press(slot, lead(td));
        } else if ((clear || (!!a.pierce && !!block && (block.kind === "crate" || block.kind === "wood"))) && td < a.range - 1) {
          // (A shot that pierces goes through a crate or a wood barrier in its way.)
          // A shot that is slow to line up, or a volley that ends in a shove, is for an enemy who cannot step aside.
          const heavy = (a.castTime ?? 0) >= SLOW_SHOT || !!a.burst?.last?.knockback;
          const chance = heavy && targetIsEnemy && controlled ? dt * 10 : dt * 1.2 * rate;
          if (rng.next() < chance) return press(slot, lead(td));
        }
        break;
      }
      case "cone": {
        if (td > a.range + (slot === "primary" ? 0.2 : 0)) break;
        if (slot === "primary") return press(slot, { x: tgt.x, z: tgt.z });
        if (!targetIsEnemy) break;
        const kb = a.onHit.knockback;
        // A throw over the bot lands behind it: what is solid there is what matters.
        const shove = kb ? (kb.over !== undefined ? kb.over : kb.distance) : 0;
        const slamChance = kb && (kb.over !== undefined ? wallBehind(state, p, b, shove, true) : badLanding(state, b, p, shove)) && rng.next() < dt * 6;
        if (p.cast || slamChance || rng.next() < dt * 1.2 * rate) return press(slot, { x: p.x, z: p.z });
        break;
      }
      case "firewall": {
        // Between the bot and an enemy coming in (a melee kit), or across where a ranged one stands: the bot's shots
        // through it are kindled either way.
        // A ranged enemy is shot at through it from as far as the bot's basic shot reaches.
        const shot = kitAbility(b, "primary");
        const across = shot?.kind === "projectile" ? shot.range - 1 : 0;
        if (!targetIsEnemy || d > Math.max(a.maxRange + a.halfLength, across) || d < 2.5) break;
        const coming = p.kind === "champion" && getChampion(p.champion).bot.style !== "ranged" && d < 8;
        if (rng.next() < dt * (coming ? 3 : 0.8) * rate) return press(slot, { x: b.x + nx * Math.min(d * 0.55, a.maxRange), z: b.z + nz * Math.min(d * 0.55, a.maxRange) });
        break;
      }
      case "faultLine": {
        // Along the line to the enemy: thrown out to a side. Eagerly when a side has something solid to land in.
        if (!targetIsEnemy || d > a.range - 0.5) break;
        const side = a.onHit.knockback ? a.onHit.knockback.distance : 0;
        const slams = side > 0 && (wallBehind(state, { x: p.x + nz, z: p.z - nx }, p, side) || wallBehind(state, { x: p.x - nz, z: p.z + nx }, p, side));
        if (controlled || rng.next() < dt * (slams ? 5 : 0.9) * rate) return press(slot, lead(d));
        break;
      }
      case "smash": {
        // The circle reaches distance + radius; a little inside it, since the target moves during the wind-up.
        if (td > a.distance + a.radius - (slot === "primary" ? 0.3 : 0.6)) break;
        if (slot === "primary" || (targetIsEnemy && rng.next() < dt * 1.2 * rate)) return press(slot, { x: tgt.x, z: tgt.z });
        break;
      }
      case "leap": {
        if (a.toAlly) {
          // To a friend in trouble, wherever they are (Second Dawn): hurt, with an enemy in the blow. Alone, or with
          // nobody in need, up and down on the spot, on an enemy who is on top of the bot, sooner one that is held.
          if (blocked(b, "mobility")) break;
          const inBlow = (t: ChampionUnit) => champions(state).some((e) => e.team !== b.team && onField(e) && visibleTo(state, b.team, e) && Math.hypot(e.x - t.x, e.z - t.z) < a.landing.radius * WAVE_NEAR);
          const friend = champions(state)
            .filter((t) => t !== b && t.team === b.team && onField(t) && t.hp < t.maxHp * SHIELD_HURT && inBlow(t))
            .sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
          if (friend && rng.next() < dt * 4 * D.rate) return press(slot, { x: friend.x, z: friend.z });
          if (!friend && targetIsEnemy && inBlow(b) && rng.next() < dt * (controlled || p.cast ? 4 : b.hp < b.maxHp * SHIELD_HURT ? 2 : 0.7) * urge) return press(slot, { x: b.x, z: b.z });
          break;
        }
        // Gap closer for melee; ranged champions keep it for escapes.
        if (ranged || !targetIsEnemy || blocked(b, "mobility")) break;
        // A landing that throws: come down just short of the enemy, so that they go on the way the bot faces them,
        // into the wall behind them.
        const kb = a.landing.onHit.knockback;
        if (kb && d > 1.5 && d < a.maxRange) {
          const shove = kb.distance;
          if (badLanding(state, b, p, shove) && rng.next() < dt * 6 * rate) {
            const onto = jump(slot, { x: p.x - nx, z: p.z - nz });
            if (onto) return onto;
          }
        }
        // Back to its own companion (LeapAbility.toCompanion: Grakk's Standard) when the enemy fights beside it: it
        // reaches further, and comes down beside it.
        const pet = a.toCompanion ? companionOf(state, b) : undefined;
        const besidePet = !!pet && onField(pet) && Math.hypot(pet.x - p.x, pet.z - p.z) < 3 && Math.hypot(pet.x - b.x, pet.z - b.z) < a.toCompanion!.reach - 0.5;
        if (besidePet && d > 4.5 && rng.next() < dt * 3 * rate) {
          const onto = jump(slot, { x: pet!.x, z: pet!.z });
          if (onto) return onto;
        }
        if (d > 4 && d < a.maxRange + 0.5 && rng.next() < dt * 1.5 * dive * D.rate) {
          const onto = jump(slot, lead(d));
          if (onto) return onto;
        }
        break;
      }
      case "scurry": {
        if (ranged || !targetIsEnemy || blocked(b, "mobility")) break;
        // One that goes through bodies: past the enemy, for the blow and the strike it arms.
        if (a.through) {
          const end = Math.min(a.maxRange, d + PASS_BEYOND);
          const meets = d > 1.6 && d < a.maxRange - 0.5;
          // Its weapon lies by the enemy: through it, for the dash back and the strike.
          const mine = a.through.weapon ? lyingWeapon(state, b) : undefined;
          const mineAt = mine ? Math.hypot(mine.x - b.x, mine.z - b.z) : 0;
          if (mine && mineAt > 1 && mineAt < a.maxRange && Math.hypot(mine.x - p.x, mine.z - p.z) < 3 && rng.next() < dt * 2 * dive * D.rate) {
            const onto = jump(slot, { x: mine.x, z: mine.z });
            if (onto) return onto;
          }
          if (powerReady(b) || !meets) break;
          if (rng.next() < dt * 2.5 * dive * D.rate) {
            const onto = jump(slot, { x: b.x + nx * end, z: b.z + nz * end });
            if (onto) return onto;
          }
          break;
        }
        if (d > 4 && d < a.maxRange + 1.5 && rng.next() < dt * 1.4 * dive * D.rate) {
          const onto = jump(slot, { x: p.x - nz * 1.5 * ai.strafe, z: p.z + nx * 1.5 * ai.strafe });
          if (onto) return onto;
        }
        break;
      }
      case "roll": {
        // It spins up in plain sight, so it lands on an enemy who cannot step aside, or it is a way in: the spin and
        // the roll are guarded, and it covers the ground a walk under fire would not.
        if (!targetIsEnemy || blocked(b, "mobility") || !clear || d < 1.8 || d > a.maxRange + 1) break;
        const shove = a.onHit.knockback ? a.onHit.knockback.distance : 0;
        const lands = controlled || hasStatus(p, "slow");
        const chance = lands && badLanding(state, b, p, shove) ? dt * 6 : lands ? dt * 1.5 * dive * D.rate : d > 4.5 ? dt * 1.2 * dive * D.rate : 0;
        if (rng.next() < chance) return press(slot, { x: p.x, z: p.z });
        break;
      }
      case "veil": {
        // Vanish on the way in, so that the first strike lands from the steam.
        if (!targetIsEnemy || d < 3.5 || d > 10 || rng.next() > dt * 1.2 * rate) break;
        return press(slot, p);
      }
      case "channel": {
        if (a.allyTick) {
          // A channel that heals: when someone of its side inside it has health a heal would still bring back.
          const worth = champions(state).some((t) => t.team === b.team && !t.dead && Math.hypot(t.x - b.x, t.z - b.z) < a.radius && t.healCap - t.hp >= VIGIL_WORTH);
          if (worth && rng.next() < dt * 3 * rate) return press(slot, p);
          // One that ends in a sleep (ChannelAbility.finale): with the enemy well inside, so it cannot walk out in time.
          if (a.finale && targetIsEnemy && d < a.radius - VIGIL_DEEP && rng.next() < dt * 1.5 * rate) return press(slot, p);
          break;
        }
        if (targetIsEnemy && d < a.radius + 0.3) return press(slot, p);
        break;
      }
      case "wall": {
        // Behind the enemy, so that the next shove has something to drive them into.
        if (!targetIsEnemy || d > a.maxRange - 2.5 || rng.next() > dt * 0.6 * rate) break;
        return press(slot, { x: p.x + nx * 2.2, z: p.z + nz * 2.2 });
      }
      case "dash": {
        if (!targetIsEnemy || blocked(b, "mobility") || d > a.maxRange || d < 1.6) break;
        // The whole way: the charger stops where the charge ends, what it carries goes a little further.
        const run = a.maxRange;
        const carried = run - d + (a.carry?.beyond ?? 0);
        // A charge is wound up in plain sight: from far away the enemy just steps aside. It is worth starting only
        // from close, or at someone who cannot step aside.
        const lands = d < 4.2 || controlled || hasStatus(p, "slow");
        if (!lands) break;
        const chance = badLanding(state, b, p, carried, true) ? dt * 6 : dt * 0.9 * rate;
        if (rng.next() < chance) return press(slot, { x: b.x + nx * run, z: b.z + nz * run });
        break;
      }
      case "brace": {
        // Reserve a shield stance for an incoming attack, handled by the defensive decisions above.
        if (a.empowerOnBreak) break;
        // "Get off me": worth it when the shove at the end has somewhere to send them.
        if (!targetIsEnemy || d > a.radius - 0.4) break;
        const shove = a.onHit.knockback ? a.onHit.knockback.distance : 0;
        const chance = badLanding(state, b, p, shove) ? dt * 5 : dt * 0.7 * rate;
        if (rng.next() < chance) return press(slot, p);
        break;
      }
      case "trap": {
        // A jaw trap where the enemy will step: under an enemy coming in, or on the way between them now and then.
        if (!targetIsEnemy || d > a.maxRange + 2 || p.leap) break;
        const coming = d < 5;
        const at = d <= a.maxRange ? { x: p.x, z: p.z } : { x: b.x + nx * a.maxRange, z: b.z + nz * a.maxRange };
        if (rng.next() < dt * (coming ? 2.5 : 0.5) * rate) return press(slot, at);
        break;
      }
      case "ring": {
        // Around both of them when they are close, so that every shove inside is a slam.
        if (!targetIsEnemy || d > a.radius * 1.4 || rng.next() > dt * 0.8) break;
        return press(slot, { x: (b.x + p.x) / 2, z: (b.z + p.z) / 2 });
      }
      case "foldOver": {
        // The crease between the bot and the enemy, the enemy in the middle of what folds over: it is put down on the
        // bot's side of the line. Eagerly at an enemy who cannot walk out, or whose mirror place is solid (a slam).
        if (!targetIsEnemy || p.leap) break;
        const k = Math.min(a.depth / 2, d - FOLD_NEAR);
        if (k < a.depth / 4 || d - k > a.maxRange) break;
        const solid = hitsSolid(state, p.x - nx * 2 * k, p.z - nz * 2 * k, p.radius, { skipUnitId: p.id });
        if (rng.next() < (controlled ? dt * 6 : solid ? dt * 2 : dt * 0.7)) return press(slot, { x: p.x - nx * k, z: p.z - nz * k });
        break;
      }
      case "heave": {
        // A grab: with the enemy well inside its reach, on the ground and not immune to being moved.
        if (!targetIsEnemy || d > a.range + p.radius - GRAB_SLACK || p.leap || hasStatus(p, "hover") || hasStatus(p, "unstoppable")) break;
        if (rng.next() < dt * 6) return press(slot, { x: p.x, z: p.z });
        break;
      }
      case "buff": {
        // A guard is raised against a blow the bot sees coming (above), not on the way into a fight.
        if (a.status.some((st) => st.id === "guard")) break;
        // A frenzy shuts every other button: started on top of an enemy whose way out is spent (or who is held), never
        // on the way in.
        if (a.status.some((st) => STATUSES[st.id].blocks.abilities)) {
          if (targetIsEnemy && d < FRENZY_REACH && (controlled || !escapeReady(p)) && rng.next() < dt * 4 * rate) return press(slot, p);
          break;
        }
        // A purge as soon as something holds the bot; any other buff on the way into a fight.
        const afflicted = (t: ChampionUnit) => STATUS_IDS.some((id) => STATUSES[id].category !== "buff" && STATUSES[id].category !== "stance" && hasStatus(t, id));
        if (a.target) {
          // On one friend the cursor picks (the bot included): one that is held, or a hurt one with an enemy on top of
          // it. The aim goes on that friend, so it is the one nearest the cursor.
          const range = a.target.range;
          const friends = champions(state).filter((t) => t.team === b.team && onField(t) && Math.hypot(t.x - b.x, t.z - b.z) <= range);
          const pressed = (t: ChampionUnit) => t.hp < t.maxHp * SHIELD_HURT && champions(state).some((e) => e.team !== b.team && onField(e) && Math.hypot(e.x - t.x, e.z - t.z) < SHIELD_THREAT);
          const held = a.cleanse ? friends.find(afflicted) : undefined;
          const on = held ?? friends.find(pressed);
          if (on && (held || rng.next() < dt * 3 * rate)) return press(slot, { x: on.x, z: on.z });
          break;
        }
        // (One that reaches its allies purges them too: an ally in its reach that is held counts.)
        const allyHeld = a.radius > 0 && champions(state).some((t) => t.team === b.team && t !== b && !t.dead && Math.hypot(t.x - b.x, t.z - b.z) < a.radius && afflicted(t));
        const held = !!a.cleanse && (afflicted(b) || allyHeld);
        if (a.spendsMagazine) {
          // Paid for with the drum: to throw off what holds the bot, or to get away from an enemy on top of it, and
          // then with a drum worth spending; never just on the way into a fight.
          // An empty drum buys nothing (and the press would not start): the bot goes on to what it can do.
          if (b.ammo <= 0) break;
          const crowded = ranged && sees && d < 3.5 && b.ammo >= UNLOAD_ROUNDS + 1;
          if (held || (crowded && rng.next() < dt * 3 * rate)) return press(slot, p);
          break;
        }
        // A burst of speed is for getting off a diver, or onto one's prey: not for strolling into range.
        if (slot !== "ultimate" && !a.cleanse && !a.frees && a.status.some((st) => st.id === "haste")) {
          const chase = !ranged && sees && d > 3.5 && d < 9;
          if ((pressed && d < 4.5) || chase || (targetIsEnemy && d < 9 && rng.next() < dt * 0.3 * rate)) {
            if (rng.next() < dt * 5 * D.rate) return press(slot, p);
          }
          break;
        }
        // A purge that costs no drum is kept for what holds its side: it is not spent on the way in.
        if (held || (!a.cleanse && !a.frees && targetIsEnemy && d < 9 && rng.next() < dt * 0.8 * rate)) return press(slot, p);
        // A sprint that throws off what holds a walk (BuffAbility.frees): the moment the bot is rooted or slowed, or to
        // run down a quarry its buff runs longer for (BuffAbility.longerNear) as it gets away.
        if (a.frees) {
          const stuck = hasStatus(b, "root") || hasStatus(b, "slow") || hasStatus(b, "ground");
          const near = a.longerNear;
          const quarry = !!near && targetIsEnemy && hasStatus(p, near.on) && d < near.range && d > 6;
          if (stuck || (quarry && rng.next() < dt * 1.5 * rate)) return press(slot, p);
        }
        break;
      }
      case "encore": {
        // At an ally waiting on a button, with a clear line to them; with nobody to give to, at the bot's own fork
        // when the bot itself is waiting on one (the button it is thrown from never comes back).
        const waits = (t: ChampionUnit, skip?: AbilitySlot) => t.recent.some((s) => s !== skip && t.cooldowns[s] > ENCORE_WORTH);
        const inReach = (t: Vec2) => Math.hypot(t.x - b.x, t.z - b.z) < a.range - 1 && clearLine(state, b, t);
        const ally = champions(state).find((t) => t.team === b.team && t !== b && !t.dead && waits(t) && inReach(t));
        const own = !ally && pet && !pet.dead && petDef?.command.kind === "fork" && waits(b, slot) && inReach(pet) ? pet : null;
        const to = ally ?? own;
        if (to && rng.next() < dt * 4 * rate) return press(slot, { x: to.x, z: to.z });
        // With nobody to give to, one that hits enemies too is a shot at the enemy (EncoreAbility.onEnemy).
        if (!to && a.onEnemy && targetIsEnemy && clear && td < a.range - 1 && rng.next() < dt * 1.2 * rate) return press(slot, lead(td));
        break;
      }
      case "possess": {
        // Into its own bat close to the enemy, to fight as it.
        const bat = a.intoCompanion ? companionOf(state, b) : undefined;
        if (bat && !bat.dead && targetIsEnemy && Math.hypot(bat.x - b.x, bat.z - b.z) < a.range - LUNGE_SHORT && Math.hypot(bat.x - p.x, bat.z - p.z) < BAT_NEAR && clearLine(state, b, bat) && rng.next() < dt * 2 * rate) return press(slot, { x: bat.x, z: bat.z });
        // At an enemy winding something up or just near; hurt, into a friend close by.
        const friend = b.hp < b.maxHp * LUNGE_HURT ? champions(state).find((t) => t.team === b.team && t !== b && onField(t) && Math.hypot(t.x - b.x, t.z - b.z) < a.range - LUNGE_SHORT) : undefined;
        if (friend && clearLine(state, b, friend) && rng.next() < dt * 3 * rate) return press(slot, { x: friend.x, z: friend.z });
        if (!targetIsEnemy || !clear || d > a.range - LUNGE_SHORT) break;
        if (rng.next() < dt * (p.cast && p.cast.slot !== "primary" ? 3 : 0.5) * rate) return press(slot, leadAim(b, ai, D, p, (a.castTime ?? 0) + d / (a.range / a.duration)));
        break;
      }
      case "vein": {
        // To the friend in line who is owed the most, or on itself: with the blood to pay for it, or nearly, unless somebody
        // is about to fall, and with an enemy near enough to be hit while it lasts.
        const hits = targetIsEnemy && d < VEIN_ENEMY;
        const owed = (t: ChampionUnit) => t.healCap - t.hp;
        const friends = champions(state).filter((t) => t.team === b.team && t !== b && onField(t) && owed(t) >= a.heal * LANDED_HEAL_SHARE && Math.hypot(t.x - b.x, t.z - b.z) < a.range - 0.5);
        const friend = friends.sort((x, y) => owed(y) - owed(x) || x.id - y.id)[0];
        const to = friend && owed(friend) >= owed(b) * VEIN_SELF ? friend : owed(b) >= a.heal ? b : undefined;
        const short = a.paysBlood ? bloodMax(b.champion) - b.blood.charges : 0;
        if (!to || (to.hp >= to.maxHp * BLOOD_DIRE ? !hits || short > BLOOD_SHORT : to === b && short > BLOOD_SHORT)) break;
        // For itself, only into the enemy (it strikes them, and hits on them feed it).
        if (to === b && !(targetIsEnemy && clear && d < a.range - 0.5)) break;
        if (rng.next() < dt * 4 * rate) return press(slot, to === b ? leadAim(b, ai, D, p, a.castTime ?? 0) : { x: to.x, z: to.z });
        break;
      }
      case "slowDome": {
        // Over a ranged enemy's line of fire (its shots crawl through it), or over an enemy close enough to stand
        // in it (what the dome leaves on them).
        if (!targetIsEnemy || d > a.maxRange + a.radius) break;
        const shooter = getChampion(p.champion).bot.style === "ranged";
        const reachTo = Math.min(a.maxRange, shooter ? d / 2 : d);
        if (rng.next() < dt * (shooter ? 1.5 : 0.6) * rate) return press(slot, { x: b.x + nx * reachTo, z: b.z + nz * reachTo });
        break;
      }
      case "rewind": {
        // When the undo would give its side back enough health in all (BotProfile.rewindWorth).
        const worth = profile.rewindWorth;
        if (worth === undefined) break;
        const side = champions(state).filter((t) => t.team === b.team && !t.dead && (t === b || Math.hypot(t.x - b.x, t.z - b.z) < a.radius));
        const back = side.reduce((sum, t) => sum + Math.max(0, (t.past[0]?.hp ?? t.hp) - t.hp), 0);
        if (back >= worth && rng.next() < dt * 6) return press(slot, p);
        break;
      }
      case "mirrors": {
        // Round the enemy, so that every copy has a line at them; the place the bot takes is drawn by lot. A little
        // past its reach too: the ring is then laid as far as it goes, and still closes round an enemy half a radius
        // on (a ranged bot keeps about that far from one who stands still, and never came into the reach itself).
        if (!targetIsEnemy || d > a.maxRange + a.radius / 2 || rng.next() > dt * 0.7) break;
        ai.mirrorPlace = rng.int(a.count);
        return press(slot, { x: p.x, z: p.z });
      }
      case "gulp": {
        // Whoever is in front of it and in reach goes in; carrying them to a wall is `carryGulp`.
        if (!targetIsEnemy || d > a.range - 0.5) break;
        if (rng.next() < dt * 6) return press(slot, lead(d));
        break;
      }
      case "effigy": {
        // When the enemy is in sight, near enough for the effigy to take it where it would rise, and cannot be reached
        // (something in the way, or further than the bot's basic attack): the effigy is then struck in its place. Now
        // and then in the open too.
        if (!targetIsEnemy || !sees || effigyVictim(state, b, a, { x: p.x, z: p.z })?.id !== p.id) break;
        const basic = kitAbility(b, "primary");
        const out = !clear || (basic?.kind === "projectile" && d > basic.range);
        if (rng.next() < dt * (out ? 3 : 0.3) * rate) return press(slot, { x: p.x, z: p.z });
        break;
      }
      default:
        // blink, nova, counter, bristle, hover, a switch, a fake-out, melt and companion commands are used reactively above; so are an open maw
        // and what a full mouth spits out.
        break;
    }
  }
  return input;
}

// Re-exported for tests.
export type { BotState };
