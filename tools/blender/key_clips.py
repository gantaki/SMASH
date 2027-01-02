# Keys clips by hand on a built, rigged champion and adds them to its file (replacing any of the same name); drops
# the clips the game no longer plays on it (`drop`).
#
#   blender -b --factory-startup --python tools/blender/key_clips.py -- <champion> <in.glb> <out.glb>
#
# The input is an unpacked build (Blender's importer reads no meshopt, ADR 0039): for a body remade in Tripo, the
# output of retarget_clips.py. Pack the result with `pnpm models:pack`.
#
# A clip is a few key poses at 24 fps (`keys`: frame and pose name, "base" for the base pose), each built on a base
# pose (the first frame of a clip in the file, so the clip leaves and returns to the stance the game blends from; "rest"
# for the rig's rest pose, to key an idle from nothing) by
# turning bones in the character's own frame: F ahead, U up, S the character's left, and O out to the side of a limb
# (left for the left arm or leg, right for the right). Directions are mixes of these, e.g. {"F": 1, "O": 0.25}.
# A pose may name, in the order they are done:
#   square share of the turn that brings the chest (and the head) round to face ahead, from a stance that stands
#          half-turned, so both arms leave from square shoulders;
#   hips   [(axis, degrees)] turns of the pelvis (and all above it) about S (+ tips forward), U (+ turns to the left)
#          or "roll", about F (+ tips the top over to the left);
#   drop   metres the pelvis sinks (the feet stay planted: the legs bend to reach them, knees the way they bent);
#   hips_at   the pelvis's height over the floor in metres, before `drop`: for a pose that replaces its own base (an
#          idle keyed on the idle), so a run on its own output gives the same pose and does not move it again;
#   shift  {"F", "U", "S"} metres the pelvis moves (S: to the left), the feet planted as with drop;
#   feet   {"L": {"F", "U"}, "R": ...} metres each foot is moved off where it stood in the base pose, flat, the leg
#          reaching it (a step);
#   thigh, shin   directions the legs point along instead (a tuck, the feet off the floor); with `level` the feet keep
#          the base pose's turn in the world (a stance set anew on the floor: Senba's idle, `drop` negative to stand up);
#   lean   [(axis, degrees)] turns of the spine (Spine02, Spine01, Spine sharing it) about S (+ bows forward), U or roll;
#   head   [(axis, degrees)] turns of the neck and the head, sharing it, the same way;
#   clav   degrees: the shoulder turned about U, + forward (the shoulders come round ahead when he pushes);
#   arm, forearm   directions the upper arm and the forearm point along;
#   hand   (fingers' direction, palm's direction): the palm is laid square to the fingers;
#   spread degrees the fingers fan apart in the palm's plane, and curl degrees each finger joint bends into the palm;
#   point  the fingers the curl leaves straight (("Index",): a finger raised to the lips, or pointing).
# The limb keys are done on both sides alike, mirrored; "L" and "R" hold one side's own (a throwing arm).
# A champion whose weapon rides one hand (`prop`: the bone, and how far out along it its head starts, a share of its
# length, measured on the mesh at rest) may also name, in that side's own keys, after the limbs:
#   prop   {"dir": where the weapon points from the hand to its head, "face": where its head's striking face looks
#          (laid square to dir), optionally "at": a point {F, U, O} in metres from the floor under the hips of the
#          base pose for the middle of its head, reached by a two-bone reach of the arm, the elbow toward "elbow"};
#          the head lies on the floor with U its half-height (`prop_half` in the log), so the face lands flat on it
#          whatever the arm does;
#          "face": "any" picks, in steps of 10 degrees round dir, the way its face looks that leaves the wrist the least
#          twist once the arm is settled (`settle`), for a weapon carried, where its roll does not matter;
#   grip   the other hand on the haft, this share of the way from the hand to the head's middle, by the same reach
#          ("grip_elbow" its elbow).
# The prop's own keys (`prop` in the config): `top` reads "face" as the side its bone's +z (the weapon's top) is on,
# so it is never held upside down; `straight` holds the wrist straight: the hand is turned by the weapon and the
# forearm laid in line with it, so with `at` only the upper arm is aimed (the elbow, then the forearm along the hand's
# line, bring the head to the point); `settle` settles each arm a pose moves (`settle_arm`): the elbow bending forward,
# and the forearm rolled by half the twist between it and the hand. This rig has no twist bones, so a twist left whole
# at the wrist or the elbow wrings the skin there; shared, each joint takes half.
# Bones a pose does not name keep the base pose. The prop's bone may be a bone of its own in that hand (Trill's `Fork`,
# from tripo_rig.py `props`): its side is the hand it hangs from.
# `carry` ({"bone", "clips", "dir"}): clips carried over from another champion (idle, walk, run, hit) whose hand held
# something else another way have the hand turned in every frame, the least way that stands the prop's bone along
# `dir` (as the hips face in that frame); done before the keyed clips, so their base pose holds it so too. With `pose`
# (a pose's name) in place of `dir`, the whole arm on the prop's side is held in every frame as that pose holds it (its
# arm, forearm, hand, fingers and `prop`, in the frame the hips face then): Borza's crossbow on her shoulder through a
# walk whose right arm swung.
#
# A walk or a run of the champion's own is not a few poses: its feet have to stay on the floor while they sweep back.
# A clip with `gait` in place of `keys` is made a frame at a time (see `gait_keys`): each foot in turn planted and swept
# back `stride` metres in `duty` of the cycle, then lifted `lift` and carried forward; the pelvis rocked over the
# planted foot (`roll` degrees, `sway` metres to its side), rising over it (`bob`), turned with the stride (`yaw`), sunk
# by `drop`; the spine bowed `lean` and turning part of the yaw back; the arms held as in the named `pose` and moved
# with the stride (`swing`, a direction added as the leg on the other side comes forward; `flap`, added to the arm on
# the side of the lifted foot). The loop's last frame is its first. The game's `gait` is read off the built clip.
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


# Zari's left forefinger on her stitched lips, the elbow forward under it, the other fingers curled.
SHH = {
    "arm": {"U": -0.66, "F": 0.68, "O": 0.15},
    "forearm": {"U": 0.82, "O": -0.52, "F": 0.18},
    "hand": ({"U": 1, "O": -0.45, "F": -0.1}, {"O": -1, "F": -0.3}),
    "curl": 70,
    "point": ("Index",),
}


