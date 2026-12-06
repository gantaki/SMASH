# Keys clips by hand on a built, rigged champion and adds them to its file (replacing any of the same name); drops
# the clips the game no longer plays on it (`drop`).
#
#   blender -b --factory-startup --python tools/blender/key_clips.py -- <champion> <in.glb> <out.glb>
#
# The input is an unpacked build (Blender's importer reads no meshopt, ADR 0039): for a body remade in Tripo, the
# output of retarget_clips.py. Pack the result with `pnpm models:pack`.
#
# A clip is a few key poses at 24 fps (`keys`: frame and pose name, "base" for the base pose), each built on a base
# pose (the first frame of a clip in the file, so the clip leaves and returns to the stance the game blends from) by
# turning bones in the character's own frame: F ahead, U up, S the character's left, and O out to the side of a limb
# (left for the left arm or leg, right for the right). Directions are mixes of these, e.g. {"F": 1, "O": 0.25}.
# A pose may name, in the order they are done:
#   square share of the turn that brings the chest (and the head) round to face ahead, from a stance that stands
#          half-turned, so both arms leave from square shoulders;
#   hips   [(axis, degrees)] turns of the pelvis (and all above it) about S (+ tips forward) or U (+ turns to the left);
#   drop   metres the pelvis sinks (the feet stay planted: the legs bend to reach them, knees the way they bent);
#   thigh, shin   directions the legs point along instead (a tuck, the feet off the floor);
#   lean   [(axis, degrees)] turns of the spine (Spine02, Spine01, Spine sharing it) about S (+ bows forward) or U;
#   head   [(axis, degrees)] turns of the neck and the head, sharing it, the same way;
#   clav   degrees: the shoulder turned about U, + forward (the shoulders come round ahead when he pushes);
#   arm, forearm   directions the upper arm and the forearm point along;
#   hand   (fingers' direction, palm's direction): the palm is laid square to the fingers;
#   spread degrees the fingers fan apart in the palm's plane, and curl degrees each finger joint bends into the palm.
# The limb keys are done on both sides alike, mirrored; "L" and "R" hold one side's own (a throwing arm).
# A champion whose weapon rides one hand (`prop`: the bone, and how far out along it its head starts, a share of its
# length, measured on the mesh at rest) may also name, in that side's own keys, after the limbs:
#   prop   {"dir": where the weapon points from the hand to its head, "face": where its head's striking face looks
#          (laid square to dir), optionally "at": a point {F, U, O} in metres from the floor under the hips of the
#          base pose for the middle of its head, reached by a two-bone reach of the arm, the elbow toward "elbow"};
#          the head lies on the floor with U its half-height (`prop_half` in the log), so the face lands flat on it
#          whatever the arm does;
#   grip   the other hand on the haft, this share of the way from the hand to the head's middle, by the same reach
#          ("grip_elbow" its elbow).
# Bones a pose does not name keep the base pose.
import math
import re
import sys

import bpy
from mathutils import Matrix, Vector

# The hand mirror in Jana's left fist points along the hand's fingers x palm the other way, its face against her
# fingers: `MIRROR_UP` holds it upright, its face ahead (fingers back, palm out), whatever the arm does.
MIRROR_UP = ({"F": -1}, {"O": 1})


def FLIP(deg):
    """A pose of Atrax's back somersault, `deg` degrees over: the hips turned back about S, and the tuck (knees to the
    chest, forearms over the shins), laid out in the body's own frame, turned with it. Directions are in the
    character's frame (aimed after the hips' turn), so each is turned by hand: (F, U) in the body to the world's."""
    t = math.radians(deg)

    def over(d):
        f, u = d.get("F", 0), d.get("U", 0)
        return {"F": f * math.cos(t) - u * math.sin(t), "U": f * math.sin(t) + u * math.cos(t), "O": d.get("O", 0)}

    return {
        "square": 1,
        "hips": [("S", -deg)],
        "thigh": over({"F": 0.9, "U": 0.35, "O": 0.2}),
        "shin": over({"F": -0.25, "U": -0.95, "O": 0.1}),
        "arm": over({"F": 0.8, "U": -0.35, "O": 0.45}),
        "forearm": over({"F": 0.2, "U": -0.6, "O": -0.75}),
        "curl": 60,
    }


