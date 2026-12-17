import { CastingLight } from "./Moonlight.ts";
// Lune's code effects (docs/VFX_GUIDE.md §9, "A champion's module"), ported from the approved preview
// (tools/vfx-preview/kits/lune.js): moonlight and tide, one file per effect, her parts in parts.ts.

import type { ChampionFx, ChampionFxFactory, FxCtx } from "../kits.ts";
import { Moonring } from "./Moonring.ts";
import { Collapse } from "./Collapse.ts";
import { Moonbeam } from "./Moonbeam.ts";
import { Ebb } from "./Ebb.ts";
import { Moon } from "./Moon.ts";
import { Moonshard } from "./Moonshard.ts";
import type { Part } from "./own.ts";
import { Repulse } from "./Repulse.ts";

export const luneFx: ChampionFxFactory = (kit) => {
  const parts: Part[] = [new CastingLight(kit), new Moonshard(kit), new Ebb(kit), new Moonbeam(kit), new Repulse(kit), new Moonring(kit), new Moon(kit), new Collapse(kit)];
  const fx: ChampionFx = {
    claims: (e, c) => parts.some((p) => p.claims?.(e, c) ?? false),
    event(e, c) {
      for (const p of parts) p.event?.(e, c);
    },
    frame(c, dt) {
      for (const p of parts) p.frame?.(c, dt);
    },
    projectile(pr, x, z, dx, dz, c, dt) {
      let drawn = false;
      for (const p of parts) if (p.projectile?.(pr, x, z, dx, dz, c, dt)) drawn = true;
      return drawn;
    },
    cast(unit, x, z, dx, dz, a, k, c, dt) {
      for (const p of parts) p.cast?.(unit, x, z, dx, dz, a, k, c, dt);
    },
    clear() {
      for (const p of parts) p.clear();
    },
    // `kit` is the one this module was made on (vfx/warm.ts makes the module on its own kit).
    warm(_kit, c: FxCtx) {
      for (const p of parts) p.warm(c);
    },
  };
  return fx;
};