CLIPS = {
    "efua": {
        # The left hand carries the mask. Alternate the right hand's high and low releases.
        "settle": True,
        "clips": {
            "idle": {"base": "rest", "keys": [(0, "watch"), (28, "inhale"), (56, "watch")]},
            "walk": {"base": "idle", "gait": {
                "pose": "stride", "cycle": 24, "duty": .54, "stride": .84, "lift": .14, "drop": .082,
                "roll": 3, "sway": .035, "yaw": 9, "bob": .027, "lean": 4, "swing": {"F": .36}, "flap": {"O": .08}}},
            "run": {"base": "idle", "gait": {
                "pose": "stride", "cycle": 16, "duty": .35, "stride": 1.03, "lift": .33, "drop": .114,
                "roll": 5, "sway": .045, "yaw": 13, "bob": -.045, "lean": 14, "swing": {"F": .69}, "flap": {"O": .17}}},
            "hit": {"base": "idle", "keys": [(0, "base"), (3, "recoil"), (8, "gather"), (15, "base")]},
            "cowrie": {"base": "idle", "keys": [(0, "base"), (4, "pinch"), (7, "cast"), (9, "follow"), (12, "base")]},
            "sling": {"base": "idle", "keys": [(0, "base"), (4, "scoop"), (7, "flick"), (9, "follow"), (12, "base")]},
            "rush": {"base": "idle", "keys": [(0, "base"), (6, "open"), (11, "gather"), (14, "push"), (17, "drive"), (24, "base")]},
            "shroud": {"base": "idle", "keys": [(0, "base"), (2, "open"), (5, "veil"), (6, "veil"), (9, "part"), (13, "unfold"), (18, "base")]},
            "dread": {"base": "idle", "keys": [(0, "base"), (2, "gather"), (5, "burst"), (8, "open"), (14, "base")]},
            "terror": {"base": "idle", "keys": [(0, "base"), (2, "veil"), (5, "crown"), (9, "burst"), (16, "base")]},
            "circle": {"base": "idle", "keys": [(0, "base"), (3, "trace"), (5, "frame"), (7, "seal"), (10, "seal"), (17, "base")]},
            "spirit": {"base": "idle", "keys": [(0, "base"), (3, "offer"), (6, "send"), (9, "beckon"), (15, "base")]},
            "masquerade": {"base": "idle", "keys": [
                (0, "base"), (5, "bow"), (10, "veil"), (15, "trace"), (20, "crown"),
                (22, "crown"), (24, "burst"), (28, "open"), (36, "base")]},
        },
        "poses": {
            "watch": {
                "head": [("S", 6)], "lean": [("U", -6)],
                "R": {"arm": {"O": .72, "U": -.85}, "forearm": {"O": .38, "F": .55, "U": .85},
                      "hand": ({"U": 1, "O": .34}, {"F": .8, "O": -.6}), "spread": 23, "curl": 12},
                "L": {"arm": {"O": .33, "U": -1}, "forearm": {"F": 1, "U": .43, "O": .27},
                      "hand": ({"F": .7, "U": .72}, {"O": -1}), "spread": 12, "curl": 20},
            },
            "inhale": {
                "head": [("S", 1), ("U", 6)], "lean": [("U", -9), ("S", -3)],
                "R": {"arm": {"O": .84, "U": -.78}, "forearm": {"O": .26, "F": .44, "U": .94},
                      "hand": ({"U": 1, "O": .12}, {"F": .67, "O": -.8}), "spread": 15, "curl": 24},
                "L": {"arm": {"O": .38, "U": -1}, "forearm": {"F": 1, "U": .56, "O": .21},
                      "hand": ({"F": .6, "U": .8}, {"O": -1}), "spread": 12, "curl": 20},
            },
            "stride": {"arm": {"O": .47, "U": -1}, "forearm": {"F": 1, "U": .12, "O": .21},
                       "hand": ({"F": 1, "U": .48}, {"O": -1}), "spread": 12, "curl": 18},
            "recoil": {
                "lean": [("S", -18), ("U", 12)], "head": [("S", -12)], "drop": .07,
                "arm": {"O": .85, "U": -.58, "F": -.45}, "forearm": {"F": .35, "O": 1, "U": -.3},
                "hand": ({"O": 1, "U": -.44}, {"F": 1}), "spread": 28, "curl": 4,
            },
            "pinch": {
                "lean": [("U", -23), ("S", -6)], "head": [("U", 20)],
                "R": {"arm": {"O": 1, "F": -.6, "U": .12}, "forearm": {"F": .45, "U": 1, "O": -.4},
                      "hand": ({"U": 1, "F": -.24}, {"F": 1}), "spread": 4, "curl": 40},
            },
            "cast": {
                "lean": [("U", 25), ("S", 11)], "head": [("U", -19), ("S", -6)],
                "R": {"arm": {"F": 1, "O": .12, "U": .18}, "forearm": {"F": 1, "O": -.27},
                      "hand": ({"F": 1, "U": -.32}, {"U": -1}), "spread": 18, "curl": 2},
            },
            "scoop": {
                "drop": .07, "lean": [("U", -26), ("roll", -10)], "head": [("U", 22)],
                "R": {"arm": {"O": 1, "U": -.64, "F": -.55}, "forearm": {"O": .94, "F": .5, "U": -.4},
                      "hand": ({"O": .65, "F": .65}, {"U": 1}), "spread": 8, "curl": 32},
            },
            "flick": {
                "lean": [("U", 24), ("S", 7)], "head": [("U", -18)],
                "R": {"arm": {"F": 1, "O": .23, "U": -.39}, "forearm": {"F": 1, "O": -.47, "U": .57},
                      "hand": ({"F": 1, "U": .65}, {"U": 1}), "spread": 24, "curl": 0},
            },
            "follow": {
                "lean": [("U", 18), ("S", 9)], "head": [("U", -12)],
                "R": {"arm": {"F": 1, "U": -.27}, "forearm": {"F": .8, "O": -.66, "U": -.16},
                      "hand": ({"F": .97, "U": -.3}, {"O": -.72, "F": .69}), "spread": 14, "curl": 14},
            },
            "gather": {
                "drop": .085, "lean": [("S", -9)], "head": [("S", 14)],
                "arm": {"O": .72, "U": -.72, "F": -.08}, "forearm": {"O": -.84, "F": .6, "U": .55},
                "hand": ({"U": .67, "F": .72}, {"O": -1}), "spread": 14, "curl": 24,
            },
            "push": {
                "lean": [("S", 18)], "head": [("S", -12)], "shift": {"F": .12}, "drop": .045,
                "clav": 19, "arm": {"F": 1, "U": .06, "O": .08}, "forearm": {"F": 1, "U": .27, "O": -.27},
                "hand": ({"U": 1, "F": .45}, {"F": 1}), "spread": 29, "curl": 0,
            },
            "drive": {
                "lean": [("S", 13)], "head": [("S", -9)], "drop": .05,
                "clav": 14, "arm": {"F": 1, "O": .32}, "forearm": {"F": 1, "U": .19, "O": -.14},
                "hand": ({"U": .76, "F": .71}, {"F": 1}), "spread": 21, "curl": 4,
            },
            "veil": {
                "lean": [("S", 12)], "head": [("S", 14)], "drop": .11, "clav": 18,
                "arm": {"F": 1, "O": .18, "U": -.26}, "forearm": {"F": .18, "O": -.85, "U": .63},
                "hand": ({"U": .8, "O": -.6}, {"F": -1}), "spread": 12, "curl": 10,
                "R": {"forearm": {"F": .53, "O": -.87, "U": .23}},
            },
            "part": {
                "drop": .075, "lean": [("S", 12)], "head": [("S", 3)],
                "arm": {"O": .82, "F": .58, "U": -.48}, "forearm": {"F": .88, "O": -.31, "U": .71},
                "hand": ({"U": .85, "F": .51}, {"O": -1}), "spread": 22, "curl": 9,
            },
            "unfold": {
                "lean": [("S", 9)], "arm": {"O": .88, "F": -.38, "U": -.56}, "forearm": {"O": 1, "U": -.26},
                "hand": ({"O": .9, "F": .44, "U": -.24}, {"F": 1}), "spread": 25, "curl": 1,
            },
            "open": {
                "lean": [("S", -5)], "arm": {"O": 1, "U": -.24}, "forearm": {"O": .61, "F": .53, "U": .74},
                "hand": ({"O": .38, "U": 1}, {"F": 1}), "spread": 26, "curl": 10,
            },
            "burst": {
                "lean": [("S", -10)], "head": [("S", -7)],
                "arm": {"O": 1, "F": -.23, "U": .13}, "forearm": {"O": 1, "F": .2, "U": .05},
                "hand": ({"O": .87, "U": .69}, {"F": 1}), "spread": 30, "curl": 0,
            },
            "crown": {
                "lean": [("S", -11)], "head": [("S", -15)],
                "arm": {"O": .92, "U": .88, "F": .27}, "forearm": {"U": 1, "F": .51, "O": .08},
                "hand": ({"U": 1, "O": -.29}, {"O": -1}), "spread": 28, "curl": 3,
            },
            "trace": {
                "lean": [("U", -16), ("roll", 6)], "head": [("U", 10)],
                "L": {"arm": {"O": .9, "U": -.54}, "forearm": {"F": 1, "O": -.18, "U": .08}},
                "R": {"arm": {"O": .7, "U": .71, "F": .4}, "forearm": {"O": -.39, "U": .73, "F": .64},
                      "hand": ({"U": .72, "F": .8}, {"O": -1}), "spread": 22, "curl": 10},
            },
            "frame": {
                "arm": {"O": .68, "U": .35, "F": .8}, "forearm": {"O": -.74, "F": .63, "U": .3},
                "hand": ({"F": .67, "O": -.7}, {"U": -1}), "spread": 15, "curl": 8,
            },
            "seal": {
                "drop": .1, "lean": [("S", 21)], "head": [("S", 7)],
                "arm": {"F": 1, "U": -.41, "O": .33}, "forearm": {"F": 1, "U": .02, "O": -.16},
                "hand": ({"F": .81, "U": -.69}, {"U": -1}), "spread": 28, "curl": 6,
            },
            "offer": {
                "lean": [("U", -17)], "head": [("U", 14)],
                "L": {"arm": {"F": 1, "U": -.16}, "forearm": {"F": 1, "U": .48, "O": -.22},
                      "hand": ({"F": 1, "U": .48}, {"U": .47, "O": -1}), "spread": 26, "curl": 0},
            },
            "send": {
                "lean": [("U", -22)], "head": [("U", 18), ("S", -10)],
                "L": {"arm": {"F": 1, "U": .57}, "forearm": {"F": 1, "U": 1, "O": .19},
                      "hand": ({"U": 1, "F": .63}, {"F": .67, "O": -.74}), "spread": 25, "curl": 0},
            },
            "beckon": {
                "lean": [("U", -11)], "head": [("U", 8)],
                "L": {"arm": {"F": 1, "O": .61, "U": -.05}, "forearm": {"F": .57, "U": 1},
                      "hand": ({"F": -.12, "U": 1}, {"O": -1}), "spread": 15, "curl": 32, "point": ("Index",)},
            },
            "bow": {
                "drop": .14, "lean": [("S", 18)], "head": [("S", 13)],
                "arm": {"O": .48, "U": -1}, "forearm": {"F": .84, "O": -.65, "U": -.44},
                "hand": ({"F": 1, "O": -.55}, {"U": 1}), "spread": 8, "curl": 19,
            },
        },
    },
    "borza": {
        # Senba's clips came over with her walk, run and hit (retarget_clips.py --plant from her build); her ability
        # clips go. The idle and the flinch are keyed again on her own stance. The crossbow rides its own bone in her
        # right fist (tripo_rig.py `props`): `carry` keeps it on her shoulder through the walk and the run (the right
        # arm held as in the idle in every frame, the left still swinging), and every pose that names the right arm
        # lays it (`prop`: where its front points, and its "face", the line of its bow's limbs).
        # The fox tail of her cap hangs over the front of her left shoulder, so the left arm reaches ahead from below,
        # the elbow down, never across the shoulder.
        "drop": ["crane", "crease", "dart", "foldover", "frog", "pleat", "slip"],
        "carry": {"bone": "Crossbow", "clips": ["walk", "run"], "pose": "idle_out"},
        # Its front half (the bow, the stirrup) is the "head" the poses aim.
        # The pose's forearm gives way to the crossbow (`straight`): the hand laid to hold it, the forearm in line
        # behind the hand, so the wrist never breaks; the upper arm still sets where the elbow is.
        "prop": {"bone": "Crossbow", "head_from": 0.5, "straight": True, "top": True},
        # Every arm a pose names is settled into a body's limits (`settle_arm`): the elbow bending forward, the twist
        # shared by the elbow and the wrist.
        "settle": True,
        "clips": {
            # Her idle first, so every clip after it leaves from it: the portrait's stance, the left hand on her hip and
            # the crossbow on her right shoulder, the fist before the shoulder; a slow breath. Keyed on the idle it
            # replaces with every part of the arms absolute (and `hips_at`): a run on the committed build gives the same.
            "idle": {"base": "idle", "keys": [(0, "idle_out"), (22, "idle_in"), (44, "idle_out")]},
            # The flinch: thrown back, the left arm jerked out, the crossbow arm kept up, and gathered again.
            "hit": {"base": "idle", "keys": [(0, "base"), (3, "hit_recoil"), (9, "hit_recover"), (22, "base")]},
            # Bolt: the crossbow swung off the shoulder, out to her right, into the aim, the left hand on top of its
            # fore-end, the cheek to the stock; it kicks as it looses (frame 7 of 18: `strike` 0.39 over the 0.35 s wind-up) and settles.
            "shot": {"base": "idle", "keys": [(0, "base"), (2, "unshoulder"), (5, "shot_aim"), (7, "shot_aim"), (9, "shot_kick"), (12, "shot_settle"), (15, "unshoulder"), (18, "base")]},
            # Windlass, held: the stance set wide and low, the crossbow braced at the shoulder and the right elbow drawn
            # far back on the crank (`charge`: reached over the wind-up and held while she draws) ...
            "draw": {"base": "idle", "keys": [(0, "base"), (3, "unshoulder"), (6, "draw_set"), (12, "draw_hold")]},
            # ... and loosed: a heavy kick that rocks her back (at once: the shot leaves as it starts), then up again.
            "loose": {"base": "idle", "keys": [(0, "draw_hold"), (2, "loose_kick"), (7, "loose_recover"), (11, "unshoulder"), (16, "base")]},
            # Bound, played over the leap (0.5 s): the spring off the back foot, the knees tucked high in the air with
            # the crossbow held up ahead, out to her right, and the left arm out for balance, landing in a crouch.
            "bound": {"base": "idle", "keys": [(0, "base"), (2, "bound_spring"), (6, "bound_tuck"), (10, "bound_air"), (14, "bound_reach"), (17, "bound_land"), (20, "base")]},
            # Give Chase, instant: a runner's start, sunk and pitched forward, the left arm flung ahead; then up.
            "chase": {"base": "idle", "keys": [(0, "base"), (2, "unshoulder"), (4, "chase_set"), (8, "chase_hold"), (12, "unshoulder"), (15, "base")]},
            # Snare: the trap swung back low in the left hand and lobbed underhand to the point, let go at frame 7 of
            # 18 (`strike` 0.39 over the 0.25 s wind-up).
            "snare": {"base": "idle", "keys": [(0, "base"), (4, "snare_gather"), (7, "snare_toss"), (10, "snare_follow"), (18, "base")]},
            # Hound, instant (and her whistle, R again): the left hand drawn back to the right shoulder, then flung out
            # along the aim, palm down (sic 'em), leaning after it.
            "sic": {"base": "idle", "keys": [(0, "base"), (3, "sic_gather"), (6, "sic_point"), (12, "sic_hold"), (20, "base")]},
            # Run to Ground: the left arm raised high and the head back (the call), then swept down at the circle,
            # bowed after it: down at frame 10 of 26 (`strike` 0.38 over the 0.3 s wind-up).
            "call": {"base": "idle", "keys": [(0, "base"), (6, "call_raise"), (10, "call_sweep"), (14, "call_hold"), (26, "base")]},
        },
        "poses": {
            # Between the shoulder and the aim, both ways: the crossbow swung off the shoulder out to her right, its
            # front up and ahead, so it never passes before her face.
            "unshoulder": {
                "square": 1,
                "R": {"arm": {"U": -0.75, "F": 0.45, "O": 0.45}, "forearm": {"U": 0.55, "F": 0.75, "O": -0.1}, "curl": 75, "prop": {"dir": {"F": 0.6, "U": 0.6, "O": 0.5}, "face": "any", "at": {"F": 0.4, "U": 2.0, "O": 0.6}}},
            },
            "idle_out": {
                "square": 1,
                "hips_at": 1.188,
                "L": {
                    "arm": {"O": 0.65, "U": -0.75, "F": -0.22},
                    "forearm": {"O": -0.48, "U": -0.84, "F": 0.26},
                    "hand": ({"F": 0.6, "U": -0.6, "O": -0.2}, {"O": -1}),
                    "spread": 5,
                    "curl": 25,
                },
                "R": {
                    "arm": {"U": -0.8, "F": 0.4, "O": 0.3},
                    "forearm": {"U": 0.9, "F": 0.25, "O": -0.4},
                    "hand": ({"F": 1, "U": 0.3}, {"O": -1}),
                    "curl": 75,
                    "prop": {"dir": {"U": 1, "F": -0.45, "O": 0.4}, "face": "any", "at": {"F": -0.05, "U": 2.25, "O": 0.48}},
                },
            },
            "idle_in": {
                "square": 1,
                "hips_at": 1.182,
                "L": {
                    "arm": {"O": 0.66, "U": -0.75, "F": -0.2},
                    "forearm": {"O": -0.47, "U": -0.85, "F": 0.27},
                    "hand": ({"F": 0.6, "U": -0.6, "O": -0.2}, {"O": -1}),
                    "spread": 5,
                    "curl": 27,
                },
                "R": {
                    "arm": {"U": -0.79, "F": 0.42, "O": 0.3},
                    "forearm": {"U": 0.9, "F": 0.27, "O": -0.4},
                    "hand": ({"F": 1, "U": 0.3}, {"O": -1}),
                    "curl": 75,
                    "prop": {"dir": {"U": 1, "F": -0.45, "O": 0.4}, "face": "any", "at": {"F": -0.05, "U": 2.25, "O": 0.48}},
                },
            },
            "hit_recoil": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", -14), ("U", 8)],
                "head": [("S", -12), ("U", 6)],
                "L": {"arm": {"O": 0.8, "U": -0.45, "F": -0.3}, "forearm": {"O": 0.6, "U": -0.3, "F": 0.5}, "hand": ({"O": 0.6, "U": -0.6}, {"F": 1}), "spread": 25, "curl": 0},
                "R": {"arm": {"U": -0.6, "F": 0.3, "O": 0.6}, "forearm": {"U": 0.8, "O": 0.1, "F": 0.3}, "curl": 75, "prop": {"dir": {"U": 1, "F": -0.45, "O": 0.4}, "face": "any", "at": {"F": -0.05, "U": 2.25, "O": 0.48}}},
            },
            "hit_recover": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 6)],
                "head": [("S", 4)],
                "L": {"arm": {"O": 0.6, "U": -0.75, "F": -0.1}, "forearm": {"O": -0.2, "U": -0.8, "F": 0.5}, "curl": 25},
            },
            # The aim, at chest height so it reads from above: the right fist at the grip 0.26 m ahead of her right
            # breast, the elbow out and down; the left hand on top of the fore-end 0.25 m further on, palm down (palm
            # up, under it, twisted that forearm 160 degrees), its elbow out and down (clear of the fox tail on her
            # shoulder). Arm directions solved from those hand points by a two-bone reach.
            "shot_aim": {
                "square": 1,
                "lean": [("S", 6)],
                "head": [("S", 6)],
                "R": {"arm": {"O": 0.44, "F": 0.38, "U": -0.81}, "forearm": {"O": -0.84, "F": 0.54, "U": 0.07}, "hand": ({"F": 1, "U": -0.3}, {"O": -1}), "curl": 70, "prop": {"dir": {"F": 1, "U": 0}, "face": {"O": -1}, "at": {"F": 0.85, "U": 1.55, "O": 0.12}}, "grip": 0.6, "grip_elbow": {"U": -1, "O": 0.6}},
                "L": {"arm": {"O": -0.13, "F": 0.78, "U": -0.61}, "forearm": {"O": -0.53, "F": 0.83, "U": -0.15}, "hand": ({"F": 1, "O": -0.3}, {"U": -1}), "spread": 5, "curl": 35},
            },
            # The kick: both hands thrown up a hand's breadth and back, the chest rocked back.
            "shot_kick": {
                "square": 1,
                "lean": [("S", -4)],
                "head": [("S", 2), ("U", 3)],
                "R": {"arm": {"O": 0.49, "F": 0.39, "U": -0.78}, "forearm": {"O": -0.90, "F": 0.32, "U": 0.29}, "hand": ({"F": 1, "U": 0.1}, {"O": -1}), "curl": 70, "prop": {"dir": {"F": 1, "U": 0.25}, "face": {"O": -1}, "at": {"F": 0.78, "U": 1.63, "O": 0.13}}, "grip": 0.6, "grip_elbow": {"U": -1, "O": 0.6}},
                "L": {"arm": {"O": -0.01, "F": 0.77, "U": -0.64}, "forearm": {"O": -0.68, "F": 0.69, "U": 0.25}, "hand": ({"F": 1, "U": 0.3, "O": -0.3}, {"U": -1}), "spread": 8, "curl": 30},
            },
            "shot_settle": {
                "square": 1,
                "lean": [("S", 3)],
                "head": [("S", 4)],
                "R": {"arm": {"O": 0.45, "F": 0.36, "U": -0.81}, "forearm": {"O": -0.86, "F": 0.49, "U": 0.13}, "hand": ({"F": 1, "U": -0.2}, {"O": -1}), "curl": 70, "prop": {"dir": {"F": 1, "U": 0.05}, "face": {"O": -1}, "at": {"F": 0.83, "U": 1.57, "O": 0.12}}, "grip": 0.6, "grip_elbow": {"U": -1, "O": 0.6}},
                "L": {"arm": {"O": -0.08, "F": 0.76, "U": -0.65}, "forearm": {"O": -0.60, "F": 0.80, "U": -0.03}, "hand": ({"F": 1, "O": -0.3}, {"U": -1}), "spread": 5, "curl": 35},
            },
            # The Windlass: the same aim set low and wide (the knees bent), bowed over it, the right elbow drawn back on
            # the crank as the draw goes on, the left arm reaching further ahead.
            "draw_set": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 8)],
                "head": [("S", 4)],
                "R": {"arm": {"O": 0.56, "F": 0.25, "U": -0.79}, "forearm": {"O": -0.85, "F": 0.50, "U": 0.14}, "hand": ({"F": 1, "U": -0.3}, {"O": -1}), "curl": 75, "prop": {"dir": {"F": 1, "U": -0.03}, "face": {"O": -1}, "at": {"F": 0.82, "U": 1.45, "O": 0.12}}, "grip": 0.6, "grip_elbow": {"U": -1, "O": 0.6}},
                "L": {"arm": {"O": -0.14, "F": 0.79, "U": -0.60}, "forearm": {"O": -0.56, "F": 0.82, "U": -0.10}, "hand": ({"F": 1, "O": -0.3}, {"U": -1}), "spread": 5, "curl": 40},
            },
            "draw_hold": {
                "square": 1,
                "drop": 0.11,
                "lean": [("S", 11), ("U", -6)],
                "head": [("S", 2), ("U", 4)],
                "R": {"clav": -10, "arm": {"O": 0.63, "F": 0.04, "U": -0.78}, "forearm": {"O": -0.81, "F": 0.57, "U": 0.16}, "hand": ({"F": 1, "U": -0.3}, {"O": -1}), "curl": 75, "prop": {"dir": {"F": 1, "U": -0.03}, "face": {"O": -1}, "at": {"F": 0.76, "U": 1.42, "O": 0.14}}, "grip": 0.6, "grip_elbow": {"U": -1, "O": 0.6}},
                "L": {"clav": 8, "arm": {"O": -0.20, "F": 0.84, "U": -0.50}, "forearm": {"O": -0.47, "F": 0.86, "U": -0.18}, "hand": ({"F": 1, "O": -0.3}, {"U": -1}), "spread": 5, "curl": 40},
            },
            # Loosed: the kick throws the crossbow up and rocks her back on her heels, the turn undone.
            "loose_kick": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", -10), ("U", 4)],
                "head": [("S", -6)],
                "R": {"clav": -14, "arm": {"O": 0.49, "F": 0.14, "U": -0.86}, "forearm": {"O": -0.77, "F": 0.24, "U": 0.59}, "hand": ({"F": 1, "U": 0.3}, {"O": -1}), "curl": 75, "prop": {"dir": {"F": 1, "U": 0.45}, "face": {"O": -1}, "at": {"F": 0.66, "U": 1.58, "O": 0.15}}, "grip": 0.6, "grip_elbow": {"U": -1, "O": 0.6}},
                "L": {"arm": {"O": 0.01, "F": 0.78, "U": -0.62}, "forearm": {"O": -0.70, "F": 0.57, "U": 0.43}, "hand": ({"F": 1, "U": 0.4, "O": -0.3}, {"U": -1}), "spread": 10, "curl": 30},
            },
            "loose_recover": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", -2)],
                "R": {"arm": {"O": 0.45, "F": 0.2, "U": -0.85}, "forearm": {"O": -0.6, "F": 0.35, "U": 0.7}, "curl": 75, "prop": {"dir": {"F": 0.5, "U": 0.85, "O": 0.3}, "face": "any", "at": {"F": 0.25, "U": 2.0, "O": 0.55}}},
                "L": {"arm": {"F": 0.45, "O": 0.35, "U": -0.8}, "forearm": {"F": 0.75, "O": -0.3, "U": -0.1}, "curl": 30},
            },
            "bound_spring": {
                "square": 1,
                "hips": [("S", 14)],
                "lean": [("S", 10)],
                "thigh": {"U": -1, "F": -0.25},
                "shin": {"U": -1, "F": -0.35},
                "L": {"arm": {"O": 0.4, "F": -0.7, "U": -0.55}, "forearm": {"F": -0.5, "U": -0.8, "O": 0.1}, "hand": ({"U": -1, "F": -0.4}, {"O": -1}), "spread": 10, "curl": 10},
                "R": {"arm": {"U": -0.75, "F": 0.45, "O": 0.45}, "forearm": {"U": 0.55, "F": 0.75, "O": -0.1}, "curl": 75, "prop": {"dir": {"F": 0.6, "U": 0.6, "O": 0.5}, "face": "any"}},
            },
            "bound_tuck": {
                "square": 1,
                "hips": [("S", 14)],
                "lean": [("S", 14)],
                "thigh": {"F": 0.8, "U": -0.55, "O": 0.05},
                "shin": {"F": -0.3, "U": -1},
                "L": {"arm": {"O": 1, "U": 0.1, "F": -0.2}, "forearm": {"O": 1, "U": 0.2, "F": 0.2}, "hand": ({"O": 1, "F": 0.2}, {"U": -1}), "spread": 20, "curl": 0},
                "R": {"arm": {"U": -0.75, "F": 0.45, "O": 0.45}, "forearm": {"U": 0.55, "F": 0.75, "O": -0.1}, "curl": 75, "prop": {"dir": {"F": 0.6, "U": 0.6, "O": 0.5}, "face": "any"}},
            },
            "bound_air": {
                "square": 1,
                "hips": [("S", 10)],
                "lean": [("S", 10)],
                "thigh": {"F": 0.7, "U": -0.7, "O": 0.05},
                "shin": {"F": -0.35, "U": -1},
                "L": {"arm": {"O": 1, "U": 0.2, "F": -0.15}, "forearm": {"O": 1, "U": 0.3, "F": 0.15}, "hand": ({"O": 1, "U": 0.2}, {"U": -1}), "spread": 22, "curl": 0},
                "R": {"arm": {"U": -0.75, "F": 0.45, "O": 0.45}, "forearm": {"U": 0.55, "F": 0.75, "O": -0.1}, "curl": 75, "prop": {"dir": {"F": 0.6, "U": 0.6, "O": 0.5}, "face": "any"}},
            },
            "bound_reach": {
                "square": 1,
                "hips": [("S", 4)],
                "lean": [("S", 6)],
                "thigh": {"F": 0.35, "U": -1},
                "shin": {"F": 0.05, "U": -1},
                "L": {"arm": {"O": 0.85, "U": -0.2, "F": 0.2}, "forearm": {"O": 0.8, "F": 0.4}, "spread": 15, "curl": 5},
                "R": {"arm": {"U": -0.75, "F": 0.45, "O": 0.45}, "forearm": {"U": 0.55, "F": 0.75, "O": -0.1}, "curl": 75, "prop": {"dir": {"F": 0.6, "U": 0.6, "O": 0.5}, "face": "any"}},
            },
            "bound_land": {
                "square": 1,
                "drop": 0.17,
                "lean": [("S", 22)],
                "head": [("S", -14)],
                "L": {"arm": {"F": 0.45, "O": 0.6, "U": -0.6}, "forearm": {"F": 0.7, "O": 0.3, "U": -0.4}, "hand": ({"F": 0.6, "O": 0.4, "U": -0.5}, {"U": -1}), "spread": 15, "curl": 10},
                "R": {"arm": {"U": -0.75, "F": 0.45, "O": 0.45}, "forearm": {"U": 0.55, "F": 0.75, "O": -0.1}, "curl": 75, "prop": {"dir": {"F": 0.6, "U": 0.6, "O": 0.5}, "face": "any"}},
            },
            "chase_set": {
                "square": 1,
                "drop": 0.12,
                "lean": [("S", 24)],
                "head": [("S", -18)],
                "L": {"arm": {"F": 0.85, "O": 0.15, "U": -0.45}, "forearm": {"F": 1, "O": -0.1, "U": 0.1}, "hand": ({"F": 1}, {"U": -1}), "spread": 5, "curl": 5},
                "R": {"arm": {"O": 0.3, "U": -0.6, "F": -0.55}, "forearm": {"U": 0.3, "F": 0.9, "O": -0.2}, "curl": 75, "prop": {"dir": {"F": 1, "U": 0.3}, "face": "any", "at": {"F": 0.6, "U": 1.35, "O": 0.32}}},
            },
            "chase_hold": {
                "square": 1,
                "drop": 0.1,
                "lean": [("S", 20)],
                "head": [("S", -15)],
                "L": {"arm": {"F": 0.85, "O": 0.2, "U": -0.4}, "forearm": {"F": 1, "O": -0.05, "U": 0.15}, "hand": ({"F": 1}, {"U": -1}), "spread": 5, "curl": 8},
                "R": {"arm": {"O": 0.3, "U": -0.65, "F": -0.5}, "forearm": {"U": 0.35, "F": 0.9, "O": -0.2}, "curl": 75, "prop": {"dir": {"F": 1, "U": 0.3}, "face": "any", "at": {"F": 0.6, "U": 1.35, "O": 0.32}}},
            },
            "snare_gather": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 18), ("U", 10)],
                "head": [("S", -10)],
                "L": {"arm": {"F": -0.6, "O": 0.3, "U": -0.75}, "forearm": {"F": -0.5, "U": -0.85, "O": 0.1}, "hand": ({"U": -1, "F": -0.3}, {"F": 1}), "spread": 5, "curl": 45},
            },
            "snare_toss": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 12), ("U", -8)],
                "head": [("S", -6)],
                "L": {"arm": {"F": 1, "O": 0.15, "U": -0.25}, "forearm": {"F": 1, "U": 0.25}, "hand": ({"F": 1, "U": 0.3}, {"U": 1}), "spread": 15, "curl": 5},
            },
            "snare_follow": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", 10), ("U", -10)],
                "head": [("S", -4)],
                "L": {"arm": {"F": 0.9, "O": 0.2, "U": -0.1}, "forearm": {"F": 0.9, "U": 0.4}, "hand": ({"F": 1, "U": 0.4}, {"U": 1}), "spread": 12, "curl": 10},
            },
            "sic_gather": {
                "square": 1,
                "lean": [("U", -12)],
                "L": {"arm": {"F": 0.5, "O": 0.15, "U": -0.85}, "forearm": {"O": -1, "F": 0.25, "U": 0.25}, "hand": ({"O": -1, "U": 0.2}, {"F": -1}), "spread": 5, "curl": 15},
            },
            "sic_point": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", 14), ("U", 8)],
                "head": [("S", -8)],
                "L": {"clav": 8, "arm": {"F": 1, "O": 0.15, "U": -0.25}, "forearm": {"F": 1, "U": 0.05}, "hand": ({"F": 1}, {"U": -1}), "spread": 8, "curl": 0},
            },
            "sic_hold": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", 12), ("U", 6)],
                "head": [("S", -6)],
                "L": {"clav": 6, "arm": {"F": 1, "O": 0.18, "U": -0.3}, "forearm": {"F": 1, "U": 0.02}, "hand": ({"F": 1, "U": -0.05}, {"U": -1}), "spread": 6, "curl": 5},
            },
            "call_raise": {
                "square": 1,
                "lean": [("S", -12)],
                "head": [("S", -18)],
                "L": {"arm": {"U": 1, "O": 0.45, "F": 0.1}, "forearm": {"U": 1, "O": 0.1, "F": 0.15}, "hand": ({"U": 1}, {"F": 1}), "spread": 15, "curl": 0},
            },
            "call_sweep": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 22)],
                "head": [("S", -12)],
                "L": {"clav": 10, "arm": {"F": 1, "O": 0.2, "U": -0.35}, "forearm": {"F": 1, "U": -0.15}, "hand": ({"F": 1, "U": -0.2}, {"U": -1}), "spread": 15, "curl": 0},
            },
            "call_hold": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 20)],
                "head": [("S", -10)],
                "L": {"clav": 8, "arm": {"F": 1, "O": 0.22, "U": -0.4}, "forearm": {"F": 1, "U": -0.2}, "hand": ({"F": 1, "U": -0.25}, {"U": -1}), "spread": 12, "curl": 5},
            },
        },
    },
    "fold": {
        # Jana's clips came over with her idle, walk, run and hit (retarget_clips.py --plant); her ability clips go.
        "drop": ["bluff", "conjure", "dart", "flick", "lure", "mirrors", "switch"],
        "clips": {
            # Her own idle first, so every clip after it leaves from it: Jana's held the mirror up in her left hand. The
            # chest squared, both arms down a little out from the body (the sleeves hang clear), a slow breath. Keyed on
            # the idle it replaces, so every part of its pose is absolute (`hips_at`, the legs' directions, the arms'):
            # a run on the committed build gives the same idle.
            "idle": {"base": "idle", "keys": [(0, "idle_out"), (22, "idle_in"), (44, "idle_out")]},
            # The flinch, keyed on her own idle (Jana's left from her mirror stance): thrown back, the arms jerked out,
            # and gathered again.
            "hit": {"base": "idle", "keys": [(0, "base"), (3, "hit_recoil"), (9, "hit_recover"), (22, "base")]},
            # Paper Dart, thrown overhand from beside the ear, the left hand pointing at the mark: let go at frame 7 of
            # 18 (`strike` 0.39 over the 0.3 s wind-up).
            "dart": {"base": "idle", "keys": [(0, "base"), (4, "dart_cock"), (7, "dart_out"), (10, "dart_follow"), (18, "base")]},
            # Crease: both hands drawn in together before the chest, weight back, then driven out ahead and apart, palms
            # out, as the wide wave leaves: frame 13 of 28 (`strike` 0.46 over the 0.55 s wind-up).
            "crease": {"base": "idle", "keys": [(0, "base"), (7, "crease_gather"), (13, "crease_sweep"), (17, "crease_hold"), (28, "base")]},
            # Slip: she folds herself up, arms crossed over the chest, sunk, at the blink (frame 5 of 20, `strike` 0.25
            # over the 0.2 s wind-up), and opens out again where she lands.
            "slip": {"base": "idle", "keys": [(0, "base"), (4, "slip_wrap"), (6, "slip_hold"), (11, "slip_open"), (20, "base")]},
            # Pleat: no wind-up; both palms thrown up before her at once, holding the fold in the air, then let down.
            "pleat": {"base": "idle", "keys": [(0, "base"), (3, "pleat_raise"), (16, "pleat_hold"), (26, "base")]},
            # Paper Frog: the left hand points at the circle while the right lobs the frog underhand, palm up: let go at
            # frame 7 of 18 (`strike` 0.39 over the 0.3 s wind-up).
            "frog": {"base": "idle", "keys": [(0, "base"), (4, "frog_gather"), (7, "frog_toss"), (10, "frog_hold"), (18, "base")]},
            # Crane: no wind-up; the cupped hands lift the bird and the right arm sends it up and away, the eyes after it.
            "crane": {"base": "idle", "keys": [(0, "base"), (4, "crane_cup"), (8, "crane_release"), (13, "crane_hold"), (24, "base")]},
            # Fold Over: both arms raised high, palms ahead, then brought down over the front as the far side folds,
            # bowed deep: frame 12 of 30 (`strike` 0.4 over the 0.5 s wind-up).
            "foldover": {"base": "idle", "keys": [(0, "base"), (7, "fold_raise"), (12, "fold_down"), (17, "fold_hold"), (30, "base")]},
        },
        "poses": {
            "idle_out": {
                "square": 1,
                "hips_at": 1.283,
                "thigh": {"U": -1, "O": 0.07, "F": 0.04},
                "shin": {"U": -1, "O": 0.03, "F": -0.04},
                "level": True,
                "arm": {"U": -1, "O": 0.24, "F": 0.06},
                "forearm": {"U": -0.9, "F": 0.32, "O": 0.16},
                "hand": ({"U": -1, "F": 0.25}, {"O": -1}),
                "spread": 6,
                "curl": 14,
            },
            "idle_in": {
                "square": 1,
                "hips_at": 1.279,
                "thigh": {"U": -1, "O": 0.07, "F": 0.05},
                "shin": {"U": -1, "O": 0.03, "F": -0.05},
                "level": True,
                "lean": [("S", 2)],
                "head": [("S", -2)],
                "arm": {"U": -1, "O": 0.27, "F": 0.08},
                "forearm": {"U": -0.88, "F": 0.36, "O": 0.18},
                "hand": ({"U": -1, "F": 0.3}, {"O": -1}),
                "spread": 8,
                "curl": 18,
            },
            "hit_recoil": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", -16), ("U", 10)],
                "head": [("S", -14), ("U", 8)],
                "arm": {"O": 0.7, "U": -0.55, "F": -0.25},
                "forearm": {"O": 0.5, "U": -0.35, "F": 0.4},
                "hand": ({"O": 0.6, "U": -0.6}, {"F": 1}),
                "spread": 25,
                "curl": 0,
            },
            "hit_recover": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 7), ("U", -4)],
                "head": [("S", 5)],
                "arm": {"O": 0.35, "U": -0.85, "F": 0.15},
                "forearm": {"U": -0.6, "F": 0.7, "O": 0.05},
                "curl": 25,
            },
            "dart_cock": {
                "square": 1,
                "lean": [("U", -22)],
                "R": {"arm": {"O": 0.8, "U": 0.35, "F": -0.2}, "forearm": {"U": 1, "F": 0.1, "O": -0.2}, "hand": ({"U": 1, "F": 0.3}, {"F": 1}), "curl": 35},
                "L": {"arm": {"F": 0.85, "O": 0.2, "U": -0.3}, "forearm": {"F": 1, "O": -0.05, "U": 0.05}, "hand": ({"F": 1}, {"U": -1}), "spread": 5, "curl": 10},
            },
            "dart_out": {
                "square": 1,
                "lean": [("U", 16), ("S", 6)],
                "R": {"clav": 12, "arm": {"F": 1, "U": 0.15, "O": 0.1}, "forearm": {"F": 1, "U": -0.05}, "hand": ({"F": 1}, {"U": -1}), "spread": 12, "curl": 0},
                "L": {"arm": {"O": 0.6, "U": -0.6, "F": -0.2}, "forearm": {"U": -0.8, "O": 0.3}},
            },
            "dart_follow": {
                "square": 1,
                "lean": [("U", 22), ("S", 8)],
                "R": {"arm": {"F": 0.8, "O": -0.3, "U": -0.3}, "forearm": {"F": 0.8, "O": -0.4, "U": -0.3}, "curl": 10},
                "L": {"arm": {"O": 0.6, "U": -0.6, "F": -0.2}, "forearm": {"U": -0.8, "O": 0.3}},
            },
            "crease_gather": {
                "square": 1,
                "drop": 0.06,
                "lean": [("S", -10)],
                "clav": -8,
                "arm": {"O": 0.55, "F": 0.2, "U": -0.1},
                "forearm": {"F": 0.5, "O": -0.85, "U": 0.2},
                "hand": ({"O": -1, "U": 0.3}, {"F": 1}),
                "spread": 10,
                "curl": 0,
            },
            "crease_sweep": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 18)],
                "head": [("S", -10)],
                "clav": 15,
                "arm": {"F": 1, "O": 0.45, "U": 0.05},
                "forearm": {"F": 1, "O": 0.55},
                "hand": ({"U": 1, "O": 0.5}, {"F": 1}),
                "spread": 20,
                "curl": 0,
            },
            "crease_hold": {
                "square": 1,
                "drop": 0.075,
                "lean": [("S", 16)],
                "head": [("S", -9)],
                "clav": 14,
                "arm": {"F": 1, "O": 0.5, "U": 0.0},
                "forearm": {"F": 1, "O": 0.6, "U": -0.05},
                "hand": ({"U": 1, "O": 0.55}, {"F": 1}),
                "spread": 18,
                "curl": 5,
            },
            "slip_wrap": {
                "square": 1,
                "drop": 0.12,
                "lean": [("S", 14)],
                "head": [("S", 12)],
                "arm": {"F": 0.7, "O": -0.4, "U": -0.1},
                "forearm": {"F": 0.1, "O": -1, "U": 0.35},
                "curl": 30,
            },
            "slip_hold": {
                "square": 1,
                "drop": 0.13,
                "lean": [("S", 16)],
                "head": [("S", 14)],
                "arm": {"F": 0.7, "O": -0.45, "U": -0.05},
                "forearm": {"F": 0.1, "O": -1, "U": 0.4},
                "curl": 35,
            },
            "slip_open": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", -4)],
                "arm": {"O": 0.75, "U": -0.6, "F": 0.2},
                "forearm": {"O": 0.8, "U": -0.45, "F": 0.35},
                "hand": ({"O": 1, "U": -0.3}, {"U": -1}),
                "spread": 15,
                "curl": 0,
            },
            "pleat_raise": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 6)],
                "arm": {"F": 1, "O": 0.3, "U": 0.25},
                "forearm": {"F": 0.7, "U": 0.6, "O": 0.1},
                "hand": ({"U": 1, "F": 0.2, "O": 0.2}, {"F": 1}),
                "spread": 20,
                "curl": 0,
            },
            "pleat_hold": {
                "square": 1,
                "drop": 0.06,
                "lean": [("S", 8)],
                "arm": {"F": 1, "O": 0.32, "U": 0.22},
                "forearm": {"F": 0.72, "U": 0.58, "O": 0.12},
                "hand": ({"U": 1, "F": 0.2, "O": 0.25}, {"F": 1}),
                "spread": 22,
                "curl": 5,
            },
            "frog_gather": {
                "square": 1,
                "lean": [("U", -15), ("S", -4)],
                "R": {"arm": {"F": -0.45, "O": 0.35, "U": -0.8}, "forearm": {"F": -0.4, "U": -0.85, "O": 0.15}, "hand": ({"U": -1, "F": -0.3}, {"F": 1}), "curl": 30},
                "L": {"arm": {"F": 0.6, "O": 0.45, "U": -0.15}, "forearm": {"F": 0.9, "U": 0.3}, "hand": ({"F": 1, "U": 0.3}, {"U": -1}), "spread": 5, "curl": 10},
            },
            "frog_toss": {
                "square": 1,
                "drop": 0.05,
                "lean": [("U", 12), ("S", 8)],
                "R": {"arm": {"F": 1, "U": 0.2, "O": 0.1}, "forearm": {"F": 1, "U": 0.45}, "hand": ({"F": 1, "U": 0.4}, {"U": 1}), "spread": 15, "curl": 0},
                "L": {"arm": {"O": 0.7, "U": -0.6, "F": -0.1}, "forearm": {"U": -0.8, "O": 0.3, "F": 0.2}},
            },
            "frog_hold": {
                "square": 1,
                "drop": 0.05,
                "lean": [("U", 14), ("S", 7)],
                "R": {"arm": {"F": 1, "U": 0.15, "O": 0.15}, "forearm": {"F": 1, "U": 0.35}, "hand": ({"F": 1, "U": 0.3}, {"U": 1}), "spread": 12, "curl": 8},
                "L": {"arm": {"O": 0.7, "U": -0.6, "F": -0.1}, "forearm": {"U": -0.8, "O": 0.3, "F": 0.2}},
            },
            "crane_cup": {
                "square": 1,
                "drop": 0.06,
                "lean": [("S", 8)],
                "arm": {"F": 0.4, "O": 0.2, "U": -0.6},
                "forearm": {"F": 0.8, "O": -0.5, "U": 0.3},
                "hand": ({"F": 0.5, "O": -0.5}, {"U": 1}),
                "curl": 25,
            },
            "crane_release": {
                "square": 1,
                "lean": [("S", -12)],
                "head": [("S", -15)],
                "R": {"arm": {"F": 0.6, "U": 0.75, "O": 0.25}, "forearm": {"F": 0.4, "U": 0.9, "O": 0.1}, "hand": ({"U": 1, "F": 0.3}, {"F": 1}), "spread": 20, "curl": 0},
                "L": {"arm": {"O": 0.8, "U": -0.1, "F": -0.4}, "forearm": {"O": 0.8, "F": -0.2, "U": 0.1}, "hand": ({"O": 1}, {"U": -1}), "spread": 15, "curl": 0},
            },
            "crane_hold": {
                "square": 1,
                "lean": [("S", -10)],
                "head": [("S", -14)],
                "R": {"arm": {"F": 0.6, "U": 0.72, "O": 0.3}, "forearm": {"F": 0.45, "U": 0.85, "O": 0.12}, "hand": ({"U": 1, "F": 0.35}, {"F": 1}), "spread": 18, "curl": 5},
                "L": {"arm": {"O": 0.8, "U": -0.15, "F": -0.4}, "forearm": {"O": 0.8, "F": -0.2, "U": 0.05}, "hand": ({"O": 1}, {"U": -1}), "spread": 12, "curl": 5},
            },
            "fold_raise": {
                "square": 1,
                "lean": [("S", -14)],
                "head": [("S", -10)],
                "arm": {"U": 1, "F": 0.25, "O": 0.15},
                "forearm": {"U": 1, "F": 0.15, "O": -0.25},
                "hand": ({"U": 1, "O": -0.3}, {"F": 1}),
                "spread": 0,
                "curl": 0,
            },
            "fold_down": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 35)],
                "head": [("S", -20)],
                "arm": {"F": 1, "U": -0.25, "O": 0.15},
                "forearm": {"F": 0.9, "U": -0.5},
                "hand": ({"F": 0.6, "U": -0.8}, {"U": -1}),
                "spread": 15,
                "curl": 0,
            },
            "fold_hold": {
                "square": 1,
                "drop": 0.085,
                "lean": [("S", 37)],
                "head": [("S", -21)],
                "arm": {"F": 1, "U": -0.3, "O": 0.17},
                "forearm": {"F": 0.88, "U": -0.55},
                "hand": ({"F": 0.6, "U": -0.8}, {"U": -1}),
                "spread": 14,
                "curl": 5,
            },
        },
    },
    "nagi": {
        # Zari. Jana's clips came over with her idle, walk, run and hit (retarget_clips.py --plant); her ability clips
        # go. The idle and the flinch are keyed again on Zari's own stance: one finger of the left hand on her stitched
        # lips, which most clips leave there; the right hand throws.
        "drop": ["bluff", "conjure", "dart", "flick", "lure", "mirrors", "switch"],
        "clips": {
            # The idle first, so every clip after it leaves from it: the porcelain doll upright, heels together, the
            # left forefinger on her lips, the right arm down and out past the skirt; a slow breath.
            "idle": {"base": "idle", "keys": [(0, "idle_out"), (22, "idle_in"), (44, "idle_out")]},
            # The flinch: thrown back, both arms jerked out (the finger off her lips), and gathered again.
            "hit": {"base": "idle", "keys": [(0, "base"), (3, "hit_recoil"), (9, "hit_recover"), (22, "base")]},
            # Needlework: the needle pinched in the right hand, cocked beside the ear and darted overhand at the aim,
            # let go at frame 7 of 16 (`strike` 0.44 over the 0.3 s wind-up); the left finger stays on her lips.
            "needle": {"base": "idle", "keys": [(0, "base"), (4, "needle_cock"), (7, "needle_throw"), (10, "needle_follow"), (16, "base")]},
            # Unravel: the right hand reaches ahead low and pinches the threads, then yanks them up and back past her
            # shoulder as the pins rise (frame 8 of 20, `strike` 0.4 over the 0.3 s wind-up).
            "unravel": {"base": "idle", "keys": [(0, "base"), (5, "unravel_reach"), (8, "unravel_pull"), (12, "unravel_hold"), (20, "base")]},
            # Slip Stitch: a curtsey-quick dip, the right hand stabbing a pin into the floor beside her at the blink
            # (frame 5 of 18, `strike` 0.28 over the 0.2 s wind-up), rising where she lands.
            "slip": {"base": "idle", "keys": [(0, "base"), (3, "slip_dip"), (5, "slip_stab"), (10, "slip_rise"), (18, "base")]},
            # Tight Knot, held for the counter's stance: both hands before the chest, a thread pulled taut between
            # the pinched fingers.
            "knot": {"base": "idle", "keys": [(0, "base"), (3, "knot_set"), (6, "knot_hold")]},
            # Sealed Lips: the thread drawn from her lips by the left forefinger and pointed at the place (frame 7 of
            # 20, `strike` 0.35 over the 0.2 s wind-up), then the finger back on her lips.
            "seal": {"base": "idle", "keys": [(0, "base"), (4, "seal_draw"), (7, "seal_point"), (12, "seal_hold"), (20, "base")]},
            # Shuttle: no wind-up; the gold needle hurled overhand like a javelin, the hand already empty.
            "shuttle": {"base": "idle", "keys": [(0, "base"), (3, "shuttle_cock"), (6, "shuttle_throw"), (9, "shuttle_follow"), (18, "base")]},
            # Embroidery: the left hand holds the cloth before her, the right stitches it four times, a stitch to
            # each 0.4 s point, then both hands draw the loop shut overhead (frame 40 of 56, `strike` 0.71 over the
            # 1.6 s wind-up).
            "embroidery": {"base": "idle", "keys": [(0, "base"), (5, "emb_frame"), (9, "emb_stab_a"), (13, "emb_lift"), (18, "emb_stab_b"), (22, "emb_lift"), (27, "emb_stab_c"), (31, "emb_lift"), (35, "emb_gather"), (40, "emb_pull"), (47, "emb_hold"), (56, "base")]},
        },
        "poses": {
            "idle_out": {
                "square": 1,
                "hips_at": 1.255,
                "thigh": {"U": -1, "O": 0.05, "F": 0.04},
                "shin": {"U": -1, "O": 0.05, "F": -0.05},
                "level": True,
                "head": [("S", 4)],
                "R": {"arm": {"U": -1, "O": 0.42, "F": 0.05}, "forearm": {"U": -1, "O": 0.3, "F": 0.25}, "hand": ({"U": -1, "F": 0.2, "O": 0.2}, {"O": -1}), "spread": 8, "curl": 18},
                "L": SHH,
            },
            "idle_in": {
                "square": 1,
                "hips_at": 1.25,
                "thigh": {"U": -1, "O": 0.05, "F": 0.05},
                "shin": {"U": -1, "O": 0.05, "F": -0.06},
                "level": True,
                "lean": [("S", 2)],
                "head": [("S", 6)],
                "R": {"arm": {"U": -1, "O": 0.44, "F": 0.07}, "forearm": {"U": -1, "O": 0.32, "F": 0.29}, "hand": ({"U": -1, "F": 0.25, "O": 0.2}, {"O": -1}), "spread": 10, "curl": 22},
                "L": SHH,
            },
            "hit_recoil": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", -16), ("U", 10)],
                "head": [("S", -14), ("U", 8)],
                "arm": {"O": 0.7, "U": -0.55, "F": -0.25},
                "forearm": {"O": 0.5, "U": -0.35, "F": 0.4},
                "hand": ({"O": 0.6, "U": -0.6}, {"F": 1}),
                "spread": 25,
                "curl": 0,
            },
            "hit_recover": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 7), ("U", -4)],
                "head": [("S", 5)],
                "R": {"arm": {"O": 0.4, "U": -0.85, "F": 0.15}, "forearm": {"U": -0.7, "F": 0.6, "O": 0.1}, "curl": 25},
                "L": {"arm": {"U": -0.75, "F": 0.5, "O": 0.25}, "forearm": {"U": 0.45, "F": 0.55, "O": -0.5}, "curl": 40},
            },
            "needle_cock": {
                "square": 1,
                "lean": [("U", -16)],
                "R": {"arm": {"O": 0.75, "U": 0.3, "F": -0.3}, "forearm": {"U": 0.9, "F": 0.3, "O": -0.1}, "hand": ({"U": 0.6, "F": 0.8}, {"O": -1}), "curl": 35},
            },
            "needle_throw": {
                "square": 1,
                "lean": [("U", 14), ("S", 6)],
                "R": {"clav": 10, "arm": {"F": 1, "O": 0.25, "U": 0.1}, "forearm": {"F": 1, "O": -0.05}, "hand": ({"F": 1, "U": -0.1}, {"U": -1}), "spread": 10, "curl": 5},
            },
            "needle_follow": {
                "square": 1,
                "lean": [("U", 18), ("S", 8)],
                "R": {"arm": {"F": 0.85, "O": -0.15, "U": -0.35}, "forearm": {"F": 0.75, "O": -0.45, "U": -0.35}, "curl": 15},
            },
            "unravel_reach": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 10), ("U", 6)],
                "R": {"arm": {"F": 0.9, "U": -0.3, "O": 0.2}, "forearm": {"F": 1, "U": -0.2}, "hand": ({"F": 1, "U": -0.3}, {"U": -1}), "curl": 40},
            },
            "unravel_pull": {
                "square": 1,
                "drop": 0.02,
                "lean": [("S", -12), ("U", -10)],
                "head": [("S", -8)],
                "R": {"arm": {"O": 0.6, "U": 0.5, "F": -0.35}, "forearm": {"U": 1, "F": -0.1, "O": 0.15}, "hand": ({"U": 1, "O": 0.2}, {"F": 1}), "curl": 45},
            },
            "unravel_hold": {
                "square": 1,
                "drop": 0.02,
                "lean": [("S", -10), ("U", -8)],
                "head": [("S", -6)],
                "R": {"arm": {"O": 0.62, "U": 0.42, "F": -0.3}, "forearm": {"U": 1, "F": -0.05, "O": 0.2}, "hand": ({"U": 1, "O": 0.25}, {"F": 1}), "curl": 45},
            },
            "slip_dip": {
                "square": 1,
                "drop": 0.08,
                "hips": [("S", 14)],
                "lean": [("S", 16)],
                "head": [("S", -10)],
                "R": {"arm": {"F": 0.6, "U": -0.8, "O": 0.25}, "forearm": {"F": 0.4, "U": -0.9, "O": 0.05}, "hand": ({"U": -1, "F": 0.3}, {"O": -1}), "curl": 30},
            },
            "slip_stab": {
                "square": 1,
                "drop": 0.1,
                "hips": [("S", 18)],
                "lean": [("S", 22)],
                "head": [("S", -12)],
                "R": {"arm": {"F": 0.65, "U": -0.75, "O": 0.2}, "forearm": {"F": 0.45, "U": -0.9}, "hand": ({"U": -1, "F": 0.2}, {"O": -1}), "curl": 35},
            },
            "slip_rise": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", -4)],
                "R": {"arm": {"O": 0.6, "U": -0.7, "F": 0.2}, "forearm": {"O": 0.5, "U": -0.8, "F": 0.3}, "hand": ({"O": 1, "U": -0.3}, {"U": -1}), "spread": 15, "curl": 0},
            },
            "knot_set": {
                "square": 1,
                "drop": 0.08,
                "lean": [("S", 6)],
                "head": [("S", 10)],
                "arm": {"F": 0.55, "O": 0.25, "U": -0.8},
                "forearm": {"F": 0.7, "O": -0.45, "U": 0.55},
                "hand": ({"F": 0.3, "O": -1, "U": 0.2}, {"F": 1}),
                "spread": 0,
                "curl": 40,
                "point": (),
            },
            "knot_hold": {
                "square": 1,
                "drop": 0.1,
                "lean": [("S", 8)],
                "head": [("S", 12)],
                "arm": {"F": 0.55, "O": 0.32, "U": -0.78},
                "forearm": {"F": 0.7, "O": -0.25, "U": 0.55},
                "hand": ({"F": 0.3, "O": -1, "U": 0.25}, {"F": 1}),
                "spread": 0,
                "curl": 42,
                "point": (),
            },
            "seal_draw": {
                "square": 1,
                "lean": [("U", 10)],
                "L": {"arm": {"U": -0.4, "F": 0.85, "O": 0.15}, "forearm": {"F": 0.5, "U": 0.8, "O": -0.3}, "hand": ({"U": 1, "F": 0.4, "O": -0.2}, {"O": -1}), "curl": 70, "point": ("Index",)},
                "R": {"arm": {"F": -0.3, "U": -0.9, "O": 0.3}, "forearm": {"F": 0.1, "U": -1, "O": 0.2}, "curl": 20},
            },
            "seal_point": {
                "square": 1,
                "lean": [("U", 18), ("S", 6)],
                "head": [("S", -4)],
                "L": {"clav": 12, "arm": {"F": 1, "U": 0.1, "O": 0.1}, "forearm": {"F": 1, "U": 0.05}, "hand": ({"F": 1}, {"O": -1}), "curl": 70, "point": ("Index",)},
                "R": {"arm": {"F": -0.45, "U": -0.8, "O": 0.4}, "forearm": {"F": -0.1, "U": -1, "O": 0.3}, "curl": 20},
            },
            "seal_hold": {
                "square": 1,
                "lean": [("U", 16), ("S", 5)],
                "head": [("S", -3)],
                "L": {"clav": 10, "arm": {"F": 1, "U": 0.05, "O": 0.12}, "forearm": {"F": 1, "U": 0.02}, "hand": ({"F": 1, "U": -0.05}, {"O": -1}), "curl": 70, "point": ("Index",)},
                "R": {"arm": {"F": -0.4, "U": -0.82, "O": 0.4}, "forearm": {"F": -0.05, "U": -1, "O": 0.3}, "curl": 20},
            },
            "shuttle_cock": {
                "square": 1,
                "lean": [("U", -20), ("S", -6)],
                "R": {"arm": {"O": 0.7, "U": 0.45, "F": -0.45}, "forearm": {"U": 1, "F": -0.2}, "hand": ({"U": 1, "F": -0.3}, {"F": 1}), "curl": 40},
            },
            "shuttle_throw": {
                "square": 1,
                "drop": 0.04,
                "lean": [("U", 20), ("S", 10)],
                "R": {"clav": 15, "arm": {"F": 1, "U": 0.25, "O": 0.15}, "forearm": {"F": 1, "U": 0.1}, "hand": ({"F": 1}, {"U": -1}), "spread": 12, "curl": 0},
            },
            "shuttle_follow": {
                "square": 1,
                "drop": 0.05,
                "lean": [("U", 24), ("S", 14)],
                "R": {"arm": {"F": 0.8, "U": -0.4, "O": -0.25}, "forearm": {"F": 0.6, "U": -0.6, "O": -0.4}, "curl": 10},
            },
            "emb_frame": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", 6)],
                "head": [("S", 8)],
                "L": {"arm": {"F": 0.75, "O": 0.3, "U": -0.45}, "forearm": {"F": 0.7, "O": -0.55, "U": 0.2}, "hand": ({"F": 0.6, "O": -0.8}, {"U": -1}), "spread": 10, "curl": 10, "point": ()},
                "R": {"arm": {"O": 0.45, "F": 0.5, "U": 0.1}, "forearm": {"U": 1, "F": 0.25}, "hand": ({"U": -0.3, "F": 1}, {"O": -1}), "curl": 35},
            },
            "emb_stab_a": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 10)],
                "head": [("S", 10)],
                "L": {"arm": {"F": 0.75, "O": 0.3, "U": -0.45}, "forearm": {"F": 0.7, "O": -0.55, "U": 0.2}, "hand": ({"F": 0.6, "O": -0.8}, {"U": -1}), "spread": 10, "curl": 10, "point": ()},
                "R": {"arm": {"F": 0.85, "O": 0.3, "U": -0.3}, "forearm": {"F": 0.6, "U": -0.75, "O": -0.1}, "hand": ({"U": -1, "F": 0.3}, {"O": -1}), "curl": 35},
            },
            "emb_stab_b": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 10), ("U", 6)],
                "head": [("S", 10)],
                "L": {"arm": {"F": 0.75, "O": 0.3, "U": -0.45}, "forearm": {"F": 0.7, "O": -0.55, "U": 0.2}, "hand": ({"F": 0.6, "O": -0.8}, {"U": -1}), "spread": 10, "curl": 10, "point": ()},
                "R": {"arm": {"F": 0.85, "O": -0.05, "U": -0.3}, "forearm": {"F": 0.6, "U": -0.75, "O": -0.3}, "hand": ({"U": -1, "F": 0.3}, {"O": -1}), "curl": 35},
            },
            "emb_stab_c": {
                "square": 1,
                "drop": 0.06,
                "lean": [("S", 14), ("U", -4)],
                "head": [("S", 12)],
                "L": {"arm": {"F": 0.75, "O": 0.3, "U": -0.45}, "forearm": {"F": 0.7, "O": -0.55, "U": 0.2}, "hand": ({"F": 0.6, "O": -0.8}, {"U": -1}), "spread": 10, "curl": 10, "point": ()},
                "R": {"arm": {"F": 1, "O": 0.15, "U": -0.15}, "forearm": {"F": 0.8, "U": -0.6}, "hand": ({"U": -1, "F": 0.4}, {"O": -1}), "curl": 35},
            },
            "emb_lift": {
                "square": 1,
                "drop": 0.04,
                "lean": [("S", 4)],
                "head": [("S", 6)],
                "L": {"arm": {"F": 0.75, "O": 0.3, "U": -0.45}, "forearm": {"F": 0.7, "O": -0.55, "U": 0.2}, "hand": ({"F": 0.6, "O": -0.8}, {"U": -1}), "spread": 10, "curl": 10, "point": ()},
                "R": {"arm": {"O": 0.45, "F": 0.4, "U": 0.3}, "forearm": {"U": 1, "F": 0.1, "O": 0.1}, "hand": ({"U": -0.2, "F": 1}, {"O": -1}), "curl": 35},
            },
            "emb_gather": {
                "square": 1,
                "drop": 0.09,
                "lean": [("S", 16)],
                "head": [("S", 8)],
                "arm": {"F": 0.6, "O": 0.25, "U": -0.75},
                "forearm": {"F": 0.8, "O": -0.5, "U": -0.2},
                "hand": ({"F": 0.5, "O": -0.8}, {"U": -1}),
                "spread": 0,
                "curl": 45,
                "point": (),
            },
            "emb_pull": {
                "square": 1,
                "lean": [("S", -14)],
                "head": [("S", -12)],
                "arm": {"O": 0.8, "U": 0.55, "F": 0.2},
                "forearm": {"O": 0.7, "U": 0.7, "F": 0.1},
                "hand": ({"U": 1, "O": 0.4}, {"F": 1}),
                "spread": 10,
                "curl": 45,
                "point": (),
            },
            "emb_hold": {
                "square": 1,
                "lean": [("S", -11)],
                "head": [("S", -9)],
                "arm": {"O": 0.82, "U": 0.48, "F": 0.2},
                "forearm": {"O": 0.72, "U": 0.62, "F": 0.12},
                "hand": ({"U": 1, "O": 0.45}, {"F": 1}),
                "spread": 10,
                "curl": 45,
                "point": (),
            },
        },
    },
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
    "gulp": {
        # Every clip is his own, keyed on the bare rig (art-source/characters/gulp/tripo/rig.glb, no retarget): the
        # idle from the rest pose (`base` "rest"), first, so every clip after it leaves from his own idle; the walk
        # and the run a waddle made a frame at a time (`gait`).
        "clips": {
            # Idle: square to the front, sunk a little on his short legs, the arms held out off the belly; a slow
            # breath, the chest and the head rising and settling (1.67 s, a loop).
            "idle": {"base": "rest", "keys": [(0, "idle_out"), (20, "idle_in"), (40, "idle_out")]},
            # Walk: a waddle. Short legs set wide take short steps, and the whole body rocks over each planted foot,
            # rising onto it, the hips turning with the stride and the chest turning some of it back; the arms held out
            # off the belly as in the idle, the one over the lifted foot rising with it (1 s, two steps, a loop).
            "walk": {"base": "rest", "gait": {"pose": "idle_out", "cycle": 16, "duty": 0.58, "stride": 0.5, "lift": 0.08,
                                              "drop": 0.05, "sway": 0.05, "bob": 0.025, "roll": 15, "yaw": 9, "lean": 6,
                                              "swing": {"F": 0.25}, "flap": {"U": 0.3, "O": 0.1}}},
            # Run: the same waddle hurried, bowed forward with the arms flung further out, both feet off the floor
            # between steps and the rock and the bounce bigger (0.67 s, a loop).
            "run": {"base": "rest", "gait": {"pose": "run_body", "cycle": 12, "duty": 0.32, "stride": 0.7, "lift": 0.14,
                                             "drop": 0.04, "sway": 0.05, "bob": 0.06, "roll": 16, "yaw": 11, "lean": 14,
                                             "swing": {"F": 0.35}, "flap": {"U": 0.45, "O": 0.1}}},
            # Flinch: jolted back, the arms flung up and the fingers splayed, then settling.
            "hit": {"base": "idle", "keys": [(0, "base"), (3, "hit_jolt"), (9, "hit_settle"), (18, "base")]},
            # Spitball: the head tips back as the throat fills, then snaps forward and down along the aim, the chest
            # behind it. Spat at frame 8 of 18: `strike` 0.44 in characters.ts, over the 0.3 s wind-up.
            "spit": {"base": "idle", "keys": [(0, "base"), (5, "spit_gather"), (8, "spit_out"), (11, "spit_follow"), (18, "base")]},
            # Spit Out: hands pressed to the sides of the belly, he rears back and heaves (the wind-up is longer and stands still:
            # what comes out can be a crate or a friend), then lurches forward with the head thrust out and the arms
            # flung back. Out at frame 15 of 30: `strike` 0.5 over the 0.5 s wind-up.
            "spitout": {"base": "idle", "keys": [(0, "base"), (7, "heave_gather"), (12, "heave_load"), (15, "heave_out"), (20, "heave_follow"), (30, "base")]},
            # Tongue: hunched with the head pulled in and the arms braced out, then the head thrown forward along the
            # aim, the chest after it. Out at frame 11 of 24: `strike` 0.46 over the 0.45 s wind-up.
            "tongue": {"base": "idle", "keys": [(0, "base"), (6, "tongue_coil"), (11, "tongue_lash"), (15, "tongue_hold"), (24, "base")]},
            # Belly Flop, fitted to the whole leap (0.55 s; the view carries him up and down): a crouch, the spring with
            # the arms thrown up, the dive with the body tipped forward, the arms spread and the legs trailing, and the
            # belly first onto the floor at the end, where the landing hits.
            "flop": {"base": "idle", "keys": [(0, "base"), (2, "flop_crouch"), (5, "flop_launch"), (10, "flop_dive"), (15, "flop_splat")]},
            # Open Wide: the head tipped back so the mouth gapes toward the aim, sunk down, the arms spread wide and
            # forward like a goalkeeper's, palms out. Reached in 4 frames and held for the stance (`hold`).
            "maw": {"base": "idle", "keys": [(0, "base"), (4, "maw_hold")]},
            # Bog: his right foot raised out to the side, then stamped down with the body dropping onto it, the arms
            # thrown out. The stamp at frame 8 of 20: `strike` 0.4 over the 0.3 s wind-up.
            "bog": {"base": "idle", "keys": [(0, "base"), (5, "bog_lift"), (8, "bog_stamp"), (12, "bog_hold"), (20, "base")]},
            # Tadpole: no wind-up; the right hand swept out ahead and up, palm up, sending it on (0.55 s).
            "beckon": {"base": "idle", "keys": [(0, "base"), (4, "beckon_out"), (9, "beckon_hold"), (16, "base")]},
            # Big Gulp: he rears back with the arms thrown wide and the head back, then lunges into the cone, the arms
            # sweeping in round what he takes, and shuts on it, hands pressed to the belly's sides. The lunge at frame 12 of 26:
            # `strike` 0.46 over the 0.5 s wind-up.
            "gulp": {"base": "idle", "keys": [(0, "base"), (8, "gulp_rear"), (12, "gulp_lunge"), (16, "gulp_shut"), (26, "base")]},
        },
        "poses": {
            "idle_out": {
                "drop": 0.04,
                "lean": [("S", 4)],
                "arm": {"O": 0.72, "U": -0.66, "F": 0.12},
                "forearm": {"O": 0.42, "U": -0.8, "F": 0.38},
                "hand": ({"U": -0.55, "F": 0.55, "O": 0.35}, {"O": -1}),
                "spread": 10,
                "curl": 18,
            },
            "run_body": {
                "arm": {"O": 0.85, "U": -0.45, "F": 0.05},
                "forearm": {"O": 0.55, "U": -0.6, "F": 0.45},
                "hand": ({"U": -0.4, "F": 0.6, "O": 0.45}, {"O": -1}),
                "spread": 14,
                "curl": 12,
            },
            "idle_in": {
                "drop": 0.02,
                "lean": [("S", -1)],
                "head": [("S", -4)],
                "arm": {"O": 0.76, "U": -0.62, "F": 0.1},
                "forearm": {"O": 0.46, "U": -0.76, "F": 0.38},
                "hand": ({"U": -0.5, "F": 0.55, "O": 0.4}, {"O": -1}),
                "spread": 12,
                "curl": 14,
            },
            "hit_jolt": {
                "drop": 0.08,
                "lean": [("S", -14)],
                "head": [("S", -10)],
                "arm": {"O": 0.9, "U": -0.15, "F": -0.2},
                "forearm": {"O": 0.6, "U": 0.4, "F": 0.1},
                "hand": ({"O": 0.6, "U": 0.6}, {"F": 1}),
                "spread": 25,
                "curl": 0,
            },
            "hit_settle": {
                "drop": 0.06,
                "lean": [("S", 6)],
                "head": [("S", 4)],
                "arm": {"O": 0.8, "U": -0.55, "F": 0.05},
                "forearm": {"O": 0.5, "U": -0.6, "F": 0.4},
            },
            "spit_gather": {
                "drop": 0.03,
                "lean": [("S", -10)],
                "head": [("S", -14)],
                "arm": {"O": 0.72, "U": -0.6, "F": -0.25},
                "forearm": {"O": 0.45, "U": -0.8, "F": 0.2},
            },
            "spit_out": {
                "drop": 0.05,
                "lean": [("S", 14)],
                "head": [("S", 16)],
                "arm": {"O": 0.7, "U": -0.55, "F": 0.3},
                "forearm": {"O": 0.4, "U": -0.7, "F": 0.55},
                "spread": 18,
            },
            "spit_follow": {
                "drop": 0.04,
                "lean": [("S", 8)],
                "head": [("S", 8)],
                "arm": {"O": 0.72, "U": -0.6, "F": 0.2},
                "forearm": {"O": 0.42, "U": -0.75, "F": 0.45},
            },
            "heave_gather": {
                "drop": 0.1,
                "lean": [("S", -14)],
                "head": [("S", -10)],
                "arm": {"O": 0.7, "U": -0.55, "F": 0.4},
                "forearm": {"F": 0.55, "O": -0.05, "U": -0.8},
                "hand": ({"U": -0.7, "F": 0.5}, {"O": -1}),
                "spread": 15,
                "curl": 10,
            },
            "heave_load": {
                "drop": 0.14,
                "lean": [("S", -18)],
                "head": [("S", -16)],
                "arm": {"O": 0.7, "U": -0.55, "F": 0.4},
                "forearm": {"F": 0.55, "O": -0.05, "U": -0.8},
                "hand": ({"U": -0.7, "F": 0.5}, {"O": -1}),
                "spread": 15,
                "curl": 10,
            },
            "heave_out": {
                "drop": 0.04,
                "lean": [("S", 22)],
                "head": [("S", 18)],
                "arm": {"F": -0.6, "O": 0.6, "U": -0.5},
                "forearm": {"F": -0.5, "O": 0.55, "U": -0.4},
                "hand": ({"F": -0.6, "O": 0.5, "U": -0.4}, {"U": 1}),
                "spread": 25,
                "curl": 0,
            },
            "heave_follow": {
                "drop": 0.05,
                "lean": [("S", 14)],
                "head": [("S", 10)],
                "arm": {"F": -0.35, "O": 0.7, "U": -0.6},
                "forearm": {"F": -0.1, "O": 0.55, "U": -0.7},
            },
            "tongue_coil": {
                "drop": 0.08,
                "lean": [("S", 10)],
                "head": [("S", -8)],
                "arm": {"O": 0.85, "U": -0.5, "F": 0.15},
                "forearm": {"O": 0.4, "U": -0.8, "F": 0.4},
                "spread": 20,
            },
            "tongue_lash": {
                "drop": 0.06,
                "lean": [("S", 20)],
                "head": [("S", 14)],
                "arm": {"O": 0.7, "U": -0.5, "F": -0.4},
                "forearm": {"O": 0.45, "U": -0.75, "F": -0.1},
                "spread": 22,
            },
            "tongue_hold": {
                "drop": 0.06,
                "lean": [("S", 15)],
                "head": [("S", 10)],
                "arm": {"O": 0.72, "U": -0.55, "F": -0.25},
                "forearm": {"O": 0.45, "U": -0.8, "F": 0.05},
            },
            "flop_crouch": {
                "drop": 0.16,
                "lean": [("S", 12)],
                "arm": {"F": -0.5, "O": 0.6, "U": -0.6},
                "forearm": {"F": -0.45, "O": 0.5, "U": -0.7},
            },
            "flop_launch": {
                "lean": [("S", -8)],
                "head": [("S", -6)],
                "thigh": {"U": -1, "O": 0.15},
                "shin": {"U": -1, "O": 0.1, "F": -0.1},
                "arm": {"U": 0.8, "O": 0.5, "F": 0.2},
                "forearm": {"U": 0.9, "O": 0.3, "F": 0.2},
                "hand": ({"U": 1, "O": 0.2}, {"F": 1}),
                "spread": 25,
                "curl": 0,
            },
            "flop_dive": {
                "hips": [("S", 40)],
                "head": [("S", -25)],
                "thigh": {"F": -0.45, "U": -0.85, "O": 0.25},
                "shin": {"F": -0.85, "U": -0.45, "O": 0.15},
                "arm": {"O": 0.9, "F": 0.35, "U": 0.15},
                "forearm": {"O": 0.8, "F": 0.55, "U": 0.05},
                "hand": ({"O": 0.7, "F": 0.7}, {"U": -1}),
                "spread": 28,
                "curl": 0,
            },
            "flop_splat": {
                "hips": [("S", 30)],
                "drop": 0.1,
                "head": [("S", -20)],
                "thigh": {"F": -0.55, "U": -0.7, "O": 0.45},
                "shin": {"F": -0.9, "U": -0.3, "O": 0.3},
                "arm": {"O": 1, "F": 0.25, "U": -0.05},
                "forearm": {"O": 0.85, "F": 0.5, "U": -0.1},
                "hand": ({"O": 0.7, "F": 0.7}, {"U": -1}),
                "spread": 30,
                "curl": 0,
            },
            "maw_hold": {
                "drop": 0.08,
                "lean": [("S", -6)],
                "head": [("S", -16)],
                "arm": {"O": 0.72, "F": 0.6, "U": -0.1},
                "forearm": {"F": 0.75, "O": 0.55, "U": 0.2},
                "hand": ({"U": 0.6, "F": 0.4, "O": 0.5}, {"F": 1}),
                "spread": 30,
                "curl": 0,
            },
            "bog_lift": {
                "drop": 0.02,
                "lean": [("S", -6), ("U", 6)],
                "arm": {"O": 0.9, "U": -0.3, "F": 0.1},
                "forearm": {"O": 0.6, "U": -0.3, "F": 0.5},
                "spread": 20,
                "R": {"thigh": {"F": 0.6, "U": -0.35, "O": 0.5}, "shin": {"U": -1, "F": 0.05, "O": 0.1}},
            },
            "bog_stamp": {
                "drop": 0.12,
                "lean": [("S", 10)],
                "head": [("S", 6)],
                "arm": {"O": 0.85, "U": -0.45, "F": 0.15},
                "forearm": {"O": 0.6, "U": -0.6, "F": 0.4},
                "spread": 26,
                "curl": 0,
            },
            "bog_hold": {
                "drop": 0.09,
                "lean": [("S", 8)],
                "head": [("S", 4)],
                "arm": {"O": 0.8, "U": -0.55, "F": 0.15},
                "forearm": {"O": 0.5, "U": -0.7, "F": 0.4},
            },
            "beckon_out": {
                "lean": [("U", 8)],
                "head": [("S", -4)],
                "R": {"arm": {"F": 0.75, "O": 0.45, "U": 0.1}, "forearm": {"F": 0.8, "O": 0.3, "U": 0.35}, "hand": ({"F": 0.8, "O": 0.3, "U": 0.3}, {"U": 1}), "spread": 22, "curl": 0},
            },
            "beckon_hold": {
                "lean": [("U", 6)],
                "R": {"arm": {"F": 0.7, "O": 0.55, "U": 0.05}, "forearm": {"F": 0.75, "O": 0.45, "U": 0.3}, "hand": ({"F": 0.7, "O": 0.5, "U": 0.3}, {"U": 1}), "spread": 18, "curl": 5},
            },
            "gulp_rear": {
                "drop": 0.06,
                "lean": [("S", -14)],
                "head": [("S", -18)],
                "arm": {"O": 0.9, "U": 0.3, "F": 0.2},
                "forearm": {"O": 0.5, "U": 0.5, "F": 0.6},
                "hand": ({"U": 0.5, "F": 0.6, "O": 0.3}, {"F": 1}),
                "spread": 30,
                "curl": 0,
            },
            "gulp_lunge": {
                "drop": 0.12,
                "lean": [("S", 24)],
                "head": [("S", 16)],
                "arm": {"F": 0.8, "O": 0.5, "U": 0.25},
                "forearm": {"F": 0.75, "O": -0.35, "U": 0.1},
                "hand": ({"F": 0.6, "O": -0.6}, {"O": -1}),
                "spread": 20,
                "curl": 20,
            },
            "gulp_shut": {
                "drop": 0.08,
                "lean": [("S", 8)],
                "arm": {"O": 0.7, "U": -0.55, "F": 0.4},
                "forearm": {"F": 0.55, "O": -0.05, "U": -0.8},
                "hand": ({"U": -0.7, "F": 0.5}, {"O": -1}),
                "spread": 15,
                "curl": 10,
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
    "trill": {
        # Jana's clips came over with his idle, walk, run and hit (retarget_clips.py --plant from her build); her ability
        # clips go, and so do those of his first kit (Encore, Fermata, Da Capo). Her left hand held her mirror flat
        # ahead: `carry` stands his Fork up in it in every frame of those.
        "drop": ["bluff", "conjure", "dart", "flick", "lure", "mirrors", "switch", "encore", "fermata", "dacapo"],
        "carry": {"bone": "Fork", "clips": ["idle", "walk", "run", "hit"], "dir": {"U": 1, "F": 0.15, "O": 0.1}},
        # The Fork rides its own bone in his left fist (tripo_rig.py `props`); its prongs begin a little under halfway
        # out from the grip. Its "face" is the way across the two prongs: kept out to the side, or ahead when it is
        # raised, so the camera above sees both.
        "prop": {"bone": "Fork", "head_from": 0.45},
        "clips": {
            # Note, the basic attack: the Fork drawn in upright before his chest while the right hand comes across to
            # it (a tap on the prongs), then thrust out ahead along the aim, prongs first, the right hand flicked out to
            # the side. Out at frame 7 of 16: `strike` 0.44 in characters.ts, over the 0.3 s wind-up.
            "note": {"base": "idle", "keys": [(0, "base"), (4, "note_draw"), (7, "note_out"), (10, "note_hold"), (16, "base")]},
            # Aria, the chord put on the floor (a circle that heals his side): the conductor's hold, both arms rising
            # ahead, then come down level at the point, the right palm flat down, the Fork pointing at it. Down at frame
            # 9 of 22: `strike` 0.41, over the 0.3 s wind-up.
            "aria": {"base": "idle", "keys": [(0, "base"), (5, "aria_lift"), (9, "aria_down"), (13, "aria_hold"), (22, "base")]},
            # Flutter, the leap: the knees tucked up under him and the arms spread back like wings, a beat in the air,
            # landing in a crouch. Played over the leap (0.5 s). Its EX, Sforzando, winds up 0.2 s first: `strike` 0.19
            # on that one has the wind-up reach the tuck, and the leap plays the clip again from the top.
            "flutter": {"base": "idle", "keys": [(0, "base"), (3, "flutter_tuck"), (8, "flutter_air"), (12, "flutter_land"), (16, "base")]},
            # Allegro, instant: the Fork thrown up high overhead and the right arm flung wide, the back arched.
            "allegro": {"base": "idle", "keys": [(0, "base"), (4, "allegro_raise"), (8, "allegro_hold"), (14, "base")]},
            # Tacet, the shot that silences: the conductor's cut-off. The right hand gathered at the left hip, then
            # thrust out ahead along the aim, fingers up and the palm square to the target (stop), the Fork held up
            # beside him. Out at frame 9 of 22: `strike` 0.41, over the 0.35 s wind-up.
            "tacet": {"base": "idle", "keys": [(0, "base"), (5, "tacet_gather"), (9, "tacet_cut"), (13, "tacet_hold"), (22, "base")]},
            # Fork, instant: the left arm whips over the top and out ahead, the Fork already gone from it (the client
            # hides it in the hand while it stands on the field), the right hand pointing where it goes.
            "fork": {"base": "idle", "keys": [(0, "base"), (2, "fork_cock"), (5, "fork_out"), (9, "fork_follow"), (17, "base")]},
            # Ritardando, the wave: both arms raised high and wide, the head back, then thrown out ahead and wide, both
            # palms pushing at the aim and the Fork pointed along it, leaning into it, as the broad wave goes. Out at
            # frame 11 of 26: `strike` 0.42, over the 0.4 s wind-up.
            "ritardando": {"base": "idle", "keys": [(0, "base"), (6, "ritardando_raise"), (11, "ritardando_push"), (15, "ritardando_hold"), (26, "base")]},
        },
        "poses": {
            "note_draw": {
                "square": 0.6,
                "lean": [("U", 12)],
                "L": {"arm": {"F": 0.45, "O": 0.35, "U": -0.8}, "forearm": {"F": 1, "U": 0.25, "O": -0.25}, "prop": {"dir": {"U": 1, "F": 0.05}, "face": {"O": 1}}},
                "R": {"arm": {"F": 0.45, "O": -0.3, "U": -0.75}, "forearm": {"F": 0.7, "O": -0.7, "U": 0.1}, "hand": ({"F": 0.3, "O": -1}, {"U": -1}), "curl": 20},
            },
            "note_out": {
                "square": 0.6,
                "lean": [("U", -18)],
                "L": {"clav": 12, "arm": {"F": 1, "O": 0.15, "U": 0.05}, "forearm": {"F": 1, "U": 0.12}, "prop": {"dir": {"F": 1, "U": 0.25}, "face": {"O": 1}}},
                "R": {"arm": {"F": 0.2, "O": 0.8, "U": -0.45}, "forearm": {"F": 0.4, "O": 0.75, "U": 0.05}, "hand": ({"O": 1, "F": 0.4}, {"U": -1}), "spread": 15, "curl": 0},
            },
            "note_hold": {
                "square": 0.6,
                "lean": [("U", -14)],
                "L": {"clav": 8, "arm": {"F": 0.95, "O": 0.2, "U": -0.1}, "forearm": {"F": 1, "U": 0.2}, "prop": {"dir": {"F": 1, "U": 0.45}, "face": {"O": 1}}},
                "R": {"arm": {"F": 0.15, "O": 0.75, "U": -0.6}, "forearm": {"F": 0.4, "O": 0.6, "U": -0.2}, "hand": ({"O": 1, "F": 0.3, "U": -0.3}, {"U": -1}), "spread": 10, "curl": 10},
            },
            "tacet_gather": {
                "square": 1,
                "drop": 0.03,
                "lean": [("U", 25)],
                "R": {"arm": {"F": 0.4, "O": -0.6, "U": -0.6}, "forearm": {"F": 0.3, "O": -0.8, "U": -0.4}, "hand": ({"O": -1, "U": -0.3}, {"U": 1}), "curl": 30},
                "L": {"arm": {"O": 0.6, "U": -0.3, "F": 0.2}, "forearm": {"U": 1, "F": 0.2}, "prop": {"dir": {"U": 1}, "face": {"O": 1}}},
            },
            "tacet_cut": {
                "square": 1,
                "drop": 0.06,
                "lean": [("U", -20), ("S", 8)],
                "head": [("S", 5)],
                "R": {"clav": 12, "arm": {"F": 1, "O": 0.2, "U": 0.0}, "forearm": {"F": 1, "O": 0.1, "U": 0.12}, "hand": ({"U": 1, "F": 0.25}, {"F": 1}), "spread": 22, "curl": 0},
                "L": {"arm": {"O": 0.75, "U": 0.25, "F": 0.1}, "forearm": {"U": 1, "O": 0.2}, "prop": {"dir": {"U": 1, "O": 0.15}, "face": {"O": 1}}},
            },
            "tacet_hold": {
                "square": 1,
                "drop": 0.06,
                "lean": [("U", -22), ("S", 10)],
                "head": [("S", 6)],
                "R": {"clav": 10, "arm": {"F": 0.95, "O": 0.25, "U": -0.03}, "forearm": {"F": 0.95, "O": 0.15, "U": 0.1}, "hand": ({"U": 1, "F": 0.3}, {"F": 1}), "spread": 20, "curl": 5},
                "L": {"arm": {"O": 0.75, "U": 0.2, "F": 0.1}, "forearm": {"U": 1, "O": 0.2}, "prop": {"dir": {"U": 1, "O": 0.15}, "face": {"O": 1}}},
            },
            "flutter_tuck": {
                "hips": [("S", 12)],
                "thigh": {"F": 0.75, "U": -0.65},
                "shin": {"F": -0.35, "U": -1},
                "lean": [("S", 10)],
                "arm": {"O": 1, "U": 0.25, "F": -0.35},
                "forearm": {"O": 1, "U": 0.15, "F": -0.45},
                "R": {"hand": ({"O": 1, "F": -0.4}, {"U": -1}), "spread": 20, "curl": 0},
                "L": {"prop": {"dir": {"U": 1, "O": 0.35}, "face": {"F": 1}}},
            },
            "flutter_air": {
                "hips": [("S", 8)],
                "thigh": {"F": 0.55, "U": -0.85},
                "shin": {"F": -0.45, "U": -1},
                "lean": [("S", 6)],
                "arm": {"O": 1, "U": 0.4, "F": -0.25},
                "forearm": {"O": 1, "U": 0.35, "F": -0.35},
                "R": {"hand": ({"O": 1, "U": 0.3}, {"U": -1}), "spread": 22, "curl": 0},
                "L": {"prop": {"dir": {"U": 1, "O": 0.3}, "face": {"F": 1}}},
            },
            "flutter_land": {
                "drop": 0.16,
                "lean": [("S", 20)],
                "arm": {"F": 0.4, "O": 0.6, "U": -0.6},
                "forearm": {"F": 0.7, "O": 0.35, "U": -0.3},
                "R": {"hand": ({"F": 0.6, "O": 0.5, "U": -0.4}, {"U": -1}), "spread": 15, "curl": 10},
                "L": {"prop": {"dir": {"U": 1, "F": 0.3}, "face": {"O": 1}}},
            },
            "allegro_raise": {
                "square": 1,
                "drop": 0.03,
                "lean": [("S", -10)],
                "head": [("S", -10)],
                "L": {"arm": {"U": 1, "O": 0.25, "F": 0.1}, "forearm": {"U": 1, "F": 0.1}, "prop": {"dir": {"U": 1, "F": 0.15}, "face": {"F": 1}}},
                "R": {"arm": {"O": 1, "U": 0.45, "F": 0.2}, "forearm": {"O": 0.8, "U": 0.65}, "hand": ({"O": 0.6, "U": 1}, {"F": 1}), "spread": 25, "curl": 0},
            },
            "allegro_hold": {
                "square": 1,
                "drop": 0.02,
                "lean": [("S", -12)],
                "head": [("S", -12)],
                "L": {"arm": {"U": 1, "O": 0.3, "F": 0.05}, "forearm": {"U": 1, "O": 0.05}, "prop": {"dir": {"U": 1, "F": 0.1}, "face": {"F": 1}}},
                "R": {"arm": {"O": 1, "U": 0.55, "F": 0.15}, "forearm": {"O": 0.75, "U": 0.75}, "hand": ({"O": 0.5, "U": 1}, {"F": 1}), "spread": 28, "curl": 0},
            },
            "aria_lift": {
                "square": 1,
                "lean": [("S", -6)],
                "arm": {"F": 0.6, "U": 0.7, "O": 0.3},
                "forearm": {"F": 0.5, "U": 0.85, "O": 0.1},
                "R": {"hand": ({"U": 1, "F": 0.3}, {"F": 1}), "spread": 20, "curl": 0},
                "L": {"prop": {"dir": {"U": 1, "F": 0.3}, "face": {"O": 1}}},
            },
            "aria_down": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 14)],
                "arm": {"F": 1, "U": 0.05, "O": 0.3},
                "forearm": {"F": 1, "U": -0.2, "O": 0.05},
                "R": {"hand": ({"F": 1, "U": -0.1}, {"U": -1}), "spread": 25, "curl": 0},
                "L": {"prop": {"dir": {"F": 1, "U": -0.3}, "face": {"O": 1}}},
            },
            "aria_hold": {
                "square": 1,
                "drop": 0.05,
                "lean": [("S", 12)],
                "arm": {"F": 1, "U": 0.0, "O": 0.32},
                "forearm": {"F": 1, "U": -0.25, "O": 0.05},
                "R": {"hand": ({"F": 1, "U": -0.15}, {"U": -1}), "spread": 22, "curl": 5},
                "L": {"prop": {"dir": {"F": 1, "U": -0.25}, "face": {"O": 1}}},
            },
            "fork_cock": {
                "square": 1,
                "lean": [("U", 30), ("S", -8)],
                "L": {"arm": {"U": 0.6, "O": 0.5, "F": -0.55}, "forearm": {"U": 0.75, "F": -0.55}, "hand": ({"U": 1, "F": -0.2}, {"F": 1}), "curl": 50},
                "R": {"arm": {"F": 0.8, "O": 0.3, "U": 0.1}, "forearm": {"F": 1, "U": 0.15}, "hand": ({"F": 1}, {"U": -1}), "spread": 5, "curl": 5},
            },
            "fork_out": {
                "square": 1,
                "drop": 0.05,
                "lean": [("U", -25), ("S", 12)],
                "L": {"clav": 15, "arm": {"F": 1, "U": 0.3, "O": 0.1}, "forearm": {"F": 1, "U": 0.3}, "hand": ({"F": 1, "U": 0.2}, {"U": -1}), "spread": 15, "curl": 0},
                "R": {"arm": {"F": -0.2, "O": 0.8, "U": -0.5}, "forearm": {"O": 0.5, "U": -0.8}},
            },
            "fork_follow": {
                "square": 1,
                "drop": 0.07,
                "lean": [("U", -30), ("S", 18)],
                "L": {"arm": {"F": 0.8, "O": -0.3, "U": -0.45}, "forearm": {"F": 0.7, "O": -0.5, "U": -0.45}, "hand": ({"F": 0.6, "O": -0.6, "U": -0.4}, {"U": -1}), "spread": 10, "curl": 10},
                "R": {"arm": {"F": -0.2, "O": 0.8, "U": -0.55}, "forearm": {"O": 0.45, "U": -0.85}},
            },
            "ritardando_raise": {
                "square": 1,
                "lean": [("S", -14)],
                "head": [("S", -12)],
                "arm": {"U": 0.85, "O": 0.5, "F": 0.1},
                "forearm": {"U": 1, "O": 0.2},
                "R": {"hand": ({"U": 1}, {"F": 1}), "spread": 25, "curl": 0},
                "L": {"prop": {"dir": {"U": 1, "O": 0.2}, "face": {"F": 1}}},
            },
            "ritardando_push": {
                "square": 1,
                "drop": 0.07,
                "lean": [("S", 16)],
                "head": [("S", 4)],
                "arm": {"F": 1, "O": 0.5, "U": 0.05},
                "forearm": {"F": 1, "O": 0.25, "U": 0.15},
                "R": {"hand": ({"U": 1, "F": 0.35, "O": 0.15}, {"F": 1}), "spread": 28, "curl": 0},
                "L": {"prop": {"dir": {"F": 1, "U": 0.15}, "face": {"O": 1}}},
            },
            "ritardando_hold": {
                "square": 1,
                "drop": 0.07,
                "lean": [("S", 15)],
                "head": [("S", 4)],
                "arm": {"F": 1, "O": 0.55, "U": 0.0},
                "forearm": {"F": 1, "O": 0.3, "U": 0.1},
                "R": {"hand": ({"U": 1, "F": 0.4, "O": 0.15}, {"F": 1}), "spread": 25, "curl": 5},
                "L": {"prop": {"dir": {"F": 1, "U": 0.1}, "face": {"O": 1}}},
            },
        },
    },
}
argv = sys.argv[sys.argv.index("--") + 1 :]
champion, src, out = argv[0], argv[1], argv[2]
if champion == "grakk":
    from pathlib import Path
    from runpy import run_path
    CLIPS[champion] = run_path(str(Path(__file__).with_name("grakk_clips.py")))["GRAKK"]
