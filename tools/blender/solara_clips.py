"""Solara's strikes, her throw, her leap and her dash, keyed on her built rig by key_clips.py (its header says what the keys of a pose mean).

She swings a hammer of light she makes in her right fist (render/vfx/solara/hammer.ts), so every pose says where the
hammer points: `held(points, palm)`. One swing goes from her right to her left, the next comes back, so two strikes in a
row never look alike, and the charged one (after Sunrise) comes down from overhead in both hands. Comet is
thrown overhand; Sunfall gathers (`coil`), then one clip is laid over the leap so that its blow falls as she lands.
"""


def cross(a, b):
    """In the character's right-handed frame (F ahead, S left, U up), a hand's O read as S for her right."""
    v = lambda d: (d.get("F", 0), -d.get("O", 0), d.get("U", 0))
    (ax, ay, az), (bx, by, bz) = v(a), v(b)
    return {"F": ay * bz - az * by, "O": -(az * bx - ax * bz), "U": ax * by - ay * bx}


def held(points, palm):
    """The right hand on a haft that `points` out on the thumb's side of the fist, the palm toward `palm`."""
    return (cross(palm, points), palm)


FIST = {"spread": 0, "curl": 78}

# Wound up on her right: chest turned away, the hammer up behind the shoulder.
DRAW_R = {
    "hips": [("U", -22)],
    "drop": 0.05,
    "feet": {"L": {"F": 0.14, "U": 0}, "R": {"F": -0.16, "U": 0}},
    "lean": [("U", -40), ("S", 3)],
    "head": [("U", 46)],
    "R": {"arm": {"O": 1, "F": -0.5, "U": 0.3}, "forearm": {"O": 0.35, "F": -0.35, "U": 1},
          "hand": held({"F": -0.75, "U": 0.75, "O": 0.35}, {"F": 0.8, "U": 0.6, "O": -0.3}), **FIST},
    "L": {"arm": {"F": 0.9, "O": 0.25, "U": -0.45}, "forearm": {"F": 0.75, "O": -0.45, "U": 0.35}, "curl": 40},
}
# The blow, square ahead: the arm and the hammer in one line.
HIT_R = {
    "square": 0.6,
    "hips": [("U", 6)],
    "drop": 0.1,
    "feet": {"L": {"F": 0.2, "U": 0}, "R": {"F": -0.18, "U": 0}},
    "lean": [("U", 10), ("S", 12)],
    "head": [("U", -6), ("S", -8)],
    "R": {"arm": {"F": 1, "O": 0.35, "U": -0.15}, "forearm": {"F": 1, "O": 0.1, "U": -0.05},
          "hand": held({"F": 1, "O": 0.12, "U": 0.08}, {"O": -1}), **FIST},
    "L": {"arm": {"O": 0.85, "F": -0.2, "U": -0.6}, "forearm": {"O": 0.5, "F": 0.35, "U": -0.6}, "curl": 40},
}
# Carried through to her left.
THROUGH_R = {
    "square": 0.6,
    "hips": [("U", 26)],
    "drop": 0.09,
    "feet": {"L": {"F": 0.16, "U": 0}, "R": {"F": -0.12, "U": 0}},
    "lean": [("U", 42), ("S", 10)],
    "head": [("U", -44)],
    "R": {"arm": {"F": 0.85, "O": -0.75, "U": -0.12}, "forearm": {"F": 0.25, "O": -1, "U": 0.05},
          "hand": held({"F": -0.35, "O": -1, "U": 0.12}, {"F": -1, "O": 0.3}), **FIST},
    "L": {"arm": {"O": 0.8, "F": -0.55, "U": -0.6}, "forearm": {"O": 0.5, "F": -0.2, "U": -0.8}, "curl": 40},
}
# Wound up across her chest, for the swing back: the hammer over the left shoulder.
DRAW_L = {
    "square": 0.6,
    "hips": [("U", 24)],
    "drop": 0.05,
    "feet": {"L": {"F": -0.08, "U": 0}, "R": {"F": 0.14, "U": 0}},
    "lean": [("U", 44), ("S", 4)],
    "head": [("U", -48)],
    "R": {"arm": {"F": 0.8, "O": -0.7, "U": 0.12}, "forearm": {"F": -0.05, "O": -0.75, "U": 0.75},
          "hand": held({"F": -0.8, "O": -0.45, "U": 0.7}, {"F": -0.6, "O": 0.2, "U": -0.8}), **FIST},
    "L": {"arm": {"O": 0.7, "F": -0.45, "U": -0.7}, "forearm": {"O": 0.35, "F": 0.2, "U": -0.8}, "curl": 40},
}
HIT_L = {
    "square": 0.6,
    "hips": [("U", -4)],
    "drop": 0.1,
    "feet": {"L": {"F": -0.12, "U": 0}, "R": {"F": 0.22, "U": 0}},
    "lean": [("U", -4), ("S", 12)],
    "head": [("U", 6), ("S", -8)],
    "R": {"arm": {"F": 1, "O": 0.2, "U": -0.12}, "forearm": {"F": 1, "O": 0.12, "U": 0.0},
          "hand": held({"F": 1, "O": -0.05, "U": 0.08}, {"O": -1, "U": -0.25}), **FIST},
    "L": {"arm": {"O": 0.8, "F": -0.5, "U": -0.6}, "forearm": {"O": 0.4, "F": -0.1, "U": -0.8}, "curl": 40},
}
THROUGH_L = {
    "square": 0.6,
    "hips": [("U", -24)],
    "drop": 0.08,
    "feet": {"L": {"F": -0.08, "U": 0}, "R": {"F": 0.16, "U": 0}},
    "lean": [("U", -36), ("S", 8)],
    "head": [("U", 42)],
    "R": {"arm": {"O": 1, "F": 0.15, "U": -0.05}, "forearm": {"O": 1, "F": -0.25, "U": 0.1},
          "hand": held({"O": 1, "F": -0.55, "U": 0.12}, {"F": 0.6, "O": 0.4, "U": -0.5}), **FIST},
    "L": {"arm": {"F": 0.7, "O": 0.3, "U": -0.6}, "forearm": {"F": 0.6, "O": -0.5, "U": 0.2}, "curl": 40},
}
# The charged blow: both fists overhead, the hammer hanging down her back, then the whole body behind it.
# (The palms stay turned in the whole way, so the hammer goes over in one plane and does not swing out to a side.)
RAISE = {
    "square": 1,
    "drop": 0.02,
    "feet": {"L": {"F": 0.12, "U": 0}, "R": {"F": -0.16, "U": 0}},
    "lean": [("S", -16)],
    "head": [("S", 8)],
    "arm": {"U": 1, "F": 0.2, "O": 0.25},
    "forearm": {"U": 0.8, "F": -0.4, "O": -0.5},
    "R": {"hand": held({"F": -0.85, "U": 0.4}, {"O": -1}), **FIST},
    "L": {"hand": ({"F": -0.4, "U": 0.9}, {"O": -1}), "curl": 74},
}
TOP = {**RAISE, "lean": [("S", -20)], "drop": -0.02}
# On its way over: the hammer upright above her.
OVER = {
    "square": 1,
    "drop": 0.07,
    "feet": {"L": {"F": 0.24, "U": 0.05}, "R": {"F": -0.2, "U": 0}},
    "lean": [("S", 4)],
    "head": [("S", -6)],
    "arm": {"U": 0.75, "F": 0.75, "O": 0.15},
    "forearm": {"U": 0.75, "F": 0.55, "O": -0.42},
    "R": {"hand": held({"U": 1, "F": 0.1}, {"O": -1}), **FIST},
    "L": {"hand": ({"F": 0.6, "U": 0.5}, {"O": -1}), "curl": 74},
}
SMITE = {
    "square": 1,
    "drop": 0.2,
    "feet": {"L": {"F": 0.3, "U": 0}, "R": {"F": -0.22, "U": 0}},
    "hips": [("S", 10)],
    "lean": [("S", 34)],
    "head": [("S", -24)],
    "arm": {"F": 0.85, "U": -0.5, "O": -0.02},
    "forearm": {"F": 0.85, "U": -0.45, "O": -0.4},
    "R": {"hand": held({"F": 0.95, "U": -0.45, "O": -0.12}, {"O": -1}), **FIST},
    "L": {"hand": ({"F": 0.4, "U": -0.8}, {"O": -1}), "curl": 74},
}
PRESS = {**SMITE, "drop": 0.23, "lean": [("S", 38)]}
# The dash: low behind the left shoulder, that palm open ahead, the hammer trailing.
SURGE = {
    "square": 0.5,
    "hips": [("S", 16), ("U", -14)],
    "drop": 0.17,
    "feet": {"L": {"F": 0.5, "U": 0.1}, "R": {"F": -0.62, "U": 0.3}},
    "lean": [("S", 22), ("U", -22)],
    "head": [("S", -26), ("U", 30)],
    "L": {"arm": {"F": 1, "O": 0.12, "U": 0.15}, "forearm": {"F": 1, "O": -0.1, "U": 0.3},
          "hand": ({"U": 1, "F": 0.25}, {"F": 1}), "spread": 20, "curl": 0},
    "R": {"arm": {"F": -0.8, "O": 0.5, "U": -0.35}, "forearm": {"F": -0.85, "O": 0.25, "U": -0.1},
          "hand": held({"F": -1, "U": 0.25, "O": 0.2}, {"U": -0.8, "O": -0.5}), **FIST},
}

