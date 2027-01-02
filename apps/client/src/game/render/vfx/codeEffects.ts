// The effects drawn in code that an ability (or a companion) names through `vfx.code` (docs/VFX_GUIDE.md §9–§10,
// ADR 0022): the id, the hooks it draws on, and its module. An ability may name a code effect beside its Spine ids (a
// hybrid) or alone. The older code effects (Meteor, Firewall, Lune's and Gochu's ultimates) are still chosen by kind in Fx.ts.

import { getChampion } from "@smash/content";
import { statusOf, statusStrength, type MatchState, type Unit } from "@smash/sim";
import { BORZA_CODES } from "./borza/codes.ts";
import { EFUA_CODES } from "./efua/codes.ts";
import { FEINT_CODES } from "./feint/codes.ts";
import { FOLD_CODES } from "./fold/codes.ts";
import { GOCHU_CODES } from "./gochu/codes.ts";
import { GRAKK_CODES } from "./grakk/codes.ts";
import { GULP_CODES } from "./gulp/codes.ts";
import { HAUL_CODES } from "./haul/codes.ts";
import { HUSH_CODES } from "./hush/codes.ts";
import { LATCH_CODES } from "./latch/codes.ts";
import { LUNE_CODES } from "./lune/codes.ts";
import { QUILL_CODES } from "./quill/codes.ts";
import { TALLY_CODES } from "./tally/codes.ts";
import { TRILL_CODES } from "./trill/codes.ts";
import { VARGA_CODES } from "./varga/codes.ts";
import { WICK_CODES } from "./wick/codes.ts";

/**
 * Where a code effect is drawn. `cast`: a champion winding the ability up. `flight` and `hit`: its projectile in the
 * air and where it lands. `blink`: the jump. `nova`: a blast around a point (the ability's own, or the blast a blink
 * arrives in). `shield`: while the champion holds a shield. `guard`: while it holds a guard
 * (drawn by its module, `kit`). `companion`: the companion's own body.
 * Krom's kinds: `smash`: a blow into the ground. `wall`: a raised wall, as it comes up, while it stands and when it
 * goes. `dash`: every frame of a charge and its catch. `brace`: every frame of a brace and its burst. `fault`: a fault
 * line's shock and fading jade ridge. `ring`: a ring of walls rising, the ground
 * inside while it stands, a slam inside. `roll`: a companion's roll command (called out, rolling, a bounce, curling up).
 * `kit`: drawn by its champion's module (kits.ts): every event and frame of the ability, the events it claims in place
 * of the view's plain particles. List `flight` beside it for a projectile whose head the module draws (no core).
 * `clock`: the module draws the ring that closes as a delayed area on the ground runs out, in place of the view's (an
 * area has one clock).
 * `chain`: the module draws the line of a hook (to the shot, the catch, a companion held on it) in place of the view's
 * plain thread. `shell`: the shield a buff puts on someone (Allegro's), or every shield a champion gives (Chanchu's:
 * his Big Gulp's code lists it), drawn by the giver's module on whoever holds it in place of the plain bubble
 * (`shellOn`).
 */
export type CodeHook = "cast" | "flight" | "hit" | "blink" | "nova" | "shield" | "guard" | "companion" | "smash" | "wall" | "dash" | "brace" | "fault" | "ring" | "roll" | "kit" | "chain" | "clock" | "shell";

