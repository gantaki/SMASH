# Keys Rosmar's clips on his legless rig (haul_rig.py): idle, walk, run, hit, gaff, harpoon, tangle, slide, blubber,
# anchor, grab, hoist and hurl. No humanoid clip carries over to a walrus sitting on his blubber, so every clip is a function of the
# clip's time here, as the Hound's are.
#
#   blender -b --factory-startup --python tools/blender/haul_clips.py -- <rig.glb> <out.glb>
#
# Bones are turned in his own frame about axes through their heads: F ahead, U up, L his left (a turn about L by +deg
# bows forward, about U by +deg turns to the left, about F by +deg leans to the right). Every clip starts from one
# stance: the arms let down nearer the body from the rig's A-pose, the elbows a little bent, and the harpoon held
# upright in the right fist whatever the arm does (the hand is set back to its rest turn in the world, then tilted).
#
# - idle (2.4 s): breathing in the chest and belly, a slow sway of the blubber, the head looking about.
# - walk (0.9 s): a waddle. One side flipper at a time is planted and swept back while the other lifts and comes
#   forward; the body rocks onto the planted side and the hips twist with the push (so the twist adds to the stroke),
#   the shoulders against it.
# - run (0.4 s): a galumph. Both flippers plant together and row back hard (RUN_SWEEP each way) while the body lands,
#   bows and gathers, then it throws itself up and forward and is in the air for most of the cycle, the harpoon carried
#   tilted ahead. The stroke is sized so that, down for a third of a 0.4 s bound, the flippers row at about a
#   champion's 6.6 m/s: the run plays near its own pace at full speed.
#
# A flipper is locked to the floor before its lift is added (lock(): the hip turned until the nail is back at its rest
# height, what the hips' roll and bob moved), so a planted flipper neither sinks nor floats; the run lets go of the
# floor while it is in the air. Both gaits are measured on the planted flipper: the nail's backward speed while it is
# on the floor, so the flippers do not skate.
# - hit (0.4 s): the body is knocked back and down, the head snaps back and away, the arms fly up; it shakes it off.
# - gaff (0.7 s, the blow at 0.43): a thrust of the harpoon straight ahead, held level: drawn back along his right side
#   with that shoulder turned away, then driven out with the shoulder turned in and a lunge of the body, the point
#   travelling about a metre along the line of the blow. Level and lengthwise because the camera looks down from
#   behind him: a chop in the vertical plane is edge-on to it and reads as a stick that does not move.
# - harpoon (1.1 s, let go at 0.45): cocked beside his head, then drawn on back behind his shoulder through the rest of
#   the wind-up, the body twisting away and rearing and the harpoon swelling by a third (the telegraph), thrown from
#   the shoulder; the harpoon in his fist (its
#   helper bone) is scaled to 0 from the release to 0.88 while the one cut from it flies, and both hands yank the line
#   in to his belly. Keelhaul plays it too.
# - tangle (0.83 s, let go at 0.42): a sidearm flick of the coil with the left flipper, drawn back out behind him on
#   his left (outside his silhouette from above: the telegraph), flicked flat round to straight ahead.
# - slide (0.65 s, the scurry its first half): flopped forward onto his belly, the hips tipped part of the way and
#   the spine bending the rest (tipped at the hips alone, the tail flippers riding them stand up like a fin), lifted and
#   drawn back so the belly lies on the floor about his middle; head up, arms swept back, then up again.
# - blubber (0.55 s): he tenses his fat, fists in to the front of his belly and elbows wide, the whole body swelling
#   (the Hips and Spine bones' scale, keyed in every clip with the harpoon's) with a wobble and a tremble.
# - anchor (0.55 s, slung at 0.55): whirled once round on its chain with the left flipper, a flat circle over and out
#   from his left shoulder (one over his head is under his hat from above), then slung low ahead as the Anchor goes.
# - grab (0.67 s, the hands shut at 0.6), hoist (0.8 s, held on its last frame) and hurl (0.55 s): Heave-Ho's wind-up,
#   its hold and its throw. Both flippers thrown wide and clapped shut on the catch; the catch heaved up over his head
#   and held there, the harpoon laid back out of the way; flung from over his head out ahead as he bows into it.
# The ability clips set the hands by two-bone IK (ik(): the wrist at an offset from the shoulder, the elbow toward a
# pole), starting and ending on the stance's own hands; the harpoon's turn is set in the world as ever.
#
# The gaits for characters.ts are printed in m/s as drawn (the view's ×1.22 included).

import math
import statistics
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

FPS = 30
VIEW = 1.22
F, U, L = Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((1, 0, 0))

argv = sys.argv[sys.argv.index("--") + 1 :]
src, out = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
bpy.ops.import_scene.gltf(filepath=src)
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig)  # not the importer's bone shape
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"
bpy.context.view_layer.update()  # the Armature node's 0.01 is in matrix_world only once the scene is evaluated
A = rig.matrix_world.copy()
Ai = A.inverted()


def world_head(name):
    return A @ rig.pose.bones[name].head


def turn(name, axis, deg):
    """Turn a bone (and so its children) about a world axis through its head."""
    if abs(deg) < 1e-6:
        return
    bpy.context.view_layer.update()
    pb = rig.pose.bones[name]
    h = world_head(name)
    R = Matrix.Translation(h) @ Quaternion(axis, math.radians(deg)).to_matrix().to_4x4() @ Matrix.Translation(-h)
    pb.matrix = Ai @ R @ A @ pb.matrix


