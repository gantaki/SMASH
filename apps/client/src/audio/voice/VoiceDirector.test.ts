import { describe, expect, it } from "vitest";
import type { PlayOptions } from "../AudioEngine.ts";
import type { AnnouncerVoice } from "./announcer.ts";
import { VOICE_MIX, VOICE_RULES } from "./events.ts";
import { voiceSoundId } from "./packs.ts";
import { VoiceDirector, type VoiceOutput } from "./VoiceDirector.ts";

interface Played {
  id: string;
  opts: PlayOptions;
  stopped: boolean;
}

/** An audio engine that plays nothing: it records what was asked of it, and a test ends a line by hand. */
function setup(opts: { loaded?: boolean; roll?: number; announcer?: AnnouncerVoice | null } = {}) {
  const played: Played[] = [];
  const state = { time: 100, loaded: opts.loaded ?? true, roll: opts.roll ?? 0, loads: [] as (() => void)[] };
  const audio: VoiceOutput = {
    register: () => undefined,
    load: () => new Promise<void>((done) => state.loads.push(done)),
    isLoaded: () => state.loaded,
    play: (id, o = {}) => {
      const p: Played = { id, opts: o, stopped: false };
      played.push(p);
      return () => {
        p.stopped = true;
      };
    },
  };
  const director = new VoiceDirector(audio, () => state.roll, () => state.time, () => (opts.announcer === undefined ? "male" : opts.announcer));
  /** Time passes; a frame is drawn. */
  const wait = (seconds: number) => {
    state.time += seconds;
    director.update();
  };
  const end = (p: Played) => p.opts.onEnded?.();
  return { director, played, state, wait, end };
}

const id = (event: Parameters<typeof voiceSoundId>[1]) => voiceSoundId("pyra", event);

