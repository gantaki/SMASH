// Trill's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved previews tools/vfx-preview/kits/trill.js,
// take «Восьмая», and trill_kit.js, the take the owner chose for each button; his effect language: docs/champions/trill.md,
// "Effects"). His effects are music played fast: notes (his chitin, glossy black-violet with an ivory light), the stave,
// rings of sound, small bursts of magic; round and rhythmic shapes, his violet warm with ivory. What his time does to a
// body is drawn in the status's own colour (lento on an enemy, tempo on a friend, haste's lime), in normal blend.
// One file per effect beside this one: Note (LMB), Aria (RMB), Flutter (Space and Sforzando), Allegro (Q), Tacet (E),
// Fork (R), Ritardando (X); engine (what they are all made of); parts (palettes, shaders, the signs, the pooled things).

import { abilityById, type Ability } from "@smash/content";
import type { Projectile, SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { Allegro } from "./Allegro.ts";
import { Aria } from "./Aria.ts";
import { abilityWithCode, isChord, trillCode, type TrillCode } from "./codes.ts";
import { Engine } from "./engine.ts";
import { Flutter } from "./Flutter.ts";
import { ForkFx } from "./Fork.ts";
import { jump, warmChord } from "./Chord.ts";
import { Note } from "./Note.ts";
import { Ritardando } from "./Ritardando.ts";
import { Tacet } from "./Tacet.ts";

/** The events each effect draws itself (the view leaves out its plain flashes for them; sounds stay). */
const CLAIMS: Partial<Record<SimEvent["t"], readonly TrillCode[]>> = {
  abilityFire: ["trill_note", "trill_aria", "trill_flutter", "trill_tacet", "trill_ritardando"],
  projectileEnd: ["trill_note", "trill_tacet", "trill_ritardando"],
  throughAlly: ["trill_note"],
  projectilePierce: ["trill_ritardando"],
  groundSpawn: ["trill_aria"],
  groundBurst: ["trill_aria"],
  leapLand: ["trill_flutter"],
  nova: ["trill_flutter"],
  buff: ["trill_allegro"],
};

export const trillFx: ChampionFxFactory = (kit) => {
  const engine = new Engine(kit);
  const note = new Note(engine);
  const aria = new Aria(engine);
  const flutter = new Flutter(engine);
  const allegro = new Allegro(engine);
  const tacet = new Tacet(engine);
  const fork = new ForkFx(engine);
  const ult = abilityWithCode("trill_ritardando");
  const ritardando = new Ritardando(engine, ult?.kind === "projectile" ? ult : undefined);

  const codeOf = (e: SimEvent): TrillCode | undefined => ("abilityId" in e ? trillCode(e.abilityId) : undefined);

  return {
    claims(e: SimEvent, c: FxCtx): boolean {
      if (e.t === "companionStand" || e.t === "companionPulse") return fork.owns(c.state, e.unit);
      const code = codeOf(e);
      return !!code && !!CLAIMS[e.t]?.includes(code);
    },

    event(e: SimEvent, c: FxCtx): void {
      switch (e.t) {
        case "statusEnd":
          if (e.status === "shield" && e.reason === "broken") allegro.breakShield(e.unit);
          return;
        case "shotJump":
          if (isChord(e.abilityId)) jump(e, c);
          return;
        case "companionStand":
          if (fork.owns(c.state, e.unit)) fork.stand(e, c);
          return;
        case "companionPulse":
          if (fork.owns(c.state, e.unit)) fork.pulse(e, c);
          return;
        default:
      }
      const code = codeOf(e);
      if (!code) return;
      switch (e.t) {
        case "abilityFire":
          if (code === "trill_aria") aria.fire(e, c);
          else if (code === "trill_flutter") flutter.fire(e, c);
          break;
        case "throughAlly":
          if (code === "trill_note") note.friend(e);
          break;
        case "projectileEnd":
          if (code === "trill_note") note.end(e, c);
          else if (code === "trill_tacet") tacet.end(e, c);
          else if (code === "trill_ritardando") ritardando.end(e);
          break;
        case "projectilePierce":
          if (code === "trill_ritardando") ritardando.pierce(e, c, ult?.kind === "projectile" ? ult.radius : 2);
          break;
        case "groundSpawn": {
          const a = abilityById(e.abilityId);
          if (code === "trill_aria" && a?.kind === "groundAoe") aria.spawn(e, c.state, a);
          break;
        }
        case "groundBurst":
          if (code === "trill_aria") aria.burstAt(e, c);
          break;
        case "leapLand":
          if (code === "trill_flutter") flutter.land(e, c);
          break;
        case "nova":
          if (code === "trill_flutter") flutter.push(e, c);
          break;
        case "buff":
          if (code === "trill_allegro") allegro.buff(e, c);
          break;
        default:
      }
    },

    frame(c: FxCtx, dt: number): void {
      note.frame(dt);
      tacet.frame(dt);
      aria.frame(c, dt);
      flutter.frame(c, dt);
      allegro.frame(c, dt);
      fork.frame(c, dt);
      ritardando.frame(c, dt);
      engine.frame(c, dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
      switch (trillCode(p.abilityId)) {
        case "trill_note":
          note.fly(p, x, z, dx, dz, dt, c.trail?.(p));
          return true;
        case "trill_tacet":
          tacet.fly(p, x, z, dx, dz, dt, c.trail?.(p));
          return true;
        case "trill_ritardando":
          ritardando.fly(c, p, x, z, dx, dz, dt);
          return true;
        default:
          return false;
      }
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
      switch (trillCode(a.id)) {
        case "trill_note":
          note.cast(c, unit, x, z, dx, dz, k, isChord(a.id));
          break;
        case "trill_aria":
          if (a.kind === "groundAoe") aria.cast(c, unit, x, z, dx, dz, a, k, dt);
          break;
        case "trill_flutter":
          flutter.cast(c, unit, x, z, dx, dz, k);
          break;
        case "trill_tacet":
          tacet.cast(c, unit, x, z, dx, dz, k, dt);
          break;
        case "trill_ritardando":
          ritardando.cast(c, unit, x, z, dx, dz, k, dt);
          break;
        default:
      }
    },

    clear(): void {
      note.clear();
      aria.clear();
      flutter.clear();
      allegro.clear();
      tacet.clear();
      fork.clear();
      ritardando.clear();
      engine.clear();
    },

    warm(_kit, c: FxCtx): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      warmChord(c);
      note.warm(c);
      aria.warm();
      flutter.warm();
      allegro.warm();
      tacet.warm(c);
      fork.warm();
      ritardando.warm(c);
      engine.frame(c, 0.016);
      engine.warm(c);
    },
  };
};
