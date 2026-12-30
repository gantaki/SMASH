// Dev fixture only. All outcomes come from ordinary human inputs through step().
import type { AbilitySlot } from "@smash/content";
import { championOfSlot, createMatch, emptyInput, step, type PlayerInput } from "@smash/sim";

const roster = ["grakk", "tally", "trill", "pyra", "nagi", "borza"] as const;
const start = [[-1.2, 4.5], [1.2, 4.5], [-6.2, 4.6], [5.4, 6.3], [-4.6, 7.6], [4.2, 1.7]] as const;
// Tick, caster, button, target, EX. Slots alternate between teams.
const score: [number, number, AbilitySlot, number, boolean?][] = [
  [0, 0, "e", 1], [0, 5, "e", 0], [0, 3, "secondary", 0],
  [2, 2, "secondary", 0], [5, 4, "primary", 1],
  [29, 0, "q", 3], [39, 1, "e", 0], [66, 2, "q", 0],
  [72, 4, "e", 1], [83, 3, "ultimate", 0], [96, 4, "ultimate", 1],
  [105, 5, "companion", 0], [82, 1, "primary", 0, true],
  [111, 2, "ultimate", 1], [109, 0, "secondary", 1, true],
  [169, 3, "primary", 0], [176, 1, "secondary", 4], [188, 5, "primary", 2],
  [224, 0, "companion", 0], [220, 2, "companion", 0], [222, 4, "primary", 1],
];

export const fightTicks = 270;

export function teamfightFixture() {
  const state = createMatch({ mode: "duel", seed: 21, arena: "classic",
    players: roster.map(champion => ({ champion, controller: "human" })) });
  state.phase = "fight";
  state.obstacles = [];
  const champions = roster.map((_, i) => championOfSlot(state, i));
  champions.forEach((u, i) => {
    const [x, z] = start[i]!;
    Object.assign(u, { x, z, energy: 100, face: i % 2 ? -Math.PI / 2 : Math.PI / 2 });
  });
  champions[0]!.hp -= 45;
  const targets = [1, 0, 0, 0, 1, 0];
  function advance(tick: number) {
    const inputs: PlayerInput[] = roster.map(() => emptyInput());
    for (const [at, slot, action, target, ex] of score) {
      if (tick !== at) continue;
      targets[slot] = target;
      inputs[slot]!.press = [action];
      if (ex) inputs[slot]!.ex = [action];
    }
    inputs.forEach((input, i) => {
      const { x, z } = champions[targets[i]!]!;
      input.aim = { x, z };
    });
    return { events: step(state, inputs), aim: inputs[0]!.aim };
  }
  return { state, champions, advance };
}
