// The match score (docs/GAME_DESIGN.md §2 "Match score"): what each champion did over the match. Damage, protection and kills
// are counted from the events of every tick, control by looking at who is under it at every tick of a fight. It lives
// in MatchState so it is deterministic and reaches an online guest with the host's snapshots. The weights are content
// (`score` in packages/content/src/score.ts).

import { STATUSES, score as rulesOf, type Ability, type AbilitySlot, type StatusId } from "@smash/content";
import type { SimEvent } from "./events.ts";
import type { ChampionUnit, MatchState, Team } from "./state.ts";
import { statusOf, statusStrength } from "./status.ts";
import { TICK_DT } from "./tick.ts";

// Additional totals are informational. They never enter the score or break an MVP tie.
const detailDefaults = {
  basicCasts: 0, basicHits: 0, heavyCasts: 0, heavyHits: 0,
  defenses: 0, defensesTriggered: 0, saves: 0, manualCancels: 0, replacements: 0,
  ultimates: 0, ultimateTargets: 0, ultimateDamage: 0, ultimateHealing: 0,
  slams: 0, interrupts: 0, counters: 0, companionsKilled: 0,
  centerTicks: 0, shards: 0, commandEnergy: 0, exEnergy: 0, ultimateEnergy: 0,
};
type Details = typeof detailDefaults;
const detailKeys = Object.keys(detailDefaults) as (keyof Details)[];

export interface PlayerStats extends Details {
  /** The champion's unit id. */
  unit: number;
  /** Damage dealt to enemy champions: what got through plus what a shield took. */
  damage: number;
  /** Health healed on yourself or an ally, plus damage your shields and guards took off a hit. */
  protection: number;
  /** Seconds of control put on enemy champions, weighted by how hard it is (score.control). */
  control: number;
  kills: number;
  deaths: number;
}

export interface MatchStats {
  releases: Release[];
  players: PlayerStats[];
  /** Who won each round so far, in order: a team, or -1 for a round both teams lost at once (replayed). */
  rounds: (Team | -1)[];
  /**
   * The players' totals as each round closed, one entry a round in the order of `rounds`: taken when the next round's
   * countdown starts or the match ends, so what lands during a round's closing delay is still that round's.
   */
  roundTotals: PlayerStats[][];
  /** By target unit id: the last enemy champion that hurt it. */
  lastHit: Record<number, number>;
  /** By target unit id: who gave the shield it has (a shield that breaks is reported before the hit that broke it). */
  shield: Record<number, number>;
}

export function createStats(state: Pick<MatchState, "units">): MatchStats {
  const players = state.units
    .filter((u) => u.kind === "champion")
    .map((u) => ({ unit: u.id, damage: 0, protection: 0, control: 0, kills: 0, deaths: 0, ...detailDefaults }));
  return { players, releases: [], rounds: [], roundTotals: [], lastHit: {}, shield: {} };
}

/** The release tick distinguishes two shots in flight from the same button. Targets are
 * retained only for X. Accuracy needs just the first successful enemy contact. */
interface Release {
  unit: number;
  slot: AbilitySlot;
  ability: string;
  tick: number;
  targets?: number[];
}

function inFlight(state: MatchState, u: ChampionUnit, r: Release): boolean {
  return state.projectiles.some(p => p.credit === u.id && p.release === r.tick)
    || state.grounds.some(g => g.owner === u.id && g.release === r.tick)
    || state.clouds.some(c => c.owner === u.id && c.release === r.tick)
    || !!u.sewing?.recalls?.some(c => c.release === r.tick);
}

/** Charge the denominator at fire, after validation and independent of the number of projectiles. */
export function recordRelease(state: MatchState, u: ChampionUnit, slot: AbilitySlot, a: Ability): void {
  if (state.config.mode === "training") return;
  const stats = state.stats;
  const p = stats.players.find(row => row.unit === u.id);
  if (!p) return;
  if (a.kind === "counter" || a.kind === "fakeOut" || a.kind === "block") p.defenses++;
  else if (slot === "ultimate") p.ultimates++;
  else if (slot === "primary" || slot === "secondary") {
    // Utility and healing buttons have no enemy hit to aim for.
    if (a.kind === "spit" || a.kind === "wall" || (a.kind === "groundAoe" && a.allies?.bloom)) return;
    p[slot === "primary" ? "basicCasts" : "heavyCasts"]++;
  } else return;
  // Keep the latest release for delayed effects, and older shots only while they can still land.
  for (let i = stats.releases.length - 1; i >= 0; i--) {
    const prev = stats.releases[i]!;
    if (prev.unit === u.id && prev.slot === slot && !inFlight(state, u, prev)) stats.releases.splice(i, 1);
  }
  stats.releases.push({ unit: u.id, slot, ability: a.id, tick: state.tick, ...(slot === "ultimate" && { targets: [] }) });
}

