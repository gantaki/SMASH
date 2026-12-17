"""Original actions for Lune's Tripo rest rig. Loaded by key_clips.py at 24 fps."""
from math import cos, pi, sin


def direction(forward, out, up):
    return {"F": forward, "O": out, "U": up}


def arm(upper, lower, fingers, palm, curl=5, spread=10):
    return {"arm": direction(*upper), "forearm": direction(*lower),
            "hand": (direction(*fingers), direction(*palm)), "curl": curl, "spread": spread}


# A staggered stance with a raised guiding hand and the casting hand by the hip.
low = arm((-.12, .42, -1), (.56, .23, -1), (.36, .06, -1), (.2, -1, 0), 12)
guide = arm((.25, .55, -1), (1, -.24, .32), (1, -.23, .08), (.1, -.45, 1))
cup = arm((.25, .52, -1), (.7, -.54, 1), (.5, -.46, 1), (.75, -.6, -.52), 16)
gather = arm((.46, .65, -.8), (.74, -.95, .68), (.6, -.83, .55), (-.4, -.72, -.2), 14)
wing = arm((-.29, 1, -.25), (.15, 1, -.22), (.4, .9, -.46), (.1, 0, -1), 3, 16)
rise = arm((.23, .85, .64), (.25, .34, 1), (.35, .12, 1), (1, -.5, -.2), 4, 14)
crown = arm((.28, .6, 1), (.18, -.44, 1), (.18, -.9, .86), (.2, -.9, -.45))
thrust = arm((1, .28, -.1), (1, -.21, .12), (.4, .1, 1), (1, 0, -.36), 0, 19)
cast = arm((1, .26, -.24), (1, -.32, .19), (1, -.26, -.08), (0, -1, -.6), 2, 15)
flick = arm((.97, .34, -.28), (1, -.27, .27), (.95, -.18, .36), (0, -1, -.45), 9, 11)
draw = arm((-.55, .88, -.55), (.74, -.12, 1), (.96, -.28, .58), (.2, -.97, -.2), 20)
sweep = arm((.8, .88, -.55), (1, .28, -.55), (.85, .3, -.84), (.1, -.4, -1), 2, 18)


def pose(left=guide, right=low, *, drop=.047, shift=.024, lean=1, twist=-12, roll=0, gaze=0, reach=0):
    return {
        "feet": {"L": {"F": .125}, "R": {"F": -.125}},
        "drop": drop, "shift": {"S": shift},
        "hips": [("U", -6)], "lean": [("U", twist + 6), ("S", lean), ("roll", roll)],
        "head": [("U", -twist * .86), ("S", gaze - lean * .78), ("roll", -roll * .55)],
        "clav": reach, "L": left, "R": right,
    }