def move(name, delta):
    bpy.context.view_layer.update()
    pb = rig.pose.bones[name]
    pb.matrix = Ai @ Matrix.Translation(delta) @ A @ pb.matrix


def hold_rest(name, turns=()):
    """Set a bone back to its rest turn in the world (where its parents have carried it), then turn it."""
    bpy.context.view_layer.update()
    pb = rig.pose.bones[name]
    loc = pb.matrix.translation.copy()
    rot = pb.bone.matrix_local.to_quaternion()
    for axis, deg in turns:
        rot = Quaternion(axis, math.radians(deg)) @ rot
    m = rot.to_matrix().to_4x4()
    m.translation = loc
    pb.matrix = m


# The nail tip, where haul_rig.py ends the flipper chain (the imported bone tails are the importer's guess).
TIP = {s: rig.data.bones[s + "ToeBase"].head_local + Vector((k * 4.2, -13.65, -1.05)) for s, k in (("Left", 1), ("Right", -1))}


def toe(side):
    pb = rig.pose.bones[side + "ToeBase"]
    return A @ pb.matrix @ pb.bone.matrix_local.inverted() @ TIP[side]
TIP_Z = (A @ TIP["Left"]).z  # the nail on the floor at rest


def lock(side, sgn, weight):
    """Turn a flipper at the hip so its nail is back on the floor (what the hips' roll and bob moved), by `weight`."""
    for _ in range(3):
        bpy.context.view_layer.update()
        tip, hip = toe(side), world_head(side + "UpLeg")
        r = math.hypot(tip.x - hip.x, tip.y - hip.y)
        turn(side + "UpLeg", F, -sgn * weight * math.degrees(math.atan2(tip.z - TIP_Z, r)))


def ik(side, off, pole):
    """Two-bone IK of an arm: the hand (its wrist) to the shoulder + `off` (meters, his frame), the elbow toward `pole`."""
    arm, fore, hand = side + "Arm", side + "ForeArm", side + "Hand"
    bpy.context.view_layer.update()
    S, E, H = world_head(arm), world_head(fore), world_head(hand)
    T = S + off
    a, b = (E - S).length, (H - E).length
    d = min(max((T - S).length, abs(a - b) + 1e-3), a + b - 1e-3)
    u, v = E - S, H - E
    n = u.cross(v)
    if n.length < 1e-6:
        n = (T - S).cross(pole)
    n.normalize()
    # Turning the forearm about u x v folds it toward the upper arm: by what the elbow's angle is over the one wanted.
    want = math.acos(max(-1.0, min(1.0, (a * a + b * b - d * d) / (2 * a * b))))
    turn(fore, n, math.degrees((-u).angle(v) - want))
    bpy.context.view_layer.update()
    q = (world_head(hand) - S).rotation_difference(T - S)
    turn(arm, q.axis, math.degrees(q.angle))
    # Then about the shoulder-hand line, which keeps the hand where it is, until the elbow is on the pole's side.
    bpy.context.view_layer.update()
    ax = (T - S).normalized()
    e = world_head(fore) - S
    e -= ax * e.dot(ax)
    w = pole - ax * pole.dot(ax)
    if e.length > 1e-6 and w.length > 1e-6:
        turn(arm, ax, math.degrees(e.angle(w)) * (1 if e.cross(w).dot(ax) > 0 else -1))


def at(x, f, z):
    """A vector in his frame by (his left, ahead, up)."""
    return Vector((x, -f, z))


def reset():
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix()


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def mix(v0, v1, s):
    """Between two values; between two vectors (a hand's offset from its shoulder, a pole), round the origin: the
    direction slerped and the length blended, so a hand going from below the shoulder to behind it travels round the
    shoulder and not through it (where the arm folds up and its twist flips)."""
    if isinstance(v0, Vector) and v0.length > 1e-6 and v1.length > 1e-6:
        a, b = v0.normalized(), v1.normalized()
        return a.slerp(b, s, a.lerp(b, s)) * (v0.length + (v1.length - v0.length) * s)
    return v0 + (v1 - v0) * s


def keyed(keys, t):
    """Smooth steps between (time, value) keys."""
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            return mix(v0, v1, smooth((t - t0) / (t1 - t0)))
    return keys[-1][1]


def cyc(keys, p):
    """A looping keyed curve: keys over 0..1 with the first repeated at 1."""
    return keyed(keys + [(1.0, keys[0][1])], p % 1.0)


S = math.sin
TAU = 2 * math.pi

# The shoulder (the Shoulder bone, his collarbone) goes a little way with an IK arm, so the vest's shoulder goes with
# the sleeve and a raised arm does not fold the cloth at the armhole: raised by up to `lift` degrees as the hand goes
# from the stance's height to straight up, and drawn forward or back by up to `reach` as the hand goes ahead of the
# stance's or behind. None in the stance.
SHRUG = {"lift": 16, "reach": 10}


def shrug(side, sgn, off):
    """Turn `side`'s Shoulder for an IK arm whose hand is at `off` from the shoulder (his frame, as `ik`)."""
    d, d0 = off.normalized(), STANCE[side][0].normalized()
    el = math.degrees(math.asin(max(-1.0, min(1.0, d.z)))) - math.degrees(math.asin(d0.z))
    turn(side + "Shoulder", F, sgn * SHRUG["lift"] * smooth(el / 120))
    turn(side + "Shoulder", U, -sgn * SHRUG["reach"] * max(-1.0, min(1.0, -d.y + d0.y)))


# ---------- one pose: the body by angles, then the stance's arms ----------