CLIPS = {
    "feint": {
        # Lune's clips came over with her idle, walk, run and hit (retarget_clips.py --plant); her ability clips go.
        "drop": ["maelstrom", "push", "shard", "well"],
        "clips": {
            # Fake Out, the bluff: the mirror snapped up before her face (hit me, it is only a reflection) and the right
            # hand flourished out to the side, a dip and a lean back. No wind-up: it plays as she takes the stance, and
            # only for her own team: the other team is not shown the Fake Out at all (GameView skips its fire).
            "bluff": {"base": "idle", "keys": [(0, "base"), (4, "bluff_peek"), (10, "bluff_hold"), (17, "base")]},
            # Double, the conjurer's reveal: the right hand gathers the cape at the left hip, then sweeps out ahead and
            # to the right, palm up, with a little curtsy: there she is. No wind-up; for the other team every double
            # out makes the same move with her.
            "conjure": {"base": "idle", "keys": [(0, "base"), (4, "conjure_gather"), (8, "conjure_present"), (12, "conjure_hold"), (20, "base")]},
            # Quick Feather, thrown like a card: the right hand drawn back across to the left shoulder, the chest turned
            # away; the backhand whips it straight out ahead and on round to the right. Let go at frame 8 of 18:
            # `strike` 0.44 in characters.ts, over the 0.3 s wind-up.
            "flick": {"base": "idle", "keys": [(0, "base"), (5, "flick_cock"), (8, "flick_out"), (11, "flick_follow"), (18, "base")]},
            # Pincer, the weighted feather, thrown overhand like a dart: the arm reaches back and up while the mirror
            # comes up ahead at the mark, the body turns its right side away and sinks, then the throw turns it
            # through. Let go at frame 15 of 28: `strike` 0.54 over the 0.55 s wind-up.
            "dart": {"base": "idle", "keys": [(0, "base"), (6, "dart_reach"), (12, "dart_cock"), (15, "dart_out"), (19, "dart_follow"), (28, "base")]},
            # Lure: the mirror flashed up at the mark while the right hand lobs the glinting feather underhand, palm
            # up. Let go at frame 9 of 22: `strike` 0.41 over the 0.35 s wind-up.
            "lure": {"base": "idle", "keys": [(0, "base"), (5, "lure_gather"), (9, "lure_toss"), (13, "lure_hold"), (22, "base")]},
            # Switch: a conjurer's flourish, the arms crossed over the chest and flung wide as she and her Double trade
            # places (frame 3 of 14: `strike` 0.21 over the 0.15 s wind-up).
            "switch": {"base": "idle", "keys": [(0, "base"), (3, "switch_wrap"), (6, "switch_open"), (14, "base")]},
            # Hall of Mirrors: the mirror drawn to the chest under the right hand, then held high overhead, its face
            # ahead, the right arm flung out. Raised at frame 12 of 26: `strike` 0.46 over the 0.5 s wind-up.
            "mirrors": {"base": "idle", "keys": [(0, "base"), (6, "hall_gather"), (12, "hall_raise"), (16, "hall_hold"), (26, "base")]},
        },
        "poses": {
            "bluff_peek": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", -8), ("U", -10)],
                "head": [("S", -6)],
                "L": {"arm": {"F": 0.75, "O": -0.05, "U": -0.2}, "forearm": {"U": 1, "F": 0.3, "O": -0.9}, "hand": MIRROR_UP},
                "R": {"arm": {"O": 1, "U": -0.1, "F": 0.25}, "forearm": {"O": 0.7, "U": 0.55, "F": 0.3}, "hand": ({"O": 1, "U": 0.6}, {"F": 1}), "spread": 22, "curl": 0},
            },
            "bluff_hold": {
                "square": 1,
                "drop": 0.06,
                "lean": [("S", -10), ("U", -12)],
                "head": [("S", -8)],
                "L": {"arm": {"F": 0.75, "O": -0.05, "U": -0.15}, "forearm": {"U": 1, "F": 0.3, "O": -0.9}, "hand": MIRROR_UP},
                "R": {"arm": {"O": 1, "U": 0.0, "F": 0.2}, "forearm": {"O": 0.65, "U": 0.65, "F": 0.25}, "hand": ({"O": 0.9, "U": 0.8}, {"F": 1}), "spread": 25, "curl": 0},
            },
            "conjure_gather": {
                "square": 1,
                "drop": 0.03,
                "lean": [("U", 22), ("S", 6)],
                "head": [("U", 10)],
                "R": {"arm": {"F": 0.5, "O": -0.6, "U": -0.6}, "forearm": {"F": 0.2, "O": -0.9, "U": -0.4}, "hand": ({"O": -1, "U": -0.4}, {"U": -1}), "curl": 45},
                "L": {"arm": {"F": 0.1, "O": 0.5, "U": -0.85}, "forearm": {"F": 0.4, "O": 0.3, "U": -0.6}, "hand": MIRROR_UP},
            },
            "conjure_present": {
                "square": 1,
                "drop": 0.08,
                "lean": [("U", -15), ("S", 10)],
                "head": [("U", -12), ("S", 6)],
                "R": {"clav": 10, "arm": {"F": 0.7, "O": 0.7, "U": 0.25}, "forearm": {"F": 0.75, "O": 0.6, "U": 0.35}, "hand": ({"F": 0.6, "O": 0.8}, {"U": 1}), "spread": 22, "curl": 0},
                "L": {"arm": {"F": -0.2, "O": 0.6, "U": -0.75}, "forearm": {"F": 0.2, "O": 0.5, "U": -0.6}, "hand": MIRROR_UP},
            },
            "conjure_hold": {
                "square": 1,
                "drop": 0.07,
                "lean": [("U", -18), ("S", 8)],
                "head": [("U", -12), ("S", 5)],
                "R": {"clav": 8, "arm": {"F": 0.65, "O": 0.75, "U": 0.2}, "forearm": {"F": 0.7, "O": 0.65, "U": 0.3}, "hand": ({"F": 0.6, "O": 0.8}, {"U": 1}), "spread": 18, "curl": 5},
                "L": {"arm": {"F": -0.2, "O": 0.6, "U": -0.75}, "forearm": {"F": 0.2, "O": 0.5, "U": -0.6}, "hand": MIRROR_UP},
            },
            "flick_cock": {
                "square": 1,
                "lean": [("U", 30)],
                "R": {
                    "clav": 10,
                    "arm": {"F": 0.6, "O": -0.7, "U": 0.1},
                    "forearm": {"F": -0.6, "O": -0.6, "U": 0.5},
                    "hand": ({"O": -1, "U": 0.3}, {"U": -1}),
                    "curl": 30,
                },
                "L": {"hand": MIRROR_UP},
            },
            "flick_out": {
                "square": 1,
                "lean": [("U", -20)],
                "R": {
                    "clav": 15,
                    "arm": {"F": 1, "O": 0.25, "U": 0.15},
                    "forearm": {"F": 1, "O": 0.35, "U": 0.1},
                    "hand": ({"F": 1, "O": 0.4}, {"U": -1}),
                    "spread": 10,
                    "curl": 5,
                },
                "L": {"hand": MIRROR_UP},
            },
            "flick_follow": {
                "square": 1,
                "lean": [("U", -28)],
                "R": {
                    "clav": 8,
                    "arm": {"F": 0.7, "O": 0.7, "U": 0.0},
                    "forearm": {"F": 0.5, "O": 0.85, "U": -0.1},
                    "hand": ({"O": 1, "F": 0.3}, {"U": -1}),
                    "spread": 8,
                    "curl": 10,
                },
                "L": {"hand": MIRROR_UP},
            },
            "dart_reach": {
                "square": 1,
                "lean": [("U", -20)],
                "R": {
                    "arm": {"U": 0.5, "O": 0.6, "F": -0.5},
                    "forearm": {"U": 0.9, "F": -0.3},
                    "hand": ({"U": 1, "F": 0.2}, {"F": 1}),
                    "curl": 40,
                },
                "L": {"arm": {"F": 0.8, "O": 0.35, "U": 0.1}, "forearm": {"F": 1, "U": 0.3}, "hand": MIRROR_UP},
            },
            "dart_cock": {
                "square": 1,
                "drop": 0.05,
                "lean": [("U", -40), ("S", -8)],
                "R": {
                    "clav": -12,
                    "arm": {"U": 0.7, "O": 0.45, "F": -0.55},
                    "forearm": {"U": 0.6, "F": -0.75, "O": 0.1},
                    "hand": ({"U": 0.3, "F": -1}, {"O": -1}),
                    "curl": 40,
                },
                "L": {"arm": {"F": 1, "O": 0.15, "U": 0.25}, "forearm": {"F": 1, "U": 0.25}, "hand": MIRROR_UP},
            },
            "dart_out": {
                "square": 1,
                "drop": 0.08,
                "lean": [("U", 25), ("S", 14)],
                "R": {
                    "clav": 15,
                    "arm": {"F": 1, "O": 0.1, "U": 0.2},
                    "forearm": {"F": 1, "U": -0.05},
                    "hand": ({"F": 1, "U": -0.2}, {"U": -1}),
                    "spread": 10,
                    "curl": 5,
                },
                "L": {"arm": {"F": -0.3, "O": 0.8, "U": -0.5}, "forearm": {"F": 0.3, "O": 0.4, "U": -0.8}, "hand": MIRROR_UP},
            },
            "dart_follow": {
                "square": 1,
                "drop": 0.09,
                "lean": [("U", 35), ("S", 20)],
                "R": {"arm": {"F": 0.6, "O": -0.5, "U": -0.5}, "forearm": {"F": 0.5, "O": -0.6, "U": -0.5}, "curl": 15},
                "L": {"arm": {"F": -0.3, "O": 0.8, "U": -0.5}, "forearm": {"F": 0.3, "O": 0.4, "U": -0.8}, "hand": MIRROR_UP},
            },
            "lure_gather": {
                "square": 1,
                "lean": [("S", -5)],
                "R": {
                    "arm": {"F": -0.4, "O": 0.4, "U": -0.8},
                    "forearm": {"F": -0.5, "U": -0.8, "O": 0.2},
                    "hand": ({"U": -1, "F": -0.3}, {"F": 1}),
                    "curl": 30,
                },
                "L": {"arm": {"F": 0.5, "O": 0.6, "U": 0.2}, "forearm": {"F": 0.6, "U": 0.7}, "hand": MIRROR_UP},
            },
            "lure_toss": {
                "square": 1,
                "lean": [("S", 6)],
                "R": {
                    "arm": {"F": 1, "U": 0.1, "O": 0.15},
                    "forearm": {"F": 1, "U": 0.35},
                    "hand": ({"F": 1, "U": 0.3}, {"U": 1}),
                    "spread": 12,
                    "curl": 0,
                },
                "L": {"arm": {"F": 0.75, "O": 0.45, "U": 0.35}, "forearm": {"F": 0.8, "U": 0.6}, "hand": MIRROR_UP},
            },
            "lure_hold": {
                "square": 1,
                "lean": [("S", 4)],
                "R": {
                    "arm": {"F": 1, "U": 0.05, "O": 0.2},
                    "forearm": {"F": 1, "U": 0.25},
                    "hand": ({"F": 1, "U": 0.2}, {"U": 1}),
                    "spread": 10,
                    "curl": 10,
                },
                "L": {"arm": {"F": 0.75, "O": 0.45, "U": 0.35}, "forearm": {"F": 0.8, "U": 0.6}, "hand": MIRROR_UP},
            },
            "switch_wrap": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 10)],
                "head": [("S", 10)],
                "arm": {"F": 0.7, "O": -0.5, "U": -0.2},
                "forearm": {"F": 0.2, "O": -1, "U": 0.3},
                "L": {"hand": MIRROR_UP},
            },
            "switch_open": {
                "square": 1,
                "drop": 0.02,
                "lean": [("S", -10)],
                "head": [("S", -8)],
                "arm": {"O": 1, "U": 0.35, "F": 0.2},
                "forearm": {"O": 1, "U": 0.45, "F": 0.1},
                "R": {"hand": ({"O": 1, "U": 0.3}, {"F": 1}), "spread": 20, "curl": 0},
                "L": {"hand": MIRROR_UP},
            },
            "hall_gather": {
                "square": 1,
                "drop": 0.1,
                "lean": [("S", 12)],
                "head": [("S", 10)],
                "R": {"arm": {"F": 0.6, "O": -0.3, "U": -0.4}, "forearm": {"F": 0.3, "O": -0.9, "U": 0.4}, "curl": 10},
                "L": {"arm": {"F": 0.6, "O": 0.1, "U": -0.6}, "forearm": {"F": 0.4, "O": -0.6, "U": 0.6}, "hand": MIRROR_UP},
            },
            "hall_raise": {
                "square": 1,
                "lean": [("S", -14)],
                "head": [("S", -18)],
                "L": {"arm": {"U": 1, "O": 0.25, "F": 0.1}, "forearm": {"U": 1, "O": 0.05, "F": 0.1}, "hand": MIRROR_UP},
                "R": {"arm": {"O": 1, "U": 0.2, "F": -0.15}, "forearm": {"O": 1, "U": 0.3}, "hand": ({"O": 1}, {"F": 1}), "spread": 18, "curl": 0},
            },
            "hall_hold": {
                "square": 1,
                "lean": [("S", -12)],
                "head": [("S", -15)],
                "L": {"arm": {"U": 1, "O": 0.25, "F": 0.12}, "forearm": {"U": 1, "O": 0.05, "F": 0.12}, "hand": MIRROR_UP},
                "R": {"arm": {"O": 1, "U": 0.15, "F": -0.1}, "forearm": {"O": 1, "U": 0.25}, "hand": ({"O": 1}, {"F": 1}), "spread": 15, "curl": 5},
            },
        },
    },
    "quill": {
        # The retargeted clips no ability of his plays any more: the one-handed throw the spray was, the back jump,
        # the trap's throw down; the guard pose and the crouched throw, which keyed clips replace (characters.ts).
        "drop": ["shot", "hop", "trap", "brace", "charge"],
        "clips": {
            # Quill Spray, both paws (the fan leaves the middle of him): the paws drawn in to the chest, palms out,
            # elbows back; then shoved out ahead together, arms straight and a little apart (the fan's two edges),
            # palms open ahead and the fingers spread; held a moment and back to the stance. The shove lands on frame 8
            # of 19: `strike` 0.42 in characters.ts, where the client fits it to the 0.3 s wind-up.
            "spray": {"base": "idle", "keys": [(0, "base"), (5, "gather"), (8, "shove"), (11, "shove_hold"), (19, "base")]},
            # Long Quill: the right paw pulls a quill out of the crown over its shoulder while the left comes forward;
            # the body turns its right side away, the paw cocked high behind the head and the left paw pointing at the
            # mark; then the throw, the body turning through and bowing, the arm over and down across him. It lets go
            # at frame 13.5 of 30, the paw passing the shoulder: `strike` 0.45 over the 0.6 s wind-up.
            "longquill": {"base": "idle", "keys": [(0, "base"), (5, "reach"), (11, "cock"), (14, "hurl"), (18, "follow"), (30, "base")]},
            # Quill Rain: he rears up, back arched and paws flung out behind, and whips down into a deep bow that throws
            # the sheaf off the crown on his back, up over his head toward the circle. The bow lands on frame 9 of 22:
            # `strike` 0.41 over the 0.35 s wind-up.
            "rain": {"base": "idle", "keys": [(0, "base"), (5, "rear"), (9, "bow"), (12, "bow_hold"), (22, "base")]},
            # Bristle: hunched over the crown, knees bent, head down, forearms crossed before the chest; the view turns
            # his back to the cursor. Reached over the 0.3 s wind-up and held through the stance (`hold`).
            "bristle": {"base": "idle", "keys": [(0, "base"), (7, "hunch")]},
            # Tumble: tucked into a ball (knees to the chest, paws round the shins, head down) for the view to roll;
            # reached in the first fifth and held, the clip fitted to the roll (`hold`).
            "tuck": {"base": "idle", "keys": [(0, "base"), (3, "tuck"), (15, "tuck")]},
            # Quillburst: the wind-up crouches him deep into a ball, paws round the knees (`coil`, reached over the
            # wind-up while the view tips and spins him), and the volley throws him open, paws and chest flung out,
            # back arched, head up, before he settles back into the stance (`release`).
            "coil": {"base": "idle", "keys": [(0, "base"), (12, "coil")]},
            "release": {"base": "idle", "keys": [(0, "coil"), (3, "burst"), (8, "burst_hold"), (20, "base")]},
        },
        "poses": {
            "gather": {
                "square": 1,
                "lean": [("S", -6)],
                "clav": -10,
                "arm": {"F": -0.35, "O": 0.55, "U": -0.75},
                "forearm": {"F": 0.75, "U": 0.55, "O": -0.35},
                "hand": ({"U": 1, "F": 0.15, "O": -0.1}, {"F": 1, "O": -0.2}),
                "spread": 4,
                "curl": 25,
            },
            "shove": {
                "square": 1,
                "lean": [("S", 10)],
                "clav": 14,
                "arm": {"F": 1, "O": 0.28, "U": 0.02},
                "forearm": {"F": 1, "O": 0.3, "U": 0.08},
                "hand": ({"U": 1, "F": 0.3, "O": 0.15}, {"F": 1, "O": 0.2}),
                "spread": 12,
                "curl": 0,
            },
            "shove_hold": {
                "square": 1,
                "lean": [("S", 8)],
                "clav": 10,
                "arm": {"F": 1, "O": 0.3, "U": -0.05},
                "forearm": {"F": 1, "O": 0.32, "U": 0.0},
                "hand": ({"U": 1, "F": 0.45, "O": 0.15}, {"F": 1, "O": 0.15, "U": -0.3}),
                "spread": 10,
                "curl": 8,
            },
            "reach": {
                "square": 1,
                "lean": [("U", -15)],
                "R": {
                    "arm": {"U": 0.9, "O": 0.35, "F": -0.15},
                    "forearm": {"U": -0.2, "F": -0.65, "O": -0.6},
                    "hand": ({"U": 0.5, "F": -0.7}, {"O": -1}),
                    "curl": 70,
                },
                "L": {"arm": {"F": 0.6, "O": 0.45, "U": -0.45}, "forearm": {"F": 0.9, "U": 0.2}, "curl": 25},
            },
            "cock": {
                "square": 1,
                "drop": 0.06,
                "lean": [("U", -35), ("S", -8)],
                "R": {
                    "clav": -10,
                    "arm": {"U": 0.7, "O": 0.5, "F": -0.5},
                    "forearm": {"U": 0.8, "F": -0.5, "O": 0.1},
                    "hand": ({"U": 1, "F": -0.3}, {"F": 1}),
                    "curl": 70,
                },
                "L": {"arm": {"F": 1, "O": 0.2, "U": 0.15}, "forearm": {"F": 1, "U": 0.15}, "hand": ({"F": 1}, {"U": -1}), "curl": 20},
            },
            "hurl": {
                "square": 1,
                "drop": 0.1,
                "lean": [("U", 25), ("S", 15)],
                "R": {
                    "clav": 15,
                    "arm": {"F": 1, "O": 0.1, "U": 0.15},
                    "forearm": {"F": 1, "U": -0.1},
                    "hand": ({"F": 1, "U": -0.3}, {"U": -1}),
                    "spread": 8,
                    "curl": 10,
                },
                "L": {"arm": {"F": -0.3, "O": 0.7, "U": -0.7}, "forearm": {"F": 0.4, "U": -0.8}, "curl": 30},
            },
            "follow": {
                "square": 1,
                "drop": 0.12,
                "lean": [("U", 35), ("S", 25)],
                "R": {"arm": {"F": 0.7, "O": -0.5, "U": -0.5}, "forearm": {"F": 0.6, "O": -0.6, "U": -0.4}, "curl": 20},
                "L": {"arm": {"F": -0.5, "O": 0.6, "U": -0.6}, "forearm": {"F": 0.3, "U": -0.9}, "curl": 30},
            },
            "rear": {
                "square": 1,
                "lean": [("S", -15)],
                "head": [("S", -15)],
                "clav": -10,
                "arm": {"O": 0.8, "U": 0.3, "F": -0.4},
                "forearm": {"O": 0.6, "U": 0.6, "F": -0.3},
                "hand": ({"U": 0.6, "O": 0.6}, {"F": 1}),
                "spread": 10,
            },
            "bow": {
                "square": 1,
                "hips": [("S", 15)],
                "drop": 0.12,
                "lean": [("S", 35)],
                "head": [("S", -10)],
                "arm": {"F": -0.7, "O": 0.4, "U": -0.6},
                "forearm": {"F": -0.6, "O": 0.3, "U": -0.7},
                "hand": ({"U": -1, "F": -0.4}, {"F": -1}),
                "spread": 8,
            },
            "bow_hold": {
                "square": 1,
                "hips": [("S", 12)],
                "drop": 0.1,
                "lean": [("S", 30)],
                "head": [("S", -5)],
                "arm": {"F": -0.5, "O": 0.45, "U": -0.75},
                "forearm": {"F": -0.3, "O": 0.3, "U": -0.9},
            },
            "hunch": {
                "square": 1,
                "hips": [("S", 10)],
                "drop": 0.15,
                "lean": [("S", 30)],
                "head": [("S", 15)],
                "clav": 12,
                "arm": {"F": 0.55, "O": 0.35, "U": -0.75},
                "forearm": {"F": 0.35, "O": -0.85, "U": 0.4},
                "hand": ({"O": -1, "U": 0.3}, {"F": -1, "U": -0.3}),
                "curl": 60,
            },
            "tuck": {
                "square": 1,
                "hips": [("S", 20)],
                "thigh": {"F": 0.9, "U": 0.45, "O": 0.1},
                "shin": {"F": -0.3, "U": -0.95},
                "lean": [("S", 45)],
                "head": [("S", 30)],
                "clav": 10,
                "arm": {"F": 0.8, "U": -0.45, "O": 0.35},
                "forearm": {"F": 0.2, "O": -0.9, "U": -0.4},
                "hand": ({"O": -1, "U": -0.2}, {"F": -1, "U": -0.5}),
                "curl": 70,
            },
            "coil": {
                "square": 1,
                "hips": [("S", 25)],
                "drop": 0.42,
                "lean": [("S", 45)],
                "head": [("S", 25)],
                "clav": 10,
                "arm": {"F": 0.7, "U": -0.65, "O": 0.3},
                "forearm": {"F": 0.35, "O": -0.85, "U": -0.3},
                "hand": ({"O": -1, "U": -0.3}, {"F": -1, "U": -0.4}),
                "curl": 60,
            },
            "burst": {
                "square": 1,
                "hips": [("S", -5)],
                "lean": [("S", -20)],
                "head": [("S", -20)],
                "clav": -10,
                "arm": {"O": 1, "U": 0.45, "F": 0.15},
                "forearm": {"O": 1, "U": 0.55, "F": 0.1},
                "hand": ({"O": 1, "U": 0.4}, {"F": 1}),
                "spread": 18,
                "curl": 0,
            },
            "burst_hold": {
                "square": 1,
                "lean": [("S", -15)],
                "head": [("S", -10)],
                "arm": {"O": 1, "U": 0.3, "F": 0.15},
                "forearm": {"O": 1, "U": 0.35, "F": 0.1},
                "hand": ({"O": 1, "U": 0.3}, {"F": 1}),
                "spread": 12,
            },
        },
    },
    "latch": {
        # Grakk's clips came over with his idle (a half-turned fighter's crouch), walk, run and hit (retarget_clips.py
        # --plant); his ability clips go. Every clip of Atrax's own is keyed here.
        "drop": ["attack", "bash", "cast", "leap", "spin"],
        "clips": {
            # Fang, the quick strike, one hook and then the other (characters.ts `alternate`): the arm drawn back out
            # to its side and high, the hook up, the chest turned away; then swept flat across ahead in a single frame,
            # the hook leading, the chest turning through, and straight back. Lightning (6 December 2026, the owner's
            # call): drawn back late, cut on frame 4 of 8, back by frame 8: `strike` 0.5, so the 0.15 s wind-up plays
            # the clip in 0.3 s (characters.ts `min`, shorter than the usual shortest).
            "fang_r": {"base": "idle", "keys": [(0, "base"), (3, "fang_r_cock"), (4, "fang_r_cut"), (5, "fang_r_follow"), (8, "base")]},
            "fang_l": {"base": "idle", "keys": [(0, "base"), (3, "fang_l_cock"), (4, "fang_l_cut"), (5, "fang_l_follow"), (8, "base")]},
            # The heavy Fang (after a landing, every one in a Frenzy; GAME_DESIGN §3 "To animate"): both arms raised,
            # the forearms crossed above the brow with the palms in, the body drawn up and back; then torn down and
            # apart into a crouch in a single frame, a cutting cross from above, both hooks ahead. Torn down on frame
            # 7 of 12: `strike` 0.58 over the 0.3 s wind-up, the clip in 0.51 s.
            "fang_heavy": {"base": "idle", "keys": [(0, "base"), (3, "cross_raise"), (6, "cross_high"), (7, "cross_tear"), (8, "cross_tear_hold"), (12, "base")]},
            # Dragline: the left hand points at the mark while the right is drawn back to the shoulder, palm ahead;
            # then flung out straight along the aim, the wrist cocked up and the fingers spread, the line leaving the
            # wrist. Out on frame 10 of 22: `strike` 0.45 over the 0.4 s wind-up.
            "dragline": {"base": "idle", "keys": [(0, "base"), (5, "line_draw"), (10, "line_fling"), (13, "line_hold"), (22, "base")]},
            # Pounce, fitted to the leap (characters.ts plays it over the flight): a spring off both feet, the arms
            # swept back; tucked high with the hooks spread ahead like a jumping spider's forelegs; the legs reaching
            # for the floor; down in a crouch, hands near the floor, which the idle fades back from.
            "pounce": {"base": "idle", "keys": [(0, "base"), (2, "pounce_spring"), (6, "pounce_tuck"), (10, "pounce_reach"), (13, "pounce_land"), (15, "pounce_land")]},
            # Backflip's stance: low, the forearms crossed upright before the face with the hooks out, weight on the
            # toes. Reached quickly and held for the stance (`hold`).
            "guard": {"base": "idle", "keys": [(0, "base"), (3, "guard")]},
            # The vault out of it (characters.ts `leap`): a tucked back somersault, fitted to the 0.3 s in the air, the
            # body turned over a quarter at a time about the hips, down into a crouch.
            "flip": {"base": "idle", "keys": [(0, "base"), (2, "flip_60"), (4, "flip_150"), (6, "flip_240"), (8, "flip_330"), (10, "flip_land")]},
            # Silk Spray: both hands drawn back to the hips, wrists together; then thrust out ahead low, wrists
            # together and the palms open (the cone leaves the wrists), the body bowing into it. Out on frame 8 of 18:
            # `strike` 0.44 over the 0.3 s wind-up.
            "spray": {"base": "idle", "keys": [(0, "base"), (4, "spray_gather"), (8, "spray_out"), (12, "spray_hold"), (18, "base")]},
            # Grapple Stake, no wind-up (it is thrown as the clip starts): cocked over the right shoulder at once and
            # hurled overhand up ahead (the arc), the left arm swept back, the body bowing through.
            "stake": {"base": "idle", "keys": [(0, "base"), (1, "stake_cock"), (3, "stake_throw"), (6, "stake_follow"), (13, "base")]},
            # Frenzy, no wind-up: hunched over the hooks, then reared up, head back and arms flung wide and low, the
            # fingers clawed: the hunt is on.
            "frenzy": {"base": "idle", "keys": [(0, "base"), (3, "frenzy_hunch"), (7, "frenzy_roar"), (14, "frenzy_roar_hold"), (22, "base")]},
            # The perch (status `perch`), played standing in place of the idle while he is up (characters.ts
            # `perch`): crouched deep on the wall's top like a spider, hands on it between his feet, head up and
            # looking ahead; a slow breath.
            "perch": {"base": "idle", "keys": [(0, "perch"), (12, "perch_breathe"), (24, "perch")]},
        },
        "poses": {
            **{
                f"fang_{s.lower()}_cock": {
                    "square": 0.7,
                    "drop": 0.06,
                    "lean": [("U", -24 if s == "R" else 24)],
                    s: {"clav": -8, "arm": {"O": 1, "U": 0.3, "F": -0.25}, "forearm": {"O": 0.45, "U": 0.65, "F": -0.55}, "hand": ({"U": 1, "O": 0.2}, {"F": 1}), "curl": 30},
                }
                for s in ("R", "L")
            },
            **{
                f"fang_{s.lower()}_cut": {
                    "square": 0.7,
                    "drop": 0.1,
                    "lean": [("U", 24 if s == "R" else -24), ("S", 10)],
                    s: {"clav": 16, "arm": {"F": 0.95, "O": -0.25, "U": 0.05}, "forearm": {"F": 0.45, "O": -0.9, "U": -0.05}, "hand": ({"O": -1, "F": 0.2}, {"U": -1}), "curl": 35},
                }
                for s in ("R", "L")
            },
            **{
                f"fang_{s.lower()}_follow": {
                    "square": 0.7,
                    "drop": 0.08,
                    "lean": [("U", 30 if s == "R" else -30), ("S", 12)],
                    s: {"clav": 14, "arm": {"F": 0.65, "O": -0.7, "U": -0.25}, "forearm": {"F": 0.15, "O": -0.9, "U": -0.35}, "hand": ({"O": -1, "U": -0.3}, {"U": -1}), "curl": 35},
                }
                for s in ("R", "L")
            },
            "cross_raise": {
                "square": 1,
                "lean": [("S", -8)],
                "head": [("S", -6)],
                "arm": {"U": 0.6, "F": 0.55, "O": 0.45},
                "forearm": {"O": -0.8, "U": 0.55, "F": 0.2},
                "hand": ({"O": -0.7, "U": 0.7}, {"F": -1}),
                "curl": 20,
            },
            "cross_high": {
                "square": 1,
                "lean": [("S", -14)],
                "head": [("S", -10)],
                "arm": {"U": 0.75, "F": 0.45, "O": 0.4},
                "forearm": {"O": -0.75, "U": 0.6, "F": 0.15},
                "hand": ({"O": -0.6, "U": 0.8}, {"F": -1}),
                "curl": 25,
            },
            "cross_tear": {
                "square": 1,
                "drop": 0.2,
                "lean": [("S", 30)],
                "head": [("S", -22)],
                "clav": 12,
                "arm": {"F": 0.9, "O": 0.42, "U": -0.25},
                "forearm": {"F": 0.75, "O": 0.5, "U": -0.45},
                "hand": ({"F": 0.7, "O": 0.5, "U": -0.4}, {"U": -1}),
                "curl": 40,
            },
            "cross_tear_hold": {
                "square": 1,
                "drop": 0.22,
                "lean": [("S", 32)],
                "head": [("S", -24)],
                "clav": 10,
                "arm": {"F": 0.8, "O": 0.5, "U": -0.4},
                "forearm": {"F": 0.65, "O": 0.55, "U": -0.5},
                "hand": ({"F": 0.6, "O": 0.55, "U": -0.5}, {"U": -1}),
                "curl": 40,
            },
            "line_draw": {
                "square": 1,
                "drop": 0.06,
                "lean": [("U", -28), ("S", -4)],
                "R": {"clav": -10, "arm": {"F": -0.55, "O": 0.6, "U": -0.1}, "forearm": {"F": 0.4, "U": 0.75, "O": -0.4}, "hand": ({"U": 0.8, "F": 0.5}, {"F": 1}), "curl": 15},
                "L": {"clav": 10, "arm": {"F": 1, "O": 0.15, "U": 0.12}, "forearm": {"F": 1, "O": 0.05, "U": 0.12}, "hand": ({"F": 1}, {"U": -1}), "curl": 50},
            },
            "line_fling": {
                "square": 1,
                "drop": 0.1,
                "lean": [("U", 26), ("S", 12)],
                "R": {"clav": 18, "arm": {"F": 1, "O": 0.05, "U": 0.12}, "forearm": {"F": 1, "O": -0.05, "U": 0.08}, "hand": ({"F": 0.6, "U": 0.8}, {"F": 1}), "spread": 22, "curl": 0},
                "L": {"clav": -6, "arm": {"F": -0.35, "O": 0.6, "U": -0.6}, "forearm": {"F": 0.3, "O": 0.4, "U": -0.75}, "curl": 40},
            },
            "line_hold": {
                "square": 1,
                "drop": 0.09,
                "lean": [("U", 24), ("S", 10)],
                "R": {"clav": 16, "arm": {"F": 1, "O": 0.08, "U": 0.08}, "forearm": {"F": 1, "O": 0.0, "U": 0.05}, "hand": ({"F": 0.7, "U": 0.7}, {"F": 1}), "spread": 18, "curl": 5},
                "L": {"clav": -6, "arm": {"F": -0.35, "O": 0.6, "U": -0.6}, "forearm": {"F": 0.3, "O": 0.4, "U": -0.75}, "curl": 40},
            },
            "pounce_spring": {
                "square": 1,
                "drop": 0.22,
                "lean": [("S", 30)],
                "head": [("S", -25)],
                "arm": {"F": -0.6, "O": 0.35, "U": -0.7},
                "forearm": {"F": -0.5, "O": 0.3, "U": -0.8},
                "curl": 30,
            },
            "pounce_tuck": {
                "square": 1,
                "hips": [("S", 18)],
                "thigh": {"F": 0.85, "U": 0.25, "O": 0.35},
                "shin": {"F": -0.2, "U": -0.95, "O": 0.15},
                "lean": [("S", 20)],
                "head": [("S", -25)],
                "clav": 12,
                "arm": {"F": 0.75, "O": 0.6, "U": 0.25},
                "forearm": {"F": 0.85, "O": 0.35, "U": -0.25},
                "hand": ({"F": 0.7, "U": -0.6}, {"U": -1}),
                "spread": 20,
                "curl": 45,
            },
            "pounce_reach": {
                "square": 1,
                "hips": [("S", 8)],
                "thigh": {"F": 0.35, "U": -0.9, "O": 0.25},
                "shin": {"F": -0.1, "U": -1, "O": 0.1},
                "lean": [("S", 15)],
                "head": [("S", -15)],
                "clav": 8,
                "arm": {"F": 0.7, "O": 0.65, "U": -0.1},
                "forearm": {"F": 0.75, "O": 0.3, "U": -0.55},
                "spread": 20,
                "curl": 40,
            },
            "pounce_land": {
                "square": 1,
                "drop": 0.42,
                "lean": [("S", 38)],
                "head": [("S", -32)],
                "clav": 10,
                "arm": {"F": 0.55, "O": 0.45, "U": -0.7},
                "forearm": {"F": 0.4, "O": 0.15, "U": -0.9},
                "hand": ({"F": 0.6, "U": -0.6}, {"U": -1}),
                "spread": 18,
                "curl": 30,
            },
            "guard": {
                "square": 1,
                "drop": 0.18,
                "lean": [("S", 14)],
                "head": [("S", -10)],
                "clav": 10,
                "arm": {"F": 0.6, "O": 0.5, "U": -0.6},
                "forearm": {"U": 0.85, "O": -0.5, "F": 0.2},
                "hand": ({"U": 1, "O": -0.2}, {"F": -1}),
                "curl": 55,
            },
            **{f"flip_{d}": FLIP(d) for d in (60, 150, 240, 330)},
            "flip_land": {
                "square": 1,
                "drop": 0.36,
                "lean": [("S", 32)],
                "head": [("S", -28)],
                "arm": {"F": 0.45, "O": 0.6, "U": -0.65},
                "forearm": {"F": 0.4, "O": 0.3, "U": -0.85},
                "curl": 30,
            },
            "spray_gather": {
                "square": 1,
                "drop": 0.1,
                "lean": [("S", -6)],
                "clav": -8,
                "arm": {"F": -0.55, "O": 0.35, "U": -0.75},
                "forearm": {"F": 0.75, "O": -0.55, "U": -0.1},
                "hand": ({"F": 0.6, "O": -0.6}, {"U": 1}),
                "curl": 40,
            },
            "spray_out": {
                "square": 1,
                "drop": 0.16,
                "lean": [("S", 22)],
                "head": [("S", -16)],
                "clav": 16,
                "arm": {"F": 1, "O": 0.18, "U": -0.12},
                "forearm": {"F": 1, "O": -0.12, "U": -0.05},
                "hand": ({"F": 0.6, "U": 0.75}, {"F": 1}),
                "spread": 24,
                "curl": 0,
            },
            "spray_hold": {
                "square": 1,
                "drop": 0.15,
                "lean": [("S", 20)],
                "head": [("S", -15)],
                "clav": 14,
                "arm": {"F": 1, "O": 0.22, "U": -0.1},
                "forearm": {"F": 1, "O": -0.05, "U": -0.02},
                "hand": ({"F": 0.7, "U": 0.7}, {"F": 1}),
                "spread": 20,
                "curl": 5,
            },
            "stake_cock": {
                "square": 1,
                "lean": [("U", -30), ("S", -10)],
                "head": [("U", 12)],
                "R": {"clav": -8, "arm": {"U": 0.6, "O": 0.5, "F": -0.6}, "forearm": {"U": 0.9, "F": -0.35, "O": -0.1}, "hand": ({"U": 1}, {"F": 1}), "curl": 60},
                "L": {"clav": 10, "arm": {"F": 0.9, "O": 0.3, "U": 0.3}, "forearm": {"F": 0.9, "U": 0.4}, "curl": 30},
            },
            "stake_throw": {
                "square": 1,
                "drop": 0.06,
                "lean": [("U", 20), ("S", 18)],
                "R": {"clav": 18, "arm": {"F": 0.9, "U": 0.4, "O": 0.05}, "forearm": {"F": 0.9, "U": 0.35, "O": -0.1}, "hand": ({"F": 1, "U": 0.2}, {"U": -1}), "spread": 15, "curl": 10},
                "L": {"clav": -8, "arm": {"F": -0.4, "O": 0.6, "U": -0.55}, "forearm": {"F": 0.1, "O": 0.5, "U": -0.8}, "curl": 30},
            },
            "stake_follow": {
                "square": 1,
                "drop": 0.08,
                "lean": [("U", 26), ("S", 22)],
                "R": {"clav": 14, "arm": {"F": 0.75, "O": -0.45, "U": -0.45}, "forearm": {"F": 0.4, "O": -0.8, "U": -0.4}, "curl": 20},
                "L": {"clav": -8, "arm": {"F": -0.45, "O": 0.6, "U": -0.6}, "forearm": {"F": 0.1, "O": 0.5, "U": -0.8}, "curl": 30},
            },
            "frenzy_hunch": {
                "square": 1,
                "drop": 0.12,
                "lean": [("S", 28)],
                "head": [("S", 10)],
                "clav": 12,
                "arm": {"F": 0.7, "O": 0.45, "U": -0.55},
                "forearm": {"F": 0.3, "O": -0.7, "U": 0.6},
                "hand": ({"U": 0.8, "O": -0.5}, {"F": -1}),
                "curl": 70,
            },
            "frenzy_roar": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", -16)],
                "head": [("S", -28)],
                "clav": -12,
                "arm": {"O": 1, "U": -0.2, "F": 0.1},
                "forearm": {"O": 0.85, "U": 0.4, "F": 0.25},
                "hand": ({"O": 0.6, "U": 0.7}, {"F": 1}),
                "spread": 26,
                "curl": 55,
            },
            "frenzy_roar_hold": {
                "square": 1,
                "drop": 0.09,
                "lean": [("S", -12)],
                "head": [("S", -22)],
                "clav": -10,
                "arm": {"O": 1, "U": -0.25, "F": 0.15},
                "forearm": {"O": 0.85, "U": 0.35, "F": 0.3},
                "hand": ({"O": 0.6, "U": 0.7}, {"F": 1}),
                "spread": 22,
                "curl": 60,
            },
            "perch": {
                "square": 1,
                "hips": [("S", 20)],
                "drop": 0.62,
                "lean": [("S", 30)],
                "head": [("S", -42)],
                "clav": 6,
                "arm": {"F": 0.55, "O": 0.3, "U": -0.8},
                "forearm": {"F": 0.25, "O": -0.05, "U": -0.95},
                "hand": ({"F": 1, "O": 0.15}, {"U": -1}),
                "spread": 22,
                "curl": 10,
            },
            "perch_breathe": {
                "square": 1,
                "hips": [("S", 18)],
                "drop": 0.6,
                "lean": [("S", 27)],
                "head": [("S", -40)],
                "clav": 4,
                "arm": {"F": 0.55, "O": 0.32, "U": -0.8},
                "forearm": {"F": 0.25, "O": -0.03, "U": -0.95},
                "hand": ({"F": 1, "O": 0.15}, {"U": -1}),
                "spread": 22,
                "curl": 10,
            },
        },
    },
    "cairn": {
        # The maul rides his right hand (anim_import.py's `attach`); its head starts about two thirds of the way out.
        # Its head is a block with a face at each end, alike: every pose names the face a quarter turn ahead of the haft
        # in the swing, so the head rolls as little as it can from the idle's (where it hangs by his foot).
        "prop": {"bone": "RightHand", "head_from": 0.6},
        "clips": {
            # Maul, the plain blow: the maul swung up ahead of him and back over his shoulder, then over the top and down onto the
            # floor ahead on the line of the aim, the head flat in the circle the blow hits, his chest bowed after it;
            # then dragged back to his foot. It lands at frame 10 of 23: `strike` 0.435 in characters.ts, over the 0.4 s
            # wind-up.
            "attack": {"base": "idle", "keys": [(0, "base"), (2, "maul_lift"), (5, "maul_up"), (8, "maul_over"), (10, "maul_down"), (13, "maul_hold"), (17, "maul_drag"), (23, "base")]},
            # The charged Maul: the maul lifted ahead into both hands, swung far back behind his shoulders, his back
            # arched, a beat there, then over the top into a deep crouch, the head driven into the floor. It lands at
            # frame 18 of 34: `strike` 0.53, over the charged blow's longer wind-up.
            "slam": {"base": "idle", "keys": [(0, "base"), (3, "slam_lift"), (6, "slam_grab"), (11, "slam_cock"), (14, "slam_cock_hold"), (16, "slam_over"), (18, "slam_down"), (23, "slam_hold"), (28, "slam_drag"), (34, "base")]},
        },
        "poses": {
            "maul_lift": {
                "square": 1,
                "drop": 0.03,
                "lean": [("S", 6)],
                "R": {"arm": {"F": 0.6, "U": -0.75, "O": 0.25}, "forearm": {"F": 0.95, "U": 0.1, "O": -0.1}, "prop": {"dir": {"F": 0.85, "U": 0.5}, "face": {"F": -0.5, "U": 0.85}}},
                "L": {"arm": {"F": 0.3, "O": 0.45, "U": -0.8}, "forearm": {"F": 0.7, "U": -0.5}},
            },
            "maul_up": {
                "square": 1,
                "drop": 0.03,
                "lean": [("S", -12), ("U", -22)],
                "head": [("S", 8)],
                "R": {"arm": {"U": 0.85, "O": 0.3, "F": 0.15}, "forearm": {"U": 0.35, "F": -0.85, "O": -0.3}, "prop": {"dir": {"F": -0.8, "U": 0.25}, "face": {"F": -0.25, "U": -0.8}}},
                "L": {"arm": {"F": 0.7, "O": 0.4, "U": -0.4}, "forearm": {"F": 0.95, "U": 0.15}},
            },
            "maul_over": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 12), ("U", -4)],
                "R": {"arm": {"U": 0.75, "O": 0.25, "F": 0.6}, "forearm": {"U": 0.55, "F": 0.8}, "prop": {"dir": {"F": 0.6, "U": 0.8}, "face": {"F": -0.8, "U": 0.6}}},
                "L": {"arm": {"F": 0.1, "O": 0.6, "U": -0.75}, "forearm": {"F": 0.5, "O": 0.3, "U": -0.6}},
            },
            "maul_down": {
                "square": 1,
                "hips": [("S", 14)],
                "drop": 0.2,
                "lean": [("S", 36), ("U", 16)],
                "head": [("S", -26)],
                "R": {"clav": 12, "prop": {"at": {"F": 1.65, "U": 0.3, "O": 0.0}, "dir": {"F": 0.8, "U": -0.6, "O": -0.2}, "face": {"F": 0.6, "U": 0.8}, "elbow": {"O": 1, "U": -0.4}}},
                "L": {"arm": {"F": -0.3, "O": 0.6, "U": -0.75}, "forearm": {"F": 0.3, "O": 0.4, "U": -0.85}},
            },
            "maul_hold": {
                "square": 1,
                "hips": [("S", 15)],
                "drop": 0.22,
                "lean": [("S", 38), ("U", 16)],
                "head": [("S", -28)],
                "R": {"clav": 12, "prop": {"at": {"F": 1.65, "U": 0.28, "O": 0.0}, "dir": {"F": 0.8, "U": -0.6, "O": -0.2}, "face": {"F": 0.6, "U": 0.8}, "elbow": {"O": 1, "U": -0.4}}},
                "L": {"arm": {"F": -0.3, "O": 0.6, "U": -0.75}, "forearm": {"F": 0.3, "O": 0.4, "U": -0.85}},
            },
            "maul_drag": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 14), ("U", 6)],
                "R": {"arm": {"F": 0.3, "U": -0.9, "O": 0.25}, "forearm": {"F": 0.45, "U": -0.85, "O": 0.05}, "prop": {"dir": {"F": 0.45, "U": -0.9}, "face": {"F": 0.9, "U": 0.45}}},
                "L": {"arm": {"F": -0.1, "O": 0.5, "U": -0.85}, "forearm": {"F": 0.3, "O": 0.3, "U": -0.9}},
            },
            "slam_lift": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 12)],
                "R": {"arm": {"F": 0.5, "U": -0.85, "O": 0.15}, "forearm": {"F": 0.9, "U": -0.2, "O": -0.25}, "prop": {"dir": {"F": 0.95, "U": -0.3}, "face": {"F": 0.3, "U": 0.95}}},
                "L": {"arm": {"F": 0.5, "U": -0.8, "O": 0.1}, "forearm": {"F": 0.9, "U": -0.1, "O": -0.3}},
            },
            "slam_grab": {
                "square": 1,
                "drop": 0.06,
                "R": {"arm": {"F": 0.6, "U": -0.45, "O": 0.15}, "forearm": {"F": 0.6, "U": 0.5, "O": -0.6}, "prop": {"dir": {"F": 0.25, "U": 0.95, "O": 0.1}, "face": {"F": -0.95, "U": 0.25}}, "grip": 0.16, "grip_elbow": {"O": 1, "U": -1}},
            },
            "slam_cock": {
                "square": 1,
                "hips": [("S", -4)],
                "lean": [("S", -22), ("U", -16)],
                "head": [("S", 14)],
                "R": {"arm": {"U": 0.85, "O": 0.05, "F": -0.3}, "forearm": {"U": 0.35, "F": -0.85, "O": -0.4}, "prop": {"dir": {"F": -0.72, "U": -0.65}, "face": {"F": 0.65, "U": -0.72}}, "grip": 0.16, "grip_elbow": {"O": 1, "U": 0.5}},
            },
            "slam_cock_hold": {
                "square": 1,
                "hips": [("S", -5)],
                "lean": [("S", -26), ("U", -18)],
                "head": [("S", 16)],
                "R": {"arm": {"U": 0.85, "O": 0.05, "F": -0.35}, "forearm": {"U": 0.25, "F": -0.9, "O": -0.4}, "prop": {"dir": {"F": -0.7, "U": -0.72}, "face": {"F": 0.72, "U": -0.7}}, "grip": 0.16, "grip_elbow": {"O": 1, "U": 0.5}},
            },
            "slam_over": {
                "square": 1,
                "drop": 0.1,
                "lean": [("S", 10)],
                "R": {"arm": {"U": 0.8, "O": 0.0, "F": 0.55}, "forearm": {"U": 0.55, "F": 0.8, "O": -0.2}, "prop": {"dir": {"F": 0.65, "U": 0.75}, "face": {"F": -0.75, "U": 0.65}}, "grip": 0.16, "grip_elbow": {"O": 1, "U": -0.3}},
            },
            "slam_down": {
                "square": 1,
                "hips": [("S", 16)],
                "drop": 0.32,
                "lean": [("S", 40), ("U", 6)],
                "head": [("S", -30)],
                "R": {"clav": 16, "prop": {"at": {"F": 1.7, "U": 0.3, "O": 0.02}, "dir": {"F": 0.8, "U": -0.6}, "face": {"F": 0.6, "U": 0.8}, "elbow": {"O": 1, "U": -0.3}}, "grip": 0.16, "grip_elbow": {"O": 1, "U": -0.6}},
            },
            "slam_hold": {
                "square": 1,
                "hips": [("S", 17)],
                "drop": 0.34,
                "lean": [("S", 42), ("U", 6)],
                "head": [("S", -32)],
                "R": {"clav": 16, "prop": {"at": {"F": 1.7, "U": 0.28, "O": 0.02}, "dir": {"F": 0.8, "U": -0.6}, "face": {"F": 0.6, "U": 0.8}, "elbow": {"O": 1, "U": -0.3}}, "grip": 0.16, "grip_elbow": {"O": 1, "U": -0.6}},
            },
            "slam_drag": {
                "square": 1,
                "drop": 0.12,
                "lean": [("S", 18), ("U", 6)],
                "R": {"arm": {"F": 0.3, "U": -0.9, "O": 0.2}, "forearm": {"F": 0.45, "U": -0.85, "O": 0.0}, "prop": {"dir": {"F": 0.45, "U": -0.9}, "face": {"F": 0.9, "U": 0.45}}},
                "L": {"arm": {"F": -0.1, "O": 0.5, "U": -0.85}, "forearm": {"F": 0.3, "O": 0.3, "U": -0.9}},
            },
        },
    },
}

