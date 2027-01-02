# Turns a character rigged in Tripo (its "Mixamo" skeleton preset) into the game's humanoid rig: the bones named as
# Meshy's (ADR 0008), so the animator, the ragdoll and anim_import.py's clip handling take it as they take a Meshy rig.
#
#   blender -b --factory-startup --python tools/blender/tripo_rig.py -- <champion> <tripo.glb> <out.glb>
#
# Input: art-source/characters/<champion>/tripo/*.glb, Tripo's export with the Mixamo preset (git-ignored like every
# source mesh). Output: a rigged GLB, no clips, in the space anim_import.py builds in (z up and facing -y in Blender,
# +z forward in glTF; feet on the floor at the origin; `height` meters tall).
#
# Steps:
#   1. Tripo writes every face with vertices of its own: the faces are welded where they meet (weights, smoothing and
#      decimation need a connected surface; UV seams stay, they are per face corner).
#   2. `cut` deletes whole faces: what image-to-3D added that the reference does not have (Hystrix's tail).
#      `cut_pieces` deletes whole connected pieces by a joint: a prop modelled in a fist (Trill's fork).
#   3. Reweight. The auto-rig spreads the arm and leg bones far past the limbs, onto whatever is near: Hystrix's crown of
#      quills rode his arms and tore open when they rose, and his snout rode the chest. A limb bone keeps its weight
#      only within a capsule round its own segments (`limbs`, radii in meters at the final size, fading between the
#      inner and the outer radius); what it loses goes to the spine chain, by height along it (each bone's share a tent
#      centred on its segment, so the bend is spread smoothly). Inside `head` (an ellipsoid round the Head joint) the
#      chain takes over outright, and the face rides the Head bone alone.
#   3b. `helpers` (optional): bones of the champion's own over a region of the body, which the view drives (Chanchu's
#      throat pouch, swollen while his mouth is full).
#   3c. `mouth` (optional): a mouth that opens, where Tripo sculpted only its line: what is below the line rides a
#      `Jaw` bone hinged at the corners, and a dark strip along the line, its top on the head and its bottom on the
#      jaw, opens as the jaw drops, over the skin stretched behind it.
#   4. Rename the bones (Mixamo -> Meshy), fold the toe ends into the toes (the head top and the finger tips stay,
#      unweighted), add `headfront` (the point the ragdoll turns the face toward), keep the fingers (an open palm is a
#      pose the Meshy rig could not make).
#   5. Scale to `height` with the feet at the origin, shrink the texture to `texture`, keep only the colour.
#   6. Put the skeleton in the units of Meshy's builds: an Armature node scaled 0.01 over bones a hundred times larger.
# `props`: a prop made on its own (its `<prop>_tripo.glb` beside the body) put where a cut piece was, along that piece's
# long axis through the fist, on a bone of its own that carries it alone, joined into the body, its colour map laid in
# a strip under the body's so the model keeps one material (Trill's Fork). A colour map Tripo put behind a Mix node (a
# base colour factor of 0.8) is wired straight into Base Color.

import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import intersect_point_line