def stride(run):
    # Exact backward travel during contact. The heel folds first on recovery,
    # then the knee leads and the toe levels out ahead of touchdown.
    cycle, contact, travel = (16, 5, .94) if run else (24, 14, .78)
    keys = []
    # The client rotates leg bones for strafing but leaves hip translation
    # in facing space. Shift the weight by rolling the pelvis, without lateral travel.
    for frame in range(cycle + 1):
        f = frame % cycle
        angle = 2 * pi * (f - contact / 2) / cycle
        sway, yaw = cos(angle), sin(angle)
        p = {"drop": .154 if run else .083, "feet": {},
             "shift": {"U": (-.03 if run else .023) * cos(2 * angle)},
             "hips": [("U", yaw * 10), ("roll", sway * 2.5)],
             "lean": [("U", -yaw * 19), ("S", 14 if run else 4), ("roll", -sway * 4)],
             "head": [("U", yaw * 8), ("S", -11 if run else -3), ("roll", sway)]}
        for side, offset in (("L", 0), ("R", cycle // 2)):
            q = (f + offset) % cycle
            if q <= contact:
                foot = {"F": travel * (.5 - q / contact)}
            else:
                t = (q - contact) / (cycle - contact)
                wave = sin(pi * t) ** (1.45 if run else 1.1)
                foot = {"F": travel * (t * t * (3 - 2 * t) - .5) - (.115 if run else .06) * sin(2*pi*t),
                        "U": (.35 if run else .13) * wave * (1.16 - .6 * t),
                        "pitch": (53 if run else 21) * wave * (1.33 - t)}
            p["feet"][side] = foot
            swing = sin(angle - .14) * (1 if side == "L" else -1)
            # Keep the elbow bent and outside the trailing panels. The forearm
            # only crosses inward when the hand is already in front of the chest.
            if run:
                p[side] = arm((.60*swing - .16, .59 - .12*swing, -.92),
                              (1, .05 - .27*swing, .36 + .67*swing),
                              (1, -.24*swing, .28 + .65*swing), (0, -1, -.2), 17, 6)
            else:
                p[side] = arm((.38*swing - .08, .62 - .09*swing, -1), (.84 + .21*swing, .18 - .11*swing, -.51 + .36*swing),
                              (.66 + .25*swing, .02, -.7 + .4*swing), (0, -1, -.2), 9)
        keys.append((frame, p))
    return keys


breathe = arm((.28, .58, -1), (1, -.22, .49), (1, -.14, .22), (.1, -.45, 1), 3, 13)
rest = pose()
open_up = pose(rise, rise, drop=.022, shift=0, lean=-7, twist=0, gaze=-16)
close = pose(gather, gather, drop=.113, shift=0, lean=14, twist=0, gaze=9, reach=11)
wide = pose(wing, wing, drop=.04, shift=0, lean=-4, twist=0, gaze=-6)
clips = {}


def action(name, *keys):
    clips[name] = {"base": "rest", "keys": keys}


action("idle", (0, rest), (21, pose(breathe, drop=.034, shift=.038, lean=-1, twist=-16, gaze=-3)),
       (39, pose(drop=.045, shift=.022, twist=-11, roll=2)),
       (60, pose(drop=.063, shift=-.015, lean=3, twist=-7, gaze=2)), (84, rest))
action("walk", *stride(False))
action("run", *stride(True))
action("hit", (0, rest), (3, pose(low, wing, drop=.105, lean=-16, twist=11, gaze=-9, roll=8)),
       (7, pose(guide, low, drop=.084, lean=6, roll=-4)), (13, rest))
# The burst rewinds to frame 8 on each subsequent release.
action("volley", (0, rest), (4, pose(guide, draw, twist=-29, shift=-.04, drop=.083)),
       (8, pose(low, cast, twist=18, lean=8, reach=8)), (11, pose(low, flick, twist=15, lean=6)),
       (15, pose(guide, cup, twist=-3)), (20, rest))
action("push", (0, rest), (6, pose(wing, draw, twist=-32, shift=-.045, lean=-5)),
       (12, close), (16, pose(thrust, thrust, drop=.095, lean=17, twist=0, reach=16)),
       (20, pose(sweep, sweep, drop=.101, lean=10, twist=0)), (30, rest))
action("well", (0, rest), (3, close), (7, wide),
       (10, pose(sweep, sweep, drop=.123, twist=0, lean=12, gaze=7)), (20, rest))
action("halo", (0, rest), (5, pose(cup, guide, twist=-19, drop=.076)),
       (11, pose(crown, rise, twist=-5, lean=-6, gaze=-13)), (15, pose(rise, wing, twist=9)), (23, rest))
action("orbit", (0, rest), (5, pose(gather, wing, twist=22, roll=6)),
       (10, pose(wing, rise, lean=-6, twist=-23, gaze=-11)), (16, pose(guide, sweep)), (22, rest))
action("beam", (0, rest), (3, close), (9, pose(crown, crown, twist=0, gaze=-18, drop=.018)),
       (17, open_up), (19, wide), (22, rest))
action("maelstrom", (0, rest), (5, open_up), (9, pose(crown, crown, lean=-9, gaze=-20, twist=0)),
       (14, pose(sweep, sweep, drop=.225, shift=0, lean=34, gaze=18, twist=0, reach=17)),
       (18, pose(low, low, drop=.195, lean=26, twist=0)), (28, rest))

LUNE = {"settle": True, "knees_forward": True, "clips": clips}
