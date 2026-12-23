// How a bot thinks past the next button: its temper, whether it trades, goes for the kill or backs off for a while,
// whom it goes for in a team fight, and where to run. bot.ts asks these and turns the answers into input.
// Like the rest of the bot's heuristics these numbers are not balance (CLAUDE.md, architecture rule 3).

import { ABILITY_SLOTS, OBSTACLES, getChampion, rules, type Ability, type BotDifficultyConfig } from "@smash/content";
import { isReady, kitAbility } from "./abilities.ts";
import { arenaOf, arenaShape, wallDistance } from "./floor.ts";
import { blocker, clearLine, hitsSolid } from "./geometry.ts";
import { TAU, type Vec2 } from "./math.ts";
import { createRng, type Rng } from "./rng.ts";
import { blocked } from "./status.ts";
import type { BotState, ChampionUnit, MatchState } from "./state.ts";

/**
 * What tells one bot from another at the same difficulty, each 0..1: `nerve` (how long it stands its ground when
 * hurt), `guile` (feints and stutter steps), `patience` (how long it waits for the enemy to spend their way out before
 * it goes in). Drawn off the match's seed and the bot's slot, so it is one opponent for the whole match and another in
 * the next.
 */
export interface BotTemper {
  nerve: number;
  guile: number;
  patience: number;
}

export function temperOf(state: MatchState, slot: number): BotTemper {
  const r = createRng((Math.imul(state.config.seed ^ 0x5bd1e995, 0x9e3779b1) + slot * 7919) >>> 0);
  return { nerve: r.next(), guile: r.next(), patience: r.next() };
}

/** Directions tried when a bot looks for a way to run. */
const WAYS = 16;
/** How far ahead a kiting bot looks (meters), and how often it looks again (seconds). */
const KITE_LOOK = 3.5;
const KITE_EVERY = 0.12;
/** Room to a wall under which a way out counts as a corner. */
const CORNER = 3;
/** Cover is looked for this near, and stood behind with this much air between body and wall. */
const COVER_REACH = 8;
const COVER_AIR = 0.35;
/** A foe the bot is on already, one a team-mate is on, and one that is on a hurt team-mate count as this much nearer (meters). */
const STICK = 2;
const FOCUS = 2;
const PEEL = 3;
/** How many meters nearer a foe about to fall seems than one at full health. */
const WOUNDED = 6;
/** Backing off: under this share of its health (the boldest at the first, the most careful at the second), for how long, and how long before it may again. */
const BACK_OFF: readonly [number, number] = [0.22, 0.45];
const BACK_OFF_TIME: readonly [number, number] = [1.4, 2.6];
const BACK_OFF_REST = 7;
/** A button this many seconds from ready is worth waiting for, one further off is not. */
const WAIT_MIN = 0.7;
const WAIT_MAX = 5;
/** The share of what its ready buttons would deal that a bot counts on landing when it weighs a kill. */
const LANDS = 0.7;

const blow = (a: Ability): number => {
  const n = (a.kind === "projectile" ? (a.fan?.count ?? 1) * (a.burst?.count ?? 1) : 1);
  if (a.kind === "leap") return a.landing.onHit.damage;
  if (a.kind === "recoil") return a.cone.onHit.damage;
  if (a.kind === "channel") return a.onTick ? (a.onTick.damage * a.duration) / a.tickInterval : 0;
  return "onHit" in a && a.onHit ? a.onHit.damage * n : 0;
};

/** What the bot could deal in the next couple of seconds: two basic attacks and every button that is up. */
export function burstOf(b: ChampionUnit): number {
  let sum = 0;
  for (const slot of ABILITY_SLOTS) {
    const a = kitAbility(b, slot);
    if (!a || a.kind === "companionCommand") continue;
    if (slot === "primary") sum += 2 * blow(a);
    // A ring of shots round the bot lands one of them or two, whatever it counts.
    else if (isReady(b, slot)) sum += Math.min(blow(a), 60);
  }
  return sum;
}

/** The enemy has nothing to answer with: held, or both its way out and its defence are spent. */
export const isOpen = (p: ChampionUnit): boolean => blocked(p, "move") || (p.cooldowns.mobility > WAIT_MIN && p.cooldowns.q > WAIT_MIN);