def pose(p):
    """p: a dict of what to turn. Keys: bloat, puff (the whole body's and the upper body's scale), hips_z, hips_f (m, up and ahead), hips [(axis, deg)], spine [(axis, deg)] shared by Spine02, Spine01
    and Spine, neck/head [(axis, deg)], arm_l/arm_r (raise, forward, elbow) degrees on top of the stance, flip_l/flip_r
    (sweep forward, lift) degrees, harpoon tilt [(axis, deg)]."""
    reset()
    # The whole body and the upper body swelled (Blubber) before anything is turned: what is turned after carries the swell with it.
    rig.pose.bones["Hips"].scale = Vector((1, 1, 1)) * p.get("bloat", 1.0)
    rig.pose.bones["Spine"].scale = Vector((1, 1, 1)) * p.get("puff", 1.0)
    move("Hips", at(0, p.get("hips_f", 0), p.get("hips_z", 0)))
    for axis, d in p.get("hips", []):
        turn("Hips", axis, d)
    for axis, d in p.get("spine", []):
        for b in ("Spine02", "Spine01", "Spine"):
            turn(b, axis, d / 3)
    for axis, d in p.get("neck", []):
        turn("neck", axis, d)
    for axis, d in p.get("head", []):
        turn("Head", axis, d)
    # Side flippers: the leg chains. Sweep about U at the hip (forward is toward -y), lift about F.
    for side, sgn in (("Left", 1), ("Right", -1)):
        sweep, lift = p.get("flip_" + side[0].lower(), (0, 0))
        turn(side + "UpLeg", U, -sgn * sweep)
        lock(side, sgn, p.get("lock", 1.0))
        turn(side + "UpLeg", F, sgn * lift)
        turn(side + "Foot", F, sgn * lift * 0.6)
    # Arms: the stance (let down 22°, 12° ahead, the elbow bent 18°), then the clip's own; or set by IK (ik_l, ik_r:
    # the hand's offset from the shoulder and the elbow's pole).
    for side, sgn in (("Left", 1), ("Right", -1)):
        if "ik_" + side[0].lower() in p:
            shrug(side, sgn, p["ik_" + side[0].lower()][0])
            ik(side, *p["ik_" + side[0].lower()])
            continue
        raise_, fwd, elbow = p.get("arm_" + side[0].lower(), (0, 0, 0))
        turn(side + "Arm", F, sgn * -(22 - raise_))
        turn(side + "Arm", U, -sgn * (12 + fwd))
        turn(side + "ForeArm", U, -sgn * (18 + elbow))
        turn(side + "ForeArm", F, sgn * 8)
    hold_rest("RightHand", p.get("harpoon", [(L, 6)]))
    rig.pose.bones["Harpoon"].scale = Vector((1, 1, 1)) * (p.get("harpoon_scale", 1.0) if p.get("harpoon_shown", True) else 0.0)
    bpy.context.view_layer.update()


# ---------- clips ----------


def idle(t):
    b = S(TAU * t)
    return {
        "hips_z": 0.006 * b,
        "hips": [(F, 1.2 * S(TAU * t + 1.2))],
        "spine": [(L, -2.2 * b), (F, -0.8 * S(TAU * t + 1.2))],
        "neck": [(U, 7 * S(TAU * t)), (L, 1.5 * S(2 * TAU * t + 0.5))],
        "head": [(U, 4 * S(TAU * t - 0.6)), (L, -1.2 * b)],
        "arm_l": (2 * b, 0, 3 * b),
        "arm_r": (1.5 * b, 0, 2 * b),
        "flip_l": (3 * S(TAU * t), 1.5 * max(0, S(2 * TAU * t))),
        "flip_r": (3 * S(TAU * t + 2), 1.5 * max(0, S(2 * TAU * t + 2))),
    }


WALK_T = 0.9
WALK_STANCE = 0.62
WALK_SWEEP = 34


def flipper_walk(p):
    """(sweep, lift) of a flipper whose stance starts at p = 0: planted and swept back, then lifted forward."""
    p %= 1.0
    if p < WALK_STANCE:
        return WALK_SWEEP * (1 - 2 * p / WALK_STANCE), 0.0
    s = (p - WALK_STANCE) / (1 - WALK_STANCE)
    return -WALK_SWEEP + 2 * WALK_SWEEP * smooth(s), 22 * S(math.pi * s)


def walk(t):
    roll = S(TAU * (t - WALK_STANCE / 2 + 0.25))  # onto the left flipper, most at the middle of its stance
    yaw = -math.cos(TAU * t)  # the hips turn with the planted flipper's push, so the twist adds to its stroke
    return {
        "hips_z": 0.025 * (0.5 + 0.5 * math.cos(2 * TAU * (t - 0.28))),
        "hips": [(F, -5 * roll), (U, 7 * yaw), (L, 2 * S(2 * TAU * t))],
        "spine": [(F, 4 * roll), (U, -9 * yaw), (L, 3)],
        "neck": [(F, 2.5 * roll), (L, -2 * S(2 * TAU * t - 0.6))],
        "head": [(U, 2 * yaw)],
        "arm_l": (4 * roll, -10 * yaw, 6),
        "arm_r": (-3 * roll, 6 * yaw, 4),
        "flip_l": flipper_walk(t),
        "flip_r": flipper_walk(t + 0.5),
        "harpoon": [(L, 8 + 3 * S(2 * TAU * t)), (F, 2 * roll)],
    }


RUN_T = 0.4
RUN_PLANT = 0.34  # share of the cycle the flippers are down
RUN_SWEEP = 44  # each way: the stroke that rows him at about 6.6 m/s while down


