// Spine effect manifest: id → skeleton file, animation and where it is drawn. Ids are referenced from ability data
// (`vfx`). Files live in assets/vfx/<file>/ and are served at /vfx/<file>/<file>.{skel,atlas,png}
// (Vite publicDir = repo-level assets/). Effects are authored in BoneGyre with the blow going toward +X.

/** Spine pixels per meter for BoneGyre effects (docs/VFX_GUIDE.md §0). */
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
  /** A seamless loop: it plays for as long as it is held (SpineFx.hold) and follows what holds it. */
  loop?: boolean;
  /** Size multiplier of this entry: one animation used at two sizes is two entries. */
  scale?: number;
  /** Opacity at compositing, shared by normal and additive slots within this animation. */
  opacity?: number;
  /**
   * An effect drawn around a projectile's core: the core radius, in meters, it was drawn for. The game scales the
   * effect to the core of the projectile it is played on, so a smaller shot of the same kind gets a smaller one.
   */
  coreSize?: number;
}

const grakk = (animation: string, place: SpinePlacement, height: number, offset: number, empoweredScale?: number): SpineEffectDef => ({
  file: "grakk_fx",
  animation: `smash_grakk_fx_${animation}`,
  place,
  height,
  offset,
  ...(empoweredScale ? { empoweredScale } : {}),
});

const skill = (animation: string, place: SpinePlacement, height: number, offset = 0, loop = false): SpineEffectDef => ({
  file: "grakk_skills_fx",
  animation: `smash_grakk_skills_fx_${animation}`,
  place,
  height,
  offset,
  ...(loop ? { loop } : {}),
});

/** Meters above the floor for an effect that belongs to the ground itself (cracks, a landing). */
const ON_FLOOR = 0.08;
/** Meters above the floor a projectile flies at, and the hand that throws it. */
const SHOT_HEIGHT = 1.15;

const pyra = (animation: string, place: SpinePlacement, height: number, extra: Partial<SpineEffectDef> = {}): SpineEffectDef => ({
  file: "pyra_fx",
  animation: `smash_pyra_fx_${animation}`,
  place,
  height,
  offset: 0,
  ...extra,
});

const meteor = (animation: string, height: number, extra: Partial<SpineEffectDef> = {}): SpineEffectDef => ({
  file: "pyra_meteor_fx",
  animation: `smash_pyra_meteor_fx_${animation}`,
  place: "floor",
  height,
  offset: 0,
  ...extra,
});

const tally = (animation: string, place: SpinePlacement, height: number, extra: Partial<SpineEffectDef> = {}): SpineEffectDef => ({
  file: "tally_fx",
  animation: `smash_tally_fx_${animation}`,
  place,
  height,
  offset: 0,
  ...extra,
});

const tallySkill = (animation: string, height: number): SpineEffectDef => ({
  file: "tally_skills_fx",
  animation: `smash_tally_skills_fx_${animation}`,
  place: "floor",
  height,
  offset: 0,
});

const rifle = (animation: string, place: SpinePlacement, height: number, extra: Partial<SpineEffectDef> = {}): SpineEffectDef => ({
  file: "tally_rifle_fx",
  animation: `smash_tally_rifle_fx_${animation}`,
  place,
  height,
  offset: 0,
  ...extra,
});

const drumfire = (animation: string, place: SpinePlacement, height: number, extra: Partial<SpineEffectDef> = {}): SpineEffectDef => ({
  file: "tally_drumfire_fx",
  animation: `smash_tally_drumfire_fx_${animation}`,
  place,
  height,
  offset: 0,
  ...extra,
});

/** Jana's thrown feathers (BoneGyre "SMASH Jana FX"): laid over her code effects (render/vfx/feint), not in place of them. */
const feintHit = (animation: string, place: SpinePlacement, height: number, offset: number): SpineEffectDef => ({
  file: "feint_hits_fx",
  animation,
  place,
  height,
  offset,
});

/** Jana's tricks (BoneGyre "SMASH Jana Skills FX"), over her code effects too; each is drawn round its own centre. */
const feintSkill = (animation: string, place: SpinePlacement, height: number): SpineEffectDef => ({
  file: "feint_skills_fx",
  animation: `smash_jana_skills_fx_${animation}`,
  place,
  height,
  offset: 0,
});

/** Meters above the floor of a figure's middle: where a pane of hers flashes as she comes or goes. */
const FIGURE_MID = 1.05;