CONFIGS = {
    "varga": {
        # Keep the four-view mesh intact (19,295 triangles); the face and coat trim are important.
        "height": 2.32, "texture": 1024,
        "limbs": {
            "clavicle": (0.065, 0.115), "upper_arm": (0.075, 0.125),
            "forearm": (0.065, 0.105), "hand": (0.090, 0.135),
            "thigh": (0.13, 0.32), "shin": (0.085, 0.135), "foot": (0.09, 0.14),
        },
        "head": {"up": 0.09, "ahead": 0.015, "radii": (0.16, 0.18, 0.19), "blend": 0.045},
        "fingers": True, "pass_on": True, "claim": ["ForeArm", "Hand"],
    },
    "grakk": {
        # Keep the 16,355 Smart Mesh triangles, including the face and legion armour.
        "height": 2.40, "texture": 1024,
        "limbs": {
            "clavicle": (0.085, 0.16), "upper_arm": (0.105, 0.175),
            "forearm": (0.087, 0.15), "hand": (0.10, 0.145),
            "thigh": (0.16, 0.36), "shin": (0.10, 0.155), "foot": (0.11, 0.17),
        },
        "head": {"up": 0.18, "ahead": 0.012, "radii": (0.22, 0.39, 0.22), "blend": 0.05},
        "fingers": True, "pass_on": True, "claim": ["ForeArm", "Hand"],
        "props": [
            {"src": "axe_tripo.glb", "bone": "Axe", "parent": "RightHand",
             "place": {"upright": True, "length": 1.17, "grip": (0.0, 0.36, 0.0),
                       "tilt": 85, "top": "back", "palm": 0.021, "back": 0.008}, "atlas": 256},
            {"src": "shield_tripo.glb", "bone": "Shield", "parent": "LeftHand",
             "place": {"upright": True, "length": 1.10, "grip": (0.0, 0.50, -0.065),
                       "tilt": 85, "top": "back", "palm": 0.020, "back": 0.008}, "atlas": 384},
        ],
    },
    "pyra": {
        # Keep all 16,427 body triangles: decimating the lips and gold trim was the problem with her old build.
        "height": 2.32, "texture": 1024,
        "limbs": {
            "clavicle": (0.065, 0.115), "upper_arm": (0.080, 0.13),
            "forearm": (0.065, 0.105), "hand": (0.09, 0.135),
            "thigh": (0.13, 0.36), "shin": (0.085, 0.13), "foot": (0.09, 0.13),
        },
        "head": {"up": 0.075, "ahead": -0.035, "radii": (0.18, 0.21, 0.21), "blend": 0.07},
        "fingers": True, "pass_on": True, "claim": ["ForeArm", "Hand"],
        # Separate 1,964-triangle staff. The source stands upright on +z, the grip just below midpoint.
        "props": [{
            "src": "staff_tripo.glb", "bone": "Staff", "parent": "LeftHand",
            "place": {"upright": True, "length": 2.20, "grip": (0.0, 0.47, 0.0),
                      "tilt": 85, "top": "back", "palm": 0.014, "back": 0.018},
            "atlas": 256,
        }],
    },
    "solara": {
        "height": 2.2, "texture": 1024, "tris": 18000,
        "keep_face": {"ahead": 0.07, "factor": 1.0},
        "claim": ["ForeArm", "Hand"],
        "limbs": {
            "clavicle": (0.09, 0.14), "upper_arm": (0.13, 0.175),
            "forearm": (0.135, 0.17), "hand": (0.13, 0.18),
            "thigh": (0.145, 0.34), "shin": (0.115, 0.17), "foot": (0.12, 0.18),
        },
        "head": {"up": 0.085, "ahead": 0.025, "radii": (0.16, 0.17, 0.17), "blend": 0.035},
    },
    "lune": {
        "claim": ["ForeArm", "Hand"],
        "height": 2.32,
        "texture": 1024,
        "tris": 14000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            "clavicle": (0.07, 0.11),
            "upper_arm": (0.075, 0.105),
            "forearm": (0.07, 0.10),
            "hand": (0.10, 0.14),
            "thigh": (0.13, 0.40),
            "shin": (0.08, 0.12),
            "foot": (0.08, 0.12),
        },
        "head": {"up": 0.10, "ahead": 0.02, "radii": (0.15, 0.17, 0.19), "blend": 0.05},
    },
    "efua": {
        # Her halo of ebony stakes stands 0.23 over the top-knot: the knot at 2.32, as tall as the tallest of the roster.
        "height": 2.55,
        "texture": 1024,
        # Tripo's 35 k, collapsed to the budget; the face (the white lids, the winged liner) spared.
        "tris": 14000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            "clavicle": (0.07, 0.11),
            "upper_arm": (0.075, 0.105),
            "forearm": (0.07, 0.10),
            "hand": (0.10, 0.14),
            "thigh": (0.13, 0.40),
            "shin": (0.08, 0.12),
            "foot": (0.08, 0.12),
        },
        "head": {"up": 0.10, "ahead": 0.02, "radii": (0.15, 0.17, 0.19), "blend": 0.05},
        # Tripo hung the masks at her belt and their cords on the thighs: they ride the hips whole, with a share on
        # the thigh of their side, so they swing a little with the stride without bending. The belt's cord rides
        # the hips alone. x across, ahead, up from the Hips joint.
        "rigid": [
            {"name": "belt", "lo": (-0.3, -0.3, -0.1), "hi": (0.3, 0.3, 0.15), "bones": {"Hips": 1.0}},
            {"name": "masks left", "lo": (0.0, -0.3, -0.3), "hi": (0.32, 0.3, 0.12), "bones": {"Hips": 0.8, "LeftUpLeg": 0.2}},
            {"name": "masks right", "lo": (-0.32, -0.3, -0.3), "hi": (0.0, 0.3, 0.12), "bones": {"Hips": 0.8, "RightUpLeg": 0.2}},
        ],
        # Her eight braids, straight ebony spikes fanned out behind her from the back of the head down to her hands:
        # a chain of three links each, swung by the client after the clips (render/Braids.ts).
        "braids": {"top": 0.25, "below": 0.5, "reach": 1.3, "links": 3},
        # The mask in her left palm, the Spirit's home (the concept's; Tripo left it out of the A-pose): a copy of the
        # front left mask at her belt, larger, on `SpiritMask`.
        "copies": [{"name": "spirit mask", "near": (0.135, 0.145, -0.14), "scale": 1.4, "parent": "LeftHand", "bone": "SpiritMask", "palm": 0.015, "along": 0.02}],
    },
    "borza": {
        # The fox-fur cap stands 0.15 over her head.
        "height": 2.35,
        "texture": 1024,
        # Tripo's 33 k, collapsed to the budget; the face (the soot stripe, the eyes) spared.
        "tris": 13000,
        "keep_face": {"ahead": 0.11, "factor": 0.7},
        # The cap has two fox tails: one over her left shoulder to the chest (the portrait's) and one down her back,
        # from under the cap's right side. The one down the back is a piece of its own, wholly behind the Head joint:
        # it goes (the owner's call), and the cap reads as the portrait's.
        "cut_pieces": [{"near": "Head", "radius": 0.4, "above": 0.1, "behind": 0.05}],
        # The tail lay on the back of the fur collar, and Tripo painted the fox's orange there: painted cream again.
        "repaint": [{"name": "collar", "lo": (-0.26, -0.32, -0.26), "hi": (0.0, -0.06, 0.0), "off": 0.07, "sat": 0.36, "hue": 25}],
        # Tripo hung the iron traps and the quiver at her belt on the thighs, and the horn on her chest partly on the
        # arms: each rides its bones whole (x across, ahead, up from the Hips joint), the traps and the quiver with a
        # share on the thigh beside them, so they swing a little with the stride without bending. The quiver's box
        # reaches out to the bolts' fletchings, which stick out 0.44 m to her right, beside the forearm.
        "rigid": [
            {"name": "quiver", "lo": (-0.46, -0.32, -0.34), "hi": (-0.10, 0.17, 0.15), "bones": {"Hips": 0.75, "RightUpLeg": 0.25}},
            {"name": "front trap", "lo": (0.06, 0.06, -0.34), "hi": (0.40, 0.34, 0.01), "bones": {"Hips": 0.7, "LeftUpLeg": 0.3}},
            {"name": "back trap", "lo": (0.0, -0.33, -0.30), "hi": (0.33, -0.12, 0.05), "bones": {"Hips": 0.75, "LeftUpLeg": 0.25}},
            {"name": "horn", "lo": (-0.25, 0.15, 0.16), "hi": (0.31, 0.37, 0.47), "bones": {"Spine1": 1.0}},
        ],
        # Her crossbow (art-source/characters/borza/tripo/crossbow_tripo.glb, made on its own), decimated to a prop's
        # budget and laid in her right fist by the knuckles, held at the wrist of the stock just behind the trigger,
        # overhand (the back of the hand on top), the stock's front out of the pinky side of the fist, tipped 60
        # degrees off square: held level ahead, the forearm runs in line with the stock from the elbow at her side,
        # so the wrist stays straight; held up on her shoulder, likewise. Underhand (the stock on the palm) it asked
        # some 145 degrees of the forearm's twist, which this rig has no bone to take: the wrist looked broken. On a
        # bone of its own (its z the crossbow's top); its colour map in a strip under the body's.
        "props": [
            {
                "src": "crossbow_tripo.glb",
                "bone": "Crossbow",
                "parent": "RightHand",
                "tris": 1800,
                "place": {"length": 0.8, "grip": (0.0, -0.31, 0.115), "tilt": -60, "top": "back", "palm": 0.03, "back": 0.0},
                "atlas": 256,
            }
        ],
        "limbs": {
            # Tripo hung the shaggy fur collar on the clavicles and the upper arms, down to the middle of the chest
            # and the shoulder blades: the clavicle keeps only the shoulder, the collar goes to the chest.
            "clavicle": (0.07, 0.11),
            # The sleeve is 0.08-0.12 from the arm's line; the cream cuffs at the elbow and the leather bracers stand
            # out to 0.11.
            "upper_arm": (0.10, 0.14),
            "forearm": (0.11, 0.15),
            "hand": (0.12, 0.16),
            # The coat's skirt hangs to above the knee, 0.12-0.30 from the thigh's line, slit in front and at the
            # sides: it keeps part of the thigh, less the further out, as Jana's cape does, so a stride carries it.
            "thigh": (0.13, 0.34),
            "shin": (0.09, 0.13),
            "foot": (0.09, 0.13),
        },
        # The cap rides the head, its brim behind included; the fur collar behind the neck does not.
        "head": {"up": 0.13, "ahead": -0.02, "radii": (0.21, 0.21, 0.22), "blend": 0.05},
    },
    "quill": {
        "height": 2.3,
        "texture": 1024,
        # The tail Tripo gave him (a beaver's paddle, a rod at hip height straight back): every face whose corners
        # are all behind the hips by more than `behind`, within `half_width` of the middle and `band` of the hips'
        # height. Meters at the final size.
        "cut": [{"behind": 0.22, "half_width": 0.12, "band": (-0.25, 0.25)}],
        # Inner and outer radius about each limb segment, meters at the final size. The upper arm carries the
        # pauldron on his left shoulder, which sits further out than the arm.
        "limbs": {
            "clavicle": (0.10, 0.16),
            "upper_arm": (0.20, 0.27),
            "forearm": (0.14, 0.19),
            "hand": (0.16, 0.22),
            "thigh": (0.24, 0.32),
            "shin": (0.17, 0.23),
            "foot": (0.15, 0.20),
        },
        # The head: an ellipsoid about a point `up` above the Head joint and `ahead` in front of it, with these radii
        # (x across, y front-back, z up); within `inner` of its surface everything rides the Head bone alone, fading
        # to the chain over `blend` outside. The jaw and the snout are inside.
        "head": {"up": 0.10, "ahead": 0.12, "radii": (0.24, 0.30, 0.26), "blend": 0.10},
    },
    "feint": {
        "height": 2.3,
        "texture": 1024,
        # Tripo's 32 k, collapsed: up to six of her stand on the field at once (her Double, the Hall of Mirrors).
        "tris": 12000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            # Her feather mantle lies over the shoulders, 0.08-0.30 from the upper arm's line, and Tripo hung it on the
            # arms down to the chest: it tore into spikes when they rose. Her arms are thin (0.03-0.07): the capsules
            # hold the arm, the mantle goes to the chest.
            "clavicle": (0.08, 0.13),
            "upper_arm": (0.075, 0.105),
            "forearm": (0.07, 0.10),
            # The hand mirror in her left fist reaches 0.33 from the hand's line: all of it rides the hand.
            "hand": (0.34, 0.38),
            # The wing cape's two panels hang 0.13-0.46 from the thigh's line (her leg 0.05-0.10): they keep part of
            # the thigh, less the further out, so each panel goes with its leg partly and a long stride does not push
            # the leg through a panel that only the hips move.
            "thigh": (0.12, 0.45),
            "shin": (0.08, 0.13),
            "foot": (0.08, 0.13),
        },
        "head": {"up": 0.13, "ahead": 0.03, "radii": (0.17, 0.20, 0.20), "blend": 0.05},
    },
    "nagi": {
        # Zari. Her spiky hair stands 0.3 over the Head joint, as tall as Jana with hers.
        "height": 2.3,
        "texture": 1024,
        # Tripo's 26 k, collapsed to the budget; the porcelain face (the stitched lips, the gold lines) spared.
        "tris": 14000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            "clavicle": (0.08, 0.13),
            # The puffed sleeves stand 0.08-0.12 from the upper arm's line, the gold cuffs up to 0.15 from the
            # forearm's; Tripo kept the arms' weight within 0.15 of them, off the skirt's flared hem beside the hands.
            "upper_arm": (0.13, 0.17),
            "forearm": (0.15, 0.19),
            # Long porcelain fingers with dark claw tips, spread and hanging to 1 m: a capsule round each finger
            # (`fingers`), as one round the middle finger left the claws of the others to the hips.
            "hand": (0.08, 0.12),
            # The bell skirt to the knee, 0.25-0.5 from the thigh's line: it keeps part of the thigh, less the further
            # out, so a stride swings its front and the hips carry the rest.
            "thigh": (0.12, 0.42),
            "shin": (0.08, 0.12),
            "foot": (0.08, 0.13),
        },
        # The hair: from its spikes over the ears (0.32 across) to the back (0.34 behind), down to 1.9 m behind the
        # ears; the face below the eyes, the chin and the earrings keep Tripo's Head weight. The ellipsoid stops above
        # the collar.
        "fingers": True,
        "head": {"up": 0.2, "ahead": -0.07, "radii": (0.35, 0.33, 0.21), "blend": 0.06},
        # The standing collar (1.72-1.88 m, round the neck from the lapels to the back): on the chest and the neck.
        "collar": {"top": 0.02, "fade": 0.04, "side": 0.09, "back": 0.03, "to": {"Spine2": 0.6, "Neck": 0.4}},
    },
    "trill": {
        # The antennae arc 0.2 m over his head top (2.27 m): the head stands as tall as the roster's.
        "height": 2.45,
        "texture": 1024,
        # Tripo's 30 k, collapsed: the jabot's ruffles and twenty buttons are most of it.
        "tris": 13000,
        "keep_face": {"ahead": 0.05, "factor": 1.0},
        # The fork Tripo modelled in his left fist is a piece of its own (600 faces): it goes whole, and the Fork made
        # on its own takes its place (`props`).
        "cut_pieces": [{"near": "LeftHand", "radius": 0.4, "above": 0.5}],
        "props": [
            {
                # His Fork (art-source/characters/trill/tripo/fork_tripo.glb), fitted to the place and height of the
                # piece cut above, on a bone of its own in the left fist: the client hides it while the Fork stands on
                # the field. Its colour map goes into a strip under the body's (`atlas` pixels square), so the model
                # keeps one material.
                "src": "fork_tripo.glb",
                "fit": 0,
                "bone": "Fork",
                "parent": "LeftHand",
                "atlas": 128,
            }
        ],
        "limbs": {
            # His sleeves are slim (0.04-0.07 from the arm's line); the stand-up collar sits on the clavicles and
            # stays on the chest.
            "clavicle": (0.07, 0.12),
            "upper_arm": (0.085, 0.12),
            "forearm": (0.08, 0.115),
            "hand": (0.13, 0.17),
            # The coat's wing-veined tails hang behind and beside the thighs down to the knee: a wide, soft thigh
            # capsule, as Jana's cape, so each tail goes partly with its leg.
            "thigh": (0.12, 0.40),
            "shin": (0.07, 0.11),
            "foot": (0.08, 0.12),
        },
        "head": {"up": 0.12, "ahead": 0.03, "radii": (0.16, 0.18, 0.19), "blend": 0.05},
    },
    "fold": {
        "height": 2.3,
        "texture": 1024,
        # Tripo's 20.6 k, collapsed to the budget; her face is a dozen paper planes and the beak, spared.
        "tris": 14000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            "clavicle": (0.07, 0.12),
            # The kimono's wide sleeves hang 0.10-0.20 from the arm's line: they ride the arm. Her arms are thin
            # (0.03-0.05) and the armpit is open in the A-pose, so the chest stays out of reach.
            "upper_arm": (0.16, 0.21),
            "forearm": (0.18, 0.23),
            "hand": (0.12, 0.16),
            # The jacket to mid-thigh: its skirt keeps part of the thigh, less the further out, as Jana's cape does.
            "thigh": (0.11, 0.30),
            "shin": (0.08, 0.13),
            "foot": (0.09, 0.14),
        },
        # The crane's head: from the beak's tip, hanging ahead to the collar, up to the crest and back to its folded
        # rear point; the neck under it is short and rides it, the collar does not.
        "head": {"up": 0.12, "ahead": 0.06, "radii": (0.18, 0.30, 0.25), "blend": 0.04},
    },
    "gulp": {
        # A squat toad, wider than he is tall: his belly is most of him, and his head is mostly mouth.
        "height": 1.95,
        "texture": 1024,
        # Tripo's 26.7 k, collapsed into the budget; the face (the heavy-lidded eyes, the mouth's line) spared.
        "tris": 11500,  # the mouth's band is split finer after it: about 14 k in all
        "keep_face": {"ahead": 0.12, "factor": 1.0},
        "collapse_first": True,
        "fingers": True,
        "pass_on": True,
        "claim": ["Hand"],
        "split": ["LeftHand"],
        # His cream belly and throat ride no arm (`free`); the tolerance is tight, or the bands' silver highlights go too.
        "free": {"colour": (0.91, 0.82, 0.71), "tol": 0.07, "limbs": ["Shoulder", "Arm", "ForeArm", "Hand"]},
        "limbs": {
            # His arms are thin (the upper arm 0.10-0.14 from its line, the forearm 0.08-0.10) and hang beside the
            # belly, whose cream is 0.19-0.2 from them and its blue flank nearer: the capsules are as thin as the
            # arms, or the flank tears off with an arm that rises.
            "clavicle": (0.09, 0.14),
            "upper_arm": (0.12, 0.15),
            "forearm": (0.105, 0.13),
            # Round each finger (`fingers`): the round pads at their tips are 0.04-0.05 across, and his left thumb points
            # at the belly's flank, 0.07 off its line, which Tripo hung on it.
            "hand": (0.045, 0.065),
            # The thighs (0.16-0.19) sit right under the belly (0.18 off): its bottom stays on the hips.
            "thigh": (0.16, 0.21),
            "shin": (0.13, 0.17),
            "foot": (0.20, 0.30),
        },
        # The Head joint is at the collar, below the mouth's line (z 1.70): the head is the throat pouch, the mouth and
        # the eyes above it, and it all rides the Head bone.
        "head": {"up": 0.17, "ahead": 0.05, "radii": (0.38, 0.36, 0.25), "blend": 0.08},
        # The throat pouch under the mouth, on a bone of its own: the view swells it while the mouth is full
        # (Units.ts), as a toad's throat swells. Positions relative to the Head joint: x across, ahead, up.
        "helpers": [
            {"name": "Throat", "parent": "Head", "at": (0, 0.10, 0.09), "region": {"center": (0, 0.27, 0.10), "radii": (0.34, 0.20, 0.11), "blend": 0.06}},
        ],
        # The wide toad's smile, read off the front view: across and the height above the Head joint, mirrored; it
        # rises to the corners, under the eyes (in the middle the painted line lies under the fold where the lips
        # meet: the fold's height is the one taken, or the jaw leaves a sliver of the lower lip behind). The jaw takes
        # all of the lower lip (`full` below the line) and none of the chin from `fade` down, which stretches over the throat to the collar, and less of it toward the corners
        # over `taper` radians; its hinge runs through the corners. The strip along the line has `steps` faces,
        # stands `off` metres off the skin and is `shut` high when the mouth is shut.
        "mouth": {
            "line": [(0.0, 0.216), (0.05, 0.216), (0.10, 0.217), (0.15, 0.221), (0.20, 0.23), (0.25, 0.247), (0.28, 0.26)],
            "corner": (0.29, 0.185, 0.26),
            "full": 0.04,
            "fade": 0.11,
            "taper": 0.4,
            "steps": 40,
            "off": 0.004,
            "shut": 0.0005,
            "hinge": (0, 0.185, 0.255),
            # The open mouth's colour (sRGB), a material of its own (Tripo's atlas has no free patch to paint it on).
            "colour": (0.42, 0.1, 0.13),
        },
    },
    "latch": {
        "height": 2.3,
        "texture": 1024,
        # Tripo's 31 k, collapsed to the budget; the bone mask and its eyes are spared.
        "tris": 12000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            # The fur mantle sits on his shoulders 0.1-0.35 from the upper arm's line, and Tripo hung it on the
            # shoulders and arms down to the middle of the chest. His bare arms are thin: the mantle goes to the chest.
            "clavicle": (0.08, 0.13),
            "upper_arm": (0.085, 0.12),
            # The bone hooks curve out 0.21-0.24 from the forearm's line (outward, clear of the body at rest): all of
            # them ride the forearm.
            "forearm": (0.24, 0.28),
            "hand": (0.08, 0.12),
            # Tripo put the waist wrappings on the thighs up to the navel: a thigh keeps only the leg.
            "thigh": (0.13, 0.19),
            "shin": (0.11, 0.16),
            "foot": (0.14, 0.18),
        },
        # The hood rides the head: the mask in front, the fur to the crown and down the nape to the mantle.
        "head": {"up": 0.12, "ahead": 0.0, "radii": (0.21, 0.23, 0.24), "blend": 0.06},
    },
}

