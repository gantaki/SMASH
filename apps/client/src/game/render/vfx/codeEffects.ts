// The effects drawn in code that an ability (or a companion) names through `vfx.code` (docs/VFX_GUIDE.md §9–§10,
// ADR 0022): the id, the hooks it draws on, and its module. An ability may name a code effect beside its Spine ids (a
// hybrid) or alone. The older code effects (Meteor, Firewall, the other ultimates) are still chosen by kind in Fx.ts.

/**
 * Where a code effect is drawn. `cast`: a champion winding the ability up. `flight` and `hit`: its projectile in the
 * air and where it lands. `blink`: the jump. `nova`: a blast around a point (the ability's own, or the blast a blink
 * arrives in). `shield`: while the champion holds a shield. `companion`: the companion's own body.
 */
export type CodeHook = "cast" | "flight" | "hit" | "blink" | "nova" | "shield" | "companion";

export const CODE_VFX = {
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
} as const satisfies Record<string, { on: readonly CodeHook[]; module: string }>;

export type CodeVfxId = keyof typeof CODE_VFX;

export function isCodeVfx(id: string | undefined): id is CodeVfxId {
  return !!id && Object.hasOwn(CODE_VFX, id);
}

/** The code effect `id` draws on `hook`. */
export function codeOn(id: string | undefined, hook: CodeHook): boolean {
  return isCodeVfx(id) && (CODE_VFX[id].on as readonly CodeHook[]).includes(hook);
}
