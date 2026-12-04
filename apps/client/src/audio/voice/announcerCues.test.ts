import { describe, expect, it } from "vitest";
import { rules } from "@smash/content";
import { TICK_DT, champions, createMatch, emptyInput, step, type ChampionUnit, type MatchState, type SimEvent } from "@smash/sim";
import { ANNOUNCER_EVENTS, ANNOUNCER_RULES, announcerVoice } from "./announcer.ts";
import { AnnouncerCues } from "./announcerCues.ts";

const players = (n: number) => Array.from({ length: n }, (_, i) => ({ champion: i % 2 ? "grakk" : "pyra", controller: "human" }) as const);

/** A match of `n` champions (2: a duel, 4: 2v2), told to team 0, whose first champion is the viewer. */
function scene(n: number) {
  const state = createMatch({ seed: 5, mode: "duel", players: players(n) });
  const all = champions(state);
  const [me, ...rest] = all;
  const cues = new AnnouncerCues(0, me!.id);
  return { state, cues, me: me!, mates: rest.filter((u) => u.team === 0), foes: rest.filter((u) => u.team === 1) };
}

/** Runs the match past its countdown, with every cue on the way. */
function pastCountdown(state: MatchState, cues: AnnouncerCues) {
  const out = [];
  const inputs = champions(state).map(() => emptyInput());
  for (let t = 0; t < (rules.countdown + 0.1) / TICK_DT; t++) out.push(...cues.read(step(state, inputs), state));
  return out;
}

const death = (u: ChampionUnit): SimEvent[] => {
  u.dead = true;
  return [{ t: "death", unit: u.id }];
};

describe("announcer cues", () => {
  it("the first countdown is called by its round, and its end is the fight", () => {
    const { state, cues } = scene(2);
    expect(cues.start(state)).toEqual(["round1"]);
    expect(pastCountdown(state, cues)).toEqual(["fight"]);
  });

  it("a later countdown says what is at stake in place of the round's number", () => {
    const { state, cues } = scene(2);
    const countdown: SimEvent[] = [{ t: "phase", phase: "countdown", round: 2 }];
    const call = (round: number, score: [number, number]) => {
      state.round = round;
      state.score = score;
      return cues.read(countdown, state);
    };
    expect(call(2, [1, 0])).toEqual(["round2"]);
    expect(call(3, [1, 1])).toEqual(["round3"]);
    expect(call(3, [rules.roundsToWin - 1, 0])).toEqual(["matchPoint"]);
    expect(call(4, [1, rules.roundsToWin - 1])).toEqual(["matchPoint"]);
    expect(call(5, [rules.roundsToWin - 1, rules.roundsToWin - 1])).toEqual(["finalRound"]);
    // After enough draws a round has no call of its own: better nothing than a wrong number.
    expect(call(9, [1, 1])).toEqual([]);
  });

  it("a duel's deaths end the round: no fall is announced, only a draw or the match", () => {
    const { state, cues, foes } = scene(2);
    pastCountdown(state, cues);
    expect(cues.read(death(foes[0]!), state)).toEqual([]);
    expect(cues.read([{ t: "roundEnd", winner: -1, score: [0, 0] }], state)).toEqual(["draw"]);
    expect(cues.read([{ t: "matchEnd", winner: 0, score: [3, 1] }], state)).toEqual(["victory"]);
    expect(cues.read([{ t: "matchEnd", winner: 1, score: [1, 3] }], state)).toEqual(["defeat"]);
  });

  it("in a team fight a fall is news: an enemy down, an ally down, and the last one standing", () => {
    const { state, cues, me, mates, foes } = scene(4);
    pastCountdown(state, cues);
    expect(cues.read(death(foes[0]!), state)).toEqual(["enemyDown"]);
    expect(cues.read(death(mates[0]!), state)).toEqual(["lastStanding"]);
    // The last enemy: the round is over, and that is not a fall to announce.
    expect(cues.read(death(foes[1]!), state)).toEqual([]);
    expect(me.dead).toBe(false);
  });

  it("an ally down while another still stands with the viewer (3v3)", () => {
    const { state, cues, mates } = scene(6);
    pastCountdown(state, cues);
    expect(cues.read(death(mates[0]!), state)).toEqual(["allyDown"]);
  });

  it("the viewer's own death is its champion's to say, and the same batch's round end silences a fall", () => {
    const { state, cues, me, mates, foes } = scene(4);
    pastCountdown(state, cues);
    expect(cues.read(death(me), state)).toEqual([]);
    const last = [...death(mates[0]!), { t: "roundEnd", winner: 1, score: [0, 1] } as SimEvent];
    expect(cues.read(last, state)).toEqual([]);
    expect(foes[0]!.dead).toBe(false);
  });

  it("the orb is told by whose side broke it", () => {
    const { state, cues, me, foes } = scene(2);
    const orb = (by: number): SimEvent[] => [{ t: "orbBreak", by, heal: 10, energy: 10, x: 0, z: 0 }];
    expect(cues.read(orb(me.id), state)).toEqual(["orbAlly"]);
    expect(cues.read(orb(foes[0]!.id), state)).toEqual(["orbEnemy"]);
    expect(cues.read(orb(-1), state)).toEqual([]);
    expect(cues.read([{ t: "suddenDeath" } as SimEvent], state)).toEqual(["suddenDeath"]);
  });

  it("the range is not announced", () => {
    const state = createMatch({ seed: 5, mode: "training", players: players(2) });
    const cues = new AnnouncerCues(0, champions(state)[0]!.id);
    expect(cues.start(state)).toEqual([]);
    expect(cues.read([{ t: "suddenDeath" } as SimEvent, { t: "phase", phase: "fight", round: 1 }], state)).toEqual([]);
  });
});

describe("announcer pack", () => {
  it("has a line for every moment, and a sane rule", () => {
    for (const event of ANNOUNCER_EVENTS) {
      expect(announcerVoice.lines[event]?.length, event).toBeGreaterThan(0);
      expect(ANNOUNCER_RULES[event].delay, event).toBeGreaterThanOrEqual(0);
    }
  });

  it("a round's call is over before the countdown's fight", () => {
    for (const event of ["round1", "round2", "round3", "round4", "round5", "matchPoint", "finalRound"] as const) {
      const r = ANNOUNCER_RULES[event];
      expect(r.delay + (r.maxSeconds ?? Infinity), event).toBeLessThan(rules.countdown);
    }
  });
});
