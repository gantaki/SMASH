// Phalena's code effect ids: what an ability (or the companion) names through `vfx.code`, the hooks, the module.
// Each is drawn by her module (index.ts) on the `kit` hook. None lists `flight`: her shots keep the view's core (pale,
// with a foxfire halo) and the module draws their heads' glow, tracers and dust around it.

import type { CodeHook } from "../codeEffects.ts";

export const HUSH_CODES = {
  /** A head of foxfire, a short tracer and hanging scale dust; scales and a ring on the ally it passes (Mothdust.ts). */
  hush_mothdust: { on: ["kit"], module: "hush/Mothdust.ts" },
  /** A circle filling with lantern light as it sings, rings closing in, pollen; a quiet flare; lights over a sleeper (Lullaby.ts). */
  hush_lullaby: { on: ["kit"], module: "hush/Lullaby.ts" },
  /** Moonburst throws pollen outwards. Moonpollen settles in a flare and a puff of pollen, then hangs as a low cloud of pollen over a pool of light while it heals (Moonpollen.ts). */
  hush_moonpollen: { on: ["kit"], module: "hush/Moonpollen.ts" },
  /** A cloud of grey dust with lantern light deep in it where she left and where she lands, a string of scales (Flit.ts). */
  hush_flit: { on: ["kit"], module: "hush/Flit.ts" },
  /** A wind round her for as long as it blows: ash billows and pale motes swept round and out, faint rings to its edge; soot off a weakened foe (Wingbeat.ts). */
  hush_wingbeat: { on: ["kit"], module: "hush/Wingbeat.ts" },
  /** A clot of dust with a soft ribbon; the wings and their foxfire eye-spots flash open over the foe; small eyes through the fear (Eyespots.ts). */
  hush_eyespots: { on: ["kit"], module: "hush/Eyespots.ts" },
  /** The Lantern Moth's light: a cone from the bulb, a pool with drifting dust shadows, pollen; flaring when fed (Lantern.ts). */
  hush_lantern: { on: ["kit"], module: "hush/Lantern.ts" },
  /** Wings of lantern light on the floor round her, a column of light, a pool, a ring breathed out on every tick (Vigil.ts). */
  hush_vigil: { on: ["kit"], module: "hush/Vigil.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type HushCode = keyof typeof HUSH_CODES;
