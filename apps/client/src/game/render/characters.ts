// glTF champion models (ADR 0007). A champion listed here is drawn from assets/characters/<id>.glb instead of the
// primitive placeholder in Units.ts; anything not listed, not loaded yet or failing to load keeps the placeholder.
//
// Model contract (what the Blender script in tools/blender/ exports):
// - Y up, facing +Z, meters, in the same body space as the placeholders (the view scales the body by 1.22).
// - Rigid parts: the scene's top-level nodes are the body parts, and the ragdoll spreads them over its chain by
//   height. Skinned: one mesh on an armature; an animated one on Meshy's humanoid skeleton goes limp on its bones
//   (BoneRagdoll.ts), any other skinned one is carried by the chain as one piece.
// - Named pivots (nodes or bones): `arm` (weapon arm, swings), `shield` (off-hand prop, optional), `leg_L` /
//   `leg_R` (stride, optional); a node named `focus` inside `arm` marks where wind-up glows sit.
// - Animated (ADR 0008): Meshy's humanoid skeleton and named clips instead of pivots; see ModelAnim.

import { exBaseOf, type AbilitySlot } from "@smash/content";
import * as THREE from "three";
import { gltfLoader } from "./gltf.ts";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { keep, share, shareTexture, texturesOf } from "./gfx.ts";
import { toonCopy, toonFrom } from "./toon.ts";
import { rigMoth } from "./mothRig.ts";
import { actionClips } from "./actionClips.ts";
import type { Gait } from "./animator.ts";
import { asset } from "../../asset.ts";

/**
 * An animated model (ADR 0008): Meshy's humanoid skeleton with named clips (idle, walk, run, attack…).
 * - `weapon`: the bone the weapon hangs from; the wind-up glow sits on it.
 * - `gait`: how fast the walk and run clips travel at time scale 1, in m/s as drawn (the view's ×1.22 included),
 *   measured on the built clip's planted foot: the backward speed, relative to the hips, of the sole's contact patch
 *   while it is within 2 cm of the floor (median over quarter-frame samples; tools/blender/gait.py), and checked in
 *   the game, where it is the stride the feet slide least at (tools/characters/foot_slip.cjs --fit). The client matches
 *   the stride to the champion's speed with it, whichever way the legs run (animator.ts).
 *   `runPhase` is the offset of the left foot's forward reach in a run relative to the walk, in cycles.
 * - `abilities`: ability id -> clip it plays, or the clip and where in it the blow falls (`strike`, a fraction of the
 *   clip; Units.ts assumes one when not given). A channel's, dash's, brace's, roll's or bristle stance's clip with
 *   `hold` is kept on its last pose to the state's end (a dash's, a brace's and a roll's are fitted to its length; a
 *   bristle stance's is reached over its wind-up). `charge` is a wind-up clip that is reached over the wind-up and
 *   then held until the ability goes, when `clip` plays. A scurry with a clip is drawn as that clip (a jump), not
 *   run on the legs. A heave's `carry` is the clip held while it holds its catch overhead (fitted to the hold), and
 *   `toss` the one played when it throws it; `clip` is then its wind-up's (the grab). A scurry's clip with `slide` is
 *   a slide on the body (Rosmar's Belly Slide): the model faces the way it goes, the scurry takes that share of the clip
 *   and the rest of it (getting up) plays after it. A strike's `empowered` is the clip its empowered blow swings
 *   instead, fitted to that blow's own wind-up. A counter's, a maw's or a melt's clip with `hold` is held for its stance or its
 *   time under the floor (a model whose counter has no held clip plays its attack motion, as before), and a melt's
 *   `rise` is the clip played when it comes up.
 *   Abilities not listed play nothing of their own.
 */
export interface ModelAnim {
  weapon: string;
  /**
   * The bone the weapon in hand rides alone, lit while the basic attack's chain has its last swing ready
   * (ConeAbility.combo; render/weaponGlow.ts). Rosmar's harpoon.
   */
  glow?: string;
  /** The clip played standing in place of the idle while the champion is up on a perch (status `perch`): Atrax's crouch. */
  perch?: string;
  gait: Gait;
  abilities: Record<string, string | AbilityClip>;
  /**
   * Candles on the model that burn (render/candleFlames.ts): the helper bones on their wicks, and the button whose
   * ability's colour they are lit in. Tenebra's four, in her Hex Candle's flame.
   */
  flames?: { bones: readonly string[]; slot: AbilitySlot };
  /**
   * The bone that carries the R's thing in hand, hidden (scaled to nothing) while that thing stands on the field: it is
   * the same thing, thrown. Trill's Fork.
   */
  stow?: string;
}

export interface AbilityClip {
  clip: string;
  strike?: number;
  hold?: boolean;
  /** Turn the model during a spinning channel, in radians per second. */
  spin?: number;
  /** Fraction of the end of a held clip to ease through between channel ticks. */
  pulse?: number;
  charge?: string;
  carry?: string;
  toss?: string;
  slide?: number;
  /** A melt's: the clip played as it rises out of the floor. */
  rise?: string;
  /** The clip of the empowered blow (a strike pressed while `empowered`: the charged Maul), with its own strike. */
  empowered?: { clip: string; strike: number };
  /** The clip of a chain's last swing (ConeAbility.combo), with its own strike: Gochu's blow of both claws. */
  last?: { clip: string; strike: number };
  /** Played instead of `clip` every other time the ability is pressed (one hook and then the other), with the same strike. */
  alternate?: string;
  /** Same contact time, longer recovery as the last round leaves the drum. */
  lastRound?: string;
  /** The clip of a leap out of the ability (a counter's vault), fitted to the leap; `clip` stays the stance's or the wind-up's. */
  leap?: string;
  /** Where in the `leap` clip the champion comes down (a fraction): the rest of it plays after the landing. */
  lands?: number;
  /** The shortest it may be fitted to (s), when shorter than the usual shortest (Units.ts CLIP_MIN): a lightning strike. */
  min?: number;
  /**
   * The longest it may be fitted to (s), when longer than the usual longest (Units.ts CLIP_MAX): a wind-up long enough
   * to be acted out in full (Zari's Embroidery, four stitches over 1.6 s before the pull).
   */
  max?: number;
}