if champion == "pyra":
    from pathlib import Path
    from runpy import run_path

    CLIPS[champion] = run_path(str(Path(__file__).with_name("pyra_clips.py")))["PYRA"]
if champion == "varga":
    from pathlib import Path
    from runpy import run_path
    CLIPS[champion] = run_path(str(Path(__file__).with_name("varga_clips.py")))["VARGA"]
if champion == "lune":
    from pathlib import Path
    from runpy import run_path

    CLIPS[champion] = run_path(str(Path(__file__).with_name("lune_clips.py")))["LUNE"]
if champion == "solara":
    from pathlib import Path
    from runpy import run_path

    CLIPS[champion] = run_path(str(Path(__file__).with_name("solara_clips.py")))["SOLARA"]
cfg = CLIPS[champion]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
clean = lambda n: re.sub(r"_(Armature|SolaraRig)(\.\d+)?$", "", n)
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
# About -F, so that a positive roll tips the top over to the left (S).
AXES = {"S": S, "U": U, "roll": -F}
# Each arm's joints at rest (`settle_arm`): the forearm's turn in the upper arm's frame and the hand's in the forearm's,
# and the way the elbow bends in the upper arm's own frame: forward, as from the rest pose, palms down.
REST_REL, LOCAL_BEND = {}, {}
for _side in ("Left", "Right"):
    _rot = lambda n: (MW @ B[n].matrix_local).to_3x3().normalized()
    _up, _fa, _hd = (_rot(_side + n) for n in ("Arm", "ForeArm", "Hand"))
    REST_REL[_side] = (_up.transposed() @ _fa, _fa.transposed() @ _hd)
    LOCAL_BEND[_side] = _up.transposed() @ F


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