argv = sys.argv[sys.argv.index("--") + 1 :]
champion, src, out = argv[0], argv[1], argv[2]
cfg = CLIPS[champion]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
clean = lambda n: re.sub(r"_Armature(\.\d+)?$", "", n)
actions = {clean(a.name): a for a in bpy.data.actions}
print("[keys] clips in", sorted(actions))
arm.animation_data_create()
scene = bpy.context.scene
scene.render.fps = 24
P = arm.pose.bones
MW = arm.matrix_world
MWi = MW.inverted()

# The character's frame, in the rest pose: ahead is the way the snout points from the head, left the way the left arm is.
arm.animation_data.action = None
for pb in P:
    pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
B = arm.data.bones
F = MW.to_3x3() @ (B["headfront"].head_local - B["Head"].head_local)
F.z = 0
F.normalize()
U = Vector((0, 0, 1))
S = U.cross(F).normalized()
if S.dot(MW.to_3x3() @ (B["LeftArm"].head_local - B["Hips"].head_local)) < 0:
    S = -S
print("[keys] ahead", tuple(round(c, 2) for c in F), "left", tuple(round(c, 2) for c in S))
AXES = {"S": S, "U": U}


def vec(d, side):
    o = S if side == "Left" else -S
    return (F * d.get("F", 0) + U * d.get("U", 0) + o * d.get("O", 0)).normalized()