/** The clip an ability plays on a model, if any. */
export function abilityClip(setup: ModelAnim | undefined, abilityId: string): AbilityClip | undefined {
  // An EX version plays its base ability's clip unless it has been given one of its own.
  const entry = setup?.abilities[abilityId] ?? setup?.abilities[exBaseOf(abilityId)?.id ?? ""];
  return typeof entry === "string" ? { clip: entry } : entry;
}

/**
 * Champions and companions (by content id) that have a glTF model. A rigid-pivot model (rig_import.py) says how its weapon arm swings: "y" sweeps
 * it sideways about the shoulder (claws, axes, mauls), "x" tips it forward (a caster's staff or orb hand), as their
 * placeholders do. An animated model (anim_import.py) has `anim` instead.
 */
const MODELS: Record<string, { swingAxis: "x" | "y"; anim?: ModelAnim }> = {
  gochu: {
    swingAxis: "y",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.31, run: 6.48, runPhase: 0 },
      abilities: {
        // Four independent arms and two claw jaws; key the big/small pincer alternation and the third double pinch.
        "gochu.searClaw": { clip: "attack", alternate: "attack_left", strike: 0.48, last: { clip: "heavy", strike: 0.5 } },
        "gochu.tteokbokki": { clip: "throw", strike: 0.5 },
        "gochu.pinchToss": { clip: "toss", strike: 0.45 },
        "gochu.kimchiJar": "pot",
        "gochu.brothSteam": "duck",
        "gochu.crabRamen": { clip: "cast", strike: 0.57 },
      },
    },
  },
  ferro: {
    swingAxis: "y",
    anim: {
      weapon: "RightHand", stow: "Core", gait: { walk: 2.3, run: 7.6, runPhase: -0.02 },
      abilities: {
        // Contact frames at 30 fps. Discs 9/18, heavy 21/37, blink 10/23,
        // field 15/27 and five-shot fan 17/39.
        "ferro.disc": { clip: "castRight", alternate: "castLeft", strike: 9 / 18 },
        "ferro.polarity": { clip: "polarity", strike: 21 / 37 },
        "ferro.polarity.ex": { clip: "polarity", strike: 21 / 37 },
        "ferro.disassemble": { clip: "disassemble", strike: 10 / 23 },
        "ferro.plating": "plating",
        "ferro.flux": { clip: "flux", strike: 15 / 27 },
        "ferro.disassemble.ex": { clip: "disassemble", strike: 10 / 23 },
        "ferro.core": "deploy",
        "ferro.singularity": { clip: "scatter", strike: 17 / 39 },
      },
    },
  },
  grakk: {
    swingAxis: "y",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.04, run: 7.50, runPhase: -0.07 },
      abilities: {
        // Separate axe and shield, hand-keyed silhouettes (grakk_clips.py). Strike on frame 12 / 21.
        "grakk.cleave": { clip: "attack", strike: 12 / 21 },
        // The throw releases at frame 13 / 25.
        "grakk.axeThrow": { clip: "cast", strike: 13 / 25 },
        "grakk.shieldBash": { clip: "shove", strike: 8 / 16 },
        "grakk.shieldWall": { clip: "guard", hold: true, min: 0.1 },
        "grakk.standard": "plant",
        "grakk.leap": "leap",
        // The axe swung out wide, held while the view spins the body for the whole Whirlwind.
        "grakk.whirlwind": { clip: "spin", hold: true, spin: 16 },
      },
    },
  },
  pyra: {
    swingAxis: "x",
    anim: {
      // The staff rides her left hand; spells leave the free right one.
      weapon: "RightHand",
      gait: { walk: 2.22, run: 8.05, runPhase: -0.07 },
      abilities: {
        // Release frames / final frames in tools/blender/pyra_clips.py.
        "pyra.fireBolt": { clip: "bolt", strike: 8 / 20 },
        "pyra.fireball": { clip: "fireball", strike: 15 / 30 },
        "pyra.blink": { clip: "vanish", strike: 8 / 16 },
        "pyra.wisp": "kindle",
        "pyra.firewall": { clip: "ring", strike: 12 / 24 },
        // No wind-up: the clip opens on the arms flung out as the nova goes off.
        "pyra.flameShield": "shield",
        // Staff and free hand rise into the sky, then the hand drives the meteor down.
        "pyra.meteor": { clip: "meteor", strike: 12 / 28 },
      },
    },
  },
  cairn: {
    swingAxis: "y",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.34, run: 8.9, runPhase: -0.07 },
      abilities: {
        // Both cuts land on the first ground contact of the packed two-handed slam.
        "cairn.maul": { clip: "overhead", strike: 0.6, empowered: { clip: "powerMaul", strike: 32 / 60 } },
        "cairn.ram": { clip: "ram", charge: "kneel", hold: true },
        "cairn.raiseWall": { clip: "raise", strike: 0.5 },
        "cairn.faultLine": { clip: "drive", strike: 0.7 },
        "cairn.stoneskin": { clip: "planted", hold: true },
        "cairn.boulder": "call",
        "cairn.colosseum": { clip: "arena", strike: 0.5 },
      },
    },
  },
  lune: {
    swingAxis: "x",
    anim: {
      weapon: "RightHand",
      gait: { walk: 1.6313, run: 5.5046, runPhase: -0.13 },
      abilities: {
        // Release frame / last frame in tools/blender/lune_clips.py.
        "lune.moonshard": { clip: "volley", strike: 8 / 20 },
        "lune.moon": "orbit",
        "lune.moonbeam": { clip: "beam", strike: 19 / 22 },
        "lune.ebb": { clip: "push", strike: 16 / 30 },
        "lune.moonring": { clip: "halo", strike: 11 / 23 },
        "lune.repulse": { clip: "well", strike: 7 / 20 },
        "lune.collapse": { clip: "maelstrom", strike: 14 / 28 },
      },
    },
  },
  quill: {
    swingAxis: "x",
    anim: {
      weapon: "RightHand",
      // Short legs: a shorter stride than the rest of the roster.
      gait: { walk: 1.6, run: 6.832, runPhase: -0.07 },
      abilities: {
        // Every clip of his is keyed by hand (key_clips.py), the strike where the blow lands in it: both paws shoved
        // out for the spray (frame 8 of 19), the javelin throw of the long quill (let go at 13.5 of 30, the paw passing his shoulder), the bow that flings the
        // rain off his back (9 of 22). The Bristle stance's hunch goes up over its wind-up and holds (the view turns
        // his back), the Tumble holds a tuck (the view turns the body over), and the Quillburst crouches into its
        // coil for the whole wind-up (the view curls the ball and spins it) and bursts open when it goes.
        "quill.quillSpray": { clip: "spray", strike: 0.42 },
        "quill.longQuill": { clip: "longquill", strike: 0.45 },
        "quill.quillRain": { clip: "rain", strike: 0.41 },
        "quill.tumble": { clip: "tuck", hold: true },
        "quill.bristle": { clip: "bristle", hold: true },
        "quill.hoglet": "send",
        "quill.quillburst": { clip: "release", charge: "coil" },
      },
    },
  },
  tally: {
    swingAxis: "x",
    anim: {
      // The revolver rides her right hand (a helper bone under it, hidden while the rifle is out); the rifle rides her
      // back, and a second copy rides the right hand in the Longshot and Drumfire clips (anim_import.py `carry`).
      weapon: "RightHand",
      gait: { walk: 2.4, run: 8.5, runPhase: -0.07 },
      abilities: {
        // The 40 ms cast ends on the aimed pose. The quick and final takes recoil after release.
        "tally.sixShooter": { clip: "quick", lastRound: "last", strike: 0.08, min: 0.5 },
        "tally.lasso": { clip: "lasso", strike: 0.4 },
        "tally.sixShooter.ex": { clip: "fan", strike: 0.4 },
        // The rifle shouldered: the hold is reached over the wind-up and held; every shot (each slug of the Drumfire)
        // plays the kick from it, the chest and the muzzle snapping up.
        "tally.longshot": { clip: "kick", charge: "aim" },
        "tally.drumfire": { clip: "kick", charge: "aim" },
        // The blast with the revolver held out (frame 4 of 22), then reeling back from it, facing ahead; the slide
        // back goes on with the clip (Units.ts).
        "tally.kickback": { clip: "kickback", strike: 0.18 },
        "tally.overwind": "wind",
        "tally.ticker": "toss",
      },
    },
  },
  feint: {
    swingAxis: "x",
    anim: {
      // Made in Tripo (tripo_rig.py); idle, walk, run and hit retargeted from Lune's build with the feet planted
      // (retarget_clips.py --plant), the rest keyed by hand (key_clips.py). The hand mirror rides her left hand in
      // every clip; the right hand throws.
      weapon: "RightHand",
      gait: { walk: 2.194, run: 7.14, runPhase: -0.07 },
      abilities: {
        // The strike is where the throwing hand arrives: the backhand flick of the Quick Feather (frame 8 of 18), the
        // overhand dart of the Pincer (15 of 28), the underhand toss of the Lure with the mirror flashed (9 of 22),
        // the cape wrapped round her in the Switch (3 of 14; only her team sees the wrap), both arms flung up for the
        // Hall of Mirrors (12 of 26). The Double is instant. Fake Out has a 0.1 s wind-up:
        // the bluff (the mirror up before her face, the other hand flourished) plays as the stance begins, for her own
        // team only (the other team is shown no Fake Out); the Double's reveal (the hand swept out ahead, palm up)
        // plays for everyone, made with her by every double the other team sees.
        "feint.quickFeather": { clip: "backhand", strike: 0.44 },
        "feint.pincer": { clip: "overarm", strike: 0.54 },
        "feint.lure": { clip: "lure", strike: 0.41 },
        "feint.switch": { clip: "wrap", strike: 0.21 },
        "feint.fakeOut": "bluff",
        "feint.double": "conjure",
        "feint.hallOfMirrors": { clip: "fan", strike: 0.46 },
      },
    },
  },
  nagi: {
    swingAxis: "x",
    anim: {
      // Zari. Made in Tripo (tripo_rig.py: a capsule round each clawed finger; her standing collar given to the chest
      // and the neck, off the Head). Walk, run and hit retargeted from Jana's build with the feet planted
      // (retarget_clips.py --plant); the idle (the left forefinger on her stitched lips), the flinch and every button
      // keyed by hand (key_clips.py). The right hand throws; most clips leave the left finger on her lips.
      weapon: "RightHand",
      // The stride the planted feet slide least at in the game (foot_slip.cjs --fit: 0.26 and 0.39 m/s); gait.py reads
      // 2.01 and 6.93 on the build.
      gait: { walk: 2.17, run: 7.07, runPhase: -0.07 },
      abilities: {
        // Measured with clip_review.py. Needlework: the needle cocked beside the ear and darted overhand, let go at
        // frame 7 of 16. Unravel: the right hand reaches ahead and yanks the threads up past her shoulder at 8 of 20
        // (Cross Stitch yanks twice). Slip Stitch: a quick bow, the right hand stabbing a pin into the floor at the
        // blink, 5 of 18. Sealed Lips: the left forefinger draws the thread from her lips and points it at the place,
        // 7 of 20. Embroidery: four stitches into the cloth held in her left hand, then both hands draw the loop shut
        // overhead after the fourth point. Tight Knot (both hands before the chest, a thread pulled taut) is held for the stance;
        // Shuttle (the gold needle hurled overhand) has no wind-up and plays as it goes.
        "nagi.needle": { clip: "needle", strike: 0.44 },
        "nagi.baste": { clip: "unravel", strike: 0.4 },
        "nagi.baste.ex": { clip: "cross", strike: 0.4 },
        "nagi.backstitch": { clip: "slip", strike: 0.28 },
        "nagi.snare": { clip: "knot" },
        "nagi.seam": { clip: "seal", strike: 0.35 },
        "nagi.spool": "shuttle",
        "nagi.cut": { clip: "stitch", strike: 0.7, max: 2.5 },
      },
    },
  },
  fold: {
    swingAxis: "x",
    anim: {
      // Made in Tripo (tripo_rig.py); walk and run retargeted from Jana's build with the feet planted
      // (retarget_clips.py --plant), the idle and the flinch keyed again on her own upright stance and every button
      // keyed by hand (key_clips.py). Her throwing hand is the right.
      weapon: "RightHand",
      // Fitted across five headings on the shipped rig (foot_slip.cjs).
      gait: { walk: 2.131, run: 7.16, runPhase: -0.07 },
      abilities: {
        // The strike is where the hand lets go: the overhand Paper Dart from beside her ear (frame 7 of 18), both palms
        // driven out ahead and apart for the Crease (13 of 28), the underhand lob of the Paper Frog, the left hand
        // pointing (7 of 18), both arms brought down over the front for the Fold Over (12 of 30). Slip folds her up,
        // arms crossed and sunk, at the blink (5 of 20) and opens her out where she lands. The Pleat (palms thrown up
        // before her) and the Crane (cupped hands, then the right arm sends it up) have no wind-up: they play as they go.
        "fold.paperDart": { clip: "snap", strike: 0.39 },
        "fold.crease": { clip: "press", strike: 0.46 },
        "fold.slip": { clip: "tuck", strike: 0.25 },
        "fold.pleat": "pleat",
        "fold.paperFrog": { clip: "frog", strike: 0.39 },
        "fold.crane": "crane",
        "fold.foldOver": { clip: "flatten", strike: 0.4 },
      },
    },
  },
  gulp: {
    swingAxis: "x",
    anim: {
      // Made in Tripo (tripo_rig.py, a `Throat` bone of his own over the pouch under his mouth, which the view swells
      // while the mouth is full); every clip keyed on it (key_clips.py), the walk and the run a waddle of his own made
      // a frame at a time (`gait` there): short wide steps, the body rocking over each planted foot, the run bounding
      // with both feet off the floor between steps. He casts with his mouth: the wind-up glow sits at the front of
      // his face.
      weapon: "headfront",
      gait: { walk: 1.58, run: 5.34, runPhase: -0.13 },
      abilities: {
        // The strike is where the mouth lets go: the Spitball's head snapped forward (frame 8 of 18), Spit Out's
        // lurch after the heave, hands pressed to the belly (15 of 30), the Tongue's head thrown out (11 of 24), the
        // Bog's stamp of the right foot (8 of 20), Big Gulp's lunge into the cone (12 of 26). The Belly Flop is fitted
        // to the whole leap and lands belly first at its end. Open Wide's gape (the head tipped back, the arms spread
        // like a goalkeeper's) is held for the stance. The Tadpole has no wind-up: the hand sweeps it on, palm up.
        "gulp.spitball": { clip: "pop", strike: 0.44 },
        "gulp.spitOut": { clip: "spitout", strike: 0.5 },
        "gulp.tongue": { clip: "lash", strike: 0.46 },
        "gulp.bellyFlop": "belly",
        "gulp.openWide": { clip: "maw", hold: true },
        "gulp.bog": { clip: "bog", strike: 0.4 },
        "gulp.tadpole": "beckon",
        "gulp.bigGulp": { clip: "inhale", strike: 0.46 },
      },
    },
  },
  hush: {
    swingAxis: "x",
    anim: {
      // Custom legless moth flight skeleton (phalena_rig.py); the lantern hangs on a true pivot in her right claw.
      weapon: "RightHand",
      // Legless hover/flight cycles have no planted stride. Wing motion stays alive at low speed.
      gait: { walk: 2.5, run: 6.6, minScale: 0.7 },
      abilities: {
        // Custom keyed flight gestures (phalena_clips.py). Keep the wind-up release fractions unchanged.
        // Flit tucks the wings into a dart and unfolds airborne; Wingbeat surges out of a compact anticipation.
        "hush.mothdust": { clip: "dust", strike: 0.36 },
        "hush.lullaby": { clip: "lull", strike: 0.27 },
        // Sweep across the field for pollen. Keep the straight thrust for sleep.
        "hush.moonpollen": { clip: "pollen", strike: 0.45 },
        "hush.flit": { clip: "flit", strike: 0.34 },
        "hush.wingbeat": { clip: "beat", strike: 0.46 },
        // No wind-up: the lantern sweeps across the front as the moth goes.
        "hush.lanternMoth": "moth",
        // The lantern raised high with both arms, held through the channel.
        "hush.vigil": { clip: "vigil", hold: true, pulse: 0.24 },
      },
    },
  },
  latch: {
    swingAxis: "x",
    anim: {
      // Made in Tripo (tripo_rig.py); idle, walk, run and hit retargeted from Grakk's build with the feet planted
      // (retarget_clips.py --plant): a half-turned fighter's crouch. The rest keyed by hand (key_clips.py). The hooks
      // ride his forearms; the right one swings first.
      weapon: "RightHand",
      gait: { walk: 2.21, run: 7.313, runPhase: -0.07 },
      // Crouched on the wall's top, hands on it, while his perch lasts.
      perch: "perch",
      abilities: {
        // Measured with clip_review.py. Fang, lightning (the owner's call): the hook swept flat across ahead in one
        // frame, frame 4 of 8, the right and then the left, the clip fitted to 0.3 s (`min`: shorter than any other);
        // the heavy one torn down from the forearms crossed over his brow on frame 7 of 12. Dragline: the
        // right arm flung straight out along the aim on frame 10 of 22. Silk Spray: both wrists thrust out low on
        // frame 8 of 18. The Pounce is fitted to the leap (spring, tuck, the legs reaching, down in a crouch). The
        // Backflip's guard (forearms crossed upright before the face) is held for the stance, and its vault is a
        // tucked back somersault fitted to the 0.5 s in the air. The stake (no wind-up) is hurled overhand as the
        // clip starts; the Frenzy is a hunch and a roar.
        "latch.fang": { clip: "fang_r", alternate: "fang_l", strike: 0.5, min: 0.25, empowered: { clip: "rend", strike: 0.58 } },
        "latch.dragline": { clip: "line", strike: 0.45 },
        "latch.pounce": "spring",
        "latch.backflip": { clip: "guard", hold: true, min: 0.1, leap: "vault" },
        "latch.silkspray": { clip: "spray", strike: 0.44 },
        "latch.stake": "stake",
        "latch.frenzy": "frenzy",
      },
    },
  },
  haul: {
    swingAxis: "x",
    anim: {
      // Legless (haul_rig.py): the leg chains are his side flippers and the rear flippers ride the hips; the harpoon
      // rides his right fist. Clips keyed as functions of time (haul_clips.py): idle, a waddle, a galumphing bound and
      // a flinch; the gaits are the planted flippers' speed the script prints.
      weapon: "RightHand",
      // The harpoon glows while his next thrust of the Gaff hooks.
      glow: "Harpoon",
      gait: { walk: 1.63, run: 6.49, runPhase: -0.1 },
      abilities: {
        // Keyed with IK arms (haul_clips.py), measured with clip_review.py. The Gaff: a level thrust straight ahead,
        // read from above: the harpoon drawn back along his right side, then driven out with a lunge, the point fully
        // out at 0.43 (`GAFF_STRIKE`). The Harpoon
        // (and Keelhaul): cocked beside his head and drawn on back through the wind-up as the harpoon swells by a third
        // (the telegraph), thrown from the shoulder at 0.45, where the harpoon in his fist is hidden (a helper bone
        // scaled to 0) while the one cut from it flies; both hands then yank the line in, and it is back in his fist at
        // 0.88.
        "haul.gaff": { clip: "thrust", strike: 0.43 },
        "haul.harpoon": { clip: "reel", strike: 0.45 },
        // The Anchor: no wind-up of his own (the Anchor's is its own 0.3 s), so the clip plays in 0.55 s: whirled once
        // round on its chain in a flat circle over his left shoulder, slung low ahead at 0.55, as the Anchor goes.
        "haul.anchor": "anchor",
        // Heave-Ho: both flippers thrown wide and clapped shut on the catch as the wind-up ends (0.6), heaved up over
        // his head and held there for the hold, then flung out ahead.
        "haul.heaveHo": { clip: "catch", strike: 0.6, carry: "lift", toss: "pitch" },
        // Tangle: a sidearm flick of the coil with his free flipper, drawn back out behind him on his left through the
        // wind-up (outside his silhouette from above: the telegraph) and flicked flat round to straight ahead at 0.42.
        "haul.tangle": { clip: "tangle", strike: 0.42 },
        // Belly Slide: flopped forward onto his belly with a little hop and carried flat by the scurry, head up, arms swept
        // back and the harpoon laid along him, then up again after it (the slide is the first half of the clip).
        "haul.bellySlide": { clip: "coast", slide: 0.5 },
        // Blubber: he tenses his fat, fists in to his belly and elbows wide, his whole body swelling with a wobble (the
        // hips' and spine's scale): the read from above is his silhouette growing.
        "haul.blubber": "blubber",
      },
    },
  },
  wick: {
    swingAxis: "x",
    anim: {
      // Wax with no legs (wick_rig.py, Tripo's rig thrown away): the leg chains are two lobes of the puddle she stands
      // in, the hat and the four candles ride bones of their own. Clips keyed as functions of time (wick_clips.py): an
      // idle that sways and drips, a glide whose lobes ooze ahead in turn (the gaits are set, not measured: nothing is
      // planted), a flinch. Her casting hand is the right.
      weapon: "RightHand",
      gait: { walk: 2.2, run: 6.6 },
      // The candles on her hat and shoulders burn in her Hex Candle's flame (wick_rig.py's helper bones on the wicks).
      flames: { bones: ["CandleHatL", "CandleHatR", "CandleShoulderL", "CandleShoulderR"], slot: "secondary" },
      abilities: {
        // Measured with clip_review.py. Drip: the right hand drawn up by her chest, pinched round the drop, flicked out
        // ahead at 0.45, the fingers snapping open.
        "wick.drip": { clip: "drop", strike: 0.45 },
        // Hex Candle (and its EX): the right hand reaches up to the candle on her brim and pinches its flame, draws it
        // back past her head with the body twisted away (the telegraph) and throws it overhand at 0.55.
        "wick.hexCandle": { clip: "pinch", strike: 0.55 },
        // Jinx: the left hand drawn in by her shoulder, then jabbed out ahead at 0.45, one finger pointing.
        "wick.jinx": { clip: "jinx", strike: 0.45 },
        // Wax Seal: hands brought together before her chest and held for the stance, like a candle.
        "wick.waxSeal": { clip: "seal", hold: true, min: 0.1 },
        // Melt: slumps into the heap, arms laid out on it, held under the floor (the view flattens the body too); out
        // of it she bursts up, arms wide, and settles.
        "wick.melt": { clip: "melt", hold: true, rise: "rise" },
        // Votives: no wind-up, so the clip plays in 0.55 s: the right hand swept open toward where they go, then pinched
        // shut (the clip was keyed for the Snuffer they replaced).
        "wick.votives": "snuff",
        // Effigy: both hands lifted high, fingers hooked like a puppeteer's (the wind-up), then thrust down ahead at
        // 0.55 as the effigy rises before her.
        "wick.effigy": { clip: "bind", strike: 0.55 },
      },
    },
  },
  solara: {
    swingAxis: "x",
    anim: {
      weapon: "RightHand",
      gait: { walk: 2.87, run: 6.95, walkBack: 2.23, runBack: 5.83 },
      abilities: {
        // Keyed with key_clips.py (solara_clips.py): the sun hammer (vfx/solara/hammer.ts) swung from her right, then
        // back from her left; charged, from overhead in both hands. The blow at frame 8 of 18, and at 14 of 28.
        "solara.spark": { clip: "swingR", alternate: "swingL", strike: 8 / 18, empowered: { clip: "smite", strike: 14 / 28 } },
        "solara.gift": { clip: "gift", charge: "gather" },
        "solara.rise": "surge",
        // Comet, thrown overhand (let go at 11 of 22). Sunfall: gathered in the wind-up, then over the leap a clip whose
        // blow (18 of 32) falls as she lands.
        "solara.gift.ex": { clip: "hurl", strike: 0.5 },
        "solara.rise.ex": { clip: "coil", strike: 9 / 16, leap: "sunfall", lands: 18 / 32 },
        "solara.cover": "cover",
        "solara.flare": { clip: "flare", strike: 0.25 },
        "solara.disc": "disc",
        // Second Dawn: both hands gathered over her head, then up, and down on the same blow as Sunfall's.
        "solara.dawn": { clip: "sunburst", strike: 0.5, leap: "sunfall", lands: 18 / 32 },
      },
    },
  },
  trill: {
    swingAxis: "x",
    anim: {
      // Made in Tripo (tripo_rig.py): the fork Tripo modelled in his fist cut away and his Fork, made on its own, put
      // on a bone of its own in the left hand (`Fork`), hidden while the Fork stands on the field. Idle, walk, run and
      // hit retargeted from Jana's build with the feet planted (retarget_clips.py --plant), the Fork stood upright in
      // them (key_clips.py `carry`); the rest keyed by hand (key_clips.py). The right hand is free.
      weapon: "LeftHand",
      gait: { walk: 2.15, run: 7.4, runPhase: -0.07 },
      stow: "Fork",
      abilities: {
        // Measured with clip_review.py. Note: the Fork thrust out ahead, prongs first, at frame 7 of 16. Aria: both
        // arms come down level at the point at 9 of 22. Tacet: the right hand thrust out at the aim, palm square to it
        // (the cut-off), at 9 of 22. Ritardando: the arms raised high, then thrown out ahead and wide, palms pushing,
        // at 11 of 26. Flutter is played over the leap (knees tucked, arms spread as wings); Sforzando, its EX, winds
        // up to the tuck (frame 3 of 16) first, then the leap plays it again. Allegro (the Fork flung up overhead) and
        // the Fork's throw (the arm whipped over and out, the hand already empty) have no wind-up and play as they go.
        "trill.note": { clip: "note", strike: 0.44 },
        "trill.aria": { clip: "aria", strike: 0.41 },
        "trill.aria.ex": { clip: "aria", strike: 0.41 },
        "trill.flutter": "flutter",
        "trill.flutter.ex": { clip: "flutter", strike: 0.19 },
        "trill.allegro": "allegro",
        "trill.tacet": { clip: "cutoff", strike: 0.41 },
        "trill.fork": "fork",
        "trill.ritardando": { clip: "downbeat", strike: 0.42 },
      },
    },
  },
  borza: {
    swingAxis: "x",
    anim: {
      // Made in Tripo (tripo_rig.py: the second fox tail of her cap, down her back, cut; the traps, the quiver and the
      // horn rigid on their bones). Walk, run and hit retargeted from Senba's build with the feet planted
      // (retarget_clips.py --plant); the idle (the left hand on her hip, the crossbow fist at her right shoulder), the
      // flinch and every button keyed by hand (key_clips.py). The crossbow rides a bone of its own (`Crossbow`) in the
      // right fist.
      weapon: "RightHand",
      // The stride the planted feet slide least at in the game (foot_slip.cjs --fit: 0.22 and 0.53 m/s); gait.py reads
      // 2.04 and 6.45 on the build.
      gait: { walk: 2.09, run: 6.62, runPhase: -0.07 },
      abilities: {
        // Measured with clip_review.py. Bolt: swung down off the shoulder into the aim at chest height, loosed at
        // frame 7 of 18 as it kicks. The Windlass: the aim set low, the right elbow drawn back on the crank, reached
        // over the draw and held; the loose kicks at once (Barbed Bolt uses the short draw). Bound is played over the leap
        // (the spring, the knees tucked, a crouch to land). Snare: the trap lobbed underhand from the left hand, let go
        // at 7 of 18. Run to Ground: the left arm raised high, swept down at the circle at 10 of 26. Give Chase (a
        // runner's start, the left arm flung ahead) and the Hound (sic 'em: the left hand drawn to the right shoulder
        // and flung out along the aim) have no wind-up and play as they go.
        "borza.bolt": { clip: "snap", strike: 0.39 },
        "borza.windlass": { clip: "kick", charge: "tension" },
        "borza.windlass.ex": { clip: "kick", charge: "draw" },
        "borza.bound": "bound",
        "borza.giveChase": "chase",
        "borza.snare": { clip: "snare", strike: 0.39 },
        "borza.hound": "signal",
        "borza.runToGround": { clip: "call", strike: 0.38 },
      },
    },
  },
  efua: {
    swingAxis: "x",
    anim: {
      weapon: "RightHand",
      stow: "SpiritMask",
      gait: { walk: 1.9, run: 5.38, runPhase: -0.09 },
      // Fractions are the release frames in key_clips.py. R is instant, the hand follows the departing Spirit.
      abilities: {
        "efua.cowrie": { clip: "sling", alternate: "cowrie", strike: 7 / 12 },
        "efua.spiritRush": { clip: "rush", strike: 14 / 24 },
        "efua.shroud": { clip: "shroud", strike: 5 / 18 },
        "efua.dread": { clip: "dread", strike: 5 / 14 },
        "efua.dread.ex": { clip: "terror", strike: 5 / 16 },
        "efua.maskCircle": { clip: "circle", strike: 7 / 17 },
        "efua.spirit": "spirit",
        "efua.masquerade": { clip: "masquerade", strike: 24 / 36, max: 1.5 },
      },
    },
  },
  varga: {
    swingAxis: "x",
    anim: {
      weapon: "RightHand", gait: { walk: 1.63, run: 4.61, runPhase: 0 },
      abilities: {
        // Release frames of the hand-keyed poses, independent of later hit/heal events.
        "varga.orb": { clip: "orb", strike: 8 / 18 },
        "varga.vein": { clip: "vein", strike: 7 / 18 },
        "varga.possession": { clip: "possess", strike: 7 / 10 },
        "varga.pact": "pact",
        "varga.wound": { clip: "wound", strike: 10 / 23 },
        "varga.bat": "summon",
        "varga.rite": { clip: "rite", strike: 7 / 16 },
      },
    },
  },
  // Varga's bat (bat_rig.py): hover, glide and active flight plus contact and recoil.
  bat: {
    swingAxis: "y",
    anim: { weapon: "Head", gait: { walk: 3, run: 9, minScale: 1 }, abilities: {} },
  },
  // Grakk's companion (tools/blender/hound_rig.py: its own four-legged skeleton and clips idle, walk, run, bite,
  // pounce, hit). Drawn unscaled, so its gait is as built: the planted paws' speed the script prints.
  hound: {
    swingAxis: "y",
    anim: { weapon: "Head", gait: { walk: 1.72, run: 5.95 }, abilities: {} },
  },
  // Hystrix's companion (tools/blender/owl_rig.py: its own skeleton and clips idle (hovering), walk and run (flying),
  // attack, hit). Its origin is the middle of the body, and the view lifts it to its flying height. The gait only
  // sets how fast the wings beat: speed / run is the flight clip's time scale.
  owl: {
    swingAxis: "y",
    anim: { weapon: "Head", gait: { walk: 3, run: 7, minScale: 1 }, abilities: {} },
  },
  // Phalena's companion (tools/blender/lantern_moth_rig.py: its own skeleton and clips idle (hovering), walk and run
  // (flying), hang (holding its light, played instead of idle while it hangs), hit). Wings spread flat for the camera
  // above; the glowing abdomen and eye-spots carry an emissive map. Its origin is the middle of the body, lifted to its
  // flying height by the view, and as for the Owl the gait only sets how fast the wings beat.
  lanternMoth: {
    swingAxis: "y",
    anim: { weapon: "Head", gait: { walk: 3, run: 7, minScale: 1 }, abilities: {} },
  },
  // R's rigid models use the same cache and toon conversion, with no skin or clips.
  standard: { swingAxis: "y" },
  kimchiJar: { swingAxis: "y" },
  stake: { swingAxis: "y" },
  shuttle: { swingAxis: "y" },
  anchor: { swingAxis: "y" },
  hystrixQuill: { swingAxis: "y" },
  zariNeedle: { swingAxis: "y" },
  borzaTrap: { swingAxis: "y" },
  effigy: { swingAxis: "y" },
  votive: { swingAxis: "y" },
  boulder: { swingAxis: "y" },
};