RENAME = {
    "Hips": "Hips",
    "Spine": "Spine02",
    "Spine1": "Spine01",
    "Spine2": "Spine",
    "Neck": "neck",
    "Head": "Head",
    "HeadTop_End": "head_end",
}
for side in ("Left", "Right"):
    for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"):
        RENAME[side + b] = side + b
# The chain the limbs give their weight back to, bottom to top: the bone and the joint its segment ends at.
CHAIN = [("Hips", "Spine"), ("Spine", "Spine1"), ("Spine1", "Spine2"), ("Spine2", "Neck"), ("Neck", "Head"), ("Head", "HeadTop_End")]

argv = sys.argv[sys.argv.index("--") + 1 :]
champion, src, out = argv[0], argv[1], argv[2]
cfg = CONFIGS[champion]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.find_armature() == rig)
# The armature sits under empties that stand the file up (their turns are quaternions): off them, where it stands.
bpy.context.view_layer.update()
mw = rig.matrix_world.copy()
rig.parent = None
rig.matrix_world = mw
for o in list(bpy.data.objects):
    if o not in (rig, body):
        bpy.data.objects.remove(o)
PRE = "mixamorig:" if any(b.name.startswith("mixamorig:") for b in rig.data.bones) else ""


def select_only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


# ---------- the transforms into the data ----------
# Tripo's file is z up with +x forward, and the importer turns the armature object to stand it up: put that turn into
# the bones and the mesh so both objects are identity.
# Each object on its own (applied together, the child is turned twice): the mesh off its parent, keeping where it
# stands, then both applied, then the mesh back under the armature.
mw = body.matrix_world.copy()
body.parent = None
body.matrix_world = mw
for o in (rig, body):
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()

# ---------- weld ----------

bm = bmesh.new()
bm.from_mesh(body.data)
n0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(body.data)
bm.free()
print(f"[tripo] welded {n0} -> {len(body.data.vertices)} vertices, {len(body.data.polygons)} faces")

# ---------- size ----------
# Scale both objects about the feet so the model stands `height` tall on the floor, then apply it.

zs = [v.co.z for v in body.data.vertices]
lo, hi = min(zs), max(zs)
k = cfg["height"] / (hi - lo)
bone = lambda n: rig.data.bones[PRE + n]
feet = (bone("LeftFoot").head_local + bone("RightFoot").head_local) / 2
body.parent = None
for o in (rig, body):
    o.matrix_world = Matrix.Scale(k, 4) @ Matrix.Translation(Vector((-feet.x, -feet.y, -lo))) @ o.matrix_world
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()
# The model must face -y (glTF +z): the snout is ahead of the Head joint. A model turned round in Tripo would be
# rigged and shipped walking backwards; stop here instead.
snout_y = min(v.co.y for v in body.data.vertices if abs(v.co.z - rig.data.bones[PRE + "Head"].head_local.z) < 0.15)
head_y = rig.data.bones[PRE + "Head"].head_local.y
print(f"[tripo] snout at y {snout_y:.2f} (Head joint at {head_y:.2f}): facing -y")
assert snout_y < head_y, "the model does not face -y (glTF +z): turn it in Tripo before exporting"
print(f"[tripo] height {hi - lo:.3f} -> {cfg['height']}")

J = {b.name[len(PRE) :]: b.head_local.copy() for b in rig.data.bones}
J_TAIL = {b.name[len(PRE) :]: b.tail_local.copy() for b in rig.data.bones}

# ---------- cut ----------

hips = J["Hips"]
cut_faces = set()
for c in cfg.get("cut", []):
    lo_band, hi_band = c["band"]
    for p in body.data.polygons:
        if all(
            body.data.vertices[i].co.y > hips.y + c["behind"]
            and abs(body.data.vertices[i].co.x - hips.x) < c["half_width"]
            and lo_band < body.data.vertices[i].co.z - hips.z < hi_band
            for i in p.vertices
        ):
            cut_faces.add(p.index)
# `cut_pieces`: whole connected pieces of the mesh (a prop modelled in a fist: Trill's fork) that lie within `radius`
# of a joint across the floor and reach more than `above` over it. Their points are kept for a prop put in their place.
CUT_BOUNDS = []
if cfg.get("cut_pieces"):
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    seen = set()
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, piece = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop()
            piece.append(g.index)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        vs = {v.co.copy().freeze() for i in piece for v in bm.faces[i].verts}
        for c in cfg["cut_pieces"]:
            j = J[c["near"]]
            # `behind` (optional): the whole piece behind the joint by more than this (Borza's second fox tail, down
            # her back, beside the one over her shoulder).
            if "behind" in c and min(v.y for v in vs) < j.y + c["behind"]:
                continue
            if all(math.hypot(v.x - j.x, v.y - j.y) < c["radius"] for v in vs) and max(v.z for v in vs) > j.z + c["above"]:
                cut_faces.update(piece)
                lo_b = Vector([min(v[i] for v in vs) for i in range(3)])
                hi_b = Vector([max(v[i] for v in vs) for i in range(3)])
                CUT_BOUNDS.append([Vector(v) for v in vs])
                print(f"[tripo] piece of {len(piece)} faces by {c['near']}: {tuple(round(x, 3) for x in lo_b)} .. {tuple(round(x, 3) for x in hi_b)}")
    bm.free()
if cut_faces:
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in cut_faces], context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(body.data)
    bm.free()
print(f"[tripo] cut {len(cut_faces)} faces")

# ---------- reweight ----------


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def limb_chains(side):
    """(bone, segment start, segment end, radii) for one arm and one leg; the hand reaches to its middle finger."""
    s = side
    r = cfg["limbs"]
    hand_end = J.get(s + "HandMiddle4", J_TAIL[s + "Hand"])
    toe_end = J.get(s + "Toe_End", J_TAIL[s + "ToeBase"])
    # `fingers`: the hand's capsule is one round each finger, from the wrist to its tip, rather than one to the middle
    # finger's tip: spread webbed fingers (Chanchu's) reach far off that line, and a capsule wide enough for them
    # took the flank beside the hand.
    tips = [J[s + "Hand" + f + "4"] for f in ("Thumb", "Index", "Middle", "Ring", "Pinky") if s + "Hand" + f + "4" in J]
    hands = [(s + "Hand", J[s + "Hand"], t, r["hand"]) for t in tips] if cfg.get("fingers") and tips else [(s + "Hand", J[s + "Hand"], hand_end, r["hand"])]
    if cfg.get("fingers") and tips:
        # The palm, as thick as the forearm (`palm`): a band round the wrist runs past the joint onto the hand.
        hands.append((s + "Hand", J[s + "Hand"], J.get(s + "HandMiddle1", hand_end), r.get("palm", r["forearm"])))
    return [
        (s + "Shoulder", J[s + "Shoulder"], J[s + "Arm"], r["clavicle"]),
        (s + "Arm", J[s + "Arm"], J[s + "ForeArm"], r["upper_arm"]),
        (s + "ForeArm", J[s + "ForeArm"], J[s + "Hand"], r["forearm"]),
        *hands,
        (s + "UpLeg", J[s + "UpLeg"], J[s + "Leg"], r["thigh"]),
        (s + "Leg", J[s + "Leg"], J[s + "Foot"], r["shin"]),
        (s + "Foot", J[s + "Foot"], toe_end, r["foot"]),
    ]


SEGMENTS = limb_chains("Left") + limb_chains("Right")


def limb_of(name):
    """The limb bone a vertex group belongs to (fingers belong to their hand, toe ends to their foot), or None."""
    for s in ("Left", "Right"):
        if name.startswith(s + "Hand"):
            return s + "Hand"
        if name in (s + "ToeBase", s + "Toe_End"):
            return s + "Foot"
        for b in ("Shoulder", "Arm", "ForeArm", "UpLeg", "Leg", "Foot"):
            if name == s + b:
                return name
    return None


# Which segments keep a limb group: the group's own segment and its neighbours along the limb (a vertex at the elbow
# is in reach of both the upper arm and the forearm).
LIMB_SEGS = {}
for i, (b, a, e, r) in enumerate(SEGMENTS):
    LIMB_SEGS.setdefault(b, []).append(i)
NEIGHBOURS = {}
for chain in (["Shoulder", "Arm", "ForeArm", "Hand"], ["UpLeg", "Leg", "Foot"]):
    for s in ("Left", "Right"):
        names = [s + c for c in chain]
        for i, n in enumerate(names):
            NEIGHBOURS[n] = names[max(0, i - 1) : i + 2]


def capsule_factor(p, bone):
    """1 inside the capsules of this limb bone's own segments, fading to 0 at their outer radius."""
    best = 0.0
    for i in LIMB_SEGS[bone]:
        _, a, e, (r_in, r_out) = SEGMENTS[i]
        q, t = intersect_point_line(p, a, e)
        q = a if t < 0 else e if t > 1 else q
        d = (p - q).length
        best = max(best, 1.0 - smooth((d - r_in) / (r_out - r_in)))
    return best


def keep_factor(p, limb):
    """1 inside the capsules of the limb bone and its neighbours, fading to 0 at their outer radius."""
    return max(capsule_factor(p, n) for n in NEIGHBOURS[limb])


def pass_on(p, limb):
    """With `pass_on`: what the limb bone keeps inside its own capsules, and the neighbour that takes the rest of what
    lies inside its capsules instead (with its share). Tripo hung part of Chanchu's forearm and flank on his left
    thumb: kept on the thumb because the forearm's capsule held it, it was torn when the hand turned."""
    own = capsule_factor(p, limb)
    nb = max((n for n in NEIGHBOURS[limb] if n != limb), key=lambda n: capsule_factor(p, n), default=None)
    return own, nb, (capsule_factor(p, nb) if nb else 0.0)


chain_z = [(b, J[b].z, J[e].z) for b, e in CHAIN]