def world(n):
    return MW @ P[n].matrix


def head_of(n):
    return MW @ P[n].head


def turn(n, R):
    """Turns pose bone n by the world rotation R (3x3) about its head."""
    w = world(n)
    head = w.translation
    m = Matrix.Translation(head) @ R.to_4x4() @ Matrix.Translation(-head) @ w
    P[n].matrix = MWi @ m
    bpy.context.view_layer.update()


def rot(axis, deg):
    """A turn about S (+ tips the top forward: about S itself by a positive angle takes up toward ahead) or U."""
    return Matrix.Rotation(math.radians(deg), 3, AXES[axis])


def aim(n, child, d):
    """Turns bone n the least way that puts its child's joint along direction d from its own."""
    cur = (head_of(child) - head_of(n)).normalized()
    turn(n, cur.rotation_difference(d).to_matrix())


def palm(side):
    h = head_of(side + "Hand")
    i = head_of(side + "HandIndex1")
    p = head_of(side + "HandPinky1")
    n = (i - h).cross(p - h).normalized()
    # The cross of index and pinky points out of the back of the left hand and the palm of the right.
    return -n if side == "Left" else n


def frame(a, b):
    """An orthonormal basis (columns) with a first and b laid square to it."""
    a = a.normalized()
    b = (b - a * a.dot(b)).normalized()
    return Matrix((a, b, a.cross(b))).transposed()


