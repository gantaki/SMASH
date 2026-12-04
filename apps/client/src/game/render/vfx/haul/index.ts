// Haul's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): for now the Belly Slide's wet streak and dust
// (BellySlide.ts). Each part answers to its ability's `vfx.code` (codes.ts), not to his name: whoever carries the code
// gets the effect. What is drawn on a unit hides with it in the fog.

import { abilityById } from "@smash/content";
import { abilityOf, type SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { BellySlide } from "./BellySlide.ts";
import type { HaulCode } from "./codes.ts";

const codeOf = (abilityId: string | null | undefined): string | undefined => (abilityId ? abilityById(abilityId)?.vfx?.code : undefined);
const is = (code: string | undefined, id: HaulCode): boolean => code === id;

export const haulFx: ChampionFxFactory = (kit) => {
  const slide = new BellySlide(kit);
  const sliding = new Set<number>();

  return {
    claims(e: SimEvent): boolean {
      // The slide's start: its dust ring is drawn here, in place of the view's ring and sparks.
      return e.t === "abilityFire" && is(codeOf(e.abilityId), "haul_belly_slide");
    },

    frame(c: FxCtx, dt: number): void {
      sliding.clear();
      for (const u of c.state.units) {
        if (u.kind !== "champion" || !u.scurry || c.hidden.has(u.id)) continue;
        if (!is(abilityOf(u, u.scurry.slot)?.vfx?.code, "haul_belly_slide")) continue;
        const d = Math.hypot(u.scurry.vx, u.scurry.vz);
        if (d < 1e-6) continue;
        const p = c.pos(u);
        slide.hold(u.id, p.x, p.z, u.scurry.vx / d, u.scurry.vz / d, dt);
        sliding.add(u.id);
      }
      slide.retain(sliding);
    },

    clear(): void {
      slide.clear();
      sliding.clear();
    },

    warm(): void {
      // Made up: nothing here is ever drawn or updated (vfx/warm.ts).
      slide.warm();
    },
  };
};