# Comet: the hammer cocked back over the right shoulder, the left hand at the mark; let go; the arm falls across.
COCK = {
    "square": 0.4,
    "hips": [("U", -20)],
    "drop": 0.06,
    "feet": {"L": {"F": 0.26, "U": 0.06}, "R": {"F": -0.2, "U": 0}},
    "lean": [("U", -34), ("S", -10)],
    "head": [("U", 40), ("S", 6)],
    "R": {"arm": {"O": 0.8, "F": -0.35, "U": 0.7}, "forearm": {"F": -0.55, "U": 0.85, "O": 0.1},
          "hand": held({"F": -0.9, "U": 0.3}, {"F": 0.3, "U": 0.95}), **FIST},
    "L": {"arm": {"F": 1, "O": 0.1, "U": 0.05}, "forearm": {"F": 1, "O": -0.05, "U": 0.15}, "curl": 10},
}
LET_GO = {
    "square": 0.8,
    "hips": [("U", 10), ("S", 6)],
    "drop": 0.12,
    "feet": {"L": {"F": 0.34, "U": 0}, "R": {"F": -0.3, "U": 0.04}},
    "lean": [("U", 18), ("S", 20)],
    "head": [("U", -14), ("S", -16)],
    "R": {"arm": {"F": 1, "O": 0.12, "U": 0.3}, "forearm": {"F": 1, "U": 0.1, "O": -0.05},
          "hand": held({"F": 0.75, "U": 0.65}, {"F": 0.65, "U": -0.75}), "spread": 14, "curl": 24},
    "L": {"arm": {"O": 0.8, "F": -0.4, "U": -0.55}, "forearm": {"O": 0.4, "F": 0.2, "U": -0.8}, "curl": 40},
}
FOLLOW = {
    **LET_GO,
    "drop": 0.15,
    "lean": [("U", 30), ("S", 28)],
    "head": [("U", -26), ("S", -24)],
    "R": {"arm": {"F": 0.8, "O": -0.35, "U": -0.45}, "forearm": {"F": 0.75, "O": -0.5, "U": -0.45}, "spread": 14, "curl": 12},
}
# Sunfall: gathered low with the hammer brought up, then in the air with it high behind her head and her legs drawn up.
COIL = {**RAISE, "drop": 0.24, "lean": [("S", 14)], "head": [("S", -12)]}
SOAR = {**TOP, "drop": 0, "lean": [("S", -26)],
        "feet": {"L": {"F": 0.2, "U": 0.42}, "R": {"F": -0.3, "U": 0.34}}}