def run(t):
    # 0: landing. Down and gathering to RUN_PLANT, the throw, in the air from ~0.45 to 1.
    z = cyc([(0.0, -0.02), (0.18, -0.06), (0.34, 0.0), (0.62, 0.13), (0.86, 0.06)], t)
    bow = cyc([(0.0, 10), (0.2, 16), (0.4, -6), (0.7, -2), (0.9, 6)], t)
    pitch = cyc([(0.0, 6), (0.25, 8), (0.45, -8), (0.75, -4), (0.95, 4)], t)
    if t < RUN_PLANT:
        sweep, lift = RUN_SWEEP * (1 - 2 * t / RUN_PLANT), 0.0
    else:
        s = (t - RUN_PLANT) / (1 - RUN_PLANT)
        sweep, lift = RUN_SWEEP * (2 * smooth(s) - 1), 26 * S(math.pi * min(1.0, s * 1.1))
    arms = cyc([(0.0, -6), (0.3, -14), (0.5, 12), (0.8, 4)], t)
    return {
        "hips_z": z,
        "hips": [(L, pitch)],
        "spine": [(L, bow)],
        "neck": [(L, -0.6 * bow)],
        "head": [(L, -0.3 * bow)],
        "arm_l": (6, 6 + arms, 14),
        "arm_r": (4, 4 + arms * 0.6, 10),
        "flip_l": (sweep, lift),
        "flip_r": (sweep, lift),
        "lock": cyc([(0.0, 1.0), (RUN_PLANT, 1.0), (0.46, 0.0), (0.88, 0.0)], t),  # on the floor only while down
        "harpoon": [(L, 24 + 0.5 * bow)],
    }


def hit(t):
    j = keyed([(0, 0), (0.12, 1), (0.45, 0.45), (1, 0)], t)
    wob = S(TAU * 1.5 * (t - 0.12)) * (1 - t) if t > 0.12 else 0
    return {
        "hips_z": -0.03 * j,
        "hips": [(L, -5 * j)],
        "spine": [(L, -18 * j), (F, 5 * j)],
        "neck": [(L, -12 * j), (U, -10 * j + 5 * wob)],
        "head": [(L, -8 * j), (F, -6 * j)],
        "arm_l": (18 * j, -8 * j, -6 * j),
        "arm_r": (12 * j, -6 * j, -4 * j),
        "flip_l": (0, 8 * j),
        "flip_r": (0, 8 * j),
        "harpoon": [(L, 6 - 10 * j), (F, 6 * j)],
    }


# ---------- ability clips (IK arms) ----------
# Where the stance puts each hand and elbow, so an ability clip starts and ends on it.
pose({})
STANCE = {}
for _side in ("Left", "Right"):
    _s, _e, _h = world_head(_side + "Arm"), world_head(_side + "ForeArm"), world_head(_side + "Hand")
    STANCE[_side] = (_h - _s, (_e - (_s + _h) / 2).normalized())
SR, SL = STANCE["Right"], STANCE["Left"]
OUT_R, OUT_L = at(-1, -0.2, -0.6).normalized(), at(1, -0.2, -0.6).normalized()  # elbows out, a little back, down
UP_R = at(-1, 0.3, 0.1).normalized()  # the right elbow raised out and ahead, the hand over the shoulder
BACK_R = at(-0.15, -0.8, -0.55).normalized()  # the right elbow back and down (the throw)

GAFF_T = 0.7
GAFF_STRIKE = 0.43  # the thrust's fastest frame, between the draw (0.34) and the reach (0.5)
GAFF_BACK = at(0.0, -0.12, -0.3)  # the right hand drawn back by his side (from the right shoulder, m)
GAFF_OUT = at(0.12, 0.44, -0.12)  # and driven out ahead (the arm is 0.51 m: nearly straight)
GAFF_IN = 8  # the harpoon turned in toward his middle (degrees), so its point lies on the line of the blow


