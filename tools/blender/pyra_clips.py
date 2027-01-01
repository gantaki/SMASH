"""Pyra's hand-keyed spell silhouettes, in the existing character-frame pose vocabulary.

The left hand always grips the separate staff; the right hand articulates the spell.
The release frames are registered in characters.ts. Locomotion and flinch are Pyra's
own retargeted clips, with a fixed left-arm carry and new finger poses.
"""
def staff(arm=None, forearm=None, direction=None):
    return {
        "arm": arm or {"O": .56, "U": -.82, "F": .10},
        "forearm": forearm or {"F": .65, "U": .32, "O": .62},
        "curl": 55, "spread": 2,
        "prop": {"dir": direction or {"U": 1, "O": .23, "F": .05}, "face": {"F": 1}},
    }


def hand(arm, forearm, fingers, palm, curl=0, spread=15, clav=0):
    return {"arm": arm, "forearm": forearm, "hand": (fingers, palm),
            "curl": curl, "spread": spread, "clav": clav}


CARRY = staff()
DRAW = hand({"U": -.6, "F": .2, "O": .65}, {"F": .45, "U": .75, "O": -.45},
            {"U": .8, "F": .4}, {"O": -.8, "F": .3}, 35, 7)
OUT = hand({"F": 1, "U": -.1, "O": .15}, {"F": 1, "U": .14, "O": .04},
           {"F": 1, "U": .14}, {"U": .15, "O": -.9}, 5, 15, 12)