def chain_weights(p):
    """Spine-chain weights by height: each bone's a tent from the middle of the segment below to that of the one above."""
    mids = [(b, (z0 + z1) / 2) for b, z0, z1 in chain_z]
    z = p.z
    if z <= mids[0][1]:
        return {mids[0][0]: 1.0}
    if z >= mids[-1][1]:
        return {mids[-1][0]: 1.0}
    for (b0, m0), (b1, m1) in zip(mids, mids[1:]):
        if m0 <= z <= m1:
            t = (z - m0) / (m1 - m0)
            return {b0: 1 - t, b1: t}
    return {mids[-1][0]: 1.0}


hc = cfg["head"]
head_c = J["Head"] + Vector((0, -hc["ahead"], hc["up"]))
hr = Vector(hc["radii"])


def head_factor(p):
    d = p - head_c
    e = math.sqrt((d.x / hr.x) ** 2 + (d.y / hr.y) ** 2 + (d.z / hr.z) ** 2)
    # e is 1 on the surface; the blend is measured in meters out from it (roughly, along the mean radius).
    out = (e - 1) * (hr.x + hr.y + hr.z) / 3
    return 1.0 - smooth(out / hc["blend"])


# ---------- triangles ----------
# `tris`: collapsed to about this many after weighting (the collapse carries the UVs and the vertex groups), when
# Tripo's lowest face count is still over the budget (docs/PERFORMANCE.md §4). `collapse_first`: before weighting
# instead, on Tripo's own weights: a collapse moves a vertex with its weights, and Chanchu's, collapsed after, put
# vertices with the belly's weights on the inside of his wrist bands, torn into spikes when an arm rose.


def collapse():
    me = body.data
    tris = sum(len(f.vertices) - 2 for f in me.polygons)
    if tris > cfg["tris"]:
        dec = body.modifiers.new("Decimate", "DECIMATE")
        dec.ratio = cfg["tris"] / tris
        if cfg.get("keep_face"):
            # The face is spared, by this factor, what the rest pays for it: collapsed as hard as the rest, its seams
            # smeared the mouth's corners. The face is the head ellipsoid's front, ahead of the Head joint by more than
            # `ahead` (the hair, behind and above, is where most of a head's faces are, and is collapsed with the rest).
            keep = body.vertex_groups.new(name="_keep")
            for v in me.vertices:
                h = head_factor(v.co) * smooth((J["Head"].y - v.co.y) / cfg["keep_face"]["ahead"])
                if h > 1e-3:
                    keep.add([v.index], h, "REPLACE")
            dec.vertex_group = keep.name
            dec.invert_vertex_group = True
            dec.vertex_group_factor = cfg["keep_face"]["factor"]
        body.modifiers.move(len(body.modifiers) - 1, 0)
        select_only(body)
        bpy.ops.object.modifier_apply(modifier=dec.name)
        if "_keep" in body.vertex_groups:
            body.vertex_groups.remove(body.vertex_groups["_keep"])
        on_head = sum(1 for f in body.data.polygons if head_factor(f.center) > 0.5)
        on_face = sum(1 for f in body.data.polygons if head_factor(f.center) > 0.5 and J["Head"].y - f.center.y > 0.06)
        print(f"[tripo] triangles {tris} -> {sum(len(f.vertices) - 2 for f in body.data.polygons)} ({on_head} faces on the head, {on_face} on the face)")


if cfg.get("tris") and cfg.get("collapse_first"):
    collapse()
groups = {g.index: g.name[len(PRE) :] for g in body.vertex_groups}
by_name = {g.name[len(PRE) :]: g for g in body.vertex_groups}


def group(n):
    if n not in by_name:
        by_name[n] = body.vertex_groups.new(name=PRE + n)
        groups[by_name[n].index] = n
    return by_name[n]


# `free`: what is painted in this colour (sRGB, within `tol` on each channel) keeps no weight of these limb bones, wherever
# it is: Chanchu's cream belly bulges out to touch his left wrist, and no capsule thin enough to leave it held the band.
free_k = {}
if cfg.get("free"):
    import numpy as np

    fr = cfg["free"]
    img = next(i for i in bpy.data.images if i.size[0] > 0)
    w_img, h_img = img.size
    px = np.empty(w_img * h_img * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h_img, w_img, 4)
    uvl = body.data.uv_layers.active.data
    want = np.array(fr["colour"], dtype=np.float32)
    for poly in body.data.polygons:
        for li, vi in zip(poly.loop_indices, poly.vertices):
            if vi in free_k:
                continue
            u, vv = uvl[li].uv
            c = px[int((vv % 1) * (h_img - 1)), int((u % 1) * (w_img - 1)), :3]
            free_k[vi] = bool(np.all(np.abs(c - want) < fr["tol"]))
    free_k = {vi for vi, on in free_k.items() if on}
    print(f"[tripo] free: {len(free_k)} vertices of the colour give up {', '.join(fr['limbs'])}")

moved = 0
headed = 0
claimed = 0
for v in body.data.vertices:
    p = v.co
    w = {groups[g.group]: g.weight for g in v.groups if g.weight > 0}
    total = sum(w.values())
    if total <= 0:
        continue
    w = {n: x / total for n, x in w.items()}
    freed = 0.0
    new = {}
    for n, x in w.items():
        limb = limb_of(n)
        if limb is None:
            new[n] = new.get(n, 0) + x
            continue
        # Below the knee there is nothing but leg: the claws reach past the toe's end, out of the foot's capsule,
        # and handing them to the hips would stretch them back to the floor in a stride.
        side = "Left" if limb.startswith("Left") else "Right"
        below_knee = limb[len(side) :] in ("UpLeg", "Leg", "Foot") and p.z < J[side + "Leg"].z
        given = 0.0
        if below_knee:
            k_keep = 1.0
        elif v.index in free_k and limb[len(side) :] in cfg["free"]["limbs"]:
            k_keep = 0.0
        elif cfg.get("pass_on"):
            k_keep, nb, k_nb = pass_on(p, limb)
            if nb and k_nb > k_keep:
                given = x * (k_nb - k_keep)
                new[nb] = new.get(nb, 0) + given
        else:
            k_keep = keep_factor(p, limb)
        new[n] = new.get(n, 0) + x * k_keep
        freed += x * (1 - k_keep) - given
        freed += x * (1 - k_keep)
    if cfg.get("claim"):
        # `claim`: what a vertex mostly on one of these limb bones, inside its own capsules, has on no limb (Tripo's
        # weight on the trunk, or weight another limb gave up) is taken by it, by how far inside it is, onto the
        # vertex's own bone of that limb (a finger's): Tripo hung the outside of Chanchu's wrist bands on his spine, his fingertips partly on his hips
        # and his left thumb's tip on his thigh, all torn off when an arm rose.
        for bone_part in cfg["claim"]:
            for s_ in ("Left", "Right"):
                k = capsule_factor(p, s_ + bone_part)
                if k <= 1e-3:
                    continue
                # Only a vertex the limb already had most of: the belly beside a thumb pressed into it stays the belly's.
                if limb_of(max(w, key=w.get)) != s_ + bone_part:
                    continue
                own = [nn for nn in new if limb_of(nn) == s_ + bone_part]
                target = max(own, key=lambda nn: new[nn]) if own else s_ + bone_part
                trunk = sum(x for nn, x in new.items() if limb_of(nn) is None)
                take = (trunk + freed) * k
                if take > 1e-3:
                    new = {nn: (x * (1 - k) if limb_of(nn) is None else x) for nn, x in new.items()}
                    freed *= 1 - k
                    new[target] = new.get(target, 0) + take
                    claimed += 1
    if freed > 1e-4:
        moved += 1
        for n, x in chain_weights(p).items():
            new[n] = new.get(n, 0) + freed * x
    h = head_factor(p)
    if h > 1e-4:
        headed += 1
        # Toward the Head bone alone, by the head factor; what is not limb keeps the rest.
        new = {n: x * (1 - h) for n, x in new.items()}
        new["Head"] = new.get("Head", 0) + h
    for n in list(w):
        by_name[n].remove([v.index])
    s = sum(new.values())
    for n, x in new.items():
        if x / s > 1e-3:
            group(n).add([v.index], x / s, "REPLACE")
print(f"[tripo] reweighted: {moved} vertices gave limb weight back to the spine, {headed} ride the head, {claimed} claimed")

if champion == "grakk":
    # Breastplate under the armpit is trunk, not biceps; auto-rig assigned isolated vertices
    # to the upper arm. Smooth the boundary over mesh edges and remove hip influence at knees.
    # This is intentionally local: hands, face, crest and greaves keep their original weights.
    import numpy as np
    ns = list(by_name)
    ids = {n: i for i, n in enumerate(ns)}
    weights = np.zeros((len(body.data.vertices), len(ns)))
    for v in body.data.vertices:
        for g in v.groups:
            if groups[g.group] in ids:
                weights[v.index, ids[groups[g.group]]] = g.weight
    near = [[] for _ in body.data.vertices]
    for e in body.data.edges:
        i, j = e.vertices
        near[i].append(j)
        near[j].append(i)
    strength = np.zeros(len(body.data.vertices))
    for v in body.data.vertices:
        x, y, z = v.co
        s = "Left" if x > 0 else "Right"
        a = abs(x)
        row = weights[v.index]
        chest = smooth((.35 - a) / .10) * smooth((1.70 - z) / .14) * smooth((z - 1.36) / .08)
        if chest > 0:
            limb_ids = [ids[n] for n in ns if limb_of(n) in (s + "Arm", s + "ForeArm", s + "Hand")]
            removed = sum(row[i] * chest for i in limb_ids)
            for i in limb_ids:
                row[i] *= 1 - chest
            t = smooth((z - 1.41) / .30)
            row[ids["Spine"]] += removed * t
            row[ids["Spine1"]] += removed * (1-t)
        knee = smooth((.90-z)/.17) * smooth((z-.44)/.12) * smooth((a-.12)/.06)
        if knee > 0:
            hids = [ids[n] for n in ns if n in ("Hips", "Spine", "Spine1", "Spine2")]
            removed = sum(row[i] * knee for i in hids)
            for i in hids: row[i] *= 1-knee
            q = smooth((.78-z)/.19)
            row[ids[s+"Leg"]] += removed*q
            row[ids[s+"UpLeg"]] += removed*(1-q)
        shoulder = smooth((z-1.36)/.12)*smooth((1.95-z)/.12)*smooth((a-.15)/.06)*smooth((.49-a)/.10)
        knee_blend = smooth((z-.49)/.14)*smooth((.88-z)/.13)*smooth((a-.10)/.08)
        strength[v.index] = .72 * max(shoulder, knee_blend)
    for _ in range(10):
        nxt = weights.copy()
        for i,k in enumerate(strength):
            if k > .001 and near[i]:
                nxt[i] = (1-k)*weights[i]+k*np.mean(weights[near[i]],axis=0)
        weights=nxt
    for v in body.data.vertices:
        for g in list(v.groups):
            body.vertex_groups[g.group].remove([v.index])
        row=weights[v.index]
        top=np.argsort(row)[-4:]
        total=sum(row[i] for i in top)
        for i in top:
            if row[i]>1e-5:
                group(ns[i]).add([v.index],float(row[i]/total),"REPLACE")
    print("[tripo] Grakk: chest/shoulder and knee weights repaired and smoothed")

