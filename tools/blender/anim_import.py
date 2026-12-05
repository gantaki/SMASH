# Turns a Meshy auto-rig and its animation clips into an animated game model (ADR 0008).
#
#   blender -b --factory-startup --python tools/blender/anim_import.py -- <champion> <output.glb>
#
# Inputs, all in art-source/characters/<champion>/ (git-ignored, see art-source/README.md):
#   rig_out/rigged_character.glb   the skinned character on Meshy's humanoid skeleton (Hips, Spine…, LeftArm…)
#   rig_out/walking_armature_glb.glb, rig_out/running_armature_glb.glb   the rig's bundled locomotion clips
#   anim_out/*.glb                 the library actions applied to that rig, one clip per action in request order
#
# Steps: take the rigged mesh, optionally mirror it so the weapon sits in the right hand (library attacks swing the
# right arm), keep only the colour texture, collect the clips under game names, take the travel out of the
# locomotion clips (the sim moves the champion), scale to the roster's size and export one GLB with every clip.
#
# Game space: x right, y up, z forward, meters, before the view's ×1.22.

import glob
import os
import sys

import bpy
import math

from mathutils import Matrix, Quaternion, Vector

# ---------- per-champion setup ----------
# height: the model's height in body space (before the view's ×1.22), matched to the roster.
# mirror: flip the model left-right and swap the Left/Right bone weights. Set when the reference has the weapon in
#   the character's left hand: library attacks and casts move the right arm.
# texture: largest texture side in pixels.
# clips: game clip name -> (file glob relative to the champion folder, the clip's name in that file or None for the
#   file's only clip, and optionally (first, last) frame at 24 fps to keep). Library clips are named after the action's
#   key (Combat_Stance, Left_Slash…). The windows cut a library clip down to its blow: a game attack lasts about half
#   a second, and the client fits the clip to the ability's timing. They were read off the weapon hand's speed per
#   frame (fast frames are the swing).
# reweight: bone -> zones, applied before mirroring. A zone is a list of half-spaces (axis, ">" or "<", value) in
#   the measuring space of rig_import.py and tools/blender/ortho_views.py (feet centred at the origin, 1.72 tall,
#   x right, y up, z forward); `axis` may be a tuple of coefficients for a slanted plane. Vertices in a zone move to
#   that bone, fading over `blend` meters at its edges. For a body the auto-rig misreads: Gochu has four arms, and
#   the rig takes the lower pair for the arms, leaving the claws stuck to the chest.
# adjust: per clip, "yaw" (degrees, + turns the body from its right toward ahead) turns the whole clip about the
#   vertical, and "lean" (degrees, [(frame, factor), ...]) bends the spine forward at its base, the factor eased
#   between the keys; "settle" (frames) eases only the window's last frames into the idle's first pose; "ease" ((in,
#   out) frames) does it at both ends, turning a one-shot in from the idle's first pose over its first frames as well
#   as back to it over its last (for clips that also start far from the idle, like Lune's mage casts); "staff" (bone,
#   share, optionally the wrist's limit in degrees and "rest") turns that hand so a long held prop keeps its
#   direction from the idle's first frame, or from the rest pose with "rest" (Pyra's staff stands upright however the
#   library swings the arm; Phalena's lantern hangs); "loop" respaces a locomotion cycle to loop on a whole frame; "plant"
#   puts the lower sole on the floor frame by frame (by at most this much); "twist" (degrees) turns the chest against
#   the stride; "hold" ({side: share}) keeps an arm near its pose in the idle's first frame with that share of the
#   clip's motion (the arm that carries a staff through a cast); "bend" (bone, axis in its rest frame, degrees,
#   keys as in "lean"; or a list of them) turns a bone about its own axis, to tilt a held prop in a clip that holds it badly (Cairn's maul) or set a limb; the other options are
#   explained where they are applied below.
# wrists: {hand bone: meters}: a Hand joint the auto-rig put too high slides that far down its forearm (measuring
#   space), and the skin above the new wrist goes back to the forearm (fading over "wrist_blend", default 0.04).
# attach: {"file", "bone", "turn", optionally "from_grip"}: a prop cut off before rigging (split_prop.py) and put back
#   on its bone: the point of it at `from_grip` (in the file) goes to the palm, and it turns about it.
# helpers: bones added to the skeleton, each a copy of its `parent` (same rest, no keys of its own, so it moves
#   with it), whose only job is to be hidden: {"name", "parent", "hidden": [clips]} or "shown": [clips]. In every
#   other clip the bone's scale is keyed to 0 for the whole window (glTF animates scale), which folds whatever rides
#   it into a point. A `props` entry may name a helper as its bone (a revolver put away while a rifle is out); its
#   "upright" is measured on the helper's parent, which it moves with.
# carry: props modelled apart (their own GLB and texture), each riding a helper bone of its own (the keys above
#   apply: "name", "parent", "hidden" or "shown"). {"file" (relative to the champion folder; the prop lies along
#   its x axis, muzzle or tip at +x or, with "tip": -1, at -x; its top +z), "tris" (decimated to about this many triangles), "texture" (largest
#   side), "length" (in the measuring space), "anchor" (0 to 1 along the length from the -x end: the point set at
#   the place)} and the place, either "at": {"point", "dir", "up"} in the measuring space at rest (a rifle slung on
#   the back), or "hold": {"clip", "frame", "toward" or "dir", "up"} (the anchor at the parent hand's palm in that
#   clip's frame, pointing at the `toward` bone's palm or along `dir`, its top toward `up`, both measuring-space
#   directions in that posed frame): a long gun held in the hands. All carried props are joined into one extra mesh
#   with their own material. Carried props are placed after mirroring: their points and directions are in the model as
#   built (+x its left), while "parent" and "toward" name bones by the reference's sides, as `props` does.
# parts: whole mesh islands (a smart-topology body is built of separate pieces) made rigid on one bone: {"bone", "box"
#   (rules as in a zone; an island is taken when every vertex lies inside), optionally "pivot" and "turns" ((axis,
#   degrees) about the pivot in measuring space, applied in order)}. Phalena's wings, which the auto-rig gave to the
#   upper arms and image-to-3D stood upright, ride the chest, turned to face the game camera.
# props: held weapons and shields made rigid, in the same space and before mirroring: {"bone", "zones", "blend"} and
#   optionally "grip" (a point) and "turn" (from direction, to direction), or "upright": a clip name, turning the
#   prop about its bone so that in that clip's first frame it stands as it does in the reference (a staff held
#   upright in the idle instead of across the body). The auto-rig spreads a weapon over the hand
#   and forearm, so it bends with the wrist; a prop rides one bone outright. A turn swings the prop about the grip:
#   library motions expect a weapon held across the fist, pointing forward, and an A-pose reference has it hanging
#   down along the arm, which makes every swing run in the wrong plane. "lengthen" ({"from", "base", "lift",
#   "scale", optionally "lean"}) makes a staff taller: explained where it is applied.
#   A zone is a list of rules (axis, "<" or ">", value), the axis "x", "y", "z" or a direction; each blends over its
#   entry's "blend" (a smoothstep across the plane) unless it gives a blend of its own as a fourth item, where 0 is a
#   hard cut. Two props meeting along a plane (a fist and the barrel below it on a helper) cut it hard from both
#   sides: a vertex shared between them would be pulled toward the bone when the helper folds to a point.

# The plane between Gochu's upper and lower arms (rig_import.py has the derivation).
UPPER_ARM = ((0.83, 1, 0), 1.38)
UPPER_ARM_L = ((-0.83, 1, 0), 1.38)
# Pyra's head lifted a little in every clip (her Head bone, about its own x axis, as in "bend").
CHIN = ("Head", (1, 0, 0), -14, [(0, 1)])
# The axis in Cairn's maul hand (its bone's rest frame) that tilts the maul in the plane of the forearm.
MAUL_TILT = (-0.866, 0, -0.5)

