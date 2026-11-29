// Spine effect manifest: id → skeleton file, animation and where it is drawn. Ids are referenced from ability data
// (`vfx`). Files live in assets/vfx/<file>/ and are served at /vfx/<file>/<file>.{skel,atlas,png}
// (Vite publicDir = repo-level assets/). Effects are authored in BoneGyre with the blow going toward +X.

/** Spine pixels per meter for BoneGyre effects (GAME_DESIGN §6). */
export const SPINE_PX_PER_M = 175;

/**
 * "floor": laid flat, turned so that the effect's +X is the aim (a swing seen from above).
 * "billboard": facing the camera, mirrored and tilted so that +X follows the blow on screen (a hit on a body).
 */
export type SpinePlacement = "floor" | "billboard";

export interface SpineEffectDef {
  /** Folder and file stem in assets/vfx/. */
  file: string;
  /** Animation name inside the skeleton. */
  animation: string;
  place: SpinePlacement;
  /** Meters above the floor. */
  height: number;
  /** Meters moved from the event's point along the blow; negative = back toward where it came from. */
  offset: number;
  /** Size multiplier for an empowered strike. */
  empoweredScale?: number;
}

const grakk = (animation: string, place: SpinePlacement, height: number, offset: number, empoweredScale?: number): SpineEffectDef => ({
  file: "grakk_fx",
  animation: `smash_grakk_fx_${animation}`,
  place,
  height,
  offset,
  ...(empoweredScale ? { empoweredScale } : {}),
});

export const SPINE_VFX = {
  // The swing: a crescent in front of Grakk, at axe height. Its arc is drawn around the caster, so no offset.
  grakk_cleave_slash: grakk("cleave_slash", "floor", 1, 0, 1.12),
  // The hit: on the target's chest, a little toward the attacker so that the body does not hide it.
  grakk_cleave_hit: grakk("cleave_hit", "billboard", 1.25, -0.35, 1.3),
  grakk_bash_hit: grakk("bash_hit", "billboard", 1.25, -0.35),
  // The release: at the hand, where the muzzle flash of other projectiles is.
  grakk_harpoon_throw: grakk("harpoon_throw", "floor", 1.15, 0.9),
  grakk_harpoon_hit: grakk("harpoon_hit", "billboard", 1.15, -0.2),
} satisfies Record<string, SpineEffectDef>;

export type SpineVfxId = keyof typeof SPINE_VFX;

export const isSpineVfx = (id: string | undefined): id is SpineVfxId => !!id && Object.hasOwn(SPINE_VFX, id);

/** The skeleton files the manifest needs, each once. */
export const spineFiles = (): string[] => [...new Set(Object.values(SPINE_VFX).map((d) => d.file))];