def gaff(t):
    """A thrust, read from above as the harpoon running out along the line of the blow: drawn back level along his
    right side by 0.34, that shoulder turned away and the body reared a little, the free flipper on the shaft ahead;
    driven out to 0.5 (fastest at the blow), the right shoulder turned in, the body lunging and bowing after it; held
    out a moment, then back to the stance."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    yaw = k([(0, 0), (0.34, -30), (0.5, 22), (0.62, 20), (1, 0)])
    bow = k([(0, 0), (0.34, -6), (0.5, 12), (0.62, 10), (1, 0)])
    return {
        "hips_f": k([(0, 0), (0.34, -0.04), (0.5, 0.1), (0.62, 0.09), (1, 0)]),
        "hips_z": k([(0, 0), (0.34, 0.01), (0.5, -0.02), (1, 0)]),
        "hips": [(U, 0.4 * yaw)],
        "spine": [(U, yaw), (L, bow)],
        "neck": [(U, -0.6 * yaw), (L, -0.4 * bow)],
        "ik_r": (
            k([(0, SR[0]), (0.34, GAFF_BACK), (0.5, GAFF_OUT), (0.62, GAFF_OUT), (1, SR[0])]),
            k([(0, SR[1]), (0.2, BACK_R), (0.4, BACK_R), (0.5, OUT_R), (0.7, OUT_R), (1, SR[1])]).normalized(),
        ),
        # The free flipper on the shaft ahead of the fist, sliding out with it.
        "ik_l": (
            k([(0, SL[0]), (0.34, at(-0.2, 0.26, -0.22)), (0.5, at(-0.14, 0.4, -0.16)), (0.62, at(-0.14, 0.4, -0.16)), (1, SL[0])]),
            k([(0, SL[1]), (0.3, OUT_L), (0.7, OUT_L), (1, SL[1])]).normalized(),
        ),
        # Pitched over to lie level, point ahead, and turned in a little toward the line of the blow.
        "harpoon": [(L, k([(0, 6), (0.3, 88), (0.62, 90), (1, 6)])), (U, k([(0, 0), (0.3, GAFF_IN), (0.62, GAFF_IN), (1, 0)]))],
    }


HARPOON_T = 1.1
HARPOON_RELEASE = 0.45  # the harpoon leaves the hand (hidden from here while it flies and drags its catch)
HARPOON_BACK = 0.88  # back in his fist, reeled in
HARPOON_SWELL = 1.3  # how much the harpoon grows in his fist over the wind-up (the thrown one flies this size)


def harpoon(t):
    """The throw, its wind-up a telegraph: lifted to the cock beside his head by 0.18, then drawn on back behind his
    shoulder for the rest of the wind-up while he twists away and rears back, the free flipper reaching at the target
    and the harpoon swelling in his fist (HARPOON_SWELL); thrown ahead from the shoulder at the release. Then both hands
    take the line and yank it in to his belly, leaning back into the drag."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    yaw = k([(0, 0), (0.18, -24), (0.4, -40), (0.5, 14), (0.62, 10), (0.84, 0), (1, 0)])
    bow = k([(0, 0), (0.18, -6), (0.4, -15), (0.5, 12), (0.62, 10), (0.84, -12), (1, 0)])
    return {
        "hips_z": k([(0, 0), (0.4, 0.02), (0.5, -0.01), (0.7, 0), (0.84, -0.025), (1, 0)]),
        "hips": [(U, 0.4 * yaw)],
        "spine": [(U, yaw), (L, bow)],
        "neck": [(U, -0.6 * yaw), (L, -0.4 * bow)],
        "ik_r": (
            k([(0, SR[0]), (0.18, at(-0.14, -0.16, 0.24)), (0.4, at(-0.16, -0.36, 0.18)), (0.5, at(-0.04, 0.44, 0.1)),
               (0.58, at(0.08, 0.38, -0.08)), (0.66, at(0.05, 0.36, -0.06)), (0.84, at(-0.02, 0.12, -0.28)), (1, SR[0])]),
            # The elbow back and down, as a javelin thrower's: across the whole path of the hand (below the shoulder,
            # out to the side, up behind the head, ahead) it stays well off the shoulder-hand line; a pole along that
            # line leaves the arm's twist undefined, and it flips.
            k([(0, SR[1]), (0.1, BACK_R), (0.42, BACK_R), (0.55, OUT_R), (1, SR[1])]).normalized(),
        ),
        "ik_l": (
            k([(0, SL[0]), (0.18, at(-0.1, 0.42, 0.08)), (0.4, at(-0.12, 0.45, 0.1)), (0.5, at(0.15, 0.1, -0.3)),
               (0.66, at(-0.12, 0.38, -0.08)), (0.84, at(-0.1, 0.14, -0.28)), (1, SL[0])]),
            k([(0, SL[1]), (0.18, OUT_L), (1, SL[1])]).normalized(),
        ),
        "harpoon": [(L, k([(0, 6), (0.18, 78), (0.4, 70), (0.45, 86), (0.86, 20), (1, 6)]))],
        "harpoon_scale": k([(0, 1.0), (0.08, 1.0), (0.4, HARPOON_SWELL)]) if t < HARPOON_RELEASE else 1.0,
        "harpoon_shown": not (HARPOON_RELEASE <= t < HARPOON_BACK),
    }


ANCHOR_T = 0.55  # the clip as played: a companion command has no wind-up, its clip runs CLIP_INSTANT (Units.ts)
ANCHOR_RELEASE = 0.55  # the Anchor leaves him 0.3 s in, as its own wind-up ends (companions.ts)


ANCHOR_C = at(0.2, 0.06, 0.2)  # the middle of the whirl, over and out from his left shoulder
ANCHOR_R = 0.22


def anchor_hand(th):
    """The left hand on the whirl, `th` degrees round from out to his left toward ahead (seen from above)."""
    r = math.radians(th)
    return ANCHOR_C + at(ANCHOR_R * math.cos(r), ANCHOR_R * math.sin(r), 0)