def fingers(side, spread, curl, point=()):
    # A spell keyed on a carry pose must not curl fingers a second time over the held fist.
    if cfg.get("absolute_fingers"):
        for finger in FINGERS:
            for j in (1, 2, 3):
                P[side + "Hand" + finger + str(j)].matrix_basis = Matrix()
        bpy.context.view_layer.update()
    pn = palm(side) * cfg.get("finger_sign", 1)
    for k, f in enumerate(FINGERS):
        # Index out one way, pinky the other: across the palm, from the middle of the hand.
        fan = (k - 1.5) / 1.5 * spread
        root = side + "Hand" + f + "1"
        if fan:
            turn(root, Matrix.Rotation(math.radians(fan if side == "Left" else -fan), 3, pn))
        if curl and f not in point:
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


def plant(side, feet, off=None):
    """Bends the leg so its foot is back where it stood (`feet`: the foot's world matrix in the base pose), or moved
    from there by `off` ({F, U} metres), the knee toward where it bent then: a two-bone reach from the hip."""
    up, knee, foot = side + "UpLeg", side + "Leg", side + "Foot"
    a = (head_of(knee) - head_of(up)).length
    b = (head_of(foot) - head_of(knee)).length
    H = head_of(up)
    T = feet[side]["at"] + (F * off.get("F", 0) + U * off.get("U", 0) if off else Vector())
    line = T - H
    d = min(max(line.length, 1e-4), (a + b) * 0.999)
    u = line.normalized()
    pole = F if cfg.get("knees_forward") else feet[side]["knee"]
    hint = pole - u * pole.dot(u)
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
    if cfg["prop"].get("top"):
        # The face is a line, either way along it: held by it, the prop could lie either side up. A prop whose bone's
        # z is its top (tripo_rig.py `place`) takes the face's sign from it, so that dir x face is its top: a pose
        # then says which way up it holds it.
        if PROP["along"].cross(PROP["face"]).z < 0:
            PROP["face"] = -PROP["face"]
    print("[keys] prop", bone, "head", round((mid - h0).length, 3), "m out, prop_half", round(best / 2, 3))