def set_hand(side, fingers_dir, palm_dir):
    n = side + "Hand"
    cur = frame(head_of(n + "Middle1") - head_of(n), palm(side))
    tgt = frame(fingers_dir, palm_dir)
    turn(n, tgt @ cur.transposed())


FINGERS = ("Index", "Middle", "Ring", "Pinky")


def fingers(side, spread, curl):
    pn = palm(side)
    for k, f in enumerate(FINGERS):
        # Index out one way, pinky the other: across the palm, from the middle of the hand.
        fan = (k - 1.5) / 1.5 * spread
        root = side + "Hand" + f + "1"
        if fan:
            turn(root, Matrix.Rotation(math.radians(fan if side == "Left" else -fan), 3, pn))
        if curl:
            for j in (1, 2, 3):
                b = side + "Hand" + f + str(j)
                y = (head_of(side + "Hand" + f + str(j + 1)) - head_of(b)).normalized()
                axis = y.cross(pn).normalized()
                turn(b, Matrix.Rotation(math.radians(-curl), 3, axis))


def flat_angle(a, b):
    """The turn about U from a to b, both laid flat."""
    a = Vector((a.x, a.y, 0)).normalized()
    b = Vector((b.x, b.y, 0)).normalized()
    return math.atan2(a.cross(b).z, a.dot(b))