def anchor(t):
    """The Anchor: whirled once round on its chain with the free (left) flipper, a flat circle over and out from his
    left shoulder (ahead, in over his hat, behind, out), then slung low along the ground ahead as the Anchor goes; the
    harpoon stays upright in his right fist. Flat because the camera looks down: a circle in the vertical plane would
    be edge-on to it, and one right over his head is under his hat."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    w0, w1 = 0.1, 0.42
    if t < w0:
        hand, th = k([(0, SL[0]), (w0, anchor_hand(0))]), 0
    elif t < w1:
        th = 360 * (t - w0) / (w1 - w0)  # out, ahead, in over the hat, behind, out again: going ahead as it ends
        hand = anchor_hand(th)
    else:
        hand = k([(w1, anchor_hand(0)), (ANCHOR_RELEASE, at(0.02, 0.44, -0.3)), (0.7, at(0, 0.4, -0.28)), (1, SL[0])])
        th = 0
    whirl = 10 * math.sin(math.radians(th)) if w0 <= t < w1 else 0
    yaw = k([(0, 0), (w0, 8), (w1, 12), (ANCHOR_RELEASE, -18), (0.75, -12), (1, 0)]) + whirl
    bow = k([(0, 0), (w0, -6), (w1, -8), (ANCHOR_RELEASE, 16), (0.75, 10), (1, 0)])
    down = at(1, 0, -0.7).normalized()  # the elbow out to his left and under the hand while it whirls
    return {
        "hips_z": k([(0, 0), (w1, 0.015), (ANCHOR_RELEASE, -0.025), (1, 0)]),
        "hips": [(U, 0.4 * yaw)],
        "spine": [(U, yaw), (L, bow)],
        "neck": [(U, -0.6 * yaw), (L, -0.4 * bow)],
        "ik_l": (hand, k([(0, SL[1]), (w0, down), (w1, down), (ANCHOR_RELEASE, OUT_L), (1, SL[1])]).normalized()),
        "arm_r": (k([(0, 0), (w1, 6), (ANCHOR_RELEASE, -4), (1, 0)]), 0, 0),
    }


HEAVE_STRIKE = 0.6  # the grab: the hands close on the catch as the wind-up ends (0.4 s of a 0.67 s clip)
HOIST_R, HOIST_L = at(-0.1, 0.06, 0.42), at(0.1, 0.06, 0.42)  # both hands up over his head, under the catch
GRAB_R, GRAB_L = at(0.27, 0.33, -0.02), at(-0.27, 0.33, -0.02)  # the hands met ahead of his chest


def grab(t):
    """Heave-Ho's wind-up: both flippers thrown wide and ahead as he lunges, then clapped shut on the catch in front of
    his chest at the strike; on a miss they come back empty."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    s = HEAVE_STRIKE
    bow = k([(0, 0), (0.35, 14), (s, 20), (0.8, 8), (1, 0)])
    return {
        "hips_z": k([(0, 0), (0.35, -0.02), (s, -0.035), (1, 0)]),
        "spine": [(L, bow)],
        "neck": [(L, -0.6 * bow)],
        "ik_r": (k([(0, SR[0]), (0.35, at(-0.16, 0.38, 0.06)), (s, GRAB_R), (1, SR[0])]),
                 k([(0, SR[1]), (0.2, OUT_R), (0.8, OUT_R), (1, SR[1])]).normalized()),
        "ik_l": (k([(0, SL[0]), (0.35, at(0.16, 0.38, 0.06)), (s, GRAB_L), (1, SL[0])]),
                 k([(0, SL[1]), (0.2, OUT_L), (0.8, OUT_L), (1, SL[1])]).normalized()),
        "harpoon": [(L, k([(0, 6), (0.35, 20), (1, 6)]))],
    }


def hoist(t):
    """The catch heaved up over his head from the grab (by 0.3) and held there, his hands under it, rearing back under
    its weight with a bounce; the harpoon laid back out of the way. Held on its last frame for the rest of the hold."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    bob = 0.02 * math.sin(TAU * 1.5 * (t - 0.3)) * (1 - t) if t > 0.3 else 0
    bow = k([(0, 20), (0.3, -10), (1, -8)])
    up = at(0, 0, bob)
    return {
        "hips_z": k([(0, -0.035), (0.18, 0.02), (0.3, 0.0), (1, 0)]) + bob * 0.5,
        "spine": [(L, bow)],
        "neck": [(L, -0.5 * bow + 6)],
        "ik_r": (k([(0, GRAB_R), (0.3, HOIST_R), (1, HOIST_R)]) + up, k([(0, OUT_R), (0.3, at(-1, 0, 0)), (1, at(-1, 0, 0))]).normalized()),
        "ik_l": (k([(0, GRAB_L), (0.3, HOIST_L), (1, HOIST_L)]) + up, k([(0, OUT_L), (0.3, at(1, 0, 0)), (1, at(1, 0, 0))]).normalized()),
        "harpoon": [(L, k([(0, 20), (0.3, -70), (1, -70)]))],
    }


def hurl(t):
    """The catch flung from over his head out ahead, both arms coming down and over as he bows into the throw, then
    back to the stance."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    bow = k([(0, -8), (0.25, 24), (0.5, 16), (1, 0)])
    return {
        "hips_z": k([(0, 0), (0.25, -0.035), (1, 0)]),
        "spine": [(L, bow)],
        "neck": [(L, -0.5 * bow)],
        "ik_r": (k([(0, HOIST_R), (0.25, at(-0.06, 0.42, -0.08)), (0.5, at(-0.08, 0.36, -0.14)), (1, SR[0])]),
                 k([(0, at(-1, 0, 0)), (0.25, OUT_R), (1, SR[1])]).normalized()),
        "ik_l": (k([(0, HOIST_L), (0.25, at(0.06, 0.42, -0.08)), (0.5, at(0.08, 0.36, -0.14)), (1, SL[0])]),
                 k([(0, at(1, 0, 0)), (0.25, OUT_L), (1, SL[1])]).normalized()),
        "harpoon": [(L, k([(0, -70), (0.25, 30), (1, 6)]))],
    }


TANGLE_T = 0.83
TANGLE_RELEASE = 0.42  # the coil leaves his flipper as the hand passes straight ahead (0.35 s of a 0.83 s clip)
TANGLE_REACH = 0.42  # the left hand's arc about its shoulder (m)
TANGLE_FROM, TANGLE_TO = 135, -25  # the flick's ends, degrees from straight ahead (+ to his left)
DOWN_L = at(0.3, -0.3, -1).normalized()  # the left elbow down (a flat flick)