def prop_world():
    """The weapon's head middle, the way to it from the hand, and its face, as the hand holds it now."""
    w = world(PROP["bone"])
    r = w.to_3x3().normalized()
    return w.translation + r @ PROP["mid"], r @ PROP["along"], r @ PROP["face"]


def set_prop(side, spec, ground):
    hand = side + "Hand"
    d = vec(spec["dir"], side)
    if spec["face"] == "any":
        # Whichever way round its own line the prop is held so the arm, settled (`settle_arm`), twists least.
        base = d.orthogonal().normalized()
        best = None
        for k in range(0, 360, 10):
            fc_k = Matrix.Rotation(math.radians(k), 3, d) @ base
            set_prop(side, {**spec, "face": fc_k}, ground)
            settle_arm(side, True)
            tw = abs(wrist_twist(side))
            if best is None or tw < best[0]:
                best = (tw, fc_k)
        set_prop(side, {**spec, "face": best[1]}, ground)
        return
    fc = spec["face"] if isinstance(spec["face"], Vector) else vec(spec["face"], side)
    if "at" in spec and cfg["prop"].get("straight"):
        # The wrist straight (`settle_arm` lays the forearm in line with the hand): the hand's turn fixes the
        # forearm's line, so only the upper arm is free. It is aimed so the elbow, then the forearm along that line,
        # bring the head's middle as near the point as the arm's lengths let it.
        r = frame(d, fc) @ frame(PROP["along"], PROP["face"]).transposed()
        rp = world(PROP["bone"]).to_3x3().normalized()
        rh_now = world(hand).to_3x3().normalized()
        rh = r @ rp.transposed() @ rh_now
        grip_off = rh_now.transposed() @ (head_of(PROP["bone"]) - head_of(hand))
        wrist = ground + vec_at(spec["at"], side) - r @ PROP["mid"] - rh @ grip_off
        up, fa = side + "Arm", side + "ForeArm"
        fdir = (rh @ REST_REL[side][1].transposed()).col[1].normalized()
        b_len = (head_of(hand) - head_of(fa)).length
        aim(up, fa, (wrist - fdir * b_len - head_of(up)).normalized())
    elif "at" in spec:
        # Where the wrist has to be for the head's middle to be at the point, the hand turned as asked.
        r = frame(d, fc) @ frame(PROP["along"], PROP["face"]).transposed()
        target = ground + vec_at(spec["at"], side)
        reach(side, target - r @ PROP["mid"], vec(spec.get("elbow", {"U": -1}), side))
    _, cur_d, cur_f = prop_world()
    turn(hand, frame(d, fc) @ frame(cur_d, cur_f).transposed())
    if "at" in spec:
        got = prop_world()[0] - ground
        print(f"[keys]   head at F {got.dot(F):+.2f} U {got.dot(U):+.2f} side {got.dot(-S if side == 'Right' else S):+.2f}")