if champion == "pyra":
    # The long red curls are fused into the shoulder surface. Keep the red hair off the arm
    # capsules; tips bend with the upper chest and the upper locks follow the head.
    # The single asymmetric skirt bridges both thighs: blend the central hem over both
    # legs rather than leaving a few vertices on Hips while their neighbours take a step.
    import numpy as np
    mat = body.data.materials[0]
    bs = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex = bs.inputs["Base Color"].links[0].from_node
    img = tex.image
    W, H = img.size
    pixels = np.empty(W * H * 4, dtype=np.float32)
    img.pixels.foreach_get(pixels)
    pixels = pixels.reshape(H, W, 4)
    uv = body.data.uv_layers.active.data
    # Average across UV seams, rather than treating neighbouring seam vertices differently.
    colors = np.zeros((len(body.data.vertices), 3))
    samples = np.zeros(len(body.data.vertices))
    for poly in body.data.polygons:
        for i, vi in zip(poly.loop_indices, poly.vertices):
            u, v = uv[i].uv
            colors[vi] += pixels[int((v % 1) * (H - 1)), int((u % 1) * (W - 1)), :3]
            samples[vi] += 1
    colors /= np.maximum(1, samples)[:, None]
    ns = list(by_name)
    ids = {n: i for i, n in enumerate(ns)}
    weights = np.zeros((len(body.data.vertices), len(ns)))
    for v in body.data.vertices:
        for g in v.groups:
            if groups[g.group] in ids:
                weights[v.index, ids[groups[g.group]]] = g.weight
    neighbours = [[] for _ in body.data.vertices]
    for edge in body.data.edges:
        i, j = edge.vertices
        neighbours[i].append(j)
        neighbours[j].append(i)
    strength = np.zeros(len(body.data.vertices))
    hair = skirt = 0
    for v in body.data.vertices:
        x, y, z = v.co
        r, g, b = colors[v.index]
        # Red-orange hair above the bodice, beside/behind the neck. The skin and
        # golden pauldron keep their own weights (the hair colour is low in green).
        if z > 1.53 and (y > -0.13 or z > 1.80):
            k = smooth((z - 1.53) / .12) * smooth((r - 1.7 * g) / .18) * smooth((r - 1.6 * b) / .18)
            if k > 0:
                h = smooth((z - 1.60) / .40)
                target = np.zeros(len(ns))
                target[ids["Head"]] = h
                target[ids["Spine2"]] = 1 - h
                weights[v.index] = weights[v.index] * (1 - k) + target * k
                hair += 1
        if .64 < z < 1.30 and abs(x) < .15 and (abs(y) > .045 or abs(x) < .065):
            k = smooth((.15 - abs(x)) / .09) * smooth((z - .64) / .10) * smooth((1.30 - z) / .22)
            if k > 0:
                side = smooth((x + .09) / .18)
                thigh = smooth((1.32 - z) / .24)
                target = np.zeros(len(ns))
                target[ids["Hips"]] = 1 - thigh
                target[ids["LeftUpLeg"]] = thigh * side
                target[ids["RightUpLeg"]] = thigh * (1 - side)
                weights[v.index] = weights[v.index] * (1 - k) + target * k
                skirt += 1
        # Geodesic blending only on the skirt and shoulder transition; leave face,
        # fingers, knees, boots and the top of the skull untouched.
        shoulder = smooth((z - 1.43) / .14) * smooth((1.91 - z) / .11) * smooth((.38 - abs(x)) / .10)
        panel = smooth((z - .62) / .10) * smooth((1.39 - z) / .15) * smooth((.38 - abs(x)) / .10)
        strength[v.index] = .68 * max(shoulder, panel)
    for _ in range(8):
        next_weights = weights.copy()
        for i, k in enumerate(strength):
            if k > .001 and neighbours[i]:
                next_weights[i] = (1 - k) * weights[i] + k * np.mean(weights[neighbours[i]], axis=0)
        weights = next_weights
    for v in body.data.vertices:
        for gg in list(v.groups):
            body.vertex_groups[gg.group].remove([v.index])
        row = weights[v.index]
        # Match the export format (four normalized influences), so tiny weights
        # removed at export cannot change the carefully blended transitions.
        top = np.argsort(row)[-4:]
        total = sum(row[i] for i in top)
        for i in top:
            if row[i] > 1e-5:
                group(ns[i]).add([v.index], float(row[i] / total), "REPLACE")
    print(f"[tripo] Pyra hair: {hair} vertices; skirt centre: {skirt}; blended transitions")


# `collar` (optional): a standing collar round the neck, which Tripo hung on the Head (two thirds of Zari's), so it
# turned with every nod. A vertex of the body's largest connected piece lower than `top` under the Head joint (fully
# by `fade` lower), and wider than `side` across or further than `back` behind it (fully by `fade` further), gives its
# Head weight to the bones of `to` (their shares). The chin and the front of the neck (narrow and ahead) keep theirs,
# and so do the earrings, pieces of their own.
if cfg.get("collar"):
    cc = cfg["collar"]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    seen, largest = set(), []
    for v0 in bm.verts:
        if v0.index in seen:
            continue
        stack, piece = [v0], []
        seen.add(v0.index)
        while stack:
            x = stack.pop()
            piece.append(x.index)
            for e in x.link_edges:
                o = e.other_vert(x)
                if o.index not in seen:
                    seen.add(o.index)
                    stack.append(o)
        if len(piece) > len(largest):
            largest = piece
    bm.free()
    hj = J["Head"]
    head_g = by_name.get("Head")
    given = 0
    for vi in largest:
        v = body.data.vertices[vi]
        p = v.co
        low = smooth((hj.z - cc["top"] - p.z) / cc["fade"])
        wide = max(smooth((abs(p.x - hj.x) - cc["side"]) / cc["fade"]), smooth((p.y - hj.y - cc["back"]) / cc["fade"]))
        k_c = low * wide
        if k_c <= 1e-3 or head_g is None:
            continue
        w = {groups[g.group]: g.weight for g in v.groups if g.weight > 0}
        moved_w = w.get("Head", 0.0) * k_c
        if moved_w <= 1e-4:
            continue
        given += 1
        head_g.add([vi], w["Head"] - moved_w, "REPLACE")
        for n, share_ in cc["to"].items():
            group(n).add([vi], w.get(n, 0.0) + moved_w * share_, "REPLACE")
    print(f"[tripo] collar: {given} vertices gave their Head weight to {cc['to']}")

if cfg.get("tris") and not cfg.get("collapse_first"):
    collapse()
    # Applying a modifier leaves the vertex group handles taken above stale.
    groups = {g.index: g.name[len(PRE) :] for g in body.vertex_groups}
    by_name = {g.name[len(PRE) :]: g for g in body.vertex_groups}

# ---------- rigid pieces ----------
# `rigid`: whole connected pieces of the mesh that lie inside a box (x across, ahead, up: metres from the Hips joint,
# `lo` and `hi` corners) ride these bones with the same weights at every vertex, so they keep their shape: an iron trap
# or a quiver hung at the belt, which the thigh's capsule bent and dragged along with the leg. A share on a thigh lets
# it swing a little with the stride without bending.

if cfg.get("rigid"):
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    seen = set()
    pieces = []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, piece = [v], []
        seen.add(v.index)
        while stack:
            x = stack.pop()
            piece.append(x.index)
            for e in x.link_edges:
                o = e.other_vert(x)
                if o.index not in seen:
                    seen.add(o.index)
                    stack.append(o)
        pieces.append(piece)
    bm.free()
    for rp in cfg["rigid"]:
        lo_r, hi_r = (J["Hips"] + Vector((c[0], -c[1], c[2])) for c in (rp["lo"], rp["hi"]))
        box_lo = Vector([min(lo_r[i], hi_r[i]) for i in range(3)])
        box_hi = Vector([max(lo_r[i], hi_r[i]) for i in range(3)])
        n_p = n_v = 0
        for piece in pieces:
            if not all(box_lo[i] <= body.data.vertices[vi].co[i] <= box_hi[i] for vi in piece for i in range(3)):
                continue
            n_p += 1
            n_v += len(piece)
            for vi in piece:
                for g in list(body.data.vertices[vi].groups):
                    body.vertex_groups[g.group].remove([vi])
                for n, x in rp["bones"].items():
                    group(n).add([vi], x, "REPLACE")
        print(f"[tripo] rigid {rp['name']}: {n_p} pieces, {n_v} vertices on {rp['bones']}")


def connected_pieces():
    """The mesh's connected pieces, as lists of vertex indices."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    seen, out = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, piece = [v], []
        seen.add(v.index)
        while stack:
            x = stack.pop()
            piece.append(x.index)
            for e in x.link_edges:
                o = e.other_vert(x)
                if o.index not in seen:
                    seen.add(o.index)
                    stack.append(o)
        out.append(piece)
    bm.free()
    return out


def principal_axes(pts):
    """The points' mean and their axes of spread, the widest first (unit vectors, signs arbitrary)."""
    mean = sum(pts, Vector()) / len(pts)
    cov = Matrix(((0, 0, 0), (0, 0, 0), (0, 0, 0)))
    for q in pts:
        d = q - mean
        for i in range(3):
            for j in range(3):
                cov[i][j] += d[i] * d[j]
    axes = []
    for _ in range(3):
        a = Vector((0.3, 0.5, 0.8))
        for _ in range(80):
            a = cov @ a
            for b in axes:
                a -= b * a.dot(b)
            a.normalize()
        axes.append(a)
    return mean, axes


# ---------- braids ----------
# `braids`: the plaits that hang from the head, each a connected piece of its own that reaches up to the head (within
# `top` of the Head joint's height) and down more than `below` under it, all of it within `reach` of the joint. Each
# gets a chain of `links` bones from its root to its tip along its long axis, the first a child of the Head, and a
# last bone at the tip that carries nothing (the chain's end, for the client: render/Braids.ts swings the chain after
# the clips). The plait's vertices ride the chain by how far along it they lie, blended over half a link on either
# side of each joint, so a swing bends it smoothly. Named Braid<L|R><k>_<j>: k counts from the back's middle out to
# the side, j from the root.

BRAID_BONES = []
if cfg.get("braids"):
    bc = cfg["braids"]
    hj = J["Head"]
    found = []
    for piece in connected_pieces():
        pts = [body.data.vertices[vi].co.copy() for vi in piece]
        if max(p.z for p in pts) < hj.z - bc["top"] or min(p.z for p in pts) > hj.z - bc["below"]:
            continue
        if any((p - hj).length > bc["reach"] for p in pts):
            continue
        mean, (axis, _, _) = principal_axes(pts)
        t = [(p - mean).dot(axis) for p in pts]
        ends = (mean + axis * min(t), mean + axis * max(t))
        root, tip = ends if (ends[0] - hj).length < (ends[1] - hj).length else (ends[1], ends[0])
        found.append((piece, root, tip))
    n_links = bc["links"]
    per_side = {"L": [], "R": []}
    for piece, root, tip in found:
        per_side["L" if tip.x > hj.x else "R"].append((piece, root, tip))
    for side, plaits in per_side.items():
        # From the back's middle out to the side: by how far out the tip is against how far behind.
        plaits.sort(key=lambda b: math.atan2(abs(b[2].x - hj.x), b[2].y - hj.y))
        for k, (piece, root, tip) in enumerate(plaits):
            names = [f"Braid{side}{k}_{j}" for j in range(n_links + 1)]
            joints = [root.lerp(tip, j / n_links) for j in range(n_links + 1)]
            for j in range(n_links + 1):
                tail = joints[j + 1] if j < n_links else tip + (tip - root) * (0.5 / n_links)
                BRAID_BONES.append((names[j], joints[j], tail, "Head" if j == 0 else names[j - 1], j < n_links))
            length = (tip - root).length
            d = (tip - root) / length
            for vi in piece:
                v = body.data.vertices[vi]
                u = max(0.0, min(1.0, (v.co - root).dot(d) / length)) * n_links
                b = min(n_links - 1, int(u))
                s = u - b
                w = {b: 1.0}
                if s < 0.5 and b > 0:
                    w = {b - 1: 0.5 - s, b: 0.5 + s}
                elif s > 0.5 and b < n_links - 1:
                    w = {b: 1.5 - s, b + 1: s - 0.5}
                for g in list(v.groups):
                    body.vertex_groups[g.group].remove([vi])
                for b_, x in w.items():
                    if x > 1e-4:
                        group(names[b_]).add([vi], x, "REPLACE")
            print(f"[tripo] braid {names[0][:-2]}: {len(piece)} vertices, {length:.2f} m from {tuple(round(c, 2) for c in root)}")
    print(f"[tripo] braids: {len(found)} plaits, {n_links} links each")

