// Gochu's code effect ids: what an ability (or the companion) names through `vfx.code`, the hooks, the module.

import type { CodeHook } from "../codeEffects.ts";

export const GOCHU_CODES = {
  /** Sear Claw: two jaws closing on the cone's middle, a snap, a sear and steam; the ambush hotter (gochu/pinch.ts). */
  gochu_claw: { on: ["kit"], module: "gochu/pinch.ts" },
  /** Spicy Tteokbokki: the cake in his claw, tumbling with a ribbon of heat, a splash and a splat of sauce (gochu/tteokbokki.ts). */
  gochu_tteok: { on: ["kit", "flight"], module: "gochu/tteokbokki.ts" },
  /** Side Scuttle: dust where he pushes off, a glossy strip of chili sauce laid down behind him (gochu/scuttle.ts). */
  gochu_scuttle: { on: ["kit"], module: "gochu/scuttle.ts" },
  /** Broth Steam: a cloud where he vanished, a wake of steam (gochu/steam.ts). */
  gochu_steam: { on: ["kit"], module: "gochu/steam.ts" },
  /** Pinch Toss: both claws fill with heat, the jaws close, sparks follow the body over him, dust where it lands; Crab Slide (its EX) pushes off in dust and closes the jaws on what it catches (gochu/pinch.ts). */
  gochu_toss: { on: ["kit"], module: "gochu/pinch.ts" },
  /** The Kimchi Jar: brine off it in flight, a flare on a hit, a clack as he goes in, fizz (steam with him in it), shards and brine when it breaks (gochu/jar.ts). */
  gochu_jar: { on: ["kit"], module: "gochu/jar.ts" },
  /** Crab Ramen: a pot of cast iron falling, rings counting the delay down, a crown of broth, the broth pool (gochu/crabRamen.ts). */
  gochu_ramen: { on: ["kit"], module: "gochu/crabRamen.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;