CONFIGS = {
    "gochu": {
        "height": 2.24,
        "mirror": True,
        "texture": 1024,
        # The big claw (on +x before mirroring) rides the upper arm of that side, so the library's swings swing it;
        # the small claw rides the other upper arm. The lower arms keep the rig's weights and swing along.
        "blend": 0.06,
        "reweight": {
            "LeftArm": [[("x", ">", 0.15), (UPPER_ARM[0], ">", UPPER_ARM[1])]],
            "RightArm": [[("x", "<", -0.16), (UPPER_ARM_L[0], ">", UPPER_ARM_L[1]), ("y", "<", 1.52)]],
        },
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Combat_Stance"),
            "attack": ("anim_out/*.glb", "Left_Slash", (8, 30)),
            "heavy": ("anim_out2/*.glb", "Boxing_Guard_Prep_Straight_Punch", (36, 56)),
            "throw": ("anim_out2/*.glb", "Over_Shoulder_Throw", (9, 34)),
            "cast": ("anim_out/*.glb", "Charged_Spell_Cast", (4, 24)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # The claw slash is the first of Left_Slash's two (the window runs into the second only for the settle back to
        # the idle, which crosses the front the same way); Spicy Crab is the
        # boxing straight, a lunging thrust; the throw flings the arm forward from over the shoulder; the ultimate
        # is the spell's arms-up-and-slam-down. The hit reaction is drawn turned to his right (turned back), sinking;
        # the library clips stand 2-8 cm into the floor; the run's chest hardly turns against the stride.
        "adjust": {
            # The drops put the soles on the floor, measured on the mesh (clip_review.py `feet`); the idle goes first,
            # since the one-shots settle into its pose and height.
            "idle": {"drop": -0.053},
            # The one-shots settle into the idle after the blow, so the fade back does not snap.
            "attack": {"drop": -0.039, "settle": 10},
            "hit": {"yaw": 60, "drop": -0.068, "settle": 8},
            "heavy": {"drop": -0.019, "settle": 8},
            "throw": {"drop": 0.006, "settle": 10},
            "cast": {"drop": -0.012, "settle": 6},
            "walk": {"loop": True, "drop": 0.009},
            "run": {"loop": True, "drop": -0.006, "twist": 10},
        },
    },
    "grakk": {
        "height": 2.4,
        "mirror": True,
        "texture": 1024,
        # Before mirroring the axe hangs from the fist on +x (grip about (0.3, 0.77, 0.06)) with the head down by the
        # thigh, and the shield stands on -x. The axe turns to point forward, slightly down.
        "props": [
            {
                "bone": "LeftHand",
                "zones": [[("x", ">", 0.235), ("y", "<", 0.86), ("y", ">", 0.36)]],
                "blend": 0.02,
                "grip": (0.3, 0.77, 0.06),
                "turn": ((0.05, -0.21, 0.14), (0.0, -0.3, 1.0)),
            },
            # The shield and the hand holding it ride the forearm as one piece: its grip is fused to the hand, so
            # turning one without the other tears it.
            # The zones start below the shield's lower rim (y 0.52), so no blend band cuts across it, and stop under
            # the pauldron (from y 1.19) except for the plate outside the arm and the rims ahead of and behind it.
            {
                "bone": "RightForeArm",
                "zones": [
                    [("x", "<", -0.24), ("y", ">", 0.46), ("y", "<", 1.19)],
                    [("x", "<", -0.38), ("y", ">", 1.15), ("y", "<", 1.28)],
                    [("x", "<", -0.24), ("y", ">", 1.15), ("y", "<", 1.28), ("z", ">", 0.08)],
                    [("x", "<", -0.24), ("y", ">", 1.15), ("y", "<", 1.28), ("z", "<", -0.2)],
                ],
                "blend": 0.02,
            },
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out2/*.glb", "Combat_Stance"),
            "attack": ("anim_out/*.glb", "Charged_Axe_Chop", (95, 116)),
            # From the crouch behind the shield; the push (left hand at 12 m/s) is about halfway.
            "bash": ("anim_out/*.glb", "Shield_Push_Left", (16, 40)),
            "leap": ("anim_out/*.glb", "Basic_Jump", (38, 57)),
            # The harpoon: the axe raised overhead and the arm flung forward (a grapple's opening, standing).
            "cast": ("anim_out3/*.glb", "Armature|Over_Shoulder_Throw|baselayer", (12, 32)),
            # The axe swung out wide mid-turn, held for the channel while the view spins the body.
            "spin": ("anim_out2/*.glb", "Axe_Spin_Attack", (27, 33)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # The chop is drawn from a stance turned to the right and lands beside the right foot, the chest leaning
        # back: turned to land ahead, and leaning into the blow from the top of the swing (frame 96) to the strike.
        # The drops put the soles on the floor, measured on the mesh (clip_review.py `feet`): the library clips stand
        # 3-7 cm into it (negative drop: raised), the walk and run hardly at all; the cast floats 8 cm.
        "adjust": {
            "idle": {"drop": -0.051},
            "attack": {"yaw": 60, "lean": (40, [(95, 0), (106, 1), (111, 1), (116, 0.6)]), "drop": -0.034},
            "bash": {"drop": -0.023},
            "leap": {"ground": True, "drop": -0.038},
            "cast": {"drop": 0.026},
            "spin": {"drop": -0.038},
            "hit": {"drop": -0.03},
            # The run's arms pump the shield across the body (damped: it stays at his side) and its chest hardly
            # turns with the stride.
            "walk": {"loop": True, "drop": 0.008},
            "run": {"loop": True, "drop": 0.002, "arms": {"Left": 0.3, "Right": 0.5}, "twist": 10},
        },
    },
    "pyra": {
        # Bare-headed since her hat went: 2.3 keeps her head and shoulders where the 2.4 tall model with the hat had
        # them.
        "height": 2.3,
        "mirror": False,
        "texture": 1024,
        # The staff stands in her left hand (+x), its foot on the floor beside her boot and its head at shoulder
        # height, clear of the face. The shaft (x 0.24-0.28) runs through the fist (x 0.17-0.29, y 0.89-1.04): the
        # shaft below the fist (past the boot, x 0.20), the shaft and fingers from there up (past the forearm, x 0.18)
        # and the claw head with its orb, which starts past the upper arm (x 0.19 above y 1.15), ride the hand, so it
        # stays straight; her right hand is free for the library's casts.
        "blend": 0.06,
        # The auto-rig took the top of her bronze bracers for the wrists: the right Hand joint sat mid-forearm (8 cm
        # short of the wrist at game size), the left 4 cm short, and every turn of the hand folded the forearm in two.
        # Measured on the rest pose's front view: the bracers' lower edge, along the forearm.
        "wrists": {"RightHand": 0.063, "LeftHand": 0.032},
        "props": [
            {
                "bone": "LeftHand",
                "zones": [
                    [("x", ">", 0.22), ("y", "<", 0.89)],
                    [("x", ">", 0.235), ("y", "<", 1.15)],
                    [("x", ">", 0.15), ("y", ">", 1.15)],
                ],
                "blend": 0.02,
                # The reference's staff stops at her shoulder (head top at y 1.45 of 1.72): the shaft between the fist
                # and the claw head grows, and the head goes up 45 cm, a quarter bigger, so the staff stands taller
                # than she does, as a fire mage's should, its orb above her head rather than beside her face; the
                # shaft above the fist leans 6 degrees out, so the head stays clear of hers when she sways toward it.
                "lengthen": {"from": 1.05, "base": 1.15, "lift": 0.45, "scale": 1.25, "lean": 6},
                "upright": "idle",
            },
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Idle"),
            # A flick of the right hand forward, the body turning into it: the hand passes the chest at frame 20.
            "bolt": ("anim_out2/*.glb", "mage_soell_cast_7", (8, 40)),
            # A lunge with both hands thrust forward (the right hand fastest at frame 23).
            "fireball": ("anim_out2/*.glb", "mage_soell_cast_3", (12, 36)),
            "ring": ("anim_out/*.glb", "mage_soell_cast_4", (0, 26)),
            # Arms raised to the sky and brought down into a crouch (frame 15): the meteor called down.
            "meteor": ("anim_out/*.glb", "Charged_Spell_Cast", (0, 28)),
            # The arms flung out wide at the end of a turn, from the first frame: the nova goes off on release.
            "shield": ("anim_out2/*.glb", "mage_soell_cast_1", (34, 54)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # Library motions swing the staff hand like an empty one, which laid the staff flat or swept it through the
        # body: "staff" turns the hand so the staff stands as in the idle (the whole way in the casts, most of the way
        # on the move so it rocks a little with the stride). The casts and the flinch also bring the staff arm up
        # beside her head, the orb across her face: "hold" keeps that arm near the idle's pose (a quarter to a third of
        # the clip's swing), and the run swings it less. On this rig the mage casts lift the hips as they go (the soles
        # up to 11 cm off the floor) and the ring sinks them 6: "plant" keeps the lower sole on the floor in every
        # one-shot. Meshy's walk and run float the feet 3 cm. The one-shots settle into the idle after the release, so
        # the fade-out does not pop. The run's chest turns against the stride (shoulders travel about 0.24 m).
        "adjust": {
            "idle": {"bend": CHIN, "staff": ("LeftHand", 0.6, 80)},
            "walk": {"bend": CHIN, "loop": True, "arms": {"Left": 0.5}, "staff": ("LeftHand", 0.9, 80), "drop": 0.03},
            "run": {"bend": CHIN, "loop": True, "arms": {"Left": 0.4},
                "staff": ("LeftHand", 0.8, 80), "drop": 0.025, "twist": 4},
            "bolt": {"bend": CHIN, "hold": {"Left": 0.3}, "staff": ("LeftHand", 1.0, 80), "plant": 0.15, "settle": 16},
            "fireball": {"bend": CHIN, "hold": {"Left": 0.3}, "staff": ("LeftHand", 1.0, 80),
                "plant": 0.15, "settle": 8},
            "ring": {"bend": CHIN, "hold": {"Left": 0.3}, "staff": ("LeftHand", 1.0, 80), "plant": 0.15, "settle": 10},
            "meteor": {"bend": CHIN, "hold": {"Left": 0.3}, "staff": ("LeftHand", 1.0, 80),
                "plant": 0.15, "settle": 10},
            "shield": {"bend": CHIN, "hold": {"Left": 0.3}, "staff": ("LeftHand", 1.0, 80),
                "plant": 0.15, "settle": 10},
            "hit": {"bend": CHIN, "hold": {"Left": 0.1}, "staff": ("LeftHand", 1.0, 80), "plant": 0.15, "settle": 8},
        },
    },
    "cairn": {
        "height": 2.4,
        "mirror": True,
        "texture": 1024,
        # The first model held the maul across his body, its head low in front of his feet, and the auto-rig took the
        # head for a knee; his fists against his thighs tore the trousers too. So the body is Meshy's A-pose remake
        # of the same reference, empty-handed, and the maul, cut from the first model (split_prop.py: z > 0.15
        # below y 0.6, and the pommel past x 0.5; its handle passed the fist at (0.33, 0.62, 0.1)), comes back on
        # the palm on +x (before mirroring), turned from running across his body to pointing forward, slightly down.
        "blend": 0.06,
        "attach": {
            "file": "maul.glb",
            "bone": "LeftHand",
            "from_grip": (0.33, 0.62, 0.1),
            "turn": ((-0.58, -0.37, 0.35), (0.0, -0.3, 1.0)),
        },
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            # A square, heavy stance (the Combat_Stance stood turned 60° with the maul held out level to the side).
            "idle": ("anim_out2/*.glb", "Idle_02"),
            "attack": ("anim_out/*.glb", "Heavy_Hammer_Swing", (26, 44)),
            "slam": ("anim_out/*.glb", "Charged_Ground_Slam", (26, 50)),
            # Knee up and a stomp into a crouch (Angry_Ground_Stomp only waved its arms, the feet never left the floor).
            "stomp": ("anim_out2/*.glb", "Angry_Ground_Stomp_2", (6, 26)),
            # Guard up: the frames after 18 lower it, and the client holds the last frame while the brace lasts.
            "brace": ("anim_out/*.glb", "Block1", (0, 18)),
            # The Ram: hunched, shoulder first (Standard_Forward_Charge swung the maul overhead).
            "ram": ("anim_out3/*.glb", "Male_Head_Down_Charge"),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # The maul rides the hand at one angle; "bend" tilts it per clip about the hand's axis MAUL_TILT (+ toward the
        # forearm, down when the arm hangs): hanging head-down by his foot in the idle and walk, on his shoulder while
        # running, and lifted at the blow so the head meets the floor instead of going through it (attack, slam).
        # The soles are measured on the mesh: the toe bones stand 0.07 m above them, so the library clips stand on the
        # floor as they are; Block1 and Hit_Reaction sink 5 cm and go up. Library stances turned sideways are squared
        # to the idle's facing (yaw).
        "adjust": {
            "idle": {"bend": ("RightHand", MAUL_TILT, 75, [(0, 1)])},
            "walk": {"loop": True, "bend": ("RightHand", MAUL_TILT, -10, [(0, 1)]), "arms": {"Left": 0.5}},
            # The run swings the maul overhead and out to the side: the maul arm keeps a tenth of its swing, the hand
            # in front of the chest, and the maul tilts back over his shoulder (head behind it); the free arm swings
            # and the chest turns a little more against the stride (shoulders ±0.11 m).
            "run": {"loop": True, "arms": {"Left": 0.1}, "twist": 6, "bend": ("RightHand", MAUL_TILT, -125, [(0, 1)])},
            "attack": {"bend": ("RightHand", MAUL_TILT, -55, [(32, 0), (38, 1)])},
            "slam": {"bend": ("RightHand", MAUL_TILT, -70, [(36, 0), (41, 1)])},
            "stomp": {"yaw": -40, "bend": ("RightHand", MAUL_TILT, 25, [(14, 0), (18, 1), (21, 1), (25, 0)])},
            "brace": {"yaw": 30, "drop": -0.037},
            # The charge pumps the maul overhead and down through the floor: carried on the shoulder as in the run.
            # It hardly reads as more than a run, so the chest goes 35° further down and the free arm (raw LeftArm on
            # this mirrored model) comes forward and in, the forearm folded across the front, braced for the impact.
            "ram": {
                "lean": (35, [(0, 1)]),
                "arms": {"Left": 0.1, "Right": 0.2},
                "bend": [
                    ("RightHand", MAUL_TILT, -125, [(0, 1)]),
                    ("LeftArm", (1, 0, 0), 40, [(0, 1)]),
                    ("LeftArm", (0, 0, 1), -40, [(0, 1)]),
                    ("LeftForeArm", (1, 0, 0), 60, [(0, 1)]),
                ],
            },
            "hit": {"yaw": 50, "drop": -0.037},
        },
    },
    "lune": {
        "height": 2.32,
        "mirror": False,
        "texture": 1024,
        # The moon orb sits on her left palm (+x, above y 1.27): it rides the hand.
        "blend": 0.06,
        "props": [
            {"bone": "LeftHand", "zones": [[("x", ">", 0.29), ("y", ">", 1.27), ("y", "<", 1.42)]], "blend": 0.02, "upright": "idle"},
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Idle_02"),
            # Moonshard: from the hand drawn back to the right arm flung forward, the release (hand at 2.6 m/s,
            # reaching ahead) at frame 20-21 of the source.
            "shard": ("anim_out/*.glb", "mage_soell_cast_7", (10, 32)),
            # Ebb and Surge: the orb raised, then both hands thrust ahead in a lunge (hands meet ahead at frame 23).
            "push": ("anim_out/*.glb", "mage_soell_cast_3", (10, 36)),
            # Gravity Well goes off at once and its clip lasts 1.3 s: the right hand thrust ahead in a lunge (frame
            # 46) and held there.
            "well": ("anim_out/*.glb", "Charged_Spell_Cast_1", (42, 72)),
            # Maelstrom: both hands raised overhead and slammed down into a crouch (hands at 5 m/s, frame 15-16).
            "maelstrom": ("anim_out2/*.glb", "Charged_Spell_Cast", (2, 30)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # Meshy's clips float her soles 3-13 cm, the walk's right foot more than the left: `plant` puts the lower sole
        # on the floor frame by frame (the run's flight is kept above a 10 cm cap). The walk and run loop on a whole
        # frame. The run's arms swing a little less, the orb arm most, and her chest turns more against the stride
        # (twist +10: positive turns the chest against the legs).
        # The mage casts start and end in a stance turned 60 degrees with the orb held out, far from the idle: `ease`
        # turns them in from the idle and back to it.
        "adjust": {
            "idle": {"plant": 0.05},
            "walk": {"loop": True, "plant": 0.15},
            "run": {"loop": True, "arms": {"Left": 0.6, "Right": 0.85}, "twist": 10, "plant": 0.1},
            "shard": {"ease": (8, 6), "plant": 0.05},
            "push": {"ease": (6, 8), "plant": 0.05},
            "well": {"ease": (5, 10), "plant": 0.05},
            "maelstrom": {"ease": (4, 8), "plant": 0.05},
            "hit": {"ease": (3, 8), "plant": 0.05},
        },
    },
    "quill": {
        "height": 2.3,
        "mirror": False,
        "texture": 1024,
        # Empty-handed A-pose (the quills he throws are projectiles): nothing to make rigid; the crown of quills on his
        # back rides the spine and the head as the auto-rig weighted it.
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Combat_Stance"),
            # Windows read off the right hand's speed (clip_review.py): the quick first throw of the library's
            # over-shoulder throw (the hand ahead at frame 21; its second throw ends with the hand behind him), the
            # throw down (frame 84) and the coiled throw (frame 129): whole for Impaler's fixed wind-up, and cut in two
            # for Longshot's charge of any length, the coil (the hand drawn back, held while charging) and the release.
            "charge": ("anim_out/*.glb", "Crouch_Charge_and_Throw", (108, 152)),
            "shot": ("anim_out/*.glb", "Over_Shoulder_Throw", (12, 40)),
            "coil": ("anim_out/*.glb", "Crouch_Charge_and_Throw", (108, 122)),
            "release": ("anim_out/*.glb", "Crouch_Charge_and_Throw", (122, 152)),
            "hop": ("anim_out/*.glb", "Back_Jump_inplace", (0, 18)),
            "brace": ("anim_out/*.glb", "Block1", (0, 30)),
            "trap": ("anim_out/*.glb", "Grip_and_Throw_Down", (68, 96)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # Meshy's clips float his soles 2-8 cm (the walk and the run most): `plant` puts the lower sole on the floor
        # frame by frame, capped so the back jump keeps its flight. The walk and run loop on a whole frame. The library
        # throws start and end in their own stances, 600-900 degrees from the idle: `ease` turns them in from the
        # idle and back to it, short at the start so the throw keeps its timing (the release starts where the coil
        # ends, so it eases out only). The windows run on past the blow (the hand held out after the quick throw, the
        # coiled throw's follow-through, the still frames before the throw down): the turn back is slower than it.
        "adjust": {
            "idle": {"plant": 0.05},
            "walk": {"loop": True, "plant": 0.15},
            "run": {"loop": True, "plant": 0.1},
            "shot": {"ease": (4, 12), "plant": 0.1},
            "charge": {"ease": (6, 18), "plant": 0.05},
            "coil": {"ease": (6, 0), "plant": 0.05},
            "release": {"ease": (0, 18), "plant": 0.05},
            "hop": {"ease": (3, 6), "plant": 0.05},
            "brace": {"ease": (5, 8), "plant": 0.05},
            "trap": {"ease": (8, 8), "plant": 0.05},
            "hit": {"ease": (3, 8), "plant": 0.05},
        },
    },
    "tally": {
        "height": 2.3,
        "mirror": False,
        # The face is a small island of the atlas. Shipped at 2048 (from Meshy's 4096) at first, for its ink lines; at
        # the game camera (ADR 0039) 1024 differed in about 1% of her pixels, the face about 10 px tall either way.
        "texture": 1024,
        "blend": 0.06,
        # The revolver hangs from her right hand along the forearm in the reference, which is already how it points
        # with the arm held out: the zone (the gun and the fist, left of her right thigh at hand height) rides the
        # hand rigid with no turn, so the barrel does not bend with the fingers or the thigh. Every library clip used
        # shoots or gestures with the right hand, so nothing is mirrored. The fingers close on the grip from y 0.88 down
        # to about 0.815; below them hang the cylinder (0.76-0.80) and the barrel (to 0.595). Everything under y 0.805
        # rides a helper copy of the hand, so the gun is put away while the rifle is out; the grip stays in the fist,
        # rigid on the hand. The cut is hard (blend 0 on that rule, from both sides): a vertex at the border split
        # between the hand and the helper would be pulled into the wrist when the helper folds. The duster's front edge
        # stays right of x -0.31 at these heights, outside both zones.
        "helpers": [{"name": "Revolver", "parent": "RightHand", "hidden": ["aim", "kick"]}],
        "props": [
            {"bone": "RightHand", "zones": [[("x", "<", -0.325), ("y", "<", 0.87), ("y", ">", 0.805, 0)]], "blend": 0.02},
            {"bone": "Revolver", "zones": [[("x", "<", -0.345), ("y", "<", 0.805, 0), ("y", ">", 0.58)]], "blend": 0.005},
        ],
        # The portrait's lever-action rifle, made apart (rifle/reference.png redrawn from the portrait, image-to-3D,
        # rifle/rifle.glb): slung across her back as in the portrait, the muzzle up past her left shoulder and the
        # butt at her right hip, behind the duster's back (rearmost at -0.11 to -0.15 at the waist) and over the hair
        # that falls down her upper back (rearmost -0.21 at y 1.30-1.45): leaning back 7 degrees, the butt rests on the
        # coat and the muzzle clears the hair; in the Longshot and Drumfire clips a second copy is shouldered instead, gripped at the receiver by the right
        # hand and laid toward the left palm as the aim clip's last frame holds them, and the back copy is put away.
        "carry": [
            {
                "name": "RifleBack", "parent": "Spine02", "hidden": ["aim", "kick"],
                "file": "rifle/rifle.glb", "tip": -1, "tris": 1500, "texture": 512, "length": 0.76, "anchor": 0.5,
                "at": {"point": (0.0, 1.16, -0.14), "dir": (0.3, 0.95, 0.0), "up": (-0.95, 0.3, 0.0)},
            },
            {
                "name": "RifleHand", "parent": "RightHand", "shown": ["aim", "kick"],
                "file": "rifle/rifle.glb", "tip": -1, "tris": 1500, "texture": 512, "length": 0.82, "anchor": 0.31,
                "hold": {"clip": "aim", "frame": 74, "dir": (0, 0.05, 1), "up": (0, 1, 0)},
            },
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            # A gunslinger's ready stance: feet apart, hands out by the hips, over an 8 s loop.
            "idle": ("anim_out/*.glb", "Idle_8"),
            # Six-Shooter: the aim held after the cowboy quick draw (the right hand out, the shot at frame 61), short so
            # it replays for every shot. Fanfire: the same clip from the draw itself (frame 48), the hip draw reading as
            # the EX's hammer fanned from the hip. Draw_and_Shoot_Left was the other draw, but it shoots left-handed.
            "shot": ("anim_out/*.glb", "Cowboy_Quick_Draw_Shooting", (60, 80)),
            "fan": ("anim_out/*.glb", "Cowboy_Quick_Draw_Shooting", (48, 80)),
            # Longshot and each Drumfire slug: the rifle shouldered, both hands on it at eye level, in a bladed stance.
            # The library clip turns about 190 degrees to its left (frames 26-56) into that hold and keeps it from
            # frame 58: the windows take the still hold and `yaw` turns it back to face ahead. "aim" reaches the hold
            # over the wind-up and holds it; "kick" starts in it with a snap back for the shot.
            "aim": ("anim_out/*.glb", "Gun_Hold_Left_Turn", (60, 74)),
            "kick": ("anim_out/*.glb", "Gun_Hold_Left_Turn", (60, 80)),
            # Kickback: the blast throws her back, facing the foe. The library's hit reaction reels back (its root
            # motion, stripped here, carries the hips 1 m straight back in frames 2-20), so it reads with the slide;
            # Back_Jump_inplace was tried first, but its split leap leans ahead and read as a leap forward.
            "kickback": ("anim_out/*.glb", "Hit_Reaction", (0, 22)),
            # Overwind: her clockwork wound up; fists pumped down into a crouched flex.
            "wind": ("anim_out/*.glb", "Victory_Fist_Pump", (3, 30)),
            # Ticker: the bomb lobbed; the throw of a crouched pick-and-throw, a wide overhand fling (pick-up cut off).
            "toss": ("anim_out/*.glb", "Female_Crouch_Pick_Throw_Forward", (51, 75)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # Idle_8 stands turned 35 degrees to her left, the gun hand back: `yaw` squares her to her facing. The library
        # holds keep the gun close to the chest, which the top-down camera loses against the duster: the bends swing
        # the upper arm forward and straighten the elbow (about the bones' local +x on this rig), so the gun is held
        # out, and a forearm flick with a lean back kicks it up for each shot (one in "shot", four in "fan", in time
        # with the hammer). Holds and throws start and end in their own stances, 600-750 degrees from the idle:
        # `ease` turns them in and out. "shot" does not ease in (it replays from its start for every shot) and ends 21
        # degrees from the idle, which the client's fade covers; "aim" eases in only and "kick" out only. The toss
        # crouches deep and Meshy floats its sole up to 8 cm, so its `plant` cap is higher than the rest. The hit
        # reaction stands turned 58 degrees to her right throughout (measured on the pelvis): `yaw` faces it ahead, for
        # the hit and the kickback alike; the kickback first holds the gun out (the blast) and is thrown back from it.
        # The kick (a Longshot or Drumfire shot) snaps the chest back and the forearms up over a frame and recovers.
        # The fist pump bows her head down to the fists: a lean back keeps the face up through it. Idle_8 holds the
        # head bowed 23 degrees and turned 37 to her left of the hips, so the brim hides the face: the neck and head
        # (shared equally) lift it to about level and turn it ahead (measured on the head bone; the idle's glance
        # around at frames 80-112 stays). The rifle hold sights down the barrel with the head pitched 40 degrees
        # down, which hides the face under the brim and swings the hair over it: lifted 15 over the aim's wind-up and
        # kept through the kick.
        "adjust": {
            "idle": {
                "yaw": 35,
                "bend": [
                    ("neck", (1, 0, 0), -11, [(0, 1)]),
                    ("Head", (1, 0, 0), -11, [(0, 1)]),
                    ("neck", (0, 1, 0), -17, [(0, 1)]),
                    ("Head", (0, 1, 0), -17, [(0, 1)]),
                ],
                "plant": 0.05,
            },
            "walk": {"loop": True, "plant": 0.15},
            "run": {"loop": True, "plant": 0.1},
            "shot": {
                "lean": (-8, [(60, 0), (62, 1), (67, 0)]),
                "bend": [
                    ("RightArm", (1, 0, 0), 65, [(0, 1)]),
                    ("RightForeArm", (1, 0, 0), -55, [(0, 1)]),
                    ("RightForeArm", (1, 0, 0), 30, [(60, 0), (62, 1), (67, 0)]),
                ],
                "ease": (0, 8),
                "plant": 0.05,
            },
            "fan": {
                "lean": (-8, [(59, 0), (61, 1), (62, 0.3), (63, 1), (64, 0.3), (65, 1), (66, 0.3), (67, 1), (71, 0)]),
                "bend": [
                    ("RightArm", (1, 0, 0), 65, [(54, 0), (59, 1)]),
                    ("RightForeArm", (1, 0, 0), -55, [(54, 0), (59, 1)]),
                    ("RightForeArm", (1, 0, 0), 25, [(59, 0), (61, 1), (62, 0.3), (63, 1), (64, 0.3), (65, 1), (66, 0.3), (67, 1), (71, 0)]),
                ],
                "ease": (5, 10),
                "plant": 0.05,
            },
            "aim": {
                "yaw": -189,
                "bend": [("neck", (1, 0, 0), -8, [(60, 0), (72, 1)]), ("Head", (1, 0, 0), -8, [(60, 0), (72, 1)])],
                "ease": (12, 0),
                "plant": 0.05,
            },
            "kick": {
                "yaw": -189,
                "lean": (-16, [(60, 0), (61, 1), (63, 0.8), (69, 0)]),
                "bend": [
                    ("RightForeArm", (1, 0, 0), 6, [(60, 0), (61, 1), (63, 0.6), (68, 0)]),
                    ("neck", (1, 0, 0), -8, [(60, 1), (72, 1), (80, 0)]),
                    ("Head", (1, 0, 0), -8, [(60, 1), (72, 1), (80, 0)]),
                ],
                "ease": (0, 8),
                "plant": 0.05,
            },
            "kickback": {
                "yaw": 58,
                "bend": [
                    ("RightArm", (1, 0, 0), 65, [(0, 0), (3, 1), (5, 1), (10, 0)]),
                    ("RightForeArm", (1, 0, 0), -55, [(0, 0), (3, 1), (5, 1), (10, 0)]),
                ],
                "lean": (-18, [(3, 0), (5, 1), (12, 0.4), (20, 0)]),
                "ease": (2, 6),
                "plant": 0.05,
            },
            "wind": {"lean": (-22, [(9, 0), (13, 1), (26, 1), (30, 0)]), "ease": (4, 8), "plant": 0.05},
            "toss": {"ease": (4, 8), "plant": 0.12},
            "hit": {"yaw": 58, "ease": (3, 8), "plant": 0.05},
        },
    },
    "hush": {
        "height": 2.3,
        "mirror": False,
        "texture": 1024,
        "blend": 0.06,
        # The wings come out of image-to-3D as upright sheets swept 46 degrees back from her shoulders (x 0.10-0.53,
        # y 1.04-1.59, z -0.58 to -0.10), which the game camera (64 degrees down) sees nearly edge-on; the auto-rig
        # gave them to the upper arms. Each rides the chest bone rigid, leant back about the shoulder line and tipped
        # up at the tip, so its face (and the eye-spot) turns toward the camera. The hind wings came out as one tail
        # behind her hips (z to -0.62), which the rig gave to a thigh: it rides the hips.
        "parts": [
            {"bone": "Spine", "box": [("x", ">", 0.09), ("y", ">", 1.0), ("z", "<", -0.09)],
                "pivot": (0.15, 1.22, -0.16), "turns": [((0, 1, 0), -16), ((1, 0, 0), -55), ((0, 0, 1), 10)]},
            {"bone": "Spine", "box": [("x", "<", -0.09), ("y", ">", 1.0), ("z", "<", -0.09)],
                "pivot": (-0.15, 1.22, -0.16), "turns": [((0, 1, 0), 16), ((1, 0, 0), -55), ((0, 0, 1), -10)]},
            {"bone": "Hips", "box": [("x", ">", -0.15), ("x", "<", 0.15), ("y", ">", 0.6), ("y", "<", 1.0), ("z", "<", -0.15)]},
        ],
        # The lantern hangs from her right hand (-x) by its ring: the fist and the lantern ride the hand rigid.
        "props": [
            {"bone": "RightHand", "zones": [[("x", "<", -0.36), ("y", "<", 0.83)]], "blend": 0.02},
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            # A calm stance, the lantern hand a little forward (the library's Idle looks around, turning the hips 80
            # degrees).
            "idle": ("anim_out2/*.glb", "Idle_02"),
            # Windows read off the lantern hand's speed (clip_review.py). Mothdust: Pyra's flick of the right hand
            # forward (the hand ahead at frame 20 of the source), the dust flung from the lantern.
            "dust": ("anim_out/*.glb", "mage_soell_cast_7", (8, 40)),
            # Lullaby: the lantern thrust toward the far circle and held there while it sings (thrust at frame 46).
            "lull": ("anim_out/*.glb", "Charged_Spell_Cast_1", (38, 72)),
            # Flit: a crouch and a spring up with the arms flung open (off the floor at frame 36), the blink at the
            # take-off, then the landing in a crouch where she arrives.
            "flit": ("anim_out/*.glb", "Jump_with_Arms_Open", (22, 62)),
            # Wingbeat: Pyra's lunge with both hands thrust ahead (they meet ahead at frame 23), the gust.
            "beat": ("anim_out/*.glb", "mage_soell_cast_3", (12, 36)),
            # Lantern Moth: a sweep of the lantern across the front (ahead at frame 15), sending the moth off.
            "moth": ("anim_out/*.glb", "mage_soell_cast_4", (4, 30)),
            # Vigil: both arms raised to the sky, the lantern held high, kept through the channel.
            "vigil": ("anim_out/*.glb", "Charged_Spell_Cast", (0, 12)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # The lantern hangs from the fist by its ring: "staff" (from the rest pose) turns the hand so it keeps hanging
        # however the library swings the arm, the wrist capped at 80 degrees (a raised arm tips it aside instead). The
        # mage casts start and end in a stance turned 58 degrees: `ease` turns them in from the idle and back. Idle_02
        # stands turned 25 degrees at the hips and 12 at the chest to her right: squared to her facing at the chest.
        "adjust": {
            "idle": {"yaw": 12, "staff": ("RightHand", 1.0, 80, "rest"), "plant": 0.05},
            "walk": {"loop": True, "staff": ("RightHand", 0.9, 80, "rest"), "plant": 0.15},
            "run": {"loop": True, "staff": ("RightHand", 0.8, 80, "rest"), "plant": 0.1},
            "dust": {"staff": ("RightHand", 1.0, 80, "rest"), "ease": (6, 8), "plant": 0.05},
            "lull": {"staff": ("RightHand", 1.0, 80, "rest"), "ease": (6, 10), "plant": 0.05},
            "flit": {"staff": ("RightHand", 1.0, 80, "rest"), "ease": (4, 10), "plant": 0.05},
            "beat": {"staff": ("RightHand", 1.0, 80, "rest"), "ease": (6, 8), "plant": 0.05},
            "moth": {"staff": ("RightHand", 1.0, 80, "rest"), "ease": (4, 8), "plant": 0.05},
            "vigil": {"staff": ("RightHand", 1.0, 80, "rest"), "ease": (4, 0), "plant": 0.05},
            "hit": {"staff": ("RightHand", 1.0, 80, "rest"), "ease": (3, 8), "plant": 0.05},
        },
    },
}

args = sys.argv[sys.argv.index("--") + 1 :]
champion, out = args[0], args[1]
cfg = CONFIGS[champion]
src_dir = os.path.join("art-source", "characters", champion)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def import_glb(path):
    """Imports a GLB and returns (new objects, new actions in file order)."""
    before_obj = set(bpy.data.objects)
    before_act = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before_obj]
    acts = [a for a in bpy.data.actions if a not in before_act]
    return objs, acts


# ---------- the rigged character ----------

objs, rest_acts = import_glb(os.path.join(src_dir, "rig_out", "rigged_character.glb"))
rig = next(o for o in objs if o.type == "ARMATURE")
meshes = [o for o in objs if o.type == "MESH" and o.find_armature() == rig]
for o in objs:
    if o.type == "MESH" and o not in meshes:
        bpy.data.objects.remove(o)
for a in rest_acts:
    bpy.data.actions.remove(a)
if rig.animation_data:
    rig.animation_data.action = None

# ---------- reweight ----------

MEASURE_HEIGHT = 1.72


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def zone_weight(g, rules, blend):
    w = 1.0
    for rule in rules:
        axis, op, value = rule[:3]
        b = rule[3] if len(rule) > 3 else blend
        if isinstance(axis, tuple):
            d = axis[0] * g[0] + axis[1] * g[1] + axis[2] * g[2]
        else:
            d = g["xyz".index(axis)]
        side = d - value if op == ">" else value - d
        if b <= 0:
            # A hard cut: all or nothing, a point on the plane itself going to the ">" side, so two zones cut along
            # the same plane from either side share no vertex.
            w = min(w, 1.0 if side > 0 or (side == 0 and op == ">") else 0.0)
        else:
            w = min(w, smooth(0.5 + side / b))
    return w


if cfg.get("reweight") or cfg.get("props") or cfg.get("attach") or cfg.get("carry") or cfg.get("wrists") or cfg.get("parts"):
    # The measuring space: Blender world (z up, -y forward) normalised like ortho_views.py.
    cos = [(o, v.index, o.matrix_world @ v.co) for o in meshes for v in o.data.vertices]
    lo = min(c.z for _, _, c in cos)
    hi = max(c.z for _, _, c in cos)
    measure_k = MEASURE_HEIGHT / (hi - lo)
    feet = [c for _, _, c in cos if c.z < lo + (hi - lo) * 0.15]
    cx = sum(c.x for c in feet) / len(feet)
    cy = sum(c.y for c in feet) / len(feet)

    def to_measure(c):
        return Vector(((c.x - cx) * measure_k, (c.z - lo) * measure_k, -(c.y - cy) * measure_k))

    def to_world(g):
        return Vector((g.x / measure_k + cx, -g.z / measure_k + cy, g.y / measure_k + lo))

    def move_to(o, i, bone, w):
        target = o.vertex_groups.get(bone) or o.vertex_groups.new(name=bone)
        for ge in o.data.vertices[i].groups:
            ge.weight *= 1 - w
        target.add([i], w, "ADD")

    # A prop cut off before rigging (split_prop.py) comes back here: its file is in this body's measuring space, in
    # Blender axes. It rides its bone outright, turned about the bone's head.
    if cfg.get("attach"):
        att = cfg["attach"]
        objs, _ = import_glb(os.path.join(src_dir, att["file"]))
        piece = next(o for o in objs if o.type == "MESH")
        for o in objs:
            if o is not piece:
                bpy.data.objects.remove(o)
        piece.parent = None
        hand = rig.data.bones[att["bone"]]
        # The palm: a hand's length (9 cm at this size) past the wrist, along the bone (whose tail can be far off).
        wrist = rig.matrix_world @ hand.head_local
        grip = to_measure(wrist + (rig.matrix_world @ hand.tail_local - wrist).normalized() * 0.09)
        from_grip = Vector(att.get("from_grip", grip))
        turn = Vector(att["turn"][0]).rotation_difference(Vector(att["turn"][1]))
        for v in piece.data.vertices:
            c = piece.matrix_world @ v.co
            g = Vector((c.x, c.z, -c.y))
            v.co = to_world(grip + turn @ (g - from_grip))
        piece.matrix_world = Matrix.Identity(4)
        piece.vertex_groups.new(name=att["bone"]).add(list(range(len(piece.data.vertices))), 1.0, "REPLACE")
        bpy.ops.object.select_all(action="DESELECT")
        piece.select_set(True)
        meshes[0].select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        print(f"[anim] attached {att['file']} to {att['bone']}")

    # A wrist the auto-rig put too high: the Hand joint slides this far (meters, measuring space) down the forearm,
    # from the elbow through the old wrist, and the skin above the new wrist goes from the hand back to the forearm,
    # fading over `wrist_blend` across the joint. Only the joint's head moves: Meshy's hand bones end meters away, so
    # the bone keeps its direction and the clips' turns apply as before.
    if cfg.get("wrists"):
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode="EDIT")
        mw = rig.matrix_world
        fixes = []
        for bone, slide in cfg["wrists"].items():
            eb = rig.data.edit_bones[bone]
            fa = eb.parent
            old = mw @ eb.head
            axis = (old - mw @ fa.head).normalized()
            new = old + axis * (slide / k)
            if (fa.tail - eb.head).length < 1e-4:
                fa.tail = mw.inverted() @ new
            eb.head = mw.inverted() @ new
            fixes.append((bone, fa.name, new, axis, slide))
        bpy.ops.object.mode_set(mode="OBJECT")
        blend = cfg.get("wrist_blend", 0.04)
        for bone, forearm, new, axis, slide in fixes:
            n = 0
            for o, i, c in cos:
                d = c - new
                t = d.dot(axis) * k
                r = (d - axis * d.dot(axis)).length * k
                if r > 0.08 or not -(slide + 0.1) < t < blend:
                    continue
                gh = o.vertex_groups.get(bone)
                ge = next((e for e in o.data.vertices[i].groups if gh and e.group == gh.index), None)
                if not ge or ge.weight <= 0:
                    continue
                w = ge.weight * smooth(0.5 - t / blend)
                ge.weight -= w
                (o.vertex_groups.get(forearm) or o.vertex_groups.new(name=forearm)).add([i], w, "ADD")
                n += 1
            print(f"[anim] {bone}: wrist {slide * 100:.1f} cm lower, {n} vertices back to {forearm}")

    # Parts: whole mesh islands (smart topology builds a body of separate pieces) that ride one bone rigidly,
    # optionally turned about a pivot first. An island is taken when every vertex of it lies inside the part's `box`
    # (rules as in a zone, all hard), so a piece is never split between bones. `turns` are (axis, degrees) about the
    # `pivot`, in the measuring space, applied in order (right-handed: about x, + tips up toward forward).
    for part in cfg.get("parts", []):
        turn = Quaternion()
        for axis, deg in part.get("turns", []):
            turn = Quaternion(Vector(axis).normalized(), math.radians(deg)) @ turn
        pivot = Vector(part.get("pivot", (0, 0, 0)))
        taken = 0
        for o in meshes:
            n = len(o.data.vertices)
            root = list(range(n))

            def find(a):
                while root[a] != a:
                    root[a] = root[root[a]]
                    a = root[a]
                return a

            for poly in o.data.polygons:
                r = find(poly.vertices[0])
                for vi in poly.vertices[1:]:
                    s = find(vi)
                    if s != r:
                        root[s] = r
            islands = {}
            for vi in range(n):
                islands.setdefault(find(vi), []).append(vi)
            bone = o.vertex_groups.get(part["bone"]) or o.vertex_groups.new(name=part["bone"])
            for idx in islands.values():
                gs = [to_measure(o.matrix_world @ o.data.vertices[vi].co) for vi in idx]
                if not all(zone_weight(g, [(*r[:3], 0) for r in part["box"]], 0) > 0 for g in gs):
                    continue
                for vi, g in zip(idx, gs):
                    v = o.data.vertices[vi]
                    for ge in v.groups:
                        ge.weight = 0.0
                    bone.add([vi], 1.0, "REPLACE")
                    v.co = o.matrix_world.inverted() @ to_world(pivot + turn @ (g - pivot))
                taken += len(idx)
        print(f"[anim] part on {part['bone']}: {taken} vertices")

    moved = 0
    prop_verts = {id(p): [] for p in cfg.get("props", [])}
    for o, i, c in cos:
        g = to_measure(c)
        for bone, zones in cfg.get("reweight", {}).items():
            w = max(zone_weight(g, z, cfg["blend"]) for z in zones)
            if w > 0:
                move_to(o, i, bone, w)
                moved += 1
        for prop in cfg.get("props", []):
            w = max(zone_weight(g, z, prop["blend"]) for z in prop["zones"])
            if w <= 0:
                continue
            move_to(o, i, prop["bone"], w)
            prop_verts[id(prop)].append((o, i, w))
            moved += 1
            if "turn" in prop:
                grip = Vector(prop["grip"])
                turn = Vector(prop["turn"][0]).rotation_difference(Vector(prop["turn"][1]))
                turned = grip + turn @ (g - grip)
                o.data.vertices[i].co = o.matrix_world.inverted() @ to_world(g.lerp(turned, w))
    # A held staff drawn too short: above the fist (`from`) the shaft up to the head's base (`base`) is stretched by
    # `lift`, and the head above it goes up as much and grows by `scale` about the shaft (heights in measuring space).
    for prop in cfg.get("props", []):
        if "lengthen" not in prop:
            continue
        y0, y1, lift, scale = (prop["lengthen"][key] for key in ("from", "base", "lift", "scale"))
        # And it curves away from the body above the fist by `lean` degrees (a shear outward along x), so its head
        # stands clear of the bearer's.
        lean = math.tan(math.radians(prop["lengthen"].get("lean", 0)))
        shaft = [to_measure(o.matrix_world @ o.data.vertices[i].co) for o, i, w in prop_verts[id(prop)]]
        shaft = [g for g in shaft if y0 <= g.y <= y1]
        ax = sum(g.x for g in shaft) / len(shaft)
        az = sum(g.z for g in shaft) / len(shaft)
        for o, i, w in prop_verts[id(prop)]:
            g = to_measure(o.matrix_world @ o.data.vertices[i].co)
            if g.y <= y0:
                continue
            if g.y <= y1:
                to = Vector((g.x, y0 + (g.y - y0) * (y1 + lift - y0) / (y1 - y0), g.z))
            else:
                # The head widens from its base over 6 cm, so the shaft does not step where it enters it.
                s = 1 + (scale - 1) * smooth((g.y - y1) / 0.06)
                to = Vector((ax + (g.x - ax) * s, y1 + lift + (g.y - y1) * scale, az + (g.z - az) * s))
            to.x += math.copysign(lean, ax) * (to.y - y0)
            o.data.vertices[i].co = o.matrix_world.inverted() @ to_world(g.lerp(to, w))
        print(f"[anim] {prop['bone']} prop: head {lift * 100:.0f} cm higher, {scale:.2f}x")
    for o in meshes:
        o.data.update()
    print(f"[anim] reweighted {moved} vertices")

# ---------- mirror ----------
# Flip every vertex across the armature's x = 0 plane and swap Left/Right vertex groups: the skeleton is symmetric
# at rest, so the mirrored mesh rides the opposite bones.

if cfg["mirror"]:
    for o in meshes:
        to_rig = rig.matrix_world.inverted() @ o.matrix_world
        flip = to_rig.inverted() @ Matrix.Diagonal((-1, 1, 1, 1)) @ to_rig
        o.data.transform(flip)
        o.data.flip_normals()
        o.data.update()
        for g in o.vertex_groups:
            if "Left" in g.name:
                g.name = g.name.replace("Left", "@R@")
            elif "Right" in g.name:
                g.name = g.name.replace("Right", "Left")
        for g in o.vertex_groups:
            g.name = g.name.replace("@R@", "Right")
    print("[anim] mirrored")

# ---------- materials ----------
# Only the colour texture is used (the client draws characters in its own cel look).

def colour_only(mat):
    if not mat.use_nodes:
        return
    for node in mat.node_tree.nodes:
        if node.type != "BSDF_PRINCIPLED":
            continue
        for inp in node.inputs:
            if inp.name not in ("Base Color", "Alpha"):
                for link in list(inp.links):
                    mat.node_tree.links.remove(link)
        node.inputs["Metallic"].default_value = 0.0


for mat in bpy.data.materials:
    colour_only(mat)

# ---------- clips ----------

hips = "Hips"
clips = {}
for name, (pattern, key, *_) in cfg["clips"].items():
    files = sorted(glob.glob(os.path.join(src_dir, pattern)))
    if not files:
        print(f"[anim] {name}: no file for {pattern}, skipped")
        continue
    objs, acts = import_glb(files[0])
    for o in objs:
        bpy.data.objects.remove(o)
    found = [a for a in acts if key is None or a.name == key]
    if not found:
        print(f"[anim] {name}: no clip {key} in {files[0]} ({', '.join(a.name for a in acts)}), skipped")
        continue
    act = found[0]
    for a in acts:
        if a is not act and a.users == 0:
            bpy.data.actions.remove(a)
    act.name = name
    act.use_fake_user = True
    clips[name] = act

# The clips' travel is the sim's job: the hips stay over the rest spot in x and z. A pose-bone location is in the
# bone's own space, where y runs up the bone (the hips bone points up), so x and z are the floor plane; 0 is rest.
# Some library clips start off to the side (a stance turned sideways), so the keys go to rest, not to the first key.
def clip_fcurves(act):
    if hasattr(act, "fcurves"):
        yield from act.fcurves
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for bag in strip.channelbags:
                yield from bag.fcurves


for name, act in clips.items():
    for fc in clip_fcurves(act):
        if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index in (0, 2):
            for k in fc.keyframe_points:
                k.co[1] = k.handle_left[1] = k.handle_right[1] = 0.0

# Per-clip corrections. A pose rotation is in the bone's rest frame, so a turn about a direction in armature space is
# carried into that frame first: q' = B⁻¹·R·B·q for the root. The lean turns the lowest spine bone about the body's
# side-to-side axis in its own rest frame (q' = R·q), so it bends with the pelvis however the clip turns it.
def quat_curves(act, bone):
    path = f'pose.bones["{bone}"].rotation_quaternion'
    curves = {fc.array_index: fc for fc in clip_fcurves(act) if fc.data_path == path}
    return [curves[i] for i in range(4)] if len(curves) == 4 else None


def rotate_keys(act, bone, rot_at, local_at=None):
    curves = quat_curves(act, bone)
    if not curves:
        print(f"[anim] {act.name}: no rotation keys on {bone}, not adjusted")
        return
    frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
    values = {f: Quaternion([fc.evaluate(f) for fc in curves]) for f in frames}
    for fc in curves:
        fc.keyframe_points.clear()
    for f in frames:
        q = values[f] @ local_at(f) if local_at else rot_at(f) @ values[f]
        for i, fc in enumerate(curves):
            fc.keyframe_points.insert(f, q[i], options={"FAST"})
    for fc in curves:
        fc.update()


def eased(keys, f):
    if f <= keys[0][0]:
        return keys[0][1]
    for (f0, v0), (f1, v1) in zip(keys, keys[1:]):
        if f <= f1:
            return v0 + (v1 - v0) * smooth((f - f0) / (f1 - f0))
    return keys[-1][1]


up = (rig.matrix_world.inverted().to_3x3() @ Vector((0, 0, 1))).normalized()
side = (rig.matrix_world.inverted().to_3x3() @ Vector((1, 0, 0))).normalized()
spine_base = next(b.name for b in rig.data.bones if b.parent and b.parent.name == hips and "Spine" in b.name)
# A bone named for the character's side (the model drawn mirrored has its sides' names swapped).
def bone_name(bone):
    if not cfg["mirror"]:
        return bone
    return bone.replace("Left", "@").replace("Right", "Left").replace("@", "Right")


for name, adj in cfg.get("adjust", {}).items():
    act = clips.get(name)
    if not act:
        continue
    rig.animation_data_create()
    if adj.get("loop"):
        # A locomotion cycle that loops without a hitch. Meshy's walk and run are keyed at 30 fps from 0.8 (at 24 fps)
        # to a last key that repeats the first: the keys move to start at 0 and are spread to end on a whole frame
        # (the export samples whole frames; a walk of 24.8 frames becomes 25), so the clip ends where it starts.
        curves = [fc for fc in clip_fcurves(act) if len(fc.keyframe_points)]
        first = min(fc.keyframe_points[0].co[0] for fc in curves)
        last = max(fc.keyframe_points[-1].co[0] for fc in curves)
        k = round(last - first) / (last - first)
        for fc in curves:
            for p in fc.keyframe_points:
                for co in (p.co, p.handle_left, p.handle_right):
                    co[0] = (co[0] - first) * k
            fc.update()
    if "yaw" in adj:
        b = rig.data.bones[hips].matrix_local.to_quaternion()
        turn = b.inverted() @ Quaternion(up, math.radians(adj["yaw"])) @ b
        rotate_keys(act, hips, lambda f: turn)
    if "lean" in adj:
        deg, keys = adj["lean"]
        axis = rig.data.bones[spine_base].matrix_local.to_quaternion().inverted() @ side
        rotate_keys(act, spine_base, lambda f: Quaternion(axis, math.radians(deg * eased(keys, f))))
    if "bend" in adj:
        # A held weapon tilted in its hand: the bone turns about an axis of its own (rest frame, q' = q·R) by this
        # many degrees, eased between the keys as in "lean". A prop rides its bone at one fixed angle, which a library
        # pose may hold too flat (a maul stuck out level in an idle) or drive through the floor (a slam's follow-through).
        # A list of them turns several bones (Cairn's Ram: the maul and the free arm).
        for bone, axis, deg, keys in adj["bend"] if isinstance(adj["bend"], list) else [adj["bend"]]:
            rotate_keys(act, bone, lambda f, a=axis, d=deg, k=keys: None,
                        lambda f, a=axis, d=deg, k=keys: Quaternion(a, math.radians(d * eased(k, f))))
    if adj.get("ground"):
        # The game draws the jump's arc itself: the hips do not rise above standing (location y up the hips bone,
        # 0 = rest), so the crouch before and after stays and the clip's own leap goes.
        for fc in clip_fcurves(act):
            if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index == 1:
                for k in fc.keyframe_points:
                    over = max(0.0, k.co[1])
                    k.co[1] -= over
                    k.handle_left[1] -= over
                    k.handle_right[1] -= over
    if "arms" in adj:
        # Arms that swing less: each arm bone's key goes from its pose toward the clip's mean pose, keeping this
        # share of the swing per side ({"Left": 0.3, "Right": 0.5}), so a carried shield stays at the side.
        for arm_side, keep in adj["arms"].items():
            for part in ("Shoulder", "Arm", "ForeArm", "Hand"):
                curves = quat_curves(act, bone_name(f"{arm_side}{part}"))
                if not curves:
                    continue
                frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
                values = [Quaternion([fc.evaluate(f) for fc in curves]) for f in frames]
                mean = Quaternion((0, 0, 0, 0))
                for q in values:
                    mean += q if q.dot(values[0]) >= 0 else -q
                mean.normalize()
                for fc in curves:
                    fc.keyframe_points.clear()
                for f, q in zip(frames, values):
                    q = mean.slerp(q if q.dot(mean) >= 0 else -q, keep)
                    for i, fc in enumerate(curves):
                        fc.keyframe_points.insert(f, q[i], options={"FAST"})
                for fc in curves:
                    fc.update()
    if "hold" in adj:
        # An arm kept near its pose in the idle's first frame, with this share of the clip's own motion ({"Left":
        # 0.3}): the shoulder, upper arm and forearm turn from the idle's pose toward the clip's by `keep`. For the arm
        # that carries a long prop through a library cast that swings both arms (Pyra's staff hand came up beside her
        # face, the orb across it); the hand is left to "staff".
        ref = clips["idle"]
        f_ref = ref.frame_range[0]
        for arm_side, keep in adj["hold"].items():
            for part in ("Shoulder", "Arm", "ForeArm"):
                bone = bone_name(f"{arm_side}{part}")
                curves, ref_curves = quat_curves(act, bone), quat_curves(ref, bone)
                if not curves or not ref_curves:
                    continue
                rest = Quaternion([fc.evaluate(f_ref) for fc in ref_curves])
                frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
                values = [Quaternion([fc.evaluate(f) for fc in curves]) for f in frames]
                for fc in curves:
                    fc.keyframe_points.clear()
                for f, q in zip(frames, values):
                    q = rest.slerp(q if q.dot(rest) >= 0 else -q, keep)
                    for i, fc in enumerate(curves):
                        fc.keyframe_points.insert(f, q[i], options={"FAST"})
                for fc in curves:
                    fc.update()
    if "twist" in adj:
        # More (or less) chest turn with the stride, in phase with the feet: degrees at the longest stride. Positive
        # turns the chest against the legs (the shoulder opposite the leading foot comes forward), negative with them,
        # for every model, mirrored or not: the stride is read off the skeleton's own feet (where they are, not which
        # side of the character they carry), and the turn goes on the middle spine bone.
        saved = (rig.animation_data.action, getattr(rig.animation_data, "action_slot", None))
        rig.animation_data.action = act
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
        curves = quat_curves(act, "Spine01")
        frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
        lead = {}
        for f in frames:
            bpy.context.scene.frame_set(int(f))
            bpy.context.view_layer.update()
            pb = rig.pose.bones
            fwd = lambda b: -(rig.matrix_world @ pb[b].head).y
            lead[f] = fwd("LeftFoot") - fwd("RightFoot")
        span = max(abs(v) for v in lead.values()) or 1.0
        rig.animation_data.action = saved[0]
        axis = rig.data.bones["Spine01"].matrix_local.to_quaternion().inverted() @ up
        rotate_keys(act, "Spine01", lambda f: Quaternion(axis, math.radians(adj["twist"] * lead[f] / span)))
    if "ease" in adj:
        # A one-shot drawn from a stance far from the idle (Meshy's mage casts start and end turned sideways, the orb
        # held out): every bone turns from the idle's first pose over the window's first `n_in` frames and back to it
        # over the last `n_out`, so the clip neither pops in nor out. The hips' height is left to `plant`.
        n_in, n_out = adj["ease"]
        w0, w1 = cfg["clips"][name][2]
        ref = clips["idle"]
        f_ref = ref.frame_range[0]
        for pb in rig.pose.bones:
            curves, ref_curves = quat_curves(act, pb.name), quat_curves(ref, pb.name)
            if not curves or not ref_curves:
                continue
            rest = Quaternion([fc.evaluate(f_ref) for fc in ref_curves])
            frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
            values = [Quaternion([fc.evaluate(f) for fc in curves]) for f in frames]
            for fc in curves:
                fc.keyframe_points.clear()
            for f, q in zip(frames, values):
                w = min(smooth((f - w0) / n_in) if n_in else 1.0, smooth((w1 - f) / n_out) if n_out else 1.0)
                q = rest.slerp(q if q.dot(rest) >= 0 else -q, w)
                for i, fc in enumerate(curves):
                    fc.keyframe_points.insert(f, q[i], options={"FAST"})
            for fc in curves:
                fc.update()
    if "drop" in adj:
        # A clip drawn with the feet off the floor: the hips go down by this much (in the rig as imported; the model
        # is scaled to its height after, so check the result with clip_review.py).
        local = adj["drop"] / (rig.matrix_world.to_3x3() @ Vector((0, 1, 0))).length
        for fc in clip_fcurves(act):
            if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index == 1:
                for k in fc.keyframe_points:
                    k.co[1] -= local
                    k.handle_left[1] -= local
                    k.handle_right[1] -= local
    if "staff" in adj:
        # A long held prop kept standing as it does in the idle: each key turns the hand (the least turn, about the
        # wrist) by this share of the way from where the clip points the prop back to the idle's first frame's
        # direction, so a staff stays upright however the arm swings; the hand still goes where the arm takes it.
        bone, share, *rest = adj["staff"]
        # The wrist only bends so far: a hand turned more than `limit` degrees from its rest pose is brought back to it
        # along the same turn, and the prop leans with the arm instead. Without it a raised or thrust arm kept the
        # staff upright by folding the hand back 110-130 degrees, and the arm looked broken (Pyra's fireball, meteor
        # and nova; the library's own hand flicks add to it).
        limit = math.radians(rest[0]) if rest else math.pi

        def bent(q):
            return min(q.angle, 2 * math.pi - q.angle)

        pb = rig.pose.bones[bone_name(bone)]
        saved = (rig.animation_data.action, getattr(rig.animation_data, "action_slot", None))

        def posed(a, f):
            rig.animation_data.action = a
            if a.slots:
                rig.animation_data.action_slot = a.slots[0]
            bpy.context.scene.frame_set(int(f))
            bpy.context.view_layer.update()
            return pb.matrix.to_quaternion(), pb.matrix_basis.to_quaternion()

        # The direction to keep: as in the idle's first frame, or (a fourth item "rest") as drawn in the reference,
        # for a prop that hangs straight down at rest (Phalena's lantern) and that the idle turns aside.
        if len(rest) > 1 and rest[1] == "rest":
            axis = pb.bone.matrix_local.to_quaternion().inverted() @ up
        else:
            axis = posed(clips["idle"], clips["idle"].frame_range[0])[0].inverted() @ up
        curves = quat_curves(act, pb.name)
        frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
        turns = {}
        worst = [0.0, 0.0]
        for f in frames:
            world, basis = posed(act, f)
            parent = world @ basis.inverted()
            fix = Quaternion().slerp((world @ axis).rotation_difference(up), share)
            hand = parent.inverted() @ fix @ parent @ basis
            if hand.w < 0:
                hand.negate()
            if bent(hand) > limit:
                hand = Quaternion().slerp(hand, limit / bent(hand))
            worst = [max(worst[0], bent(parent.inverted() @ fix @ parent @ basis)), max(worst[1], bent(hand))]
            turns[f] = hand @ basis.inverted()
        if rest:
            print(f"[anim] {act.name}: staff wrist at most {math.degrees(worst[0]):.0f} -> {math.degrees(worst[1]):.0f} deg")
        rig.animation_data.action = saved[0]
        rotate_keys(act, pb.name, lambda f: turns[f])
    if "settle" in adj:
        # A one-shot that ends far from the idle pops back when the animator fades out: over the window's last
        # `settle` frames every bone's rotation and the hips' height ease (smoothstep) to the idle's first frame.
        idle = clips["idle"]
        i0 = idle.frame_range[0]
        end = cfg["clips"][name][2][1] if len(cfg["clips"][name]) > 2 else act.frame_range[1]
        start = end - adj["settle"]
        for pb in rig.pose.bones:
            curves, rest = quat_curves(act, pb.name), quat_curves(idle, pb.name)
            if curves and rest:
                to = Quaternion([fc.evaluate(i0) for fc in rest])
                frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points} | set(range(int(start) + 1, int(end) + 1)))
                values = [Quaternion([fc.evaluate(f) for fc in curves]) for f in frames]
                for fc in curves:
                    fc.keyframe_points.clear()
                for f, q in zip(frames, values):
                    if f > start:
                        q = q.slerp(to if to.dot(q) >= 0 else -to, smooth((f - start) / adj["settle"]))
                    for i, fc in enumerate(curves):
                        fc.keyframe_points.insert(f, q[i], options={"FAST"})
                for fc in curves:
                    fc.update()
        path = f'pose.bones["{hips}"].location'
        to_y = next(fc.evaluate(i0) for fc in clip_fcurves(idle) if fc.data_path == path and fc.array_index == 1)
        for fc in clip_fcurves(act):
            if fc.data_path == path and fc.array_index == 1:
                for k in fc.keyframe_points:
                    if k.co[0] > start:
                        w = smooth((k.co[0] - start) / adj["settle"])
                        k.co[1] = k.handle_left[1] = k.handle_right[1] = k.co[1] + (to_y - k.co[1]) * w
    if "plant" in adj:
        # Feet on the floor frame by frame: each frame the hips go down (or up, if a foot sinks) by the lower sole's
        # height above the floor (the rest mesh's lowest point), at most `plant` (in the rig as imported, like
        # `drop`). For a walk drawn with the planted foot afloat by a varying amount; a cap below the flight keeps a
        # run's jump between strides. It goes last: a settle's eased hips height or a hand's turn moves the soles.
        cap = adj["plant"]
        feet = {n for n in ("LeftFoot", "LeftToeBase", "RightFoot", "RightToeBase")}
        soles = []
        for o in meshes:
            names = {g.index for g in o.vertex_groups if g.name in feet}
            soles.append((o, [v.index for v in o.data.vertices if sum(g.weight for g in v.groups if g.group in names) > 0.5]))
        floor = min((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)
        rig.animation_data.action = act
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
        loc = [fc for fc in clip_fcurves(act) if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index == 1]
        unit = (rig.matrix_world.to_3x3() @ Vector((0, 1, 0))).length
        lower = {}
        for f in sorted({k.co[0] for fc in loc for k in fc.keyframe_points}):
            scene.frame_set(int(f), subframe=f - int(f))
            dg = bpy.context.evaluated_depsgraph_get()
            low = math.inf
            for o, ids in soles:
                ev = o.evaluated_get(dg)
                me = ev.to_mesh()
                low = min([low] + [(ev.matrix_world @ me.vertices[i].co).z for i in ids])
                ev.to_mesh_clear()
            lower[f] = min(low - floor, cap) / unit
        rig.animation_data.action = None
        for fc in loc:
            values = {f: fc.evaluate(f) for f in lower}
            fc.keyframe_points.clear()
            for f, v in values.items():
                fc.keyframe_points.insert(f, v - lower[f], options={"FAST"})
            fc.update()
    print(f"[anim] {name}: adjusted {adj}")

# Props kept upright in a clip: the bone's turn from rest to that clip's first frame is undone on the prop's rest
# vertices (about the bone's head), so the pose turns them back to how they stand in the reference. The helper bones
# are not made yet: a prop on one is measured on its parent, whose rest and pose it copies.
helper_parent = {h["name"]: h["parent"] for h in cfg.get("helpers", []) + cfg.get("carry", [])}
for prop in cfg.get("props", []):
    act = clips.get(prop.get("upright", ""))
    if not act:
        continue
    rig.animation_data_create()
    rig.animation_data.action = act
    if act.slots:
        rig.animation_data.action_slot = act.slots[0]
    scene.frame_set(int(act.frame_range[0]))
    bpy.context.view_layer.update()
    pb = rig.pose.bones[bone_name(helper_parent.get(prop["bone"], prop["bone"]))]
    posed = rig.matrix_world @ pb.matrix
    rest_m = rig.matrix_world @ pb.bone.matrix_local
    back = (posed.to_quaternion() @ rest_m.to_quaternion().inverted()).inverted()
    head = rest_m.to_translation()
    for o, i, w in prop_verts[id(prop)]:
        v = o.data.vertices[i]
        c = o.matrix_world @ v.co
        v.co = o.matrix_world.inverted() @ c.lerp(head + back @ (c - head), w)
    for o in meshes:
        o.data.update()
    rig.animation_data.action = None
    print(f"[anim] {prop['bone']} prop upright in {prop['upright']}")

# ---------- helpers and carried props ----------
# Helper bones copy their parent's rest (a child at the same head, tail and roll), so they move with it untouched.
# Carried props are placed in the rest pose (directly, or from a posed clip frame mapped back through the parent's
# pose) and weighted fully to their helper. Then every clip keys each helper's scale: 1 where it is shown, 0 elsewhere,
# constant over the window.

helpers = cfg.get("helpers", []) + cfg.get("carry", [])
carried = []
if helpers:
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for h in helpers:
        p = rig.data.edit_bones[bone_name(h["parent"])]
        b = rig.data.edit_bones.new(h["name"])
        b.head, b.tail, b.roll = p.head.copy(), p.tail.copy(), p.roll
        b.parent = p
        b.use_deform = True
    bpy.ops.object.mode_set(mode="OBJECT")

    def palm(bone):
        # A hand's length (9 cm at the rig's size) past the wrist, along the bone, as in `attach`.
        pb = rig.pose.bones[bone_name(bone)]
        wrist = rig.matrix_world @ pb.head
        return wrist + (rig.matrix_world @ pb.tail - wrist).normalized() * 0.09

    def pose_at(name, f):
        act = clips[name]
        rig.animation_data.action = act
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
        scene.frame_set(int(f))
        bpy.context.view_layer.update()

    def from_measure(d):
        return Vector((d[0], -d[2], d[1])).normalized()

    rig.animation_data_create()
    # Each file is imported and decimated once; a second copy of it shares its material and texture.
    sources = {}
    for c in cfg.get("carry", []):
        if c["file"] not in sources:
            objs, _ = import_glb(os.path.join(src_dir, c["file"]))
            parts = [o for o in objs if o.type == "MESH"]
            # Every mesh of the file, unparented with its world transform kept, then joined into one before decimating.
            worlds = [o.matrix_world.copy() for o in parts]
            for o, world in zip(parts, worlds):
                o.parent = None
                o.matrix_world = world
            for o in objs:
                if o not in parts:
                    bpy.data.objects.remove(o)
            src = parts[0]
            bpy.ops.object.select_all(action="DESELECT")
            for o in parts:
                o.select_set(True)
            bpy.context.view_layer.objects.active = src
            if len(parts) > 1:
                bpy.ops.object.join()
                bpy.ops.object.select_all(action="DESELECT")
                src.select_set(True)
            tris = sum(len(f.vertices) - 2 for f in src.data.polygons)
            if c.get("tris") and tris > c["tris"]:
                mod = src.modifiers.new("decimate", "DECIMATE")
                mod.ratio = c["tris"] / tris
                bpy.ops.object.modifier_apply(modifier=mod.name)
            for slot in src.material_slots:
                if not slot.material or not slot.material.use_nodes:
                    continue
                colour_only(slot.material)
                for node in slot.material.node_tree.nodes:
                    if node.type == "TEX_IMAGE" and node.image and node.image.size[0] > c["texture"]:
                        node.image.scale(c["texture"], c["texture"])
            sources[c["file"]] = src
        src = sources[c["file"]]
        piece = src.copy()
        piece.data = src.data.copy()
        scene.collection.objects.link(piece)
        fs = [piece.matrix_world @ v.co for v in piece.data.vertices]
        if c.get("tip", 1) < 0:
            # The tip at -x in the file: a half turn about z puts it at +x and keeps the top up.
            fs = [Vector((-f.x, -f.y, f.z)) for f in fs]
        x0, x1 = min(f.x for f in fs), max(f.x for f in fs)
        mid_y = (min(f.y for f in fs) + max(f.y for f in fs)) / 2
        mid_z = (min(f.z for f in fs) + max(f.z for f in fs)) / 2
        ax = x0 + c["anchor"] * (x1 - x0)
        s = c["length"] / measure_k / (x1 - x0)
        if "at" in c:
            point = to_world(Vector(c["at"]["point"]))
            d, u = from_measure(c["at"]["dir"]), from_measure(c["at"]["up"])
            to_rest = Matrix.Identity(4)
        else:
            hold = c["hold"]
            pose_at(hold["clip"], hold["frame"])
            point = palm(c["parent"])
            d = from_measure(hold["dir"]) if "dir" in hold else (palm(hold["toward"]) - point).normalized()
            u = from_measure(hold["up"])
            pb = rig.pose.bones[bone_name(c["parent"])]
            # Posed world -> rest world for anything riding the parent bone.
            to_rest = (rig.matrix_world @ pb.bone.matrix_local) @ (rig.matrix_world @ pb.matrix).inverted()
        u = (u - d * u.dot(d)).normalized()
        y = u.cross(d)
        for v, f in zip(piece.data.vertices, fs):
            w = point + s * ((f.x - ax) * d + (f.y - mid_y) * y + (f.z - mid_z) * u)
            v.co = to_rest @ w
        piece.matrix_world = Matrix.Identity(4)
        piece.vertex_groups.clear()
        piece.vertex_groups.new(name=c["name"]).add(list(range(len(piece.data.vertices))), 1.0, "REPLACE")
        piece.data.update()
        carried.append(piece)
        tris = sum(len(f.vertices) - 2 for f in piece.data.polygons)
        print(f"[anim] carried {c['file']} on {c['name']} ({c['parent']}), {tris} triangles")
    rig.animation_data.action = None
    for src in sources.values():
        bpy.data.objects.remove(src)
    if carried:
        bpy.ops.object.select_all(action="DESELECT")
        for o in carried:
            o.select_set(True)
        bpy.context.view_layer.objects.active = carried[0]
        if len(carried) > 1:
            bpy.ops.object.join()
        carried = [carried[0]]
        props_mesh = carried[0]
        props_mesh.name = "carried"
        props_mesh.parent = rig
        props_mesh.matrix_parent_inverse = rig.matrix_world.inverted()
        props_mesh.modifiers.new("armature", "ARMATURE").object = rig

    for name, act in clips.items():
        rig.animation_data.action = act
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
        window = cfg["clips"][name][2] if len(cfg["clips"][name]) > 2 else act.frame_range
        for h in helpers:
            on = name in h["shown"] if "shown" in h else name not in h.get("hidden", [])
            pb = rig.pose.bones[h["name"]]
            pb.scale = (1.0, 1.0, 1.0) if on else (0.0, 0.0, 0.0)
            for f in (window[0], window[1]):
                pb.keyframe_insert("scale", frame=f)
        for fc in clip_fcurves(act):
            if fc.data_path.endswith(".scale") and any(f'"{h["name"]}"' in fc.data_path for h in helpers):
                for kp in fc.keyframe_points:
                    kp.interpolation = "CONSTANT"
    rig.animation_data.action = None
    print(f"[anim] helpers: {', '.join(h['name'] for h in helpers)}")

# Each clip goes on its own NLA track: the exporter writes one glTF animation per track, named after it. Tracks the
# importer left (the rig's own rest clip) go first.
rig.animation_data_create()
for t in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(t)
for name, act in clips.items():
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    start = int(act.frame_range[0])
    strip = track.strips.new(name, start, act)
    window = cfg["clips"][name][2] if len(cfg["clips"][name]) > 2 else None
    if window:
        strip.action_frame_start, strip.action_frame_end = window
        strip.frame_start, strip.frame_end = 0, window[1] - window[0]
    if hasattr(strip, "action_slot") and act.slots:
        strip.action_slot = act.slots[0]
    track.mute = False
rig.animation_data.action = None
print("[anim] clips:", ", ".join(f"{t.name} {t.strips[0].frame_end - t.strips[0].frame_start:.0f}f" for t in rig.animation_data.nla_tracks))

# ---------- size ----------
# Scale the armature object (the mesh rides it) so the model stands `height` tall with its feet on the ground.

bpy.context.view_layer.update()
# The top is the body's: a held prop (a staff taller than its bearer) does not count.
held = {(o.name, i) for vs in (prop_verts.values() if "prop_verts" in globals() else []) for o, i, w in vs if w > 0.5}
zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
tops = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices if (o.name, v.index) not in held]
lo, hi = min(zs), max(tops)
k = cfg["height"] / (hi - lo)
rig.scale = [s * k for s in rig.scale]
rig.location.z -= lo * k
bpy.context.view_layer.update()
print(f"[anim] height {hi - lo:.2f} -> {cfg['height']:.2f}")

for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > cfg["texture"]:
        img.scale(cfg["texture"], cfg["texture"])

# ---------- export ----------

bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
for o in meshes + carried:
    o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_skins=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_force_sampling=True,
    export_image_format="JPEG",
    export_extras=True,
)
print(f"[anim] exported {out}")