/** How a model's weapon arm swings (see MODELS). */
export function modelSwingAxis(id: string): "x" | "y" {
  return MODELS[id]?.swingAxis ?? "y";
}

/** The animation setup of a champion's model, or undefined for a rigid-pivot model or none. */
export function modelAnim(id: string): ModelAnim | undefined {
  return MODELS[id]?.anim;
}

const cache = new Map<string, { scene: THREE.Object3D; clips: THREE.AnimationClip[] } | null>();

/**
 * Props cut from a champion's model (tools/characters/extract_prop.py), served from assets/characters/<id>.glb: a
 * thrown weapon drawn as the one in hand (a projectile's `visual.prop`), or the R's thing drawn as the one in hand
 * (Trill's Fork, Units.ts). Laid out for flight: the long axis along +z,
 * flat in XZ, the origin at the centre of mass. Solara's hammer is not cut from her: it is a model of its own
 * (tools/blender/sun_hammer.py) that forms in her empty fist, its origin where she holds it (vfx/solara/hammer.ts).
 */
const PROP_OWNERS: Record<string, string> = { grakk_axe: "grakk", haul_harpoon: "haul", trill_fork: "trill", solara_hammer: "solara" };
const R_OBJECT: Record<string, string> = { grakk: "standard", gochu: "kimchiJar", latch: "stake", nagi: "shuttle", haul: "anchor" };
/** R may not yet exist as a unit, so load its model from the roster itself. */
export function rObjectsOf(heroes: readonly string[]): string[] {
  return [...new Set(heroes.flatMap((id) => R_OBJECT[id] ? [R_OBJECT[id]!] : []))];
}
const SMALL_OBJECTS: Record<string, readonly string[]> = {
  quill: ["hystrixQuill"], nagi: ["zariNeedle"], borza: ["borzaTrap"],
  wick: ["effigy", "votive"], cairn: ["boulder"],
};
/** Props that can appear only after a cast. Preload the complete roster's assets. */
export function smallObjectsOf(heroes: readonly string[]): string[] {
  return [...new Set(heroes.flatMap((id) => SMALL_OBJECTS[id] ?? []))];
}
const instancedProps = new Set(["hystrixQuill", "zariNeedle", "borzaTrap"]);
const rigidMeshes = new Map<string, THREE.Mesh>();
const assetIds = new Set([...Object.keys(MODELS), ...Object.keys(PROP_OWNERS)]);
const props = new Map<string, { scene: THREE.Object3D; length: number }>();
const loader = gltfLoader(new THREE.LoadingManager());
const inFlight = new Map<string, Promise<void>>();
let latestRoster = 0;

