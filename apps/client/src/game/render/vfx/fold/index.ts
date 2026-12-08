// Senba's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved preview tools/vfx-preview/kits/fold.js,
// take «Дротик»; her effect language: docs/champions/senba.md, "Effects"). She folds space, and her effects are paper
// and folds: flat planes with two sides (peach outside, cream inside) lit by the arena as objects, straight creases of
// light, triangles and squares; the seam where something passes her gates.
// One file per effect beside this one: Dart (LMB); parts (the palette, the paper, the shaders, the pooled threads).

import type { Ability } from "@smash/content";
import type { Projectile, SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { foldCode } from "./codes.ts";
import { Dart } from "./Dart.ts";

export const foldFx: ChampionFxFactory = (kit) => {
  const dart = new Dart(kit);

  return {
    claims(e: SimEvent): boolean {
      // The release and where it ends are drawn here; sounds stay.
      return (e.t === "abilityFire" || e.t === "projectileEnd") && foldCode(e.abilityId) === "fold_dart";
    },

    event(e: SimEvent, c: FxCtx): void {
      if (e.t === "projectileEnd" && foldCode(e.abilityId) === "fold_dart") dart.end(e, c);
    },

    frame(_c: FxCtx, dt: number): void {
      dart.frame(dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
      if (foldCode(p.abilityId) !== "fold_dart") return false;
      dart.fly(c, p, x, z, dx, dz, dt);
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx): void {
      if (foldCode(a.id) === "fold_dart") dart.cast(c, unit, x, z, dx, dz, k);
    },

    clear(): void {
      dart.clear();
    },

    warm(_kit, c: FxCtx): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      dart.warm(c);
    },
  };
};