export const CODE_VFX = {
  // The champions with a module of their own (kits.ts) list theirs beside it.
  ...GRAKK_CODES,
  ...BORZA_CODES,
  ...LUNE_CODES,
  ...GOCHU_CODES,
  ...QUILL_CODES,
  ...TALLY_CODES,
  ...HUSH_CODES,
  ...FEINT_CODES,
  ...LATCH_CODES,
  ...HAUL_CODES,
  ...TRILL_CODES,
  nagi_needle: { on: ["kit", "flight"], module: "nagi/index.ts" },
  nagi_silk: { on: ["kit"], module: "nagi/index.ts" },
  solara_sun: { on: ["kit"], module: "Solara.ts" },
  ...WICK_CODES,
  ...FOLD_CODES,
  ...GULP_CODES,
  ...EFUA_CODES,
  ...VARGA_CODES,
  /** Three ribbons of fire braided along the jump; Flash Fire's blast is a ring of flames (BlinkTrail.ts, light.ts). */
  pyra_blink: { on: ["blink", "nova"], module: "BlinkTrail.ts" },
  /** A small ball of fire with a ribbon of flame behind it (FireShots.ts). */
  pyra_fire_bolt: { on: ["flight"], module: "FireShots.ts" },
  /** A ball gathered in the hand, a heavy ball of fire with a wide ribbon and smoke, a blast that cools (FireShots.ts). */
  pyra_fireball: { on: ["cast", "flight", "hit"], module: "FireShots.ts" },
  /** A ring of low flames rushing out; a shell of heat while the shield holds, bursting when it goes (FlameShield.ts). */
  pyra_flame_shield: { on: ["nova", "shield"], module: "FlameShield.ts" },
  /** A living flame with a hot heart; a ribbon when it is sent; its sparks fly as small fire bolts (Wisp.ts). */
  pyra_wisp: { on: ["companion", "flight"], module: "Wisp.ts" },
  /**
   * The ground splits in thin cracks of moss light, shards heave up round the edge, dust and grit; a charged blow's
   * wind-up shows gathering sparks (drawn by Fx while it winds up) and it lands harder, with
   * stone round a rooted foe's feet (Maul.ts, earth.ts).
   */
  cairn_maul: { on: ["smash"], module: "Maul.ts" },
  /** A seam of light runs along the line, the foot cracks and holds, dust and grit; dust when it goes (RaiseWall.ts). */
  cairn_wall: { on: ["wall"], module: "RaiseWall.ts" },
  /** A bow wave of light under the charge, a scrape and dust behind; Landslide's ram of slabs, crack and shards (Ram.ts). */
  cairn_ram: { on: ["dash"], module: "Ram.ts" },
  /** Slabs stand round him, jade seals mark the shield; the burst throws the slabs out (Stoneskin.ts). */
  cairn_stoneskin: { on: ["brace"], module: "Stoneskin.ts" },
  /** A luminous crack with jade crystals on both sides (FaultLine.ts). */
  cairn_fault: { on: ["fault"], module: "FaultLine.ts" },
  /** Rings and dust round the Boulder: a scrape as it rolls, grit on a bounce, a thud as it curls up (Boulder.ts). */
  cairn_boulder: { on: ["roll"], module: "Boulder.ts" },
  /** Rings and dust as the walls rise, a slam's double ring (Colosseum.ts). */
  cairn_colosseum: { on: ["ring"], module: "Colosseum.ts" },
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type CodeVfxId = keyof typeof CODE_VFX;

export function isCodeVfx(id: string | undefined): id is CodeVfxId {
  return !!id && Object.hasOwn(CODE_VFX, id);
}

/** The code effect `id` draws on `hook`. */
export function codeOn(id: string | undefined, hook: CodeHook): boolean {
  return isCodeVfx(id) && (CODE_VFX[id].on as readonly CodeHook[]).includes(hook);
}

/**
 * The code effect that draws the shield unit `u` holds, when whoever gave it has one on the `shell` hook: a buff that
 * gives shields (Trill's Allegro), or any other ability on it, whose module then draws every shield its champion gives
 * (Chanchu's Big Gulp). The view then draws no bubble round `u`, the giver's module draws its shell.
 */
export function shellOn(state: MatchState, u: Unit): CodeVfxId | undefined {
  if (statusStrength(u, "shield") <= 0) return undefined;
  const source = statusOf(u, "shield")?.source;
  const from = state.units.find((x) => x.id === source);
  if (from?.kind !== "champion") return undefined;
  for (const a of Object.values(getChampion(from.champion).abilities)) {
    const code = a.vfx?.code;
    if (codeOn(code, "shell") && (a.kind !== "buff" || a.status.some((s) => s.id === "shield"))) return code as CodeVfxId;
  }
  return undefined;
}