def set_shield(side, spec):
    """Turn the hand so the separate shield's vertical axis and front face match the pose."""
    name = cfg["shield"]
    r = world(name).to_3x3().normalized()
    target = frame(vec(spec["dir"], side), vec(spec["face"], side))
    turn(side + "Hand", target @ frame(r.col[1], r.col[2]).transposed())

def twist_y(m):
    """The twist, in degrees, about its own y (a bone's line) of a turn given as a 3x3 matrix (swing-twist split)."""
    q = m.to_quaternion()
    return math.degrees(2 * math.atan2(q.y, q.w) if (q.w or q.y) else 0.0)


def wrist_twist(side):
    """The hand's twist about its own line against the forearm, from the rest pose, in degrees."""
    rf = world(side + "ForeArm").to_3x3().normalized()
    return twist_y((rf @ REST_REL[side][1]).transposed() @ world(side + "Hand").to_3x3().normalized())


def settle_arm(side, straight):
    """Settles an arm into a body's limits, the hand left as it is turned (and, but for `straight`, where it is): the
    upper arm rolled about its own line so the elbow bends forward, the way it does from the rest pose; the forearm
    laid on the elbow's hinge and then rolled by half the twist between it and the hand, so the elbow and the wrist
    share it (one forearm bone carries all the forearm's skin: a twist left whole at either joint wrings it). With
    `straight`, the forearm in line with the hand as it lies at rest, the wrist neither bent nor twisted but by that
    half: the hand holding a weapon is turned by the weapon, and the forearm follows it."""
    up, fa, hand = side + "Arm", side + "ForeArm", side + "Hand"
    rel_af, rel_fh = REST_REL[side]
    rh = world(hand).to_3x3().normalized()
    if straight:
        fdir = (rh @ rel_fh.transposed()).col[1].normalized()
    else:
        fdir = (head_of(hand) - head_of(fa)).normalized()
    u = (head_of(fa) - head_of(up)).normalized()
    perp = fdir - u * u.dot(fdir)
    if perp.length > 0.17:
        bend = world(up).to_3x3().normalized() @ LOCAL_BEND[side]
        bend = (bend - u * u.dot(bend)).normalized()
        perp.normalize()
        ang = math.atan2(bend.cross(perp).dot(u), bend.dot(perp))
        turn(up, Matrix.Rotation(ang, 3, u))
    rf0 = world(up).to_3x3().normalized() @ rel_af
    rf = rf0.col[1].normalized().rotation_difference(fdir).to_matrix() @ rf0
    tau = twist_y((rf @ rel_fh).transposed() @ rh)
    rf = rf @ Matrix.Rotation(math.radians(tau / 2), 3, "Y")
    turn(fa, rf @ world(fa).to_3x3().normalized().transposed())
    turn(hand, rh @ world(hand).to_3x3().normalized().transposed())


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
    # "rest": the rig's rest pose (a clip keyed from nothing, as Chanchu's idle).
    if name == "rest":
        return {pb.name: Matrix() for pb in P}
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
    if "hips_at" in pose:
        w = world("Hips")
        P["Hips"].matrix = MWi @ (Matrix.Translation(U * (pose["hips_at"] - w.translation.dot(U))) @ w)
        bpy.context.view_layer.update()
    if pose.get("drop") or pose.get("shift"):
        sh = pose.get("shift", {})
        move = F * sh.get("F", 0) + U * (sh.get("U", 0) - pose.get("drop", 0)) + S * sh.get("S", 0)
        w = world("Hips")
        P["Hips"].matrix = MWi @ (Matrix.Translation(move) @ w)
        bpy.context.view_layer.update()
    for side in ("Left", "Right"):
        own = {**pose, **pose.get(side[0], {})}
        if "thigh" in own:
            aim(side + "UpLeg", side + "Leg", vec(own["thigh"], side))
            aim(side + "Leg", side + "Foot", vec(own["shin"], side))
            if own.get("level"):
                m = feet[side]["matrix"].copy()
                m.translation = head_of(side + "Foot")
                P[side + "Foot"].matrix = MWi @ m
                bpy.context.view_layer.update()
        elif any(k in pose for k in ("hips", "drop", "shift", "feet")):
            offset = pose.get("feet", {}).get(side[0])
            plant(side, feet, offset)
            if offset and offset.get("pitch"):
                turn(side + "Foot", rot("S", offset["pitch"]))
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
            fingers(side, own.get("spread", 0), own.get("curl", 0), own.get("point", ()))
    settle = cfg.get("settle")
    for side in ("Left", "Right"):
        own = pose.get(side[0], {})
        if "prop" in own:
            set_prop(side, own["prop"], ground)
            if settle:
                settle_arm(side, bool(PROP and cfg["prop"].get("straight")))
        if "shield" in own:
            set_shield(side, own["shield"])
            if settle:
                settle_arm(side, False)
        if "grip" in own:
            set_grip(side, own["grip"], own.get("grip_elbow", {"U": -1}))
    if settle:
        for side in ("Left", "Right"):
            own = {**pose, **pose.get(side[0], {})}
            if "prop" not in pose.get(side[0], {}) and any(k in own for k in ("arm", "forearm", "hand", "grip")) | ("grip" in pose.get("L" if side == "Right" else "R", {})):
                settle_arm(side, False)


