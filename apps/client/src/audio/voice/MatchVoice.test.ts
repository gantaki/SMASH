import { describe, expect, it } from "vitest";
import { rules } from "@smash/content";
import { TICK_DT, championOfTeam, createMatch, emptyInput, step, type SimEvent } from "@smash/sim";
import type { PlayOptions } from "../AudioEngine.ts";
import { MatchVoice } from "./MatchVoice.ts";
import { voiceSoundId } from "./packs.ts";
import { VoiceDirector, type VoiceOutput } from "./VoiceDirector.ts";

/** Pyra against Pyra, the viewer on team 0, with an audio engine that only records what it was asked to play. */
function setup(unseen: (unitId: number) => boolean = () => false) {
  const state = createMatch({ seed: 3, mode: "duel", players: [{ champion: "pyra", controller: "human" }, { champion: "pyra", controller: "human" }] });
  const played: string[] = [];
  const audio: VoiceOutput = {
    register: () => undefined,
    load: () => Promise.resolve(),
    isLoaded: () => true,
    play: (id) => {
      played.push(id);
      return () => undefined;
    },
  };
  let time = 0;
  const director = new VoiceDirector(audio, () => 0, () => time);
  const voice = new MatchVoice(director, state, 0, () => ({}), (_, id) => unseen(id));
  /** Time passes and a frame is drawn. */
  const wait = (seconds: number) => {
    time += seconds;
    voice.update();
  };
  return { state, voice, played, wait, me: championOfTeam(state, 0), foe: championOfTeam(state, 1) };
}

const ultimate = (unit: number): SimEvent => ({ t: "castStart", unit, slot: "ultimate", abilityId: "pyra.meteor" });

describe("MatchVoice", () => {
  it("does not say again what the same tick's events bring back a second time", () => {
    const { state, voice, played, wait, foe } = setup();
    wait(5);
    played.length = 0;
    foe.dead = true;
    const death: SimEvent[] = [{ t: "death", unit: foe.id }];
    voice.handle(death, state);
    wait(1);
    voice.handle(death, state);
    wait(1);
    expect(played).toEqual([voiceSoundId("pyra", "death")]);
    // Another tick is another death.
    state.tick += 1;
    voice.handle(death, state);
    expect(played).toHaveLength(2);
  });

  it("an enemy the viewer cannot see keeps quiet about itself, but its ultimate is still announced", () => {
    const command = (unit: number): SimEvent[] => [{ t: "companionCommand", unit, x: 0, z: 0 }];
    // In plain sight its command is heard.
    const seen = setup();
    seen.wait(5);
    seen.played.length = 0;
    seen.voice.handle(command(seen.foe.companion), seen.state);
    expect(seen.played).toEqual([voiceSoundId("pyra", "companion")]);

    const { state, voice, played, wait, foe } = setup((id) => id === seen.foe.id);
    wait(5);
    played.length = 0;
    voice.handle(command(foe.companion), state);
    expect(played).toEqual([]);
    voice.handle([ultimate(foe.id)], state);
    expect(played).toEqual([voiceSoundId("pyra", "ultimate")]);
  });

  it("a line that waits for its delay is dropped if its champion goes out of sight meanwhile", () => {
    const hidden = { on: false };
    const { state, voice, played, wait, me, foe } = setup((id) => hidden.on && id === 2);
    expect(foe.id).toBe(2);
    wait(5);
    played.length = 0;
    // The enemy threw the viewer's champion into a wall: its line comes a moment later.
    const slam: SimEvent[] = [
      { t: "damage", target: me.id, targetKind: "champion", source: foe.id, amount: 6, absorbed: 0, reduced: 0, x: 0, z: 0, dot: false },
      { t: "slam", unit: me.id, into: { kind: "wall", id: -1 }, x: 0, z: 0, stacks: 0 },
    ];
    voice.handle(slam, state);
    hidden.on = true;
    wait(1);
    // (The viewer's own champion grunts at once, at being thrown: not the enemy's line.)
    expect(played).toEqual(["voice/pyra/hurt"]);
  });

  it("the announcer calls the round and the fight, and the champion's intro comes after its fight", () => {
    const state = createMatch({ seed: 3, mode: "duel", players: [{ champion: "pyra", controller: "human" }, { champion: "pyra", controller: "human" }] });
    const played: { id: string; opts: PlayOptions }[] = [];
    const audio: VoiceOutput = {
      register: () => undefined,
      load: () => Promise.resolve(),
      isLoaded: () => true,
      play: (id, opts = {}) => {
        played.push({ id, opts });
        return () => undefined;
      },
    };
    let time = 0;
    const voice = new MatchVoice(new VoiceDirector(audio, () => 0, () => time), state, 0, () => ({}));
    const ids = () => played.map((p) => p.id);
    // Real time runs with the match; every line ends a second after it starts.
    const ends = new Map<number, number>();
    for (let t = 0; t < (rules.countdown + 2) / TICK_DT; t++) {
      voice.handle(step(state, [emptyInput(), emptyInput()]), state);
      time += TICK_DT;
      played.forEach((p, i) => {
        if (!ends.has(i)) ends.set(i, time + 1);
        else if (time >= ends.get(i)! && ends.get(i)! > 0) {
          ends.set(i, 0);
          p.opts.onEnded?.();
        }
      });
      voice.update();
    }
    expect(ids()).toEqual([voiceSoundId("announcer/male", "round1"), voiceSoundId("announcer/male", "fight"), voiceSoundId("pyra", "intro")]);
  });
});