/** Called only after a hit passed all defenses. Pets and the orb never count as enemy champions. */
export function recordContact(state: MatchState, source: ChampionUnit, target: ChampionUnit, ability: string,
  amount: number, release?: number): void {
  if (source.team === target.team || state.config.mode === "training") return;
  const stats = state.stats;
  let i = stats.releases.length - 1;
  for (; i >= 0; i--) {
    const cast = stats.releases[i]!;
    if (cast.unit === source.id && cast.ability === ability && (release === undefined || cast.tick === release)) break;
  }
  if (i < 0) return;
  const r = stats.releases[i]!;
  const p = stats.players.find(row => row.unit === source.id)!;
  if (r.targets) {
    p.ultimateDamage += amount;
    if (!r.targets.includes(target.id)) {
      r.targets.push(target.id);
      p.ultimateTargets++;
    }
  } else if (r.slot === "primary" || r.slot === "secondary") {
    p[r.slot === "primary" ? "basicHits" : "heavyHits"]++;
    stats.releases.splice(i, 1);
  }
}

/** At the payment site, so a free recast adds nothing. A refunded effigy returns its cost here too. */
export function recordSpend(state: MatchState, unit: number, slot: AbilitySlot, amount: number): void {
  if (state.config.mode === "training") return;
  const p = state.stats.players.find((row) => row.unit === unit);
  if (p) p[slot === "companion" ? "commandEnergy" : slot === "ultimate" ? "ultimateEnergy" : "exEnergy"] += amount;
}

const teamOf = (state: MatchState, id: number): Team | null => {
  const u = state.units.find((v) => v.id === id && v.kind === "champion");
  return u ? u.team : null;
};

const CONTROL = Object.entries(rulesOf.control) as [StatusId, number][];

/**
 * One tick of control: each champion under control credits the tick to whoever put on the strongest control it is
 * under (weight × strength for a status with a fraction, a slow). Only during a fight; time it did not spend under
 * it (cleansed, dead, the round over) is never counted, and two at once count once.
 */
function sampleControl(state: MatchState): void {
  if (state.phase !== "fight") return;
  for (const u of state.units) {
    if (u.kind !== "champion" || u.dead) continue;
    let best = 0;
    let source = -1;
    for (const [id, weight] of CONTROL) {
      const st = statusOf(u, id);
      if (!st) continue;
      const k = STATUSES[id].amount === "fraction" ? weight * statusStrength(u, id) : weight;
      if (k > best) {
        best = k;
        source = st.source;
      }
    }
    if (source < 0 || teamOf(state, source) === u.team) continue;
    const p = state.stats.players.find((v) => v.unit === source);
    if (p) p.control += best * TICK_DT;
  }
}

/** Folds one tick's events into `state.stats`: damage, protection, kills, deaths, the rounds. */
export function foldEvents(state: MatchState, events: readonly SimEvent[]): void {
  const stats = state.stats;
  const player = (id: number) => stats.players.find((p) => p.unit === id);
  // Who gave a shield that broke is forgotten after the whole tick (its hit comes after it in the list).
  const ended: number[] = [];
  for (const e of events) {
    switch (e.t) {
      case "slam":
      case "castCancel":
      case "channelEnd": {
        if (e.t === "castCancel" && e.reason !== "interrupted") {
          const caster = player(e.unit);
          if (caster) caster[e.reason === "replaced" ? "replacements" : "manualCancels"]++;
          break;
        }
        // A closing channel, a voluntary cancel and a death have no interrupter.
        if (e.by === undefined) break;
        const src = player(e.by);
        if (!src || !player(e.unit) || teamOf(state, e.unit) === teamOf(state, src.unit)) break;
        if (e.t === "slam") src.slams++;
        else src.interrupts++;
        break;
      }
      case "fakeOut":
      case "shieldBlock":
      case "counter": {
        const src = player(e.unit);
        if (!src) break;
        if (e.t === "counter") src.counters++;
        // A held block can stop several hits. It still succeeded once.
        const i = stats.releases.findIndex(r => r.unit === e.unit && r.slot === "q");
        if (i >= 0) {
          src.defensesTriggered++;
          stats.releases.splice(i, 1);
        }
        break;
      }
      case "companionDeath": {
        const src = player(e.killer);
        const pet = state.units.find((u) => u.id === e.unit);
        if (src && pet?.kind === "companion" && pet.team !== teamOf(state, src.unit)) src.companionsKilled++;
        break;
      }
      case "shardTake": {
        const src = player(e.unit);
        if (src) src.shards++;
        break;
      }
      case "damage": {
        if (e.targetKind !== "champion") break;
        const team = teamOf(state, e.target);
        if (e.absorbed > 0) {
          const giver = player(stats.shield[e.target] ?? -1);
          if (giver && teamOf(state, giver.unit) === team) giver.protection += e.absorbed - (e.bubbleAbsorbed ?? 0);
        }
        if (e.reduced > 0) {
          // A guard is credited to whoever gave it; a reduction without one is the champion's own stance.
          const target = state.units.find((u) => u.id === e.target);
          const guard = target ? statusOf(target, "guard") : undefined;
          const giver = player(guard && guard.source >= 0 ? guard.source : e.target);
          if (giver && teamOf(state, giver.unit) === team) giver.protection += e.reduced;
        }
        const src = player(e.source);
        if (src && teamOf(state, src.unit) !== team) {
          src.damage += e.amount + e.absorbed;
          stats.lastHit[e.target] = src.unit;
        }
        break;
      }
      case "heal": {
        const src = player(e.source);
        if (src && teamOf(state, e.unit) === teamOf(state, src.unit)) src.protection += e.amount;
        break;
      }
      case "rewind": {
        // Health an undo gave back is protection, like a heal.
        const src = player(e.unit);
        if (src) src.protection += e.health;
        break;
      }
      case "status":
        if (e.status !== "shield") break;
        // A shield nobody is credited with replaces the old one too: its giver gets nothing more for it.
        if (e.source >= 0) stats.shield[e.unit] = e.source;
        else delete stats.shield[e.unit];
        for (let i = ended.length - 1; i >= 0; i--) if (ended[i] === e.unit) ended.splice(i, 1);
        break;
      case "statusEnd":
        if (e.status === "shield") ended.push(e.unit);
        break;
      case "death": {
        const dead = player(e.unit);
        if (!dead) break;
        dead.deaths++;
        const killer = player(stats.lastHit[e.unit] ?? -1);
        if (killer) killer.kills++;
        delete stats.lastHit[e.unit];
        delete stats.shield[e.unit];
        break;
      }
      case "roundEnd":
        stats.rounds.push(e.winner);
        stats.releases = [];
        stats.lastHit = {};
        stats.shield = {};
        break;
      case "phase":
        if (e.phase === "countdown") stats.roundTotals.push(stats.players.map((p) => ({ ...p })));
        break;
      case "matchEnd":
        stats.roundTotals.push(stats.players.map((p) => ({ ...p })));
        break;
    }
  }
  for (const unit of ended) delete stats.shield[unit];
}