# Lune's loose panels share space with arms and calves. Identify their welded
# islands by reach, so even vertices touching a limb stay on the same panel.
if champion == "lune":
    verts = body.data.vertices

    def chain(prefix, parent, points):
        names = [f"{prefix}_{i}" for i in range(len(points))]
        for i, point in enumerate(points):
            tail = points[i + 1] if i + 1 < len(points) else point + (point - points[i - 1]) * 0.5
            BRAID_BONES.append((names[i], point, tail, names[i - 1] if i else parent, i + 1 < len(points)))
        return names[:-1]

    def paint(i, weights):
        for g in list(verts[i].groups):
            body.vertex_groups[g.group].remove([i])
        strongest = sorted(weights.items(), key=lambda pair: -pair[1])[:4]
        total = sum(w for _, w in strongest)
        for name, w in strongest:
            if w > 0:
                group(name).add([i], w / total, "REPLACE")

    def blend(weights, names, u, amount):
        u = min(len(names) - 1, max(0, u))
        for j, name in enumerate(names):
            weights[name] = amount * max(0, 1 - abs(j - u))

    locks, hems = {}, {}
    for side, sign in (("Left", 1), ("Right", -1)):
        locks[sign] = chain("Hair" + side, "Head", [
            Vector((sign * x, y, z)) for x, y, z in
            [(0.11, 0.08, 1.91), (0.15, 0.14, 1.80), (0.19, 0.20, 1.69), (0.21, 0.24, 1.58)]
        ])
        # The short skirt is welded to the thighs. Retain the stride under a small spring offset.
        hems[sign] = chain("Hem" + side, side + "UpLeg", [
            Vector((sign * 0.12, -0.03, z)) for z in (1.19, 1.025)
        ])[0]

    panels = 0
    for piece in connected_pieces():
        low = min(verts[i].co.z for i in piece)
        high = max(verts[i].co.z for i in piece)
        if 0.25 < low < 0.5 and high > 1.6:
            panels += 1
            # Follow the curve at four horizontal sections, including the upturned ends.
            points = []
            for j in range(4):
                z = high + (low - high) * j / 3
                near = sorted(piece, key=lambda i: abs(verts[i].co.z - z))[:5]
                points.append(sum((verts[i].co for i in near), Vector()) / len(near))
            names = chain(f"Panel{panels}", "Spine2", points)
            for i in piece:
                t = (high - verts[i].co.z) / (high - low)
                amount = smooth(t * 6)
                weights = {"Spine2": 1 - amount}
                blend(weights, names, t * 3 - 0.5, amount)
                paint(i, weights)
        elif low > 1.55 and high > 1.9:
            for i in piece:
                p = verts[i].co
                amount = smooth((1.91 - p.z) / 0.13)
                left = smooth(0.5 + p.x / 0.24)
                weights = {"Head": 1 - amount}
                for sign, share in ((1, left), (-1, 1 - left)):
                    blend(weights, locks[sign], (1.91 - p.z) / 0.11 - 0.5, share * amount)
                paint(i, weights)
        elif low < 0.05 and high > 2:
            # Below the shoulders the cape is separate from both arms.
            # Flood from its back edge, then blend across the full width.
            neighbours = {}
            for edge in body.data.edges:
                a, b = edge.vertices
                if max(verts[a].co.z, verts[b].co.z) < 1.59:
                    neighbours.setdefault(a, []).append(b)
                    neighbours.setdefault(b, []).append(a)
            stack = [i for i in piece if 1.4 < verts[i].co.z < 1.59 and verts[i].co.y > 0.14]
            cape = set(stack)
            while stack:
                for i in neighbours.get(stack.pop(), []):
                    if i not in cape:
                        stack.append(i)
                        cape.add(i)
            assert cape and min(verts[i].co.z for i in cape) > 1.35
            for i in piece:
                p = verts[i].co
                side = "Left" if p.x > 0 else "Right"
                if i in cape:
                    sleeve = smooth((abs(p.x) - 0.065) / 0.205)
                    paint(i, {"Spine2": 1 - sleeve, side + "Arm": sleeve})
                # One temple curl is fused to the shoulder at its inner edge.
                if p.x > 0.18 and p.z > 1.61:
                    amount = smooth((p.x - 0.18) / 0.08) * smooth((p.z - 1.61) / 0.04)
                    weights = {groups[g.group]: g.weight * (1 - amount) for g in verts[i].groups}
                    blend(weights, locks[1], (1.91 - p.z) / 0.11 - 0.5, amount)
                    paint(i, weights)
                if abs(p.x) > 0.24 or not 1.02 < p.z < 1.19:
                    continue
                edge = math.hypot(p.x / 0.21, (p.y + 0.025) / 0.13)
                amount = 0.55 * smooth((edge - 0.73) / 0.25) * smooth((1.19 - p.z) / 0.14)
                weights = {groups[g.group]: g.weight * (1 - amount) for g in verts[i].groups}
                left = smooth(0.5 + p.x / 0.16)
                weights[hems[1]], weights[hems[-1]] = amount * left, amount * (1 - left)
                paint(i, weights)
            # Smooth across shoulder seams along mesh edges only, never across
            # the gap to a nearby lock, wrist or the hanging panels.
            shoulders = {i: [] for i in piece if 1.51 < verts[i].co.z < 1.73 and 0.08 < abs(verts[i].co.x) < 0.25}
            for edge in body.data.edges:
                a, b = edge.vertices
                if a in shoulders:
                    shoulders[a].append(b)
                if b in shoulders:
                    shoulders[b].append(a)
            for _ in range(3):
                updates = {}
                for i, adjacent in shoulders.items():
                    weights = {}
                    for j in [i, *adjacent]:
                        factor = 1 if i == j else 1 / len(adjacent)
                        for g in verts[j].groups:
                            name = groups[g.group]
                            weights[name] = weights.get(name, 0) + factor * g.weight
                    updates[i] = weights
                for i, weights in updates.items():
                    paint(i, weights)
    assert panels == 4, "Unexpected Lune dress topology"

# ---------- copies ----------
# `copies`: a piece of the mesh copied into a hand, on a bone of its own that carries it alone (Efua's mask in her
# left palm, a copy of one hung at her belt, `scale` times as large): the piece whose middle is nearest `near` (x
# across, ahead, up: metres from the Hips joint). Its back is laid on the palm (`palm` metres off the knuckles on the
# palm side, `along` metres on from them toward the finger tips), its face out of the palm and its top toward the
# finger tips. The piece's own frame: its top its longest axis (upward), its face its thinnest (away from the hips'
# vertical). The client hides the bone while the Spirit is out (`stow` in characters.ts).

COPY_BONES = []
for cp in cfg.get("copies", []):
    near = J["Hips"] + Vector((cp["near"][0], -cp["near"][1], cp["near"][2]))
    pieces_ = connected_pieces()
    piece = min(pieces_, key=lambda pc: (sum((body.data.vertices[vi].co for vi in pc), Vector()) / len(pc) - near).length)
    pts = [body.data.vertices[vi].co.copy() for vi in piece]
    mean, (up_s, _, face_s) = principal_axes(pts)
    if up_s.z < 0:
        up_s = -up_s
    outward = mean - J["Hips"]
    outward.z = 0
    if face_s.dot(outward) < 0:
        face_s = -face_s
    face_s = (face_s - up_s * face_s.dot(up_s)).normalized()
    src_frame = Matrix((up_s.cross(face_s), up_s, face_s)).transposed()
    hand = cp["parent"]
    kn = [J[hand + f + "1"] for f in ("Index", "Middle", "Ring", "Pinky")]
    kmid = sum(kn, Vector()) / 4
    Hd = (kmid - J[hand]).normalized()
    nrm = (kn[0] - J[hand]).cross(kn[3] - J[hand]).normalized()
    nrm = -nrm if hand.startswith("Left") else nrm
    nrm = (nrm - Hd * nrm.dot(Hd)).normalized()
    dst_frame = Matrix((Hd.cross(nrm), Hd, nrm)).transposed()
    R = (dst_frame @ src_frame.transposed()).to_4x4()
    back = min((p - mean).dot(face_s) for p in pts) * cp["scale"]
    at = kmid + nrm * (cp["palm"] - back) + Hd * cp["along"]
    xf = Matrix.Translation(at) @ R @ Matrix.Scale(cp["scale"], 4) @ Matrix.Translation(-mean)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    pset = set(piece)
    faces = [f for f in bm.faces if all(v.index in pset for v in f.verts)]
    dup = bmesh.ops.duplicate(bm, geom=faces)
    new_verts = [g for g in dup["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.transform(bm, matrix=xf, verts=new_verts)
    dl = bm.verts.layers.deform.verify()
    gi = group(cp["bone"]).index
    for v in new_verts:
        v[dl].clear()
        v[dl][gi] = 1.0
    bm.to_mesh(body.data)
    bm.free()
    body.data.update()
    COPY_BONES.append((cp["bone"], at, at + Hd * 0.1, hand, True))
    print(f"[tripo] copy {cp['name']}: {len(piece)} vertices, x{cp['scale']} into {hand} at {tuple(round(c, 3) for c in at)}")

# ---------- helpers ----------
# `helpers`: bones of the champion's own that the view drives (Chanchu's throat pouch, swollen while his mouth is full),
# each over a region of the body: an ellipsoid (positions relative to the Head joint: x across, ahead, up; radii x
# across, y front-back, z up) inside which the helper takes the weight outright, fading to nothing over `blend` outside.


def rel(j, v):
    return J[j] + Vector((v[0], -v[1], v[2]))


def ellipsoid_factor(p, c, radii, blend):
    d = p - c
    e = math.sqrt((d.x / radii[0]) ** 2 + (d.y / radii[1]) ** 2 + (d.z / radii[2]) ** 2)
    return 1.0 - smooth((e - 1) * sum(radii) / 3 / blend)


for hp in cfg.get("helpers", []):
    reg = hp["region"]
    c = rel("Head", reg["center"])
    n_on = 0
    for v in body.data.vertices:
        f = ellipsoid_factor(v.co, c, reg["radii"], reg["blend"])
        if f <= 1e-3:
            continue
        n_on += 1
        for g in v.groups:
            g.weight *= 1 - f
        group(hp["name"]).add([v.index], f, "REPLACE")
    print(f"[tripo] helper {hp['name']}: {n_on} vertices")

# ---------- mouth ----------
# `mouth`: positions relative to the Head joint (x across, ahead, up). The line is read by its angle round the Head
# joint's vertical, so it carries on round the sides to the corners. Not a cut: under Tripo's lips lie layers of loose
# shells (the lips' fold, a tongue, the eyes), which a cut shows. The jaw drags the skin below the line, and a strip
# laid along the line, its top on the head and its bottom on the jaw, opens over what stretches behind it.

if cfg.get("mouth"):
    from mathutils.bvhtree import BVHTree

    mc = cfg["mouth"]
    H = J["Head"]
    jaw_group = group("Jaw")
    bm = bmesh.new()
    bm.from_mesh(body.data)
    tree = BVHTree.FromBMesh(bm)

    def theta(p):
        return math.atan2(p.x - H.x, -(p.y - H.y))

    line = []
    for x, up in mc["line"]:
        for sx in {x, -x}:
            hit = tree.ray_cast(Vector((H.x + sx, H.y - 5, H.z + up)), Vector((0, 1, 0)))
            if hit[0] is not None:
                line.append((theta(hit[0]), up))
    th_c = theta(rel("Head", mc["corner"]))
    line += [(th_c, mc["corner"][2]), (-th_c, mc["corner"][2])]
    line.sort()

    def line_at(t):
        if t <= line[0][0]:
            return line[0][1]
        for (t0, z0), (t1, z1) in zip(line, line[1:]):
            if t <= t1:
                return z0 + (z1 - z0) * (t - t0) / max(t1 - t0, 1e-9)
        return line[-1][1]

    def taper(t):
        """The jaw's share by the angle: all of it in the middle, none at the corners."""
        return 1.0 - smooth((abs(t) - th_c + mc["taper"]) / mc["taper"])

    # The collapse left long edges across the lips: the band along the line is split finer, so what the jaw drags
    # stretches over a short way, behind the strip.
    def in_band(v):
        t = theta(v.co)
        return v.co.y < H.y and abs(t) <= th_c + 0.05 and abs(v.co.z - H.z - line_at(t)) < 0.025

    for _ in range(2):
        long = [e for e in bm.edges if e.calc_length() > 0.014 and all(in_band(v) for v in e.verts)]
        if long:
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])

    # The jaw: everything in front below the line, all of it near the lips, fading down the chin and to the corners.
    dl = bm.verts.layers.deform.verify()
    ji = jaw_group.index
    n_jaw = 0
    for v in bm.verts:
        t = theta(v.co)
        depth = line_at(t) - (v.co.z - H.z)
        if v.co.y > H.y or abs(t) > th_c or depth < 0:
            continue
        w = (1.0 - smooth((depth - mc["full"]) / (mc["fade"] - mc["full"]))) * taper(t)
        if w <= 1e-3:
            continue
        n_jaw += 1
        dv = v[dl]
        for gi in list(dv.keys()):
            dv[gi] *= 1 - w
        dv[ji] = dv.get(ji, 0) + w

    # The strip: two rows along the line where a ray toward the Head joint's vertical meets the skin, a little off
    # it; the top row rides what the skin just above rides, the bottom row what the skin just below does. Shut, the
    # two rows are `shut` metres apart, too little to see: a strip with no area would have no normals to shade it
    # by.
    tree = BVHTree.FromBMesh(bm)
    bm.faces.ensure_lookup_table()
    mat = bpy.data.materials.new("Mouth")
    mat.use_nodes = True
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in mc["colour"]]
    next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (*lin, 1)
    body.data.materials.append(mat)
    mouth_mat = len(body.data.materials) - 1

    def skin_weights(face):
        """What the skin under the strip rides, the jaw left out: the hit face's vertices, averaged."""
        w = {}
        for v in face.verts:
            for gi, x in v[dl].items():
                if gi != ji:
                    w[gi] = w.get(gi, 0) + x
        total = sum(w.values()) or 1
        return {gi: x / total for gi, x in w.items()}

    steps = mc["steps"]
    top, bottom = [], []
    for k in range(steps + 1):
        t = -th_c + 2 * th_c * k / steps
        z = H.z + line_at(t)
        out_ = Vector((H.x + math.sin(t), H.y - math.cos(t), z))
        hit, _, fi, _ = tree.ray_cast(out_, Vector((H.x, H.y, z)) - out_)
        assert hit is not None, "no skin along the mouth's line"
        p = hit + (out_ - hit).normalized() * mc["off"]
        # The top row rides the skin there as the head carries it; the bottom row the jaw's share of it too, as the
        # lower lip does (`full` reaches past the line).
        rest = skin_weights(bm.faces[fi])
        jw = taper(t)
        for row, share in ((top, 0.0), (bottom, jw)):
            v = bm.verts.new(p if row is top else p - Vector((0, 0, mc["shut"])))
            for gi, x in rest.items():
                v[dl][gi] = x * (1 - share)
            if share > 0:
                v[dl][ji] = share
            row.append(v)
    uv = bm.loops.layers.uv.active
    for k in range(steps):
        # The rows run from his right to his left: this winding faces out, away from the Head joint.
        f = bm.faces.new((top[k], bottom[k], bottom[k + 1], top[k + 1]))
        f.material_index = mouth_mat
        f.smooth = True
        f.normal_update()
        out_n = f.calc_center_median() - Vector((H.x, H.y, f.calc_center_median().z))
        assert f.normal.dot(out_n) > 0, "the strip faces in"
        for lp in f.loops:
            lp[uv].uv = (0.0, 0.0)
    bm.to_mesh(body.data)
    bm.free()
    print(f"[tripo] mouth: the jaw takes {n_jaw} vertices below the line, a strip of {steps} faces along it")

