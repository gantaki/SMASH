// Feint's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved preview tools/vfx-preview/kits/feint.js).
// Her effects are feathers and tricks of the eye: a real feather (a drawing) in a violet halo, glints like a mirror
// catching the light, diamond sparks, feathers fluttering down where a shot lands. Every shot of hers is thrown by her
// doubles too: what they throw is drawn exactly as what she throws, so the effect never tells the real one.
// One file per effect beside this one: QuickFeather; parts (palette, shaders, the feather).

import { getChampion, type Ability } from "@smash/content";
import type { Projectile, SimEvent, Unit } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { feintCode } from "./codes.ts";
import { QuickFeather } from "./QuickFeather.ts";

/** The champion whose primary a unit's shots are: its own, or its owner's for a double (a status's source may be either). */
function championOf(c: FxCtx, id: number): Unit | undefined {
  const u = c.state.units.find((x) => x.id === id);
  if (u?.kind === "companion") return c.state.units.find((x) => x.id === u.owner);
  return u;
}

export const feintFx: ChampionFxFactory = (kit) => {
  const feather = new QuickFeather(kit);

  return {
    claims(e: SimEvent): boolean {
      switch (e.t) {
        // Her throw (and her doubles' sparks with it) and where it lands are drawn here; sounds stay.
        case "abilityFire":
        case "projectileEnd":
          return feintCode(e.abilityId) === "feint_quick_feather";
        default:
          return false;
      }
    },

    event(e: SimEvent, c: FxCtx): void {
      switch (e.t) {
        case "projectileEnd":
          if (feintCode(e.abilityId) === "feint_quick_feather") feather.end(e);
          break;
        case "status": {
          if (e.status !== "slow") break;
          const src = championOf(c, e.source);
          if (src?.kind === "champion" && feintCode(getChampion(src.champion).abilities.primary?.id) === "feint_quick_feather") feather.slow(e.unit, e.duration);
          break;
        }
        default:
          break;
      }
    },

    frame(c: FxCtx, dt: number): void {
      feather.frame(c, dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
      if (feintCode(p.abilityId) !== "feint_quick_feather") return false;
      feather.fly(p, x, z, dx, dz, c, dt);
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
      if (feintCode(a.id) === "feint_quick_feather") feather.cast(c, unit, x, z, dx, dz, a, k, dt);
    },

    clear(): void {
      feather.clear();
    },

    warm(): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      feather.warm();
    },
  };
};