/** Meters from Tala to the muzzle of her shouldered rifle, along the aim. */
const RIFLE_MUZZLE = 1.1;

export const SPINE_VFX = {
  // The swing: a crescent in front of Grakk, at axe height. Its arc is drawn around the caster, so no offset.
  grakk_cleave_slash: { ...grakk("cleave_slash", "floor", 1, 0, 1.12), opacity: 0.31 },
  // The hit: on the target's chest, a little toward the attacker so that the body does not hide it.
  grakk_cleave_hit: { ...grakk("cleave_hit", "billboard", 1.25, -0.35, 1.3), opacity: 0.29 },
  // Axe Throw: the release at the hand, where the muzzle flash of other projectiles is, and the blow where the axe
  // lands. Still the Harpoon's two animations (a fling and a bite) until the axe's own are drawn.
  grakk_axe_throw: grakk("harpoon_throw", "floor", 1.15, 0.9),
  grakk_axe_hit: { ...grakk("harpoon_hit", "billboard", 1.15, -0.2), opacity: 0.61 },
  // The landing: cracks and a shock ring on the ground, sized to the leap's 2.4 m.
  grakk_leap_land: skill("leap_land", "floor", ON_FLOOR),
  // The stance: a ring closing on Grakk at shield height; the answer when it is struck is on his chest.
  grakk_counter_stance: skill("counter_stance", "floor", 1),
  grakk_counter_hit: skill("counter_hit", "billboard", 1.3),
  // The Hound: a bite and the pounce that pins, on the target at the Hound's height.
  grakk_hound_bite: skill("hound_bite", "billboard", 0.8, -0.2),
  grakk_hound_pin: skill("hound_pin", "billboard", 1, -0.25),
  // Whirlwind: the blades turn around Grakk at axe height for as long as he spins (3.2 m), flash on every damage
  // tick and fly apart when he stops.
  grakk_whirlwind_loop: { ...skill("whirlwind_loop", "floor", 1, 0, true), opacity: 0.36 },
  grakk_whirlwind_tick: { ...skill("whirlwind_tick", "floor", 1), opacity: 0.45 },
  grakk_whirlwind_end: { ...skill("whirlwind_end", "floor", 1), opacity: 0.22 },
  // Pyra's shots: a flash at the hand, flames held on the flying projectile (around its 3D core), fire where it lands.
  // The Fireball's flash is the Fire Bolt's, bigger.
  pyra_cast: pyra("cast", "floor", SHOT_HEIGHT, { offset: 0.9 }),
  pyra_cast_big: pyra("cast", "floor", SHOT_HEIGHT, { offset: 0.9, scale: 1.5 }),
  pyra_bolt_loop: pyra("bolt_loop", "floor", SHOT_HEIGHT, { loop: true, coreSize: 0.24 }),
  pyra_bolt_hit: pyra("bolt_hit", "billboard", SHOT_HEIGHT, { offset: -0.2, opacity: 0.58, coreSize: 0.24 }),
  pyra_fireball_loop: pyra("fireball_loop", "floor", SHOT_HEIGHT, { loop: true, coreSize: 0.44 }),
  pyra_fireball_hit: pyra("fireball_hit", "billboard", SHOT_HEIGHT, { offset: -0.2, opacity: 0.69, coreSize: 0.44 }),
  // Blink: where she left and where she arrives.
  pyra_blink_out: pyra("blink_out", "floor", 1),
  pyra_blink_in: pyra("blink_in", "floor", 1),
  // Flame Shield: a ring of fire thrown out from her (3.4 m).
  pyra_nova: pyra("nova", "floor", 0.6),
  // Meteor: the ground heating up for as long as the rock falls (stretched to the ability's delay; it is at its
  // brightest on its last frames, where the impact takes over), and more sparks on the impact. The rock and the
  // fireball are code (vfx/Meteor.ts).
  pyra_meteor_warn: meteor("meteor_warn", ON_FLOOR),
  pyra_meteor_sparks: meteor("meteor_sparks", 0.4),
  // Tala's revolver: a small fast flash at the muzzle for every shot (one every 0.18 s), the whole drum fanned out
  // at once for the Fanfire, and one strike for any of its bullets, on the body they hit.
  tally_six_fire: tally("six_fire", "floor", SHOT_HEIGHT, { offset: 0.9 }),
  tally_fanfire: tally("fanfire", "floor", SHOT_HEIGHT, { offset: 0.9 }),
  tally_six_hit: tally("six_hit", "billboard", SHOT_HEIGHT, { offset: -0.2 }),
  // Her skills, all laid flat on Tala or on the mine: both barrels into the cone (3.5 m) at gun height, her spring
  // let go around her waist, and the Ticker going off (2.2 m) just over the ground.
  tally_kickback: tallySkill("kickback", SHOT_HEIGHT),
  tally_overwind: tallySkill("overwind", 1),
  tally_ticker_blast: tallySkill("ticker_blast", 0.4),
  // Her rifle: a glint held on the muzzle through a wind-up (it grows as the wind-up fills), the Longshot's shot, its
  // patina wake held on the flying bullet (drawn for its 0.07 m head), and its strike, smaller where it goes through.
  tally_rifle_aim: rifle("rifle_aim", "floor", SHOT_HEIGHT, { offset: RIFLE_MUZZLE, loop: true }),
  tally_longshot_fire: rifle("longshot_fire", "floor", SHOT_HEIGHT, { offset: RIFLE_MUZZLE }),
  tally_longshot_loop: rifle("longshot_loop", "floor", SHOT_HEIGHT, { loop: true, coreSize: 0.07 }),
  tally_longshot_hit: rifle("longshot_hit", "billboard", SHOT_HEIGHT, { offset: -0.2 }),
  // Drumfire, her ultimate: every slug's shot (a spent casing flips out), the brass trail held on a slug, the strike of
  // the three that pin and the heavier one of the fourth, which throws.
  tally_drumfire_fire: drumfire("drumfire_fire", "floor", SHOT_HEIGHT, { offset: RIFLE_MUZZLE }),
  tally_drumfire_loop: drumfire("drumfire_loop", "floor", SHOT_HEIGHT, { loop: true, coreSize: 0.075 }),
  tally_drumfire_hit: drumfire("drumfire_hit", "billboard", SHOT_HEIGHT, { offset: -0.2 }),
  tally_drumfire_last_hit: drumfire("drumfire_last_hit", "billboard", SHOT_HEIGHT, { offset: -0.2 }),
  // Jana's enhancers, over the code effect of each (docs/champions/jana.md "Look"). Her feathers: a quill cut through
  // the body hit, Pincer's crossed cuts and shove front, Pincer's crescent on the floor where it leaves the hand (at
  // every double that throws it too), Lure's hook and pull, on the body a little toward her.
  feint_quick_hit: feintHit("quick_hit", "billboard", SHOT_HEIGHT, -0.35),
  feint_pincer_hit: feintHit("pincer_hit", "billboard", SHOT_HEIGHT, -0.35),
  feint_pincer_fire: feintHit("pincer_fire", "floor", ON_FLOOR, 0),
  feint_lure_hit: { ...feintSkill("lure_hit", "billboard", SHOT_HEIGHT), offset: -0.35 },
  // Her tricks, played by her module (render/vfx/feint), never telling a double from her: a slit of mirror light where
  // she switches (both ends) and where a figure stands as her hall goes up; the double stepping out of a pane; the one
  // pop of every double, image and copy of hers; the hall's ring landing at 5 m on the floor.
  feint_switch_flash: feintSkill("switch_flash", "billboard", FIGURE_MID),
  feint_double_summon: feintSkill("double_summon", "billboard", FIGURE_MID),
  feint_double_pop: feintSkill("double_pop", "billboard", SHOT_HEIGHT),
  feint_hall_enter: feintSkill("hall_enter", "floor", ON_FLOOR),
} satisfies Record<string, SpineEffectDef>;

export type SpineVfxId = keyof typeof SPINE_VFX;

export const isSpineVfx = (id: string | undefined): id is SpineVfxId => !!id && Object.hasOwn(SPINE_VFX, id);

/** How much an effect drawn around a projectile's core is scaled for a core of `size` meters (1 when it is not one). */
export const coreScale = (id: string | undefined, size: number | undefined): number => {
  const ref = isSpineVfx(id) ? (SPINE_VFX[id] as SpineEffectDef).coreSize : undefined;
  return ref && size ? size / ref : 1;
};

/** The skeleton files the manifest needs, each once. */
export const spineFiles = (): string[] => [...new Set(Object.values(SPINE_VFX).map((d) => d.file))];