let held: () => boolean = () => false;
/** While the background models are held, they look again this often whether they may go on, in milliseconds. */
const HOLD_POLL_MS = 1000;

/**
 * Holds the background download of the other champions' models while `when` says so (a match is on: App.tsx). A model
 * is unpacked on the main thread, 20 to 90 ms each: twenty of them one after another were as many frozen frames in the
 * first seconds of a fight. A match's own models are never held.
 */
export function holdBackgroundModels(when: () => boolean): void {
  held = when;
}

export function characterModelStatus(id: string): "waiting" | "ready" | "unavailable" {
  const model = cache.get(id);
  if (model) return "ready";
  return model === null || !assetIds.has(id) ? "unavailable" : "waiting";
}

export function loadCharacter(id: string): Promise<void> {
  if (!assetIds.has(id) || cache.has(id)) return Promise.resolve();
  const pending = inFlight.get(id);
  if (pending) return pending;
  const isProp = Object.hasOwn(PROP_OWNERS, id);
  const request = loader.loadAsync(asset(`/characters/${id}.glb`)).then((gltf) => {
    // The model's geometry and pictures are the cache's, for the session: every copy of it draws with them, and a
    // view going away leaves them on the renderer (gfx.ts `release`). A copy's materials are its own (toonCopy).
    const textures = new Set<THREE.Texture>();
    const convert = (material: THREE.Material) => {
      const toon = toonFrom(material);
      texturesOf(toon, textures);
      return isProp ? keep(toon) : toon;
    };
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
      share(mesh.geometry);
    });
    for (const t of textures) shareTexture(t);
    if (isProp) {
      const size = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
      props.set(id, { scene: gltf.scene, length: Math.max(size.x, size.z) });
    }
    if (instancedProps.has(id)) {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        const src = o as THREE.Mesh;
        if (!src.isMesh || Array.isArray(src.material)) return;
        // gltfpack may quantize POSITION and add an internal dequantization node.
        // Decode once to floating-point local coordinates before the instanced view uses the prop.
        const geo = src.geometry.clone();
        for (const name of ["position", "normal"]) {
          const a = geo.getAttribute(name);
          if (!a) continue;
          const values = new Float32Array(a.count * 3);
          for (let i = 0; i < a.count; i++) {
            values[i * 3] = a.getX(i); values[i * 3 + 1] = a.getY(i); values[i * 3 + 2] = a.getZ(i);
          }
          geo.setAttribute(name, new THREE.BufferAttribute(values, 3));
        }
        geo.applyMatrix4(src.matrixWorld);
        geo.computeBoundingBox();
        const mesh = new THREE.Mesh(share(geo), keep(src.material));
        mesh.name = src.name;
        rigidMeshes.set(id, mesh);
      });
    }
    if (id === "hush") rigMoth(gltf.scene);
    cache.set(id, { scene: gltf.scene, clips: actionClips(id, gltf.scene, gltf.animations) });
  }).catch((err: unknown) => {
    cache.set(id, null);
    console.warn(`[characters] ${id}.glb not loaded, using the placeholder`, err);
  }).finally(() => inFlight.delete(id));
  inFlight.set(id, request);
  return request;
}

