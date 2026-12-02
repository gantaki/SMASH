// Gochu's code effects (docs/VFX_GUIDE.md §9, "A champion's module"). Not written yet: the kit draws as before.

import type { ChampionFxFactory } from "../kits.ts";

export const gochuFx: ChampionFxFactory = () => ({
  clear() {},
  warm() {},
});