def smoothstep(t):
    return t * t * (3 - 2 * t)


def plus(d, e, k):
    """Direction d with k of direction e added."""
    return {a: d.get(a, 0) + k * e.get(a, 0) for a in ("F", "U", "O")}


def gait_keys(g):
    """The frames of a walk or a run (`gait` in the header): one pose a frame, the last the same as the first."""
    n, duty, stride = g["cycle"], g["duty"], g["stride"]
    body = cfg["poses"][g["pose"]]
    keys = []
    for f in range(n + 1):
        p = (f % n) / n
        # c: 0 at the left foot's mid-stance, pi at the right's. L leans over the planted side (+1 left), Y turns with
        # the stride (+ as the right leg comes through, its hip brought forward).
        c = 2 * math.pi * (p - duty / 2)
        L, Y = math.cos(c), math.sin(c)
        feet = {}
        for side, q in (("L", p), ("R", (p + 0.5) % 1)):
            if q < duty:
                feet[side] = {"F": stride / 2 - stride * q / duty, "U": 0}
            else:
                t = (q - duty) / (1 - duty)
                feet[side] = {"F": -stride / 2 + stride * smoothstep(t), "U": g["lift"] * math.sin(math.pi * t)}
        pose = {
            "drop": g["drop"],
            "shift": {"S": g["sway"] * L, "U": g["bob"] * math.cos(2 * c)},
            "hips": [("U", g["yaw"] * Y), ("roll", g["roll"] * L)],
            "feet": feet,
            "lean": [("S", g["lean"]), ("U", -0.6 * g["yaw"] * Y), ("roll", -0.15 * g["roll"] * L)],
            "head": [("S", -0.4 * g["lean"]), ("roll", -0.3 * g["roll"] * L)],
        }
        for k in ("forearm", "hand", "spread", "curl"):
            if k in body:
                pose[k] = body[k]
        # The left arm comes forward with the right leg (Y > 0), and rises as the body tips onto the right foot.
        pose["L"] = {"arm": plus(plus(body["arm"], g["swing"], Y), g["flap"], max(0.0, -L))}
        pose["R"] = {"arm": plus(plus(body["arm"], g["swing"], -Y), g["flap"], max(0.0, L))}
        keys.append((f, pose))
    return keys