SOLARA = {
    "turns_only": True,
    # The empty-handed sweep and the two leaps these take the place of.
    "drop": ["spark", "rise", "wind"],
    "clips": {
        "swingR": {"base": "idle", "keys": [(0, "base"), (4, "draw_r"), (6, "draw_r"), (8, "hit_r"), (10, "through_r"), (12, "through_r"), (18, "base")]},
        "swingL": {"base": "idle", "keys": [(0, "base"), (4, "draw_l"), (6, "draw_l"), (8, "hit_l"), (10, "through_l"), (12, "through_l"), (18, "base")]},
        "smite": {"base": "idle", "keys": [(0, "base"), (6, "raise"), (10, "top"), (11, "top"), (13, "over"), (14, "smite"), (18, "press"), (28, "base")]},
        "hurl": {"base": "idle", "keys": [(0, "base"), (5, "cock"), (8, "cock"), (11, "let_go"), (14, "follow"), (22, "base")]},
        "coil": {"base": "idle", "keys": [(0, "base"), (6, "coil"), (9, "coil"), (16, "base")]},
        "sunfall": {"base": "idle", "keys": [(0, "coil"), (5, "soar"), (12, "soar"), (16, "over"), (18, "smite"), (22, "press"), (32, "base")]},
        "surge": {"base": "idle", "keys": [(0, "base"), (2, "surge"), (9, "surge"), (12, "base")]},
    },
    "poses": {
        "draw_r": DRAW_R, "hit_r": HIT_R, "through_r": THROUGH_R,
        "draw_l": DRAW_L, "hit_l": HIT_L, "through_l": THROUGH_L,
        "raise": RAISE, "top": TOP, "over": OVER, "smite": SMITE, "press": PRESS, "surge": SURGE,
        "cock": COCK, "let_go": LET_GO, "follow": FOLLOW, "coil": COIL, "soar": SOAR,
    },
}
