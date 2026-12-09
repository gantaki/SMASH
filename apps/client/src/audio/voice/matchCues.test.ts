import { describe, expect, it } from "vitest";
import { rules, type AbilitySlot } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, step, type ChampionUnit, type MatchState, type SimEvent } from "@smash/sim";
import { VOICE_MIX } from "./events.ts";
import { MatchCues, type VoiceCue } from "./matchCues.ts";

/** Pyra (team 0) against Grakk (team 1), past the countdown, 6 m apart on open floor. */
function scene() {
  const state = createMatch({ seed: 7, mode: "duel", players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }] });
  for (let t = 0; t < (rules.countdown + 0.1) / TICK_DT; t++) step(state, [emptyInput(), emptyInput()]);
  const pyra = championOfTeam(state, 0);
  const grakk = championOfTeam(state, 1);
  Object.assign(pyra, { x: -3, z: 2 });
  Object.assign(grakk, { x: 3, z: 2 });
  const cues = new MatchCues();
  // The first look takes in what is already so (nobody's bar is full).
  cues.read([], state);
  /** Pyra presses a button aimed at Grakk; the match runs on until `until` holds (or the time is up). Returns every cue on the way. */
  const play = (slot: AbilitySlot | null, until: (events: SimEvent[]) => boolean, seconds = 3): VoiceCue[] => {
    const out: VoiceCue[] = [];
    for (let t = 0; t < seconds / TICK_DT; t++) {
      const input = { ...emptyInput(), aim: { x: grakk.x, z: grakk.z }, press: t === 0 && slot ? [slot] : [] };
      const events = step(state, [input, emptyInput()]);
      out.push(...cues.read(events, state));
      if (until(events)) break;
    }
    return out;
  };
  return { state, pyra, grakk, cues, play };
}

const said = (cues: VoiceCue[], u: ChampionUnit) => cues.filter((c) => c.unit === u.id).map((c) => c.event);
type DamageEvent = Extract<SimEvent, { t: "damage" }>;
const damage = (target: ChampionUnit, source: number, amount: number, more: Partial<DamageEvent> = {}): DamageEvent => ({ t: "damage", target: target.id, targetKind: "champion", source, amount, absorbed: 0, reduced: 0, x: target.x, z: target.z, dot: false, ...more });
const later = (state: MatchState, seconds: number) => (state.tick += Math.round(seconds * rules.tickRate));