def tangle_hand(a):
    """The left hand on the flick's arc, `a` degrees from straight ahead."""
    r = math.radians(a)
    return at(TANGLE_REACH * math.sin(r), TANGLE_REACH * math.cos(r), -0.04)


def tangle(t):
    """Tangle: a sidearm flick of the coil with the free (left) flipper, as a flat stone is skipped. Drawn back out
    behind him on his left with the body twisted away (the telegraph: outside his silhouette from above, where a hand
    wound across his chest is under his hat), then flicked flat round to straight ahead, where the coil goes, and on
    across his front; the harpoon kept upright out of the way."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    w0, w1 = 0.28, 0.46
    if t < w0:
        hand = k([(0, SL[0]), (w0, tangle_hand(TANGLE_FROM))])
    elif t < w1:
        hand = tangle_hand(k([(w0, TANGLE_FROM), (w1, TANGLE_TO)]))
    else:
        hand = k([(w1, tangle_hand(TANGLE_TO)), (0.6, tangle_hand(TANGLE_TO - 5)), (1, SL[0])])
    yaw = k([(0, 0), (w0, 32), (w1, -14), (0.6, -12), (1, 0)])
    bow = k([(0, 0), (w0, -6), (TANGLE_RELEASE, 12), (0.7, 6), (1, 0)])
    return {
        "hips_z": k([(0, 0), (w0, -0.02), (TANGLE_RELEASE, -0.01), (1, 0)]),
        "hips": [(U, 0.4 * yaw)],
        "spine": [(U, yaw), (L, bow)],
        "neck": [(U, -0.5 * yaw), (L, -0.4 * bow)],
        "ik_l": (hand, k([(0, SL[1]), (0.15, DOWN_L), (0.8, DOWN_L), (1, SL[1])]).normalized()),
    }


SLIDE_T = 0.65
SLIDE_SHARE = 0.5  # the scurry's share of the clip (0.3 s of 0.6 at its longest): then he gets up (characters.ts `slide`)
SLIDE_LIE = 88  # degrees he is pitched over onto his belly
SLIDE_HIPS = 0.6  # the hips' share of it; the spine bends the rest
SLIDE_BACK = 0.4  # how far he is drawn back while he lies, to lie about the champion's middle
SLIDE_LIFT = 0.35  # how far the hips rise so that the belly lies on the floor and not in it (measured: slide_probe)


def slide(t):
    """Belly Slide: flopped forward onto his belly (a little hop into it), then flat on the floor and carried by the
    scurry head first, his head up to see where he is going, both arms swept back along his sides with the harpoon
    laid back along him, the side flippers spread back like a penguin's, the tail flippers up; rocking a little side
    to side as he goes. After the slide (SLIDE_SHARE) he pushes himself up again."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    s = SLIDE_SHARE
    lie = k([(0, 0), (0.04, -6), (0.13, SLIDE_LIE + 4), (0.2, SLIDE_LIE), (s + 0.12, SLIDE_LIE), (0.88, 4), (1, 0)])
    flat = max(0.0, min(1.0, lie / SLIDE_LIE))
    rock = 3 * math.sin(TAU * 2.2 * t) * flat if 0.13 < t < s + 0.12 else 0
    hop = k([(0, 0), (0.06, 0.06), (0.13, 0), (1, 0)])
    back_r, back_l = at(-0.06, -0.42, 0.08), at(0.06, -0.42, 0.08)
    return {
        # The belly swings down about the hips as he tips over: lifted as the sine of the tip, so it stays on the floor.
        "hips_z": hop + SLIDE_LIFT * max(0.0, math.sin(math.radians(lie))) / math.sin(math.radians(SLIDE_LIE)),
        # A seal's way down: the hips tip only part of the way (the tail flippers ride them, and tipped all the way
        # they stand up behind him like a fin), the spine bends the rest, laying the chest flat ahead on the base.
        # Lying, he would reach 1.6 m ahead of where he is and 0.8 behind: drawn back to lie about his middle.
        "hips_f": -SLIDE_BACK * flat,
        "hips": [(L, SLIDE_HIPS * lie), (F, rock)],
        "spine": [(L, (1 - SLIDE_HIPS) * lie)],
        "neck": [(L, -0.75 * lie)],
        "head": [(L, -0.2 * lie)],
        "lock": 1 - flat,
        "flip_l": (-30 * flat, 10 * flat),
        "flip_r": (-30 * flat, 10 * flat),
        "ik_r": (k([(0, SR[0]), (0.15, back_r), (s + 0.12, back_r), (0.95, SR[0])]),
                 k([(0, SR[1]), (0.15, at(-1, 0, 0.8)), (s + 0.12, at(-1, 0, 0.8)), (1, SR[1])]).normalized()),
        "ik_l": (k([(0, SL[0]), (0.15, back_l), (s + 0.12, back_l), (0.95, SL[0])]),
                 k([(0, SL[1]), (0.15, at(1, 0, 0.8)), (s + 0.12, at(1, 0, 0.8)), (1, SL[1])]).normalized()),
        # Laid back along him while he lies (the point behind him), upright again as he gets up.
        "harpoon": [(L, k([(0, 6), (0.15, -95), (s + 0.12, -95), (1, 6)]))],
    }


BLUBBER_T = 0.55  # the clip as played: Blubber has no wind-up, its clip runs CLIP_INSTANT (Units.ts)
BLUBBER_BLOAT = 1.08  # how much his whole body swells as he tenses his blubber (the base too: his fat is there)
BLUBBER_PUFF = 1.08  # and his upper body on top of it