describe("VoiceDirector", () => {
  it("says a line of the champion's pack, and nothing for a champion without one", () => {
    const { director, played } = setup();
    expect(director.say("menu", "pyra", "select")).toBe(true);
    expect(played.map((p) => p.id)).toEqual([id("select")]);
    expect(director.say("menu", "dummy", "select")).toBe(false);
    expect(played).toHaveLength(1);
  });

  it("a champion says one line at a time: a higher priority cuts in, the rest is dropped", () => {
    const { director, played, end } = setup();
    director.say(1, "pyra", "ultimate");
    director.say(1, "pyra", "companion");
    expect(played.map((p) => p.id)).toEqual([id("ultimate")]);
    director.say(1, "pyra", "death");
    expect(played.map((p) => p.id)).toEqual([id("ultimate"), id("death")]);
    expect(played[0]!.stopped).toBe(true);
    // Once the line is over, anything may follow.
    end(played[1]!);
    director.say(1, "pyra", "companion");
    expect(played).toHaveLength(3);
  });

  it("another champion talks over it", () => {
    const { director, played } = setup();
    director.say(1, "pyra", "ultimate");
    director.say(2, "pyra", "ultimate");
    expect(played).toHaveLength(2);
    expect(played[0]!.stopped).toBe(false);
  });

  it("keeps an event quiet for its cooldown, per champion", () => {
    const { director, played, wait, end } = setup();
    director.say(1, "pyra", "ultimate");
    end(played[0]!);
    expect(director.say(1, "pyra", "ultimate")).toBe(false);
    expect(director.say(2, "pyra", "ultimate")).toBe(true);
    wait(VOICE_RULES.ultimate.cooldown + 0.1);
    expect(director.say(1, "pyra", "ultimate")).toBe(true);
  });

  it("voices an event of chance only on a lucky roll", () => {
    const unlucky = setup({ roll: 0.99 });
    expect(unlucky.director.say(1, "pyra", "companion")).toBe(false);
    // An unlucky roll does not start the cooldown.
    unlucky.state.roll = 0;
    expect(unlucky.director.say(1, "pyra", "companion")).toBe(true);
  });

  it("waits out an event's delay", () => {
    const { director, played, wait } = setup();
    expect(director.say(1, "pyra", "kill")).toBe(true);
    wait(VOICE_RULES.kill.delay / 2);
    expect(played).toHaveLength(0);
    wait(VOICE_RULES.kill.delay);
    expect(played.map((p) => p.id)).toEqual([id("kill")]);
  });

  it("only the player's own champion says a viewer's line, and another champion speaks quieter from where it stands", () => {
    const { director, played } = setup();
    expect(director.say(2, "pyra", "energyFull", { own: false })).toBe(false);
    director.say(2, "pyra", "death", { own: false, place: () => ({ volume: 0.5, pan: -0.4 }) });
    expect(played[0]!.opts.volume).toBeCloseTo(0.5 * VOICE_MIX.others);
    expect(played[0]!.opts.pan).toBe(-0.4);
    director.say(1, "pyra", "death");
    expect(played[1]!.opts.volume).toBe(1);
    expect(played[1]!.opts.pan).toBeUndefined();
  });

  it("an ultimate's cry keeps its distance and side, without the other-speaker trim", () => {
    expect(VOICE_RULES.ultimate.arena).toBe(true);
    const { director, played } = setup();
    // An enemy at the far end of the arena, off to the left.
    director.say(2, "pyra", "ultimate", { own: false, place: () => ({ volume: 0.35, pan: -0.8 }) });
    expect(played[0]!.opts.volume).toBe(0.35);
    expect(played[0]!.opts.pan).toBe(-0.8);
    director.say(3, "pyra", "ultimate", { own: false, place: () => ({ volume: 0 }) });
    director.say(4, "pyra", "death", { own: false, place: () => ({ volume: 0 }) });
    expect(played).toHaveLength(1);
  });

  it("hush silences one speaker: the line being said and the ones waiting", () => {
    const { director, played, wait } = setup();
    director.say(1, "pyra", "ultimate");
    director.say(1, "pyra", "kill");
    director.say(2, "pyra", "kill");
    director.hush(1);
    expect(played[0]!.stopped).toBe(true);
    wait(VOICE_RULES.kill.delay + 0.1);
    expect(played).toHaveLength(2);
  });

  it("clear silences everyone and forgets the cooldowns", () => {
    const { director, played } = setup();
    director.say(1, "pyra", "ultimate");
    director.clear();
    expect(played[0]!.stopped).toBe(true);
    expect(director.say(1, "pyra", "ultimate")).toBe(true);
  });

  it("says a line late when its file was still loading, but not too late", async () => {
    const late = setup({ loaded: false });
    expect(late.director.say("menu", "pyra", "select")).toBe(true);
    expect(late.played).toHaveLength(0);
    late.state.loaded = true;
    late.state.loads.forEach((done) => done());
    await Promise.resolve();
    await Promise.resolve();
    expect(late.played.map((p) => p.id)).toEqual([id("select")]);

    const tooLate = setup({ loaded: false });
    tooLate.director.say("menu", "pyra", "select");
    tooLate.wait(VOICE_MIX.late + 0.1);
    tooLate.state.loaded = true;
    tooLate.wait(0.1);
    expect(tooLate.played).toHaveLength(0);

    // In the menu nothing calls `update` while the file loads: the load itself brings the line up, long after.
    const menu = setup({ loaded: false });
    menu.director.say("menu", "pyra", "select");
    menu.state.time += 10;
    menu.state.loaded = true;
    menu.state.loads.forEach((done) => done());
    await Promise.resolve();
    await Promise.resolve();
    expect(menu.played).toHaveLength(0);
  });

  it("drops a delayed line that may no longer be said when its turn comes", () => {
    const { director, played, wait } = setup();
    let seen = true;
    director.say(2, "pyra", "kill", { own: false, still: () => seen });
    seen = false;
    wait(VOICE_RULES.kill.delay + 0.1);
    expect(played).toHaveLength(0);
  });

  it("the announcer holds the floor: a champion's line that comes due while it speaks waits for it", () => {
    const { director, played, wait, end } = setup();
    expect(director.announce("fight")).toBe(true);
    expect(played.map((p) => p.id)).toEqual([voiceSoundId("announcer/male", "fight")]);
    // Slam has a delay; by then the announcer is still speaking.
    director.say(1, "pyra", "slam");
    wait(VOICE_RULES.slam.delay + 0.1);
    expect(played).toHaveLength(1);
    end(played[0]!);
    wait(0.01);
    expect(played.map((p) => p.id)).toEqual([voiceSoundId("announcer/male", "fight"), id("slam")]);
  });

  it("the announcer does not wait for a champion: it speaks over a line already being said", () => {
    const { director, played, wait } = setup();
    director.say(1, "pyra", "death");
    director.announce("enemyDown");
    wait(1);
    expect(played.map((p) => p.id)).toEqual([id("death"), voiceSoundId("announcer/male", "enemyDown")]);
    expect(played[0]!.stopped).toBe(false);
  });

  it("a champion's line that waited too long for the announcer is dropped, not said over the wrong moment", () => {
    const { director, played, wait, end } = setup();
    director.announce("victory");
    wait(1);
    expect(played).toHaveLength(1);
    director.say(1, "pyra", "slam");
    wait(VOICE_RULES.slam.delay + 0.05);
    // Due, and waiting for the announcer.
    expect(played).toHaveLength(1);
    wait(VOICE_MIX.late);
    end(played[0]!);
    wait(0.01);
    expect(played.map((p) => p.id)).toEqual([voiceSoundId("announcer/male", "victory")]);
  });

  it("the announcer speaks in the voice the player picked, and not at all when it is off", () => {
    const female = setup({ announcer: "female" });
    female.director.announce("fight");
    expect(female.played.map((p) => p.id)).toEqual([voiceSoundId("announcer/female", "fight")]);
    const off = setup({ announcer: null });
    expect(off.director.announce("fight")).toBe(false);
    expect(off.played).toEqual([]);
  });
});
