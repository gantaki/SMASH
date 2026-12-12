// What happens in a fight, as voice events: reads the simulation's events and state and says which champion has
// reason to speak. It decides nothing about whether the line is said (VoiceDirector and the rules in events.ts do).
// Pure: no audio, no randomness, so it is tested like the simulation.

import { abilityById, rules } from "@smash/content";
import { champions, type ChampionUnit, type MatchState, type SimEvent } from "@smash/sim";
import { VOICE_MIX, type VoiceEvent } from "./events.ts";
import { voicePack } from "./packs.ts";

export interface VoiceCue {
  /** Unit id of the champion that speaks. */
  unit: number;
  champion: string;
  event: VoiceEvent;
}

export class MatchCues {
  /** The enemy champion whose hit each champion took last, and the tick it landed on: the credit for a kill or a slam. */
  private readonly lastHitBy = new Map<number, { source: number; tick: number }>();
  /** Champions whose energy bar was full when last looked at. */
  private readonly full = new Set<number>();
  /** Champions that were nearly dead, behind and left alone (the `lowHealth` moment) when last looked at. */
  private readonly low = new Set<number>();

  /**
   * The match begins. The intro waits for the first "Fight!" (the announcer has the countdown, ADR 0042); where there
   * is no countdown (the range), it is said at once.
   */
  start(state: MatchState): VoiceCue[] {
    return state.phase === "countdown" ? [] : this.intro(state);
  }

  private intro(state: MatchState): VoiceCue[] {
    return champions(state).map((u) => cue(u, "intro"));
  }

  /** The cues of one batch of events; `state` is the state after them. */
  read(events: readonly SimEvent[], state: MatchState): VoiceCue[] {
    const out: VoiceCue[] = [];
    const champion = (id: number): ChampionUnit | undefined => {
      const u = state.units.find((o) => o.id === id);
      return u?.kind === "champion" ? u : undefined;
    };
    /** The enemy champion that hit `victim` within the last `seconds`. */
    const creditFor = (victim: ChampionUnit, seconds: number): ChampionUnit | undefined => {
      const hit = this.lastHitBy.get(victim.id);
      if (!hit || (state.tick - hit.tick) / rules.tickRate > seconds) return undefined;
      const by = champion(hit.source);
      return by && !by.dead && by.team !== victim.team ? by : undefined;
    };

    for (const e of events) {
      switch (e.t) {
        case "phase":
          if (e.phase === "fight" && e.round === 1) out.push(...this.intro(state));
          break;
        case "castStart":
        case "abilityFire": {
          // Announce a wind-up once, even when a slow frame outlasts the audio cooldown.
          const u = champion(e.unit);
          if (u && e.slot === "ultimate" && (e.t === "castStart" || !abilityById(e.abilityId)?.castTime)) {
            out.push(cue(u, "ultimate"));
          }
          if (u && e.t === "abilityFire") {
            const call = voicePack(u.champion)?.calls?.[e.abilityId];
            if (call) out.push(cue(u, call));
            else if (releases(u, e.abilityId)) out.push(cue(u, "effort"));
          }
          break;
        }
        case "heaveThrow": {
          // A carry's throw is its blow: the grab before it was only the catch.
          const u = champion(e.unit);
          if (u && releases(u, e.abilityId)) out.push(cue(u, "effort"));
          break;
        }
        case "meleeHit": {
          const u = champion(e.source);
          if (u && e.empowered && lands(u, e.abilityId)) out.push(cue(u, "effort"));
          break;
        }
        case "damage": {
          if (e.targetKind !== "champion") break;
          if (e.source >= 0 && e.source !== e.target) this.lastHitBy.set(e.target, { source: e.source, tick: state.tick });
          const target = champion(e.target);
          // A heavy blow is grunted at; a burn ticking is not.
          if (target && !target.dead && !e.dot && e.amount >= VOICE_MIX.hurt.minDamage) out.push(cue(target, "hurt"));
          const by = e.abilityId !== undefined ? champion(e.source) : undefined;
          if (by && target && by.team !== target.team && voicePack(by.champion)?.signature?.includes(e.abilityId!)) out.push(cue(by, "signature"));
          break;
        }
        case "slam": {
          const u = champion(e.unit);
          if (u && !u.dead) out.push(cue(u, "hurt"));
          const by = u && creditFor(u, VOICE_MIX.slamCredit);
          if (by) out.push(cue(by, "slam"));
          break;
        }
        case "companionCommand": {
          const pet = state.units.find((o) => o.id === e.unit);
          const owner = pet?.kind === "companion" ? champion(pet.owner) : undefined;
          if (owner) out.push(cue(owner, "companion"));
          break;
        }
        case "death": {
          const u = champion(e.unit);
          if (!u) break;
          out.push(cue(u, "death"));
          const by = creditFor(u, VOICE_MIX.killCredit);
          if (by) out.push(cue(by, "kill"));
          this.lastHitBy.delete(u.id);
          break;
        }
        case "matchEnd":
          for (const u of champions(state)) if (u.team === e.winner && !u.dead) out.push(cue(u, "victory"));
          break;
        default:
          break;
      }
    }

    const all = champions(state);
    const { self, quiet, enemy } = VOICE_MIX.lowHealth;
    for (const u of all) {
      // Nearly dead, well behind, and nobody has hit her for a moment: said as the moment begins.
      const low =
        state.phase === "fight" &&
        !u.dead &&
        u.hp <= u.maxHp * self &&
        state.roundTime - u.lastHurtAt >= quiet &&
        all.some((o) => o.team !== u.team && !o.dead && o.hp >= o.maxHp * enemy);
      if (low && !this.low.has(u.id)) out.push(cue(u, "lowHealth"));
      if (low) this.low.add(u.id);
      else this.low.delete(u.id);

      const full = !u.dead && u.energy >= rules.energy.max;
      if (full && !this.full.has(u.id)) out.push(cue(u, "energyFull"));
      if (full) this.full.add(u.id);
      else this.full.delete(u.id);
    }
    return out;
  }
}

const cue = (u: ChampionUnit, event: VoiceEvent): VoiceCue => ({ unit: u.id, champion: u.champion, event });

/** Whether letting `abilityId` go is one of the champion's grunts of effort (its pack's `efforts`). */
const releases = (u: ChampionUnit, abilityId: string): boolean => !!voicePack(u.champion)?.efforts?.some((t) => t === abilityId);

/** Whether the charged blow of `abilityId` landing is one of them. */
const lands = (u: ChampionUnit, abilityId: string): boolean => !!voicePack(u.champion)?.efforts?.some((t) => typeof t !== "string" && t.ability === abilityId);