def blubber(t):
    """Blubber: he tenses his fat. Hunched down with both fists brought in to the front of his belly and the elbows
    thrown wide (a strongman's crab), his whole body swelling (BLUBBER_BLOAT, the upper body by BLUBBER_PUFF more) with a wobble and a tremble through
    it, the chin tucked; then he lets it go. The swell is the read from above: his silhouette grows."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    tense = k([(0, 0), (0.22, 1), (0.6, 1), (1, 0)])
    # Swelling with a wobble: past full, back under it, settling.
    swell = k([(0, 0), (0.25, 1.35), (0.34, 0.6), (0.44, 1.1), (0.6, 1), (1, 0)])
    shake = 2.5 * math.sin(TAU * 9 * t) if 0.2 < t < 0.65 else 0
    return {
        "bloat": 1 + (BLUBBER_BLOAT - 1) * swell,
        "puff": 1 + (BLUBBER_PUFF - 1) * swell,
        # The hips are 0.31 m up: swelled about them, the base would sink by as much as it grows.
        "hips_z": 0.31 * (BLUBBER_BLOAT - 1) * swell - 0.035 * tense,
        "hips": [(F, shake)],
        "spine": [(L, 10 * tense), (F, -0.6 * shake)],
        "neck": [(L, 6 * tense)],
        "head": [(L, 4 * tense), (U, 0.8 * shake)],
        "ik_r": (k([(0, SR[0]), (0.22, at(0.2, 0.24, -0.32)), (0.6, at(0.2, 0.24, -0.32)), (1, SR[0])]),
                 k([(0, SR[1]), (0.2, OUT_R), (0.6, OUT_R), (1, SR[1])]).normalized()),
        "ik_l": (k([(0, SL[0]), (0.22, at(-0.2, 0.24, -0.32)), (0.6, at(-0.2, 0.24, -0.32)), (1, SL[0])]),
                 k([(0, SL[1]), (0.2, OUT_L), (0.6, OUT_L), (1, SL[1])]).normalized()),
        "flip_l": (0, 6 * tense),
        "flip_r": (0, 6 * tense),
    }

CLIPS = {
    "idle": (idle, 2.4, True),
    "walk": (walk, WALK_T, True),
    "run": (run, RUN_T, True),
    "hit": (hit, 0.4, False),
    "gaff": (gaff, GAFF_T, False),
    "harpoon": (harpoon, HARPOON_T, False),
    "anchor": (anchor, ANCHOR_T, False),
    "grab": (grab, 0.4 / HEAVE_STRIKE, False),
    "hoist": (hoist, 0.8, False),
    "hurl": (hurl, 0.55, False),
    "tangle": (tangle, TANGLE_T, False),
    "slide": (slide, SLIDE_T, False),
    "blubber": (blubber, BLUBBER_T, False),
}

# ---------- key, measure ----------




# Bones whose scale a clip sets (the harpoon hidden and swollen, the upper body puffed up): keyed in every clip, so a
# clip that does not set it puts it back.
SCALED = ("Harpoon", "Spine", "Hips")

rig.animation_data_create()
speeds = {}
for name, (fn, length, loop) in CLIPS.items():
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    n = max(2, round(length * FPS))
    track = []
    last = {}
    kq = []
    for f in range(n + 1):
        t = (f % n) / n if loop else f / n
        pose(fn(t))
        bpy.context.view_layer.update()
        track.append((toe("Left"), toe("Right")))
        for pb in rig.pose.bones:
            # q and -q are the same turn, but keys that flip between them spin the bone when interpolated per
            # component: each key is kept on the previous one's side.
            if f > 0 and pb.rotation_quaternion.dot(last[pb.name]) < 0:
                pb.rotation_quaternion = -pb.rotation_quaternion
            last[pb.name] = pb.rotation_quaternion.copy()
            pb.keyframe_insert("rotation_quaternion", frame=f)
            pb.keyframe_insert("location", frame=f)
        kq.append(dict(last))
        for b in SCALED:
            rig.pose.bones[b].keyframe_insert("scale", frame=f)
    # A bone that turns far between two keys is either a blow or a flip of its twist (check it): the largest, per clip.
    jump = max((math.degrees(kq[i][b].rotation_difference(kq[i + 1][b]).angle), b, i) for i in range(n) for b in kq[0])
    print(f"[haul] {name}: largest turn between keys {jump[0]:.0f} deg ({jump[1]}, key {jump[2]})")
    if name in ("walk", "run"):
        floor = min(min(a.z, b.z) for a, b in track)
        v = []
        for k in range(n):
            for s in (0, 1):
                a, b = track[k][s], track[k + 1][s]
                if a.z < floor + 0.02 and b.z < floor + 0.02:
                    v.append((b.y - a.y) * FPS)  # backward is +y
        speeds[name] = statistics.median(v) * VIEW if v else 0.0
    print(f"[haul] {name}: {n} frames")

for tr in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(tr)
for act in [a for a in bpy.data.actions if a.name in CLIPS]:
    tr = rig.animation_data.nla_tracks.new()
    tr.name = act.name
    strip = tr.strips.new(act.name, 0, act)
    if hasattr(strip, "action_slot") and act.slots:
        strip.action_slot = act.slots[0]
rig.animation_data.action = None
reset()
print(f"[haul] gait: walk {speeds['walk']:.2f}, run {speeds['run']:.2f} m/s (planted flippers, as drawn)")

bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = rig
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
)
print(f"[haul] wrote {out}")