/** Called by step() at the end of every tick of a match. */
export function recordStats(state: MatchState, events: readonly SimEvent[]): void {
  foldEvents(state, events);
  sampleControl(state);
}

/** A player's score: one number to compare who did the most (score in content). */
export function scoreOf(p: PlayerStats): number {
  return Math.round(
    p.damage * rulesOf.perDamage + p.protection * rulesOf.perProtection + p.control * rulesOf.perControlSecond + p.kills * rulesOf.perKill,
  );
}

export interface SummaryRow extends PlayerStats {
  champion: string;
  team: Team;
  /** The player slot (index in config.players). */
  slot: number;
  score: number;
  mvp: boolean;
}

/**
 * A table: one row a champion, by team and then by score. The MVP is the best score on `winner`'s team (on both teams
 * when there is no winner).
 */
function summarize(state: MatchState, players: readonly PlayerStats[], winner: Team | -1): SummaryRow[] {
  const rows: SummaryRow[] = [];
  for (const p of players) {
    const u = state.units.find((v) => v.id === p.unit);
    if (!u || u.kind !== "champion") continue;
    rows.push({ ...p, champion: u.champion, team: u.team, slot: u.slot, score: scoreOf(p), mvp: false });
  }
  rows.sort((a, b) => a.team - b.team || b.score - a.score);
  const pool = rows.filter((r) => winner === -1 || r.team === winner);
  const best = pool.reduce<SummaryRow | null>((m, r) => (!m || r.score > m.score ? r : m), null);
  if (best && best.score > 0) best.mvp = true;
  return rows;
}

/** The end-of-match table, over the whole match; the MVP is on the team that won it. */
export function summarizeMatch(state: MatchState): SummaryRow[] {
  return summarize(state, state.stats.players, state.winner);
}

/** What each champion did between two totals: one round's worth. */
function between(totals: readonly PlayerStats[], before: readonly PlayerStats[] | undefined): PlayerStats[] {
  return totals.map((p) => {
    const b = before?.find((q) => q.unit === p.unit);
    if (!b) return { ...p };
    const details = { ...detailDefaults };
    for (const key of detailKeys) details[key] = p[key] - b[key];
    return {
      ...details,
      unit: p.unit,
      damage: p.damage - b.damage,
      protection: p.protection - b.protection,
      control: p.control - b.control,
      kills: p.kills - b.kills,
      deaths: p.deaths - b.deaths,
    };
  });
}

/**
 * The same table for each round that has closed, in order: what each champion did in that round alone. The MVP is on
 * the team that won the round (both teams for a replayed one).
 */
export function summarizeRounds(state: MatchState): SummaryRow[][] {
  const { roundTotals, rounds } = state.stats;
  return roundTotals.map((totals, i) => summarize(state, between(totals, roundTotals[i - 1]), rounds[i] ?? -1));
}

/**
 * The round that has just been decided, while its closing delay runs (the round card, docs/GAME_DESIGN.md §2 "Match flow"):
 * its table so far, the MVP on the team that won it. Null outside that delay.
 */
export function summarizeLastRound(state: MatchState): SummaryRow[] | null {
  const { players, roundTotals, rounds } = state.stats;
  if (rounds.length !== roundTotals.length + 1) return null;
  return summarize(state, between(players, roundTotals[roundTotals.length - 1]), rounds[rounds.length - 1]!);
}