describe("match voice cues", () => {
  it("the match begins: every champion has an intro", () => {
    const { state, pyra, grakk, cues } = scene();
    expect(cues.start(state)).toEqual([
      { unit: pyra.id, champion: "pyra", event: "intro" },
      { unit: grakk.id, champion: "grakk", event: "intro" },
    ]);
  });

  it("a match that begins on its countdown says the intros after the first round's fight, and only then", () => {
    const state = createMatch({ seed: 7, mode: "duel", players: [{ champion: "pyra", controller: "human" }, { champion: "grakk", controller: "human" }] });
    const cues = new MatchCues();
    expect(cues.start(state)).toEqual([]);
    const intros: VoiceCue[] = [];
    for (let t = 0; t < (rules.countdown + 0.1) / TICK_DT; t++) intros.push(...cues.read(step(state, [emptyInput(), emptyInput()]), state).filter((c) => c.event === "intro"));
    expect(intros.map((c) => c.champion)).toEqual(["pyra", "grakk"]);
    expect(cues.read([{ t: "phase", phase: "fight", round: 2 }], state).filter((c) => c.event === "intro")).toEqual([]);
  });

  it("an ultimate is announced when its wind-up starts", () => {
    const { pyra, play } = scene();
    pyra.energy = rules.energy.max;
    const cues = play("ultimate", (events) => events.some((e) => e.t === "castStart"));
    expect(said(cues, pyra)).toContain("ultimate");
  });

  it("a Fireball: her grunt as she lets it go, her line when it lands (her signature), and his grunt at the blow", () => {
    const { pyra, grakk, play } = scene();
    const cues = play("secondary", (events) => events.some((e) => e.t === "damage" && e.target === grakk.id));
    expect(said(cues, pyra)).toEqual(["effort", "signature"]);
    expect(said(cues, grakk)).toEqual(["hurt"]);
  });

  it("a Fire Bolt is no signature, no heavy blow and no effort", () => {
    const { pyra, grakk, play } = scene();
    const cues = play("primary", (events) => events.some((e) => e.t === "damage" && e.target === grakk.id));
    expect(said(cues, pyra)).toEqual([]);
    expect(said(cues, grakk)).toEqual([]);
  });

  it("a hit is grunted at from its heavy-blow threshold up, never a burn's tick, and a slam always", () => {
    const { state, pyra, grakk, cues } = scene();
    const { minDamage } = VOICE_MIX.hurt;
    expect(said(cues.read([damage(grakk, pyra.id, minDamage - 1)], state), grakk)).toEqual([]);
    expect(said(cues.read([damage(grakk, pyra.id, minDamage)], state), grakk)).toEqual(["hurt"]);
    expect(said(cues.read([damage(grakk, pyra.id, 40, { dot: true })], state), grakk)).toEqual([]);
    const slam: SimEvent = { t: "slam", unit: grakk.id, into: { kind: "wall", id: -1 }, x: 0, z: 0, stacks: 0 };
    expect(said(cues.read([slam], state), grakk)).toEqual(["hurt"]);
  });

  it("a signature is the pack's own ability on an enemy champion: another ability, or none named, is not", () => {
    const { state, pyra, grakk, cues } = scene();
    expect(said(cues.read([damage(grakk, pyra.id, 5, { abilityId: "pyra.fireball" })], state), pyra)).toEqual(["signature"]);
    expect(said(cues.read([damage(grakk, pyra.id, 5, { abilityId: "pyra.fireBolt" })], state), pyra)).toEqual([]);
    expect(said(cues.read([damage(grakk, pyra.id, 5)], state), pyra)).toEqual([]);
  });

  it("Rosmar grunts at a charged blow as it lands and at a carry's throw, not at a plain thrust", () => {
    const state = createMatch({ seed: 7, mode: "duel", players: [{ champion: "haul", controller: "human" }, { champion: "grakk", controller: "human" }] });
    const rosmar = championOfTeam(state, 0);
    const grakk = championOfTeam(state, 1);
    const cues = new MatchCues();
    cues.read([], state);
    const thrust = (empowered: boolean): SimEvent => ({ t: "meleeHit", source: rosmar.id, target: grakk.id, abilityId: "haul.gaff", empowered });
    expect(said(cues.read([thrust(false)], state), rosmar)).toEqual([]);
    expect(said(cues.read([thrust(true)], state), rosmar)).toEqual(["effort"]);
    const toss: SimEvent = { t: "heaveThrow", unit: rosmar.id, target: grakk.id, x: 0, z: 0, dx: 1, dz: 0, abilityId: "haul.heaveHo" };
    expect(said(cues.read([toss], state), rosmar)).toEqual(["effort"]);
  });

  it("a kill: the victim's last words, and a line for the champion whose hit it was", () => {
    const { state, pyra, grakk, play } = scene();
    grakk.hp = 5;
    // Brought this low a moment ago, not left alone at it (that would be his low-health moment).
    grakk.lastHurtAt = state.roundTime;
    const cues = play("primary", (events) => events.some((e) => e.t === "death"));
    expect(said(cues, grakk)).toEqual(["death"]);
    expect(said(cues, pyra)).toContain("kill");
  });

  it("nobody takes the credit for a death by the zone, or for a hit from long ago", () => {
    const { state, pyra, grakk, cues } = scene();
    grakk.dead = true;
    expect(cues.read([damage(grakk, -1, 10), { t: "death", unit: grakk.id }], state)).toEqual([{ unit: grakk.id, champion: "grakk", event: "death" }]);
    grakk.dead = false;
    cues.read([damage(grakk, pyra.id, 10)], state);
    later(state, VOICE_MIX.killCredit + 1);
    grakk.dead = true;
    expect(said(cues.read([{ t: "death", unit: grakk.id }], state), pyra)).toEqual([]);
  });

  it("a slam is the line of whoever threw them", () => {
    const { state, pyra, grakk, cues } = scene();
    const slam: SimEvent = { t: "slam", unit: grakk.id, into: { kind: "wall", id: -1 }, x: grakk.x, z: grakk.z, stacks: 0 };
    // (The one thrown grunts at it whoever threw him.)
    expect(said(cues.read([slam], state), pyra)).toEqual([]);
    expect(said(cues.read([damage(grakk, pyra.id, 6), slam], state), pyra)).toEqual(["slam"]);
    later(state, VOICE_MIX.slamCredit + 0.5);
    expect(said(cues.read([slam], state), pyra)).toEqual([]);
  });

  it("a companion's command is its owner's line", () => {
    const { pyra, play } = scene();
    pyra.energy = rules.energy.commandCost;
    const cues = play("companion", (events) => events.some((e) => e.t === "companionCommand"));
    expect(said(cues, pyra)).toEqual(["companion"]);
  });

  it("low health: nearly dead, left alone for a moment, and an enemy still has half its health", () => {
    const { state, pyra, cues } = scene();
    const { self, quiet } = VOICE_MIX.lowHealth;
    const read = () => said(cues.read([], state), pyra);
    pyra.hp = pyra.maxHp * self - 1;
    // Just hit: no breath to say it.
    pyra.lastHurtAt = state.roundTime;
    expect(read()).toEqual([]);
    state.roundTime += quiet - 0.5;
    expect(read()).toEqual([]);
    state.roundTime += 1;
    expect(read()).toEqual(["lowHealth"]);
    // Said as the moment begins, not for as long as it lasts.
    expect(read()).toEqual([]);
    // Hit again and left alone again: it is a new moment.
    pyra.lastHurtAt = state.roundTime;
    expect(read()).toEqual([]);
    state.roundTime += quiet + 0.5;
    expect(read()).toEqual(["lowHealth"]);
  });

  it("low health is not said by a champion that is not losing, not that low, or dead", () => {
    const { state, pyra, grakk, cues } = scene();
    const { self, quiet, enemy } = VOICE_MIX.lowHealth;
    const read = () => said(cues.read([], state), pyra);
    pyra.lastHurtAt = state.roundTime;
    state.roundTime += quiet + 1;
    // The only enemy is under half of its health: an even fight.
    pyra.hp = pyra.maxHp * self - 1;
    grakk.hp = grakk.maxHp * enemy - 1;
    expect(read()).toEqual([]);
    grakk.hp = grakk.maxHp;
    pyra.hp = pyra.maxHp * self + 1;
    expect(read()).toEqual([]);
    pyra.hp = 0;
    pyra.dead = true;
    expect(read()).toEqual([]);
    // The enemy that is ahead says nothing either.
    expect(said(cues.read([], state), grakk)).toEqual([]);
  });

  it("a full energy bar is announced once each time it fills", () => {
    const { state, pyra, cues } = scene();
    pyra.energy = rules.energy.max;
    expect(said(cues.read([], state), pyra)).toEqual(["energyFull"]);
    expect(cues.read([], state)).toEqual([]);
    pyra.energy = 0;
    cues.read([], state);
    pyra.energy = rules.energy.max;
    expect(said(cues.read([], state), pyra)).toEqual(["energyFull"]);
  });

  it("the match is won: the winners still standing speak", () => {
    const { state, pyra, grakk, cues } = scene();
    grakk.dead = true;
    expect(cues.read([{ t: "matchEnd", winner: 0, score: [3, 1] }], state)).toEqual([{ unit: pyra.id, champion: "pyra", event: "victory" }]);
  });
});
