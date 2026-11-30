// The voices of one match: feeds the simulation's events through MatchCues and hands the cues to the director,
// telling it whose champion speaks and where from.

import { championOfTeam, champions, type MatchState, type SimEvent } from "@smash/sim";
import type { PlayOptions } from "../AudioEngine.ts";
import { MatchCues, type VoiceCue } from "./matchCues.ts";
import type { VoiceDirector } from "./VoiceDirector.ts";

/** Volume and pan of a sound at a point of the arena, as the view places its other sounds. */
export type PlaceSound = (x: number, z: number) => Pick<PlayOptions, "volume" | "pan">;

export class MatchVoice {
  private readonly cues = new MatchCues();
  private readonly director: VoiceDirector;
  private readonly viewerTeam: 0 | 1;
  private readonly place: PlaceSound;
  private latest: MatchState;

  constructor(director: VoiceDirector, state: MatchState, viewerTeam: 0 | 1, place: PlaceSound) {
    this.director = director;
    this.viewerTeam = viewerTeam;
    this.place = place;
    this.latest = state;
    // A new match: whatever was being said (the menu's line, the last match's) stops.
    director.clear();
    director.preload([...new Set(champions(state).map((u) => u.champion))]);
    this.speak(this.cues.start(state));
  }

  /** One batch of the simulation's events; `state` is the state after them. */
  handle(events: readonly SimEvent[], state: MatchState): void {
    this.latest = state;
    this.speak(this.cues.read(events, state));
  }

  /** Every frame. */
  update(): void {
    this.director.update();
  }

  dispose(): void {
    this.director.clear();
  }

  private speak(cues: readonly VoiceCue[]): void {
    const me = championOfTeam(this.latest, this.viewerTeam).id;
    for (const c of cues) {
      // The dead say their last words and nothing after them.
      if (c.event === "death") this.director.hush(c.unit);
      const own = c.unit === me;
      this.director.say(
        c.unit,
        c.champion,
        c.event,
        // The player's own champion is heard in the middle at full volume wherever the camera is; the others from where they stand.
        own
          ? { own }
          : {
              own,
              place: () => {
                const u = this.latest.units.find((o) => o.id === c.unit);
                return u ? this.place(u.x, u.z) : {};
              },
            },
      );
    }
  }
}