/** Which of the enemies in question a bot goes for. In a duel, the one there is. */
export function pickFoe(state: MatchState, b: ChampionUnit, foes: readonly ChampionUnit[], ai: BotState, D: BotDifficultyConfig): ChampionUnit | null {
  if (foes.length < 2) return foes[0] ?? null;
  const friends = state.units.filter((u): u is ChampionUnit => u.kind === "champion" && u.team === b.team && u !== b && !u.dead);
  let best: ChampionUnit | null = null;
  let bestScore = Infinity;
  for (const f of foes) {
    let score = Math.hypot(f.x - b.x, f.z - b.z);
    if (f.id === ai.foe) score -= STICK;
    score += D.wit * WOUNDED * (f.hp / f.maxHp - 1);
    for (const t of friends) {
      if (state.bots[t.slot]?.foe === f.id) score -= D.wit * FOCUS;
      if (t.hp < t.maxHp * 0.5 && Math.hypot(t.x - f.x, t.z - f.z) < 4) score -= D.wit * PEEL;
    }
    if (score < bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return best;
}

/**
 * Whether the bot trades, goes for the kill, or backs off until its buttons are up again; weighed when it thinks.
 * Backing off is for a bot that is losing the exchange and has something to wait for, never in sudden death, and never
 * from a melee enemy: they run as fast, and strike it in the back.
 */
export function takeStance(state: MatchState, b: ChampionUnit, p: ChampionUnit, sees: boolean, ai: BotState, D: BotDifficultyConfig, temper: BotTemper, rng: Rng): void {
  if (sees && p.hp <= burstOf(b) * LANDS * D.wit) {
    ai.stance = "finish";
    ai.stanceTime = 0.8;
    return;
  }
  if (ai.stance !== "trade" && ai.stanceTime > 0) return;
  ai.stance = "trade";
  if (ai.stanceRest > 0 || state.suddenDeath.active || !sees || isMelee(p)) return;
  const low = BACK_OFF[1] + (BACK_OFF[0] - BACK_OFF[1]) * temper.nerve;
  if (b.hp > b.maxHp * low || b.hp >= p.hp) return;
  const waiting = (["secondary", "mobility", "q", "e"] as const).filter((s) => b.cooldowns[s] > WAIT_MIN && b.cooldowns[s] < WAIT_MAX).length;
  if (waiting < 2 || rng.next() > D.wit) return;
  ai.stance = "backOff";
  ai.stanceTime = rng.range(...BACK_OFF_TIME);
  ai.stanceRest = BACK_OFF_REST;
}

/** How good it is to stand at (x, z) running from `foes`: far from them, off the walls, inside the zone. */
function refuge(state: MatchState, x: number, z: number, foes: readonly Vec2[]): number {
  let near = Infinity;
  for (const f of foes) near = Math.min(near, Math.hypot(x - f.x, z - f.z));
  const wall = wallDistance(arenaShape(state), x, z).distance;
  const zone = state.suddenDeath.active ? Math.max(0, Math.hypot(x, z) - state.suddenDeath.zoneRadius + 1) : 0;
  return near - Math.max(0, CORNER - wall) * 1.6 - zone * 3;
}

/**
 * Which way to walk to keep off `foes`: not straight back into a wall, but round, the way that leaves the most room.
 * It keeps to the way it has taken unless another is clearly better.
 */
export function kiteWay(state: MatchState, b: ChampionUnit, foes: readonly Vec2[], ai: BotState, dt: number): Vec2 {
  ai.kiteTime -= dt;
  if (ai.kiteTime > 0) return { x: ai.kiteX, z: ai.kiteZ };
  ai.kiteTime = KITE_EVERY;
  let best = -Infinity;
  let way: Vec2 = { x: 0, z: 0 };
  for (let k = 0; k < WAYS; k++) {
    const x = Math.sin((k * TAU) / WAYS);
    const z = Math.cos((k * TAU) / WAYS);
    const to = { x: b.x + x * KITE_LOOK, z: b.z + z * KITE_LOOK };
    let score = refuge(state, to.x, to.z, foes) + 0.8 * (x * ai.kiteX + z * ai.kiteZ);
    if (blocker(state, b, to, b.radius, true)) score -= 4;
    if (score > best) {
      best = score;
      way = { x, z };
    }
  }
  ai.kiteX = way.x;
  ai.kiteZ = way.z;
  return way;
}

/** Where a blink, a leap or a slide of `reach` meters gets the bot furthest out of trouble: room first, a wall in between if there is one. */
export function escapeSpot(state: MatchState, b: ChampionUnit, foes: readonly Vec2[], reach: number): Vec2 {
  let best = -Infinity;
  let spot: Vec2 = { x: b.x, z: b.z };
  for (let k = 0; k < WAYS; k++) {
    const to = { x: b.x + Math.sin((k * TAU) / WAYS) * reach, z: b.z + Math.cos((k * TAU) / WAYS) * reach };
    if (hitsSolid(state, to.x, to.z, b.radius, { skipUnitId: b.id })) continue;
    let score = refuge(state, to.x, to.z, foes);
    if (foes.every((f) => !clearLine(state, f, to))) score += 1.5;
    if (score > best) {
      best = score;
      spot = to;
    }
  }
  return spot;
}

/** The nearest spot out of `foe`'s sight behind something tall that shots do not pass, or null. */
export function coverSpot(state: MatchState, b: ChampionUnit, foe: Vec2): Vec2 | null {
  let best: Vec2 | null = null;
  let bestD = COVER_REACH;
  for (const o of state.obstacles) {
    const kind = OBSTACLES[o.kind];
    if (!o.alive || !kind.tall || kind.shotsPass) continue;
    const fx = o.x - foe.x;
    const fz = o.z - foe.z;
    const fd = Math.hypot(fx, fz) || 1;
    const ux = fx / fd;
    const uz = fz / fd;
    // How deep the thing is along the line from the enemy.
    const deep = o.shape === "circle" ? o.radius : Math.abs(ux * Math.cos(o.rot) + uz * Math.sin(o.rot)) * o.halfWidth + Math.abs(-ux * Math.sin(o.rot) + uz * Math.cos(o.rot)) * o.halfDepth;
    const at = { x: o.x + ux * (deep + b.radius + COVER_AIR), z: o.z + uz * (deep + b.radius + COVER_AIR) };
    const d = Math.hypot(at.x - b.x, at.z - b.z);
    if (d >= bestD || Math.hypot(at.x - foe.x, at.z - foe.z) < 3 || hitsSolid(state, at.x, at.z, b.radius, { skipUnitId: b.id })) continue;
    bestD = d;
    best = at;
  }
  return best;
}

/**
 * Which way to circle an enemy (the bot's `strafe`) so that something hard comes to stand behind them for the bot's
 * shove; 0 when nothing hard is within a shove of them, or it is behind them already.
 */
export function slamSide(state: MatchState, b: ChampionUnit, p: ChampionUnit, reach: number): 1 | -1 | 0 {
  const wall = wallDistance(arenaShape(state), p.x, p.z);
  let near = wall.distance;
  let wx = -wall.nx;
  let wz = -wall.nz;
  for (const o of state.obstacles) {
    if (!o.alive || OBSTACLES[o.kind].body !== "hard" || OBSTACLES[o.kind].groundOnly) continue;
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const od = Math.hypot(ox, oz) || 1;
    const gap = od - (o.shape === "circle" ? o.radius : Math.min(o.halfWidth, o.halfDepth));
    if (gap >= near) continue;
    near = gap;
    wx = ox / od;
    wz = oz / od;
  }
  if (near > reach + p.radius) return 0;
  const d = Math.hypot(p.x - b.x, p.z - b.z) || 1;
  const nx = (p.x - b.x) / d;
  const nz = (p.z - b.z) / d;
  if (nx * wx + nz * wz > 0.9) return 0;
  // Stepping along (-nz, nx) turns the bot's line onto the enemy the other way: it wants the line to turn toward the wall.
  return -nz * wx + nx * wz > 0 ? -1 : 1;
}

/** The longest strong shove among the bot's ready buttons (0: none): what it could drive somebody into a wall with. */
export function readyShove(b: ChampionUnit): number {
  let far = 0;
  for (const slot of ABILITY_SLOTS) {
    const a = kitAbility(b, slot);
    if (!a || !isReady(b, slot)) continue;
    const hit = a.kind === "leap" ? a.landing.onHit : a.kind === "recoil" ? a.cone.onHit : "onHit" in a ? a.onHit : undefined;
    const kb = hit?.knockback;
    if (kb && kb.over === undefined && !kb.toward && kb.distance >= rules.impact.minShove) far = Math.max(far, kb.distance);
    if (a.kind === "dash" && a.carry) far = Math.max(far, a.carry.beyond ?? 0, 2.5);
  }
  return far;
}

/** How far inside a barrel's blast the enemy has to stand, and how far outside it the bot and its side, for a shot at the barrel. */
const BLAST_IN = 0.5;
const BLAST_OUT = 0.6;

/**
 * Something on the arena worth more than a shot at the enemy: a powder barrel with the enemy in its blast and nobody of
 * the bot's side, or Thunder Court's drum while the enemy stands in the path of the wave its partner answers with. The
 * bot has a line to it within `range` meters. Null when there is nothing of the kind.
 */
export function trickShot(state: MatchState, b: ChampionUnit, p: ChampionUnit, range: number): Vec2 & { radius: number } | null {
  const near = (o: { x: number; z: number }) => Math.hypot(o.x - b.x, o.z - b.z) < range && [o, null].includes(blocker(state, b, o) as typeof o | null);
  const side = state.units.filter((u) => u.kind === "champion" && u.team === b.team && !u.dead);
  const blast = rules.barrel.radius;
  for (const o of state.obstacles) {
    if (!o.alive || !o.explosive || Math.hypot(o.x - p.x, o.z - p.z) > blast - BLAST_IN) continue;
    if (near(o) && side.every((u) => Math.hypot(o.x - u.x, o.z - u.z) > blast + u.radius + BLAST_OUT)) return { x: o.x, z: o.z, radius: o.radius };
  }
  const court = arenaOf(state).echo;
  if (!court || state.training.lab || (state.echo && state.roundTime - state.echo.at < rules.echo.cooldown)) return null;
  const inPath = (u: Vec2, pad: number) => Math.abs(u.z) < rules.echo.halfWidth + pad && Math.abs(u.x) < court.reach;
  // (The wave takes no side: none of the bot's own may stand in it.)
  if (!inPath(p, -0.3) || side.some((u) => inPath(u, u.radius))) return null;
  const drum = state.obstacles.find((o) => o.kind === "bumper" && o.alive && near(o));
  return drum ? { x: drum.x, z: drum.z, radius: drum.radius } : null;
}

/** Whether `u` fights at arm's length. */
export const isMelee = (u: ChampionUnit): boolean => getChampion(u.champion).bot.style === "melee";