def square(k):
    """Turns the chest, by share k, to face ahead (the line of the shoulders across S), the spine sharing the turn;
    then the neck turns the head to look ahead."""
    line = head_of("LeftArm") - head_of("RightArm")
    a = flat_angle(line, S) * k
    for b in ("Spine02", "Spine01", "Spine"):
        turn(b, Matrix.Rotation(a / 3, 3, U))
    look = head_of("headfront") - head_of("Head")
    turn("neck", Matrix.Rotation(flat_angle(look, F) * k, 3, U))


def plant(side, feet):
    """Bends the leg so its foot is back where it stood (`feet`: the foot's world matrix in the base pose), the knee
    toward where it bent then: a two-bone reach from the hip."""
    up, knee, foot = side + "UpLeg", side + "Leg", side + "Foot"
    a = (head_of(knee) - head_of(up)).length
    b = (head_of(foot) - head_of(knee)).length
    H = head_of(up)
    T = feet[side]["at"]
    line = T - H
    d = min(max(line.length, 1e-4), (a + b) * 0.999)
    u = line.normalized()
    hint = feet[side]["knee"] - u * feet[side]["knee"].dot(u)
    if hint.length < 1e-6:
        hint = F - u * F.dot(u)
    hint.normalize()
    x = (a * a - b * b + d * d) / (2 * d)
    y = math.sqrt(max(a * a - x * x, 0))
    K = H + u * x + hint * y
    aim(up, knee, (K - H).normalized())
    aim(knee, foot, (H + u * d - head_of(knee)).normalized())
    m = feet[side]["matrix"].copy()
    m.translation = head_of(foot)
    P[foot].matrix = MWi @ m
    bpy.context.view_layer.update()


