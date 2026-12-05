// Rosmar's code effects (docs/VFX_GUIDE.md §9, "A champion's module"): seawater off a walrus. The Belly Slide's wet
// streak and bow spray (BellySlide.ts), Blubber's shake and drips (Blubber.ts), both thrown as the drops of water.ts.
// Each part answers to its ability's `vfx.code` (codes.ts), not to his name: whoever carries the code gets the effect.
// What is drawn on a unit hides with it in the fog.

import { abilityById, getChampion } from "@smash/content";
import { abilityOf, statusStrength, type SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { BellySlide } from "./BellySlide.ts";
import { Blubber } from "./Blubber.ts";
import type { HaulCode } from "./codes.ts";
import { Spray } from "./water.ts";

const codeOf = (abilityId: string | null | undefined): string | undefined => (abilityId ? abilityById(abilityId)?.vfx?.code : undefined);
const is = (code: string | undefined, id: HaulCode): boolean => code === id;

/** Whether a champion's kit has an ability with code `id` (cached by champion). */
const kitHas = new Map<string, boolean>();
const hasCode = (champion: string, id: HaulCode): boolean => {
  const key = `${champion}:${id}`;
  let v = kitHas.get(key);
  if (v === undefined) kitHas.set(key, (v = Object.values(getChampion(champion).abilities).some((a) => is(a.vfx?.code, id) || is(a.ex?.vfx?.code, id))));
  return v;
};

export const haulFx: ChampionFxFactory = (kit) => {
  const spray = new Spray(kit);
  const slide = new BellySlide(kit, spray);
  const blubber = new Blubber(kit, spray);
  const sliding = new Set<number>();
  const seen = new Set<number>();

  return {
    claims(e: SimEvent): boolean {
      // The slide's start (its splash is drawn here, in place of the view's ring and sparks) and Blubber's (its
      // shake, in place of the plain wave).
      if (e.t === "abilityFire") return is(codeOf(e.abilityId), "haul_belly_slide");
      return e.t === "buff" && is(codeOf(e.abilityId), "haul_blubber");
    },

    event(e: SimEvent, c: FxCtx): void {
      if (e.t !== "buff" || !is(codeOf(e.abilityId), "haul_blubber") || c.hidden.has(e.unit)) return;
      blubber.swell(e.unit, e.x, e.z);
    },

    frame(c: FxCtx, dt: number): void {
      sliding.clear();
      seen.clear();
      for (const u of c.state.units) {
        if (u.kind !== "champion" || c.hidden.has(u.id) || u.dead) continue;
        if (u.scurry && is(abilityOf(u, u.scurry.slot)?.vfx?.code, "haul_belly_slide")) {
          const d = Math.hypot(u.scurry.vx, u.scurry.vz);
          if (d > 1e-6) {
            const p = c.pos(u);
            slide.hold(u.id, p.x, p.z, u.scurry.vx / d, u.scurry.vz / d, dt);
            sliding.add(u.id);
          }
        }
        if (hasCode(u.champion, "haul_blubber")) {
          const p = c.pos(u);
          blubber.hold(u.id, p.x, p.z, statusStrength(u, "guard") > 0, dt);
          seen.add(u.id);
        }
      }
      slide.retain(sliding);
      blubber.retain(seen);
      spray.step(dt);
    },

    clear(): void {
      slide.clear();
      blubber.clear();
      spray.clear();
      sliding.clear();
      seen.clear();
    },

    warm(): void {
      // Made up: nothing here is ever drawn or updated (vfx/warm.ts). A drop and a splash live, so both compile.
      slide.warm();
      blubber.swell(-1, 0, 0);
      spray.drop(0, 1, 0, 0, 0, 0, 0.05);
      spray.splash(0, 0, 0.1);
      spray.step(0);
    },
  };
};
