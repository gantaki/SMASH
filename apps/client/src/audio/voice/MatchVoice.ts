// The voices of one match: feeds the simulation's events through MatchCues (the champions) and AnnouncerCues (the
// announcer, worded for the viewer's team) and hands the cues to the director, telling it whose champion speaks and
// where from.

import { championOfSlot, champions, type MatchState, type SimEvent } from "@smash/sim";
import type { PlayOptions } from "../AudioEngine.ts";
import { ANNOUNCER, type AnnouncerEvent } from "./announcer.ts";
import { AnnouncerCues } from "./announcerCues.ts";
import { VOICE_RULES } from "./events.ts";
import { MatchCues, type VoiceCue } from "./matchCues.ts";
import type { VoiceDirector } from "./VoiceDirector.ts";

/** Volume and pan of a sound at a point of the arena, as the view places its other sounds. */
export type PlaceSound = (x: number, z: number) => Pick<PlayOptions, "volume" | "pan">;

/** Whether the viewer cannot see this unit right now (fog of war, a veil). */
export type Unseen = (state: MatchState, unitId: number) => boolean;

/** How many ticks back a cue is remembered, so that the same tick's events handed over again do not say it twice. */
const REMEMBER_TICKS = 600;

export class MatchVoice {
  private readonly cues = new MatchCues();
  private readonly announcer: AnnouncerCues;
  /** Cues already handed on, as `tick:unit:event`, with their tick. */
  private readonly told = new Map<string, number>();
  private readonly unseen: Unseen;
  private readonly director: VoiceDirector;
  /** The player slot the match is watched from: its champion's lines are the player's own. */
  private readonly viewerSlot: number;
  private readonly place: PlaceSound;
  private latest: MatchState;

  constructor(director: VoiceDirector, state: MatchState, viewerSlot: number, place: PlaceSound, unseen: Unseen = () => false) {
    this.unseen = unseen;
    this.director = director;
    this.viewerSlot = viewerSlot;
    this.place = place;
    this.latest = state;
    // A new match: whatever was being said (the menu's line, the last match's) stops.
    director.clear();
    director.preload([...new Set(champions(state).map((u) => u.champion))]);
    // The range has no announcer (AnnouncerCues calls nothing there): its lines are not fetched for it.
    if (state.config.mode !== "training") director.preloadAnnouncer();
    const me = championOfSlot(state, viewerSlot);
    this.announcer = new AnnouncerCues(me.team, me.id);
    this.call(this.announcer.start(state));
    this.speak(this.cues.start(state));
  }

  /** One batch of the simulation's events; `state` is the state after them. */
  handle(events: readonly SimEvent[], state: MatchState): void {
    this.latest = state;
    // The announcer first: a champion's line that comes due while it speaks waits for it.
    this.call(this.announcer.read(events, state));
    this.speak(this.cues.read(events, state));
  }

  /** Every frame. */
  update(): void {
    this.director.update();
  }

  dispose(): void {
    this.director.clear();
  }

  /** Whether this tick's cue was handed on already (a tick's events handed over twice: what was said then is not said again). */
  private toldBefore(who: number | string, event: string): boolean {
    const tick = this.latest.tick;
    for (const [key, at] of this.told) if (at < tick - REMEMBER_TICKS) this.told.delete(key);
    const key = `${tick}:${who}:${event}`;
    if (this.told.has(key)) return true;
    this.told.set(key, tick);
    return false;
  }

  private call(events: readonly AnnouncerEvent[]): void {
    for (const e of events) if (!this.toldBefore(ANNOUNCER, e)) this.director.announce(e);
  }

  private speak(cues: readonly VoiceCue[]): void {
    const me = championOfSlot(this.latest, this.viewerSlot).id;
    for (const c of cues) {
      if (this.toldBefore(c.unit, c.event)) continue;
      // What the fog hides stays hidden: no line that tells of an enemy the viewer cannot see.
      const hides = !VOICE_RULES[c.event].unseen;
      if (hides && this.unseen(this.latest, c.unit)) continue;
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
              // A line waits for its delay: by then the champion may have stepped into the fog.
              ...(hides ? { still: () => !this.unseen(this.latest, c.unit) } : {}),
              place: () => {
                const u = this.latest.units.find((o) => o.id === c.unit);
                return u ? this.place(u.x, u.z) : {};
              },
            },
      );
    }
  }
}