def reach(side, target, elbow):
    """Bends the arm so its wrist is at `target`, the elbow toward `elbow`: a two-bone reach from the shoulder."""
    up, mid, end = side + "Arm", side + "ForeArm", side + "Hand"
    a = (head_of(mid) - head_of(up)).length
    b = (head_of(end) - head_of(mid)).length
    H = head_of(up)
    line = target - H
    if line.length > a + b:
        print(f"[keys]   {side} arm short of its reach by {line.length - a - b:.2f} m (arm {a + b:.2f}, shoulder F {H.dot(F):+.2f} U {H.dot(U):+.2f})")
    d = min(max(line.length, 1e-4), (a + b) * 0.999)
    u = line.normalized()
    hint = elbow - u * elbow.dot(u)
    if hint.length < 1e-6:
        hint = -U - u * (-U).dot(u)
    hint.normalize()
    x = (a * a - b * b + d * d) / (2 * d)
    y = math.sqrt(max(a * a - x * x, 0))
    aim(up, mid, (H + u * x + hint * y - H).normalized())
    aim(mid, end, (H + u * d - head_of(mid)).normalized())


# The weapon in one hand, measured on the mesh at rest: its head's middle and the way its striking face looks, in the
# hand bone's frame, and the head's half-height across the face.
PROP = None
if cfg.get("prop"):
    bone = cfg["prop"]["bone"]
    body = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    gi = body.vertex_groups[bone].index
    pts = [body.matrix_world @ v.co for v in body.data.vertices if any(g.group == gi and g.weight > 0.99 for g in v.groups)]
    h0 = head_of(bone)
    far = max(pts, key=lambda q: (q - h0).length)
    axis0 = (far - h0).normalized()
    reach_max = max((q - h0).dot(axis0) for q in pts)
    head = [q for q in pts if (q - h0).dot(axis0) > reach_max * cfg["prop"]["head_from"]]
    mid = sum(head, Vector()) / len(head)
    along = (mid - h0).normalized()
    # The head's long axis across the haft (the way from one face to the other): the widest spread of its points.
    best, face = 0.0, None
    for k in range(180):
        t = math.radians(k)
        side = along.orthogonal().normalized()
        d = (Matrix.Rotation(t, 3, along) @ side).normalized()
        spread = max((q - mid).dot(d) for q in head) - min((q - mid).dot(d) for q in head)
        if spread > best:
            best, face = spread, d
    R0 = world(bone).to_3x3().normalized().inverted()
    PROP = {"bone": bone, "mid": R0 @ (mid - h0), "along": R0 @ along, "face": R0 @ face, "half": best / 2}
    print("[keys] prop", bone, "head", round((mid - h0).length, 3), "m out, prop_half", round(best / 2, 3))


