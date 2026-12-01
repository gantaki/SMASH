// The effects drawn in code that an ability names through `vfx.code` (docs/VFX_GUIDE.md §2, ADR 0022): the id, the
// event it is drawn on, and what draws it. An ability may name a code effect beside its Spine ids (a hybrid) or alone.
// The older code effects (Meteor, Firewall, the other ultimates) are still chosen by the ability's kind in Fx.ts.

export const CODE_VFX = {
  /** Three ribbons of fire braided along the jump (BlinkTrail.ts). */
  pyra_blink_trail: { event: "blink", module: "BlinkTrail.ts" },
} as const;

export type CodeVfxId = keyof typeof CODE_VFX;

export function isCodeVfx(id: string | undefined): id is CodeVfxId {
  return !!id && Object.hasOwn(CODE_VFX, id);
}