# `carry`: a prop on a bone of its own (Trill's Fork) carried in clips that came from another champion (idle, walk,
# run, hit), whose hand held something else another way: in every frame the hand turns the least way that stands the
# prop's bone along `dir` (in the character's frame, as the base pose's hips face), the arm as it was. Done first, so
# the keyed clips' base pose (idle's first frame) holds it so too.
if cfg.get("carry"):
    c = cfg["carry"]
    pbone = c["bone"]
    hand = P[pbone].parent.name
    side = "Left" if hand.startswith("Left") else "Right"
    hips_rest = (MW @ B["Hips"].matrix_local).to_3x3().normalized().inverted()
    for name in c["clips"]:
        act = actions[name]
        arm.animation_data.action = act
        f0, f1 = (int(x) for x in act.frame_range)
        mats = {}
        for f in range(f0, f1 + 1):
            scene.frame_set(f)
            bpy.context.view_layer.update()
            # The character's frame as its hips face in this frame (a run leans and turns).
            hf = world("Hips").to_3x3().normalized() @ hips_rest @ F
            hf.z = 0
            hf.normalize()
            hs = U.cross(hf).normalized()
            o = hs if side == "Left" else -hs
            if "pose" in c:
                # The arm held as the pose holds it, in this frame's own frame (the hips' heading), the prop laid as
                # it lays it: the weapon stays on the shoulder through the stride.
                F0, S0 = F, S
                F, S = hf, hs
                own = cfg["poses"][c["pose"]][side[0]]
                aim(side + "Arm", side + "ForeArm", vec(own["arm"], side))
                aim(side + "ForeArm", side + "Hand", vec(own["forearm"], side))
                if "hand" in own:
                    set_hand(side, vec(own["hand"][0], side), vec(own["hand"][1], side))
                fingers(side, own.get("spread", 0), own.get("curl", 0))
                g0 = head_of("Hips")
                set_prop(side, own["prop"], g0 - U * g0.dot(U))
                if cfg.get("settle"):
                    settle_arm(side, bool(cfg["prop"].get("straight")))
                held = [side + "Arm", side + "ForeArm", hand] + [b.name for b in P[hand].children_recursive if b.name != pbone]
                if cfg.get("shield"):
                    other = "Left" if side == "Right" else "Right"
                    sh = cfg["poses"][c["pose"]][other[0]]
                    aim(other + "Arm", other + "ForeArm", vec(sh["arm"], other))
                    aim(other + "ForeArm", other + "Hand", vec(sh["forearm"], other))
                    fingers(other, sh.get("spread", 0), sh.get("curl", 0))
                    set_shield(other, sh["shield"])
                    if cfg.get("settle"):
                        settle_arm(other, False)
                    oh = other + "Hand"
                    held += [other + "Arm", other + "ForeArm", oh] + [b.name for b in P[oh].children_recursive if b.name != cfg["shield"]]
                F, S = F0, S0
            else:
                d = (hf * c["dir"].get("F", 0) + U * c["dir"].get("U", 0) + o * c["dir"].get("O", 0)).normalized()
                cur = (MW @ P[pbone].tail - MW @ P[pbone].head).normalized()
                turn(hand, cur.rotation_difference(d).to_matrix())
                held = [hand]
            mats[f] = {b: P[b].matrix_basis.copy() for b in held}
        for b in mats[f0]:
            pb = P[b]
            pb.rotation_mode = "QUATERNION"
            prev = None
            for f, ms in mats.items():
                q = ms[b].to_quaternion()
                if prev is not None and prev.dot(q) < 0:
                    q.negate()
                prev = q
                pb.rotation_quaternion = q
                pb.keyframe_insert("rotation_quaternion", frame=f, group=b)
        arm.animation_data.action = None
        print(f"[keys] {name}: {pbone} carried {('as in ' + c['pose']) if 'pose' in c else 'along ' + str(c['dir'])} over frames {f0}-{f1}")

for name in cfg.get("drop", []):
    # A clip dropped by an earlier run of this script is not in the model any more.
    act = actions.pop(name, None)
    if act:
        bpy.data.actions.remove(act)
for name, clip in cfg["clips"].items():
    basis = base_pose(clip["base"])
    if PROP:
        apply(basis, None)
        side = "Left" if P[PROP["bone"]].parent.name.startswith("Left") else "Right"
        o = -S if side == "Right" else S
        at, d, fc = prop_world()
        fmt = lambda v: "{F %+.2f, U %+.2f, O %+.2f}" % (v.dot(F), v.dot(U), v.dot(o))
        print(f"[keys] {name}: in the base pose the prop points {fmt(d)}, its face {fmt(fc)}, its top {fmt(d.cross(fc))}")
    if name in actions:
        bpy.data.actions.remove(actions.pop(name))
    act = bpy.data.actions.new(name)
    arm.animation_data.action = act
    prev = {}
    keys = gait_keys(clip["gait"]) if "gait" in clip else clip["keys"]
    for f, key in keys:
        apply(basis, key if isinstance(key, dict) else None if key == "base" else cfg["poses"][key])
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
    print(f"[keys] {name}: keys at {[f for f, _ in keys] if 'keys' in clip else f'every frame of {len(keys) - 1}'}")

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
if cfg.get("turns_only"):
    # A rig whose clips only ever turn bones and move the hips (Solara's): the exporter writes a place and a size for
    # every bone of every clip as well, half a megabyte of numbers that never change. Taken out of the file again.
    import json
    import struct

    with open(out, "rb") as fh:
        blob = fh.read()
    size = struct.unpack("<I", blob[12:16])[0]
    doc = json.loads(blob[20 : 20 + size])
    hips = next(i for i, n in enumerate(doc["nodes"]) if n.get("name") == "Hips")
    for a in doc["animations"]:
        a["channels"] = [c for c in a["channels"] if c["target"]["path"] == "rotation" or (c["target"]["path"] == "translation" and c["target"]["node"] == hips)]
        used = sorted({c["sampler"] for c in a["channels"]})
        a["samplers"] = [a["samplers"][i] for i in used]
        for c in a["channels"]:
            c["sampler"] = used.index(c["sampler"])
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    rest = blob[20 + size :]
    with open(out, "wb") as fh:
        fh.write(blob[:8] + struct.pack("<II", 20 + len(text) + len(rest), len(text)) + blob[16:20] + text + rest)
print("[keys] wrote", out)