# ---------- split ----------
# `split`: these limb bones are cut off the body where Tripo joined them to it (by the side each vertex is mostly on: the
# bone and its fingers, or not): Tripo fused the tip of Chanchu's left thumb to his belly, and no weighting
# keeps that bridge from stretching into a sheet when the arm rises. The holes are where the two touched.

for bone_name in cfg.get("split", []):
    names_now = {g.index: g.name[len(PRE) :] for g in body.vertex_groups}
    on = [sum(g.weight for g in v.groups if limb_of(names_now[g.group]) == bone_name) for v in body.data.vertices]
    # Each vertex goes to the side it is mostly on: one mostly on the bone gives up the trunk's weight, one mostly
    # off it gives up the bone's; then every face with a vertex on the bone and one
    # mostly on the trunk goes (not one between the hand and the forearm).
    for v, k in zip(body.data.vertices, on):
        if k <= 1e-3 or k >= 1 - 1e-3:
            continue
        mine = k >= 0.5
        drop = [g.group for g in v.groups if (limb_of(names_now[g.group]) is None) == mine and (mine or limb_of(names_now[g.group]) == bone_name)]
        for gi in drop:
            body.vertex_groups[gi].remove([v.index])
        total = sum(g.weight for g in v.groups)
        for g in v.groups:
            g.weight /= total
    trunk = [sum(g.weight for g in v.groups if limb_of(names_now[g.group]) is None) for v in body.data.vertices]
    cut_faces = [f.index for f in body.data.polygons if max(on[i] for i in f.vertices) >= 0.5 and max(trunk[i] for i in f.vertices) >= 0.5]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in cut_faces], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(body.data)
    bm.free()
    print(f"[tripo] split {bone_name} off the body: {len(cut_faces)} faces")

# ---------- bones ----------
# Senba the toe ends' weight (none, as a rule) into the toes and drop them, then rename. The head top and the finger
# tips stay: the head top is the ragdoll's crown (BoneRagdoll.ts), the finger tips frame the hand (key_clips.py).

DROPPED = {s + "Toe_End": s + "ToeBase" for s in ("Left", "Right")}
# A vertex left on a bone that is gone would stay where it stood at rest: its weight goes to the parent first.
for v in body.data.vertices:
    for g in list(v.groups):
        n = groups[g.group]
        if n in DROPPED and g.weight > 0:
            group(DROPPED[n]).add([v.index], g.weight, "ADD")
for n in DROPPED:
    if n in by_name:
        body.vertex_groups.remove(by_name.pop(n))

select_only(rig)
bpy.ops.object.mode_set(mode="EDIT")
eb = rig.data.edit_bones
for n in DROPPED:
    t = eb.get(PRE + n)
    if t:
        eb.remove(t)
head = eb[PRE + "Head"]
front = eb.new("headfront")
# The face's front: the snout tip's distance ahead of the Head joint, at its height (as Meshy places it).
snout = min((v.co for v in body.data.vertices if abs(v.co.z - head.head.z) < 0.08 and abs(v.co.x - head.head.x) < 0.1), key=lambda c: c.y)
front.head = Vector((head.head.x, snout.y, head.head.z))
front.tail = front.head + Vector((0, -0.1, 0))
front.parent = head
front.use_deform = False
for hp in cfg.get("helpers", []):
    hb = eb.new(PRE + hp["name"])
    at = rel("Head", hp["at"])
    hb.head = at
    hb.tail = at + Vector((0, -0.1, 0))
    hb.parent = eb[PRE + hp["parent"]]
for name, at, tail, parent, deforms in BRAID_BONES + COPY_BONES:
    nb = eb.new(PRE + name)
    nb.head = at
    nb.tail = tail
    nb.parent = eb[PRE + parent]
    nb.use_deform = deforms
if cfg.get("mouth"):
    jb = eb.new(PRE + "Jaw")
    at = rel("Head", cfg["mouth"]["hinge"])
    jb.head = at
    jb.tail = at + Vector((0, -0.1, 0))
    jb.parent = eb[PRE + "Head"]
for b in eb:
    if b.name.startswith(PRE):
        base = b.name[len(PRE) :]
        b.name = RENAME.get(base, base)
bpy.ops.object.mode_set(mode="OBJECT")
for g in body.vertex_groups:
    if g.name.startswith(PRE):
        base = g.name[len(PRE) :]
        g.name = RENAME.get(base, base)
rig.name = "Armature"
deform = {b.name for b in rig.data.bones if b.use_deform}
names_now = {g.index: g.name for g in body.vertex_groups}
bare = [v.index for v in body.data.vertices if not any(g.weight > 0 and names_now[g.group] in deform for g in v.groups)]
assert not bare, f"{len(bare)} vertices ride no bone"
print(f"[tripo] bones: {len(rig.data.bones)}, every vertex on a bone")

# ---------- props ----------
# `props`: a prop made on its own (Tripo, unrigged), put where the piece `fit` of `cut_pieces` was (scaled to its
# height, centred on it across the floor, standing on its lowest point), on a bone of its own (`bone`, a child of
# `parent`, from the grip up along the prop) that carries it alone; or, with no piece in the fist to fit to, laid in
# the hand by its knuckles (`place`, below). `tris` decimates it first (a prop under 2 k, docs/PERFORMANCE.md). Joined
# into the body; its colour map is laid in a strip under the body's in `atlas_after` below.

def fit_prop(prop, pc):
    """Lays the prop where the piece `fit` of `cut_pieces` was: its axis, its grip in the fist, its length."""
    pts = CUT_BOUNDS[pc["fit"]]
    # The piece's long axis (its points' principal direction, pointing up) and where it passes through the fist: the
    # point on that axis nearest the fist's middle (the stem in the grip).
    names_now = {gg.index: gg.name for gg in body.vertex_groups}
    fist = [
        v.co
        for v in body.data.vertices
        if sum(gg.weight for gg in v.groups if names_now[gg.group].startswith(pc["parent"])) > 0.5
    ]
    mean = sum(pts, Vector()) / len(pts)
    cov = Matrix(((0, 0, 0), (0, 0, 0), (0, 0, 0)))
    for q in pts:
        d = q - mean
        for i in range(3):
            for j in range(3):
                cov[i][j] += d[i] * d[j]
    axis = Vector((0, 0, 1))
    for _ in range(50):
        axis = (cov @ axis).normalized()
    if axis.z < 0:
        axis = -axis
    fc = Vector([(min(c[i] for c in fist) + max(c[i] for c in fist)) / 2 for i in range(3)])
    through = mean + axis * (fc - mean).dot(axis)
    print(f"[tripo] the piece's axis passes {(through - fc).length:.3f} m from the fist's middle")
    lo_t = min((q - through).dot(axis) for q in pts)
    hi_t = max((q - through).dot(axis) for q in pts)
    # The prop made on its own stands upright on +z from its lowest point: turned onto the axis, scaled to the piece's
    # length along it, its foot where the piece's was.
    pz = [v.co.z for v in prop.data.vertices]
    px = [v.co.x for v in prop.data.vertices]
    py = [v.co.y for v in prop.data.vertices]
    k_p = (hi_t - lo_t) / (max(pz) - min(pz))
    c_p = Vector(((max(px) + min(px)) / 2, (max(py) + min(py)) / 2, min(pz)))
    turn_p = Vector((0, 0, 1)).rotation_difference(axis).to_matrix().to_4x4()
    foot = through + axis * lo_t
    prop.data.transform(Matrix.Translation(foot) @ turn_p @ Matrix.Scale(k_p, 4) @ Matrix.Translation(-c_p))
    print(f"[tripo] piece's axis {tuple(round(x, 3) for x in axis)} through the grip at {tuple(round(x, 3) for x in through)}")
    return through, axis, lo_t, hi_t, k_p