# Each spell has a distinct shape at release: a pointed bolt, a charged palm,
# horizontal fan for the wall, a flung shield, and the meteor's descending arm.
POSES = {
    "carry": {"L": CARRY},
    "bolt_gather": {"square": .8, "lean": [("U", 20), ("S", -3)], "shift": {"F": -.025},
                    "L": CARRY, "R": DRAW},
    "bolt_out": {"square": 1, "lean": [("U", -18), ("S", 10)], "head": [("S", -5)],
                 "drop": .035, "shift": {"F": .06}, "L": CARRY, "R": OUT},
    "bolt_follow": {"square": .8, "lean": [("U", -10), ("S", 5)], "L": CARRY,
                    "R": hand({"F": .85, "U": -.25, "O": .4}, {"F": .8, "U": -.25, "O": .35},
                              {"F": 1, "U": -.1}, {"O": -.9, "U": .1}, 15, 8)},
    "ball_cup": {"square": 1, "drop": .055, "lean": [("U", 18), ("S", -8)],
                 "L": staff({"O": .55, "U": -.8}, {"U": .45, "F": .8}, {"U": 1, "O": .18}),
                 "R": hand({"O": .65, "U": -.6, "F": .15}, {"F": .35, "U": .8, "O": -.3},
                           {"U": .85, "F": .4}, {"O": -.7, "F": .5}, 30, 24)},
    "ball_loaded": {"square": 1, "drop": .10, "lean": [("U", 29), ("S", -12)], "head": [("S", 8)],
                    "shift": {"F": -.06}, "L": staff({"O": .65, "U": -.75}, {"U": .4, "F": .8}, {"U": 1, "O": .35}),
                    "R": hand({"O": .67, "F": -.3, "U": -.55}, {"U": 1, "F": .1},
                              {"U": .85, "F": .15}, {"F": .7, "O": -.5}, 32, 23)},
    "ball_release": {"square": 1, "drop": .08, "lean": [("U", -26), ("S", 16)], "shift": {"F": .09},
                     "head": [("S", -8)], "L": staff({"O": .6, "U": -.75, "F": -.2}, {"U": .3, "F": .8}, {"U": 1, "O": .32}),
                     "R": hand({"F": 1, "O": .13, "U": .03}, {"F": 1, "U": .1},
                               {"U": .7, "F": .65}, {"F": 1, "U": -.5}, 0, 25, 16)},
    "ball_follow": {"square": 1, "drop": .04, "lean": [("U", -18), ("S", 12)], "L": CARRY,
                    "R": hand({"F": .8, "O": .25, "U": -.45}, {"F": .8, "U": -.35},
                              {"F": .9, "U": -.35}, {"O": -.8}, 10, 12)},
    "wall_prepare": {"square": 1, "drop": .06, "lean": [("U", 32)],
                     "L": CARRY, "R": hand({"F": .25, "O": -.5, "U": -.8}, {"F": .55, "O": -.8, "U": .1},
                                           {"O": -1, "F": .3}, {"U": 1}, 15, 18)},
    "wall_sweep": {"square": 1, "drop": .08, "lean": [("U", -21), ("S", 8)], "L": CARRY,
                   "R": hand({"F": .45, "O": .92, "U": .12}, {"F": .46, "O": .92, "U": .05},
                             {"O": 1, "F": .4}, {"U": -.8, "F": .2}, 0, 25, 12)},
    "wall_hold": {"square": 1, "lean": [("U", -16), ("S", 5)], "L": CARRY,
                  "R": hand({"F": .28, "O": .9, "U": -.12}, {"F": .35, "O": .92, "U": -.12},
                            {"O": .9, "F": .35}, {"U": -1}, 5, 18)},
    "blink_fold": {"drop": .105, "lean": [("S", 10), ("U", 12)], "L": staff({"O": .35, "U": -.9}, {"F": .9, "U": .2}, {"U": 1, "O": .25}),
                   "R": hand({"F": .5, "O": -.25, "U": -.7}, {"F": .4, "O": -.55, "U": .6},
                             {"U": .5, "O": -.8}, {"F": 1}, 50, 2)},
    "blink_release": {"drop": .045, "lean": [("S", -5)], "L": CARRY,
                      "R": hand({"F": .2, "O": .75, "U": -.6}, {"F": .55, "O": .75, "U": -.1},
                                {"O": 1, "F": .25}, {"U": -1}, 10, 12)},
    "shield_burst": {"square": 1, "drop": .10, "lean": [("S", -7)], "head": [("S", 5)],
                     "L": staff({"O": .8, "U": -.3, "F": .25}, {"O": .6, "F": .5, "U": .35}, {"U": 1, "O": .40}),
                     "R": hand({"O": .9, "F": .42, "U": .1}, {"O": .65, "F": .75, "U": .1},
                               {"U": .9, "O": .4}, {"F": 1, "O": .35}, 0, 28, 10)},
    "shield_recoil": {"square": 1, "drop": .055, "lean": [("S", 4)], "L": CARRY,
                      "R": hand({"O": .55, "F": .5, "U": -.6}, {"F": .65, "U": .35, "O": .3},
                                {"U": 1, "F": .1}, {"F": 1}, 4, 18)},
    "wisp_call": {"square": 1, "lean": [("U", 12), ("S", -4)], "L": CARRY,
                  "R": hand({"F": .55, "O": .22, "U": -.75}, {"F": .65, "U": .6, "O": -.3},
                            {"F": .8, "U": .4}, {"U": 1}, 22, 18)},
    "wisp_send": {"square": 1, "lean": [("U", -12)], "L": CARRY,
                  "R": hand({"F": .9, "O": .22, "U": .30}, {"F": 1, "U": .25},
                            {"F": .92, "U": .35}, {"U": .95}, 0, 20, 8)},
    "meteor_lift": {"square": 1, "lean": [("S", -12)], "head": [("S", -12)],
                    "L": staff({"O": .6, "U": .45, "F": .1}, {"F": .15, "U": .95, "O": .2}, {"U": 1, "O": .35}),
                    "R": hand({"O": .4, "U": .85, "F": .25}, {"U": .9, "F": .25},
                              {"U": 1, "F": .1}, {"F": .8, "O": -.4}, 8, 26)},
    "meteor_cast": {"square": 1, "drop": .14, "shift": {"F": .05}, "lean": [("S", 22), ("U", -10)],
                    "head": [("S", -7)], "L": staff({"O": .6, "U": -.65, "F": -.2}, {"F": .65, "U": .5}, {"U": 1, "O": .45}),
                    "R": hand({"F": 1, "U": -.35, "O": .15}, {"F": .95, "U": -.35},
                              {"F": 1, "U": -.4}, {"U": -1}, 0, 24, 16)},
    "meteor_hold": {"square": 1, "drop": .08, "lean": [("S", 13)], "L": CARRY,
                    "R": hand({"F": .7, "O": .35, "U": -.55}, {"F": .85, "U": -.2},
                              {"F": .9, "U": -.2}, {"U": -1}, 10, 15)},
}
PYRA = {
    "prop": {"bone": "Staff", "head_from": .65},
    "settle": True,
    "absolute_fingers": True,
    "carry": {"bone": "Staff", "clips": ["idle", "walk", "run", "hit"], "pose": "carry"},
    "poses": POSES,
    "clips": {
        "bolt": {"base": "idle", "keys": [(0,"base"), (5,"bolt_gather"), (8,"bolt_out"), (11,"bolt_follow"), (20,"base")]},
        "fireball": {"base": "idle", "keys": [(0,"base"), (6,"ball_cup"), (12,"ball_loaded"), (15,"ball_release"), (19,"ball_follow"), (30,"base")]},
        "ring": {"base": "idle", "keys": [(0,"base"), (7,"wall_prepare"), (12,"wall_sweep"), (16,"wall_hold"), (24,"base")]},
        "vanish": {"base": "idle", "keys": [(0,"base"), (5,"blink_fold"), (8,"blink_release"), (16,"base")]},
        "shield": {"base": "idle", "keys": [(0,"shield_burst"), (4,"shield_burst"), (10,"shield_recoil"), (20,"base")]},
        "kindle": {"base": "idle", "keys": [(0,"wisp_call"), (4,"wisp_send"), (9,"wisp_send"), (18,"base")]},
        "meteor": {"base": "idle", "keys": [(0,"base"), (5,"meteor_lift"), (12,"meteor_cast"), (17,"meteor_hold"), (28,"base")]},
    },
}