/** The props of these champions, by model id: what a match with them can throw or stand on the field. */
export function propsOf(heroes: readonly string[]): string[] {
  return Object.keys(PROP_OWNERS).filter((id) => heroes.includes(PROP_OWNERS[id]!));
}

/** The match waits for its own assets. Background downloads use a separate loading manager from arena assets. */
export function preloadMatchCharacters(heroes: readonly string[], companions: readonly string[]) {
  const roster = ++latestRoster;
  const extras = [...new Set([...companions, ...propsOf(heroes), ...rObjectsOf(heroes), ...smallObjectsOf(heroes)])];
  const wanted = new Set([...heroes, ...extras]);
  for (const id of wanted) if (cache.get(id) === null) cache.delete(id);

  const ready = Promise.all(heroes.map(loadCharacter)).then(async () => {
    if (roster === latestRoster) await Promise.all(extras.map(loadCharacter));
  });
  const background = ready.then(async () => {
    for (const id of assetIds) {
      while (held() && roster === latestRoster) await new Promise((resolve) => setTimeout(resolve, HOLD_POLL_MS));
      if (roster !== latestRoster) return;
      if (!wanted.has(id)) await loadCharacter(id);
    }
  });
  return { ready, background };
}

/**
 * Loads models without making them the roster of the match being loaded (the arenas' warm-up, arenaWarmup.ts): a
 * match's own models, and what it loads after them, keep their place.
 */