PROP_FACES = []
for pc in cfg.get("props", []):
    import os

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(src), pc["src"]))
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before]
    prop = next(o for o in new if o.type == "MESH")
    mw = prop.matrix_world.copy()
    prop.parent = None
    prop.matrix_world = mw
    for o in new:
        if o is not prop:
            bpy.data.objects.remove(o)
    select_only(prop)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if pc.get("tris"):
        n_tri = sum(len(p.vertices) - 2 for p in prop.data.polygons)
        if n_tri > pc["tris"]:
            dec = prop.modifiers.new("dec", "DECIMATE")
            dec.ratio = pc["tris"] / n_tri
            bpy.ops.object.modifier_apply(modifier=dec.name)
            print(f"[tripo] prop {pc['src']}: triangles {n_tri} -> {sum(len(p.vertices) - 2 for p in prop.data.polygons)}")
    if "place" in pc:
        # No piece in the fist to fit to: the prop is laid in the hand's rest pose by the knuckles. Its own frame: +y
        # its front, +z its top, scaled so it is `length` long front to back; `grip` (in its own frame, as exported)
        # is the point the fist closes round. The rod through a fist runs along the knuckles from the pinky to the
        # index, tipped `tilt` degrees off square toward the finger tips, as a gripped haft lies across the palm; the
        # grip lies `palm` metres off the knuckles on the palm side and `back` metres toward the wrist. Its top faces
        # out of the palm (`top`: "palm") or out of the back of the hand ("back"); a pose turns the hand, not this.
        pl = pc["place"]
        if pl.get("upright"):
            # Upright exports have their length along +z; the common fitting frame uses +y.
            prop.data.transform(Matrix.Rotation(-math.pi / 2, 4, "X"))
        hand = pc["parent"]
        hj = J[hand]
        kn = [J[hand + f + "1"] for f in ("Index", "Middle", "Ring", "Pinky")]
        kmid = sum(kn, Vector()) / 4
        H = (kmid - hj).normalized()
        nrm = (kn[0] - hj).cross(kn[3] - hj).normalized()
        nrm = -nrm if hand.startswith("Left") else nrm
        across_k = kn[0] - kn[3]
        across_k = (across_k - H * across_k.dot(H) - nrm * across_k.dot(nrm)).normalized()
        t = math.radians(pl["tilt"])
        axis = (H * math.cos(t) + across_k * math.sin(t)).normalized()
        top = nrm if pl["top"] == "palm" else -nrm
        side_v = axis.cross(top)
        turn_p = Matrix((side_v, axis, top)).transposed().to_4x4()
        py = [v.co.y for v in prop.data.vertices]
        k_p = pl["length"] / (max(py) - min(py))
        g = Vector(pl["grip"])
        through = kmid + nrm * pl["palm"] - H * pl["back"]
        prop.data.transform(Matrix.Translation(through) @ turn_p @ Matrix.Scale(k_p, 4) @ Matrix.Translation(-g))
        hi_t = (max(py) - g.y) * k_p
        lo_t = (min(py) - g.y) * k_p
        print(f"[tripo] prop laid in {hand}: axis {tuple(round(x, 3) for x in axis)}, top {tuple(round(x, 3) for x in top)}")
    else:
        through, axis, lo_t, hi_t, k_p = fit_prop(prop, pc)
        top = None
    bm = bmesh.new()
    bm.from_mesh(prop.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(prop.data)
    bm.free()
    g = prop.vertex_groups.new(name=pc["bone"])
    g.add([v.index for v in prop.data.vertices], 1.0, "REPLACE")
    prop_mat = prop.data.materials[0]
    # Its colour map (behind a Mix node in Tripo's material, which the clean-up below drops): kept for the atlas.
    prop_img = next(n.image for n in prop_mat.node_tree.nodes if n.type == "TEX_IMAGE")
    prop_img.use_fake_user = True
    grip = through
    select_only(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    pb_ = rig.data.edit_bones.new(pc["bone"])
    pb_.head = grip
    pb_.tail = grip + axis * hi_t
    pb_.parent = rig.data.edit_bones[pc["parent"]]
    pb_.use_deform = True
    if "place" in pc:
        # The bone's z is the prop's top: key_clips.py reads which way up it is held off it (`prop` "top").
        pb_.align_roll(top)
    bpy.ops.object.mode_set(mode="OBJECT")
    n_body = len(body.data.polygons)
    n_prop = len(prop.data.polygons)
    select_only(body, prop)
    bpy.ops.object.join()
    PROP_FACES.append((prop_mat.name, prop_img, pc["atlas"]))
    print(f"[tripo] prop {pc['src']}: {n_prop} faces, x{k_p:.3f}, on {pc['bone']} from the grip at {tuple(round(x, 3) for x in grip)}, {round(hi_t - lo_t, 3)} m long")


# ---------- materials ----------

for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    # Some exports (Senba's) multiply the colour map by a base colour factor (a Mix node, 0.8): the map goes straight
    # into Base Color instead, unscaled like every other body's, or it would be dropped below as unlinked.
    if bsdf and bsdf.inputs["Base Color"].links:
        mix = bsdf.inputs["Base Color"].links[0].from_node
        if mix.type == "MIX" and mix.blend_type == "MULTIPLY":
            tex = next((l.from_node for i in mix.inputs for l in i.links if l.from_node.type == "TEX_IMAGE"), None)
            if tex:
                nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
                nt.nodes.remove(mix)
                print(f"[tripo] {mat.name}: the colour map's multiply by a base colour factor dropped")
    for n in list(nt.nodes):
        if n.type == "TEX_IMAGE" and bsdf and not any(l.to_socket == bsdf.inputs["Base Color"] for l in n.outputs[0].links):
            nt.nodes.remove(n)
    if bsdf:
        bsdf.inputs["Metallic"].default_value = 0
        bsdf.inputs["Roughness"].default_value = 0.9
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > cfg["texture"]:
        img.scale(cfg["texture"], cfg["texture"])

# ---------- repaint ----------
# `repaint`: where a piece was cut, Tripo had painted its colour on what lay under it (Borza's fox tail down the back,
# baked onto the fur collar). On the faces inside a box (x across, ahead, up: metres from the Head joint) and further
# than `off` across the floor from the Head joint (the collar, not the neck), the pixels of the cut piece's colour
# (saturation over `sat`, hue under `hue` degrees: the fox's orange) take the median colour of the rest of those faces
# (the cream fur: yellower, duller and lighter), each as much brighter or darker than it as it was than the patch's median,
# so the fur's shading stays.

for rp in cfg.get("repaint", []):
    import colorsys

    import numpy as np

    me = body.data
    uvl = me.uv_layers.active.data
    img = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
    W, H = img.size
    px = np.empty(W * H * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(H, W, 4)
    lo_r, hi_r = (J["Head"] + Vector((c[0], -c[1], c[2])) for c in (rp["lo"], rp["hi"]))
    box_lo = Vector([min(lo_r[i], hi_r[i]) for i in range(3)])
    box_hi = Vector([max(lo_r[i], hi_r[i]) for i in range(3)])
    hj = J["Head"]
    cells = set()
    for poly in me.polygons:
        c = poly.center
        if not all(box_lo[i] <= c[i] <= box_hi[i] for i in range(3)) or math.hypot(c.x - hj.x, c.y - hj.y) < rp["off"]:
            continue
        uv = [Vector((uvl[li].uv[0] * (W - 1), uvl[li].uv[1] * (H - 1))) for li in poly.loop_indices]
        for k in range(1, len(uv) - 1):
            a, b, d = uv[0], uv[k], uv[k + 1]
            x0, x1 = int(math.floor(min(a.x, b.x, d.x))), int(math.ceil(max(a.x, b.x, d.x)))
            y0, y1 = int(math.floor(min(a.y, b.y, d.y))), int(math.ceil(max(a.y, b.y, d.y)))
            den = (b.y - d.y) * (a.x - d.x) + (d.x - b.x) * (a.y - d.y)
            if abs(den) < 1e-9:
                continue
            for yy in range(max(y0, 0), min(y1, H - 1) + 1):
                for xx in range(max(x0, 0), min(x1, W - 1) + 1):
                    l1 = ((b.y - d.y) * (xx - d.x) + (d.x - b.x) * (yy - d.y)) / den
                    l2 = ((d.y - a.y) * (xx - d.x) + (a.x - d.x) * (yy - d.y)) / den
                    if l1 >= -0.05 and l2 >= -0.05 and 1 - l1 - l2 >= -0.05:
                        cells.add((yy, xx))
    cells = sorted(cells)
    hsv = [colorsys.rgb_to_hsv(*px[yy, xx, :3]) for yy, xx in cells]
    bad = [(cell, v) for cell, (h, s, v) in zip(cells, hsv) if s > rp["sat"] and (h * 360 < rp["hue"] or h * 360 > 345)]
    good = np.array([px[yy, xx, :3] for (yy, xx), (h, s, v) in zip(cells, hsv) if h * 360 >= rp["hue"] and s < rp["sat"] - 0.06 and v > 0.45])
    fur = np.median(good, axis=0)
    bad_v = float(np.median([v for _, v in bad]))
    for (yy, xx), v in bad:
        px[yy, xx, :3] = np.clip(fur * (v / bad_v), 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.update()
    print(f"[tripo] repaint {rp['name']}: {len(bad)} of {len(cells)} pixels to {tuple(round(float(x), 2) for x in fur)}")

# ---------- atlas_after ----------
# A prop's colour map in a strip under the body's (one material, one draw): the image grows by `atlas` rows, the
# body's UVs are squeezed into the top, the prop's into an `atlas`-pixel square at the strip's left.

me = body.data
uv = me.uv_layers.active.data
for prop_mat_name, prop_img, size in PROP_FACES:
    slots = [m.name if m else None for m in me.materials]
    pi = slots.index(prop_mat_name)
    bi = next(i for i, n in enumerate(slots) if n not in {x[0] for x in PROP_FACES})
    tex = lambda m: next(n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE")
    body_img = tex(me.materials[bi])
    W, H = body_img.size
    prop_img.scale(size, size)
    big = bpy.data.images.new(body_img.name + "_atlas", W, H + size)
    px_body = list(body_img.pixels)
    px_prop = list(prop_img.pixels)
    px = [0.0] * (W * (H + size) * 4)
    # Blender's rows run bottom to top: the strip is rows 0..size, the body above it.
    for r in range(size):
        px[r * W * 4 : r * W * 4 + size * 4] = px_prop[r * size * 4 : (r + 1) * size * 4]
    px[size * W * 4 :] = px_body
    big.pixels = px
    big.pack()
    prop_img.use_fake_user = False
    for n in me.materials[bi].node_tree.nodes:
        if n.type == "TEX_IMAGE":
            n.image = big
    for p in me.polygons:
        if p.material_index not in (pi, bi):
            continue  # a later prop retains its own UVs/material until its strip is added
        is_prop = p.material_index == pi
        for li in p.loop_indices:
            u_, v_ = uv[li].uv
            if is_prop:
                uv[li].uv = (u_ * size / W, v_ * size / (H + size))
            else:
                uv[li].uv = (u_, (size + v_ * H) / (H + size))
        p.material_index = bi
    select_only(body)
    body.active_material_index = pi
    bpy.ops.object.material_slot_remove()
    print(f"[tripo] atlas {W}x{H + size}: the prop's map in a {size} px square under the body's")
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)

# ---------- units ----------
# Meshy's builds keep the skeleton in centimetre-sized units under an Armature node scaled down (0.0135), and the
# client counts on it: what it hangs on a bone is scaled with the bone (the generic wind-up glow on the weapon hand
# stays a point, as the champions' own code effects draw their casts). The same here: the data a hundred times larger,
# the armature object a hundredth, the mesh under it.
UNIT = 0.01
body.parent = None
for o in (rig, body):
    o.matrix_world = Matrix.Scale(1 / UNIT, 4) @ o.matrix_world
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
rig.scale = (UNIT, UNIT, UNIT)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()

# ---------- export ----------

select_only(rig, body)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_skins=True,
    export_animations=False,
    export_image_format="JPEG",
)
print(f"[tripo] wrote {out}")