def prop_world():
    """The weapon's head middle, the way to it from the hand, and its face, as the hand holds it now."""
    w = world(PROP["bone"])
    r = w.to_3x3().normalized()
    return w.translation + r @ PROP["mid"], r @ PROP["along"], r @ PROP["face"]


def set_prop(side, spec, ground):
    hand = side + "Hand"
    d = vec(spec["dir"], side)
    fc = vec(spec["face"], side)
    if "at" in spec:
        # Where the wrist has to be for the head's middle to be at the point, the hand turned as asked.
        r = frame(d, fc) @ frame(PROP["along"], PROP["face"]).transposed()
        target = ground + vec_at(spec["at"], side)
        reach(side, target - r @ PROP["mid"], vec(spec.get("elbow", {"U": -1}), side))
    _, cur_d, cur_f = prop_world()
    turn(hand, frame(d, fc) @ frame(cur_d, cur_f).transposed())
    if "at" in spec:
        got = prop_world()[0] - ground
        print(f"[keys]   head at F {got.dot(F):+.2f} U {got.dot(U):+.2f} side {got.dot(-S if side == 'Right' else S):+.2f}")


def vec_at(p, side):
    o = S if side == "Left" else -S
    return F * p.get("F", 0) + U * p.get("U", 0) + o * p.get("O", 0)


def set_grip(side, share, elbow):
    """The other hand on the haft of the weapon in `side`'s hand."""
    other = "Left" if side == "Right" else "Right"
    h = head_of(side + "Hand")
    mid = prop_world()[0]
    reach(other, h + (mid - h) * share, vec(elbow, other))


def base_pose(name):
    arm.animation_data.action = actions[name]
    scene.frame_set(int(actions[name].frame_range[0]))
    basis = {pb.name: pb.matrix_basis.copy() for pb in P}
    arm.animation_data.action = None
    return basis


def apply(basis, pose):
    for pb in P:
        pb.matrix_basis = basis[pb.name]
    bpy.context.view_layer.update()
    if pose is None:
        return
    # Where the feet stand and the way the knees bend in the base pose, for legs that keep them planted.
    feet = {}
    for side in ("Left", "Right"):
        H, K, T = head_of(side + "UpLeg"), head_of(side + "Leg"), head_of(side + "Foot")
        u = (T - H).normalized()
        feet[side] = {"at": T, "matrix": world(side + "Foot"), "knee": (K - H) - u * (K - H).dot(u)}
    ground = head_of("Hips")
    ground = ground - U * ground.dot(U)
    if pose.get("square"):
        square(pose["square"])
    for axis, deg in pose.get("hips", []):
        turn("Hips", rot(axis, deg))
    if pose.get("drop"):
        w = world("Hips")
        P["Hips"].matrix = MWi @ (Matrix.Translation(-U * pose["drop"]) @ w)
        bpy.context.view_layer.update()
    for side in ("Left", "Right"):
        own = {**pose, **pose.get(side[0], {})}
        if "thigh" in own:
            aim(side + "UpLeg", side + "Leg", vec(own["thigh"], side))
            aim(side + "Leg", side + "Foot", vec(own["shin"], side))
        elif "hips" in pose or "drop" in pose:
            plant(side, feet)
    for axis, deg in pose.get("lean", []):
        for b in ("Spine02", "Spine01", "Spine"):
            turn(b, rot(axis, deg / 3))
    for axis, deg in pose.get("head", []):
        for b in ("neck", "Head"):
            turn(b, rot(axis, deg / 2))
    for side in ("Left", "Right"):
        own = {**pose, **pose.get(side[0], {})}
        if "clav" in own:
            turn(side + "Shoulder", Matrix.Rotation(math.radians(own["clav"] if side == "Right" else -own["clav"]), 3, U))
        if "arm" in own:
            aim(side + "Arm", side + "ForeArm", vec(own["arm"], side))
        if "forearm" in own:
            aim(side + "ForeArm", side + "Hand", vec(own["forearm"], side))
        if "hand" in own:
            fd, pd = own["hand"]
            set_hand(side, vec(fd, side), vec(pd, side))
        if "spread" in own or "curl" in own:
            fingers(side, own.get("spread", 0), own.get("curl", 0))
    for side in ("Left", "Right"):
        own = pose.get(side[0], {})
        if "prop" in own:
            set_prop(side, own["prop"], ground)
        if "grip" in own:
            set_grip(side, own["grip"], own.get("grip_elbow", {"U": -1}))


for name in cfg.get("drop", []):
    # A clip dropped by an earlier run of this script is not in the model any more.
    act = actions.pop(name, None)
    if act:
        bpy.data.actions.remove(act)
for name, clip in cfg["clips"].items():
    basis = base_pose(clip["base"])
    if PROP:
        apply(basis, None)
        side = "Right" if PROP["bone"].startswith("Right") else "Left"
        o = -S if side == "Right" else S
        at, d, fc = prop_world()
        fmt = lambda v: "{F %+.2f, U %+.2f, O %+.2f}" % (v.dot(F), v.dot(U), v.dot(o))
        print(f"[keys] {name}: in the base pose the prop points {fmt(d)}, its face {fmt(fc)}")
    if name in actions:
        bpy.data.actions.remove(actions.pop(name))
    act = bpy.data.actions.new(name)
    arm.animation_data.action = act
    prev = {}
    for f, key in clip["keys"]:
        apply(basis, None if key == "base" else cfg["poses"][key])
        for pb in P:
            pb.rotation_mode = "QUATERNION"
            q = pb.rotation_quaternion.copy()
            if pb.name in prev and prev[pb.name].dot(q) < 0:
                q.negate()
                pb.rotation_quaternion = q
            prev[pb.name] = q
            pb.keyframe_insert("location", frame=f, group=pb.name)
            pb.keyframe_insert("rotation_quaternion", frame=f, group=pb.name)
            pb.keyframe_insert("scale", frame=f, group=pb.name)
    act.use_fake_user = True
    actions[name] = act
    arm.animation_data.action = None
    print(f"[keys] {name}: keys at {[f for f, _ in clip['keys']]}")

# Every clip on an NLA track of its own name, so the exporter takes them all under their game names.
for t in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(t)
for name, a in sorted(actions.items()):
    a.name = name
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    tr.strips.new(name, int(a.frame_range[0]), a)
for pb in P:
    pb.matrix_basis = Matrix()
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_skins=True,
    export_image_format="JPEG",
    export_yup=True,
)
print("[keys] wrote", out)