export function loadCharacters(heroes: readonly string[], companions: readonly string[]): Promise<void> {
  return Promise.all([...new Set([...heroes, ...companions, ...propsOf(heroes), ...rObjectsOf(heroes), ...smallObjectsOf(heroes)])].map(loadCharacter)).then(() => undefined);
}

/** Borrow the shared, identity-transform mesh for an instanced rigid effect. Never dispose its geometry or material. */
export function rigidPropMesh(id: string): THREE.Mesh | null {
  return rigidMeshes.get(id) ?? null;
}

/** A copy of a prop scaled to `length` meters (its long axis), or null when it is not loaded (yet). */
export function propModel(id: string, length: number): THREE.Object3D | null {
  const src = props.get(id);
  if (!src) return null;
  const copy = src.scene.clone();
  copy.scale.setScalar(length / src.length);
  return copy;
}

/**
 * A fresh copy of a champion's model, or null when there is none (yet). Materials are cloned too: hit flashes and
 * the veil change them per champion, and a mirror match has two of the same.
 */
export function characterModel(id: string): { model: THREE.Object3D; clips: readonly THREE.AnimationClip[] } | null {
  const src = cache.get(id);
  if (!src) return null;
  // SkeletonUtils' clone rebinds a skinned mesh to the copy's own bones (a plain clone would keep the original's).
  const copy = cloneSkinned(src.scene);
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(toonCopy) : toonCopy(mesh.material);
    mesh.castShadow = true;
  });
  // Clips are shared: they hold no per-copy state.
  return { model: copy, clips: src.clips };
}
