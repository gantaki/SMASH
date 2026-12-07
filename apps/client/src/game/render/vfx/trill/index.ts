// Trill's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved preview tools/vfx-preview/kits/trill.js,
// take «Восьмая»; his effect language: docs/champions/trill.md, "Effects"). His effects are music played fast: notes
// (his chitin, glossy black-violet with a rosin light), the stave, rings of sound, small bursts of magic; round and
// rhythmic shapes, his violet warm with rosin. What his time does to a body is drawn in the status's own colour
// (lento on an enemy, tempo on a friend), in normal blend.
// One file per effect beside this one: Note (his LMB); engine (what they are all made of); parts (palettes, shaders,
// the notes, the pooled trails, bands and prints).

import type { Ability } from "@smash/content";
import type { Projectile, SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { trillCode } from "./codes.ts";
import { Engine } from "./engine.ts";
import { Note } from "./Note.ts";

export const trillFx: ChampionFxFactory = (kit) => {
  const engine = new Engine(kit);
  const note = new Note(engine);

  return {
    claims(e: SimEvent): boolean {
      switch (e.t) {
        // The release, where it lands and what it does to a friend are drawn here; sounds stay.
        case "abilityFire":
        case "projectileEnd":
        case "throughAlly":
          return trillCode(e.abilityId) === "trill_note";
        default:
          return false;
      }
    },

    event(e: SimEvent, c: FxCtx): void {
      if (e.t === "throughAlly" && trillCode(e.abilityId) === "trill_note") note.friend(e);
      else if (e.t === "projectileEnd" && trillCode(e.abilityId) === "trill_note") note.end(e, c);
    },

    frame(c: FxCtx, dt: number): void {
      note.frame(dt);
      engine.frame(c, dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, _c: FxCtx, dt: number): boolean {
      if (trillCode(p.abilityId) !== "trill_note") return false;
      note.fly(p, x, z, dx, dz, dt);
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
      if (trillCode(a.id) === "trill_note") note.cast(c, unit, x, z, dx, dz, k, dt);
    },

    clear(): void {
      note.clear();
      engine.clear();
    },

    warm(_kit, c: FxCtx): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      note.warm(c);
      engine.frame(c, 0.016);
      engine.warm();
    },
  };
};
