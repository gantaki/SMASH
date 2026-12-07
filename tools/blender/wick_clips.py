# Keys Tenebra's clips on her wax rig (wick_rig.py): idle, walk, run, hit, drip, hex, jinx, seal, melt, rise, snuff
# and effigy. No humanoid clip carries over to a heap of wax with no legs, so every clip is a function of the clip's
# time here, as Rosmar's are (haul_clips.py, whose helpers this follows).
#
#   blender -b --factory-startup --python tools/blender/wick_clips.py -- <rig.glb> <out.glb>
#
# Bones are turned in her own frame about axes through their heads: F ahead, U up, L her left (a turn about L by +deg
# bows forward, about U by +deg turns to the left, about F by +deg leans to the right). Every clip starts from one
# stance: the arms a little lower and further ahead than the rig's A-pose, the elbows bent, the long fingers loosely
# curled (a hexer's open claws). What she is made of sets the rules:
#   - she glides: the mound has no feet, so the walk and run are the heap leaning into the way she goes while its two
#     lobes (the leg chains) ooze ahead in turn along the floor, the hat trailing. Nothing is planted, so the gaits
#     for characters.ts are set here (GAIT), not measured: the speed at which a lobe's creep looks like what carries her;
#   - wax swells and sags: the heap (Spine02), the chest (Spine01) and the hips are scaled, evenly (a bone scaled
#     unevenly shears its children: the hat smears), and those three are keyed in every clip so the next one puts them
#     back. The Melt sinks the torso into the heap by moving Spine01 down, the heap swelling round it; the view
#     squashes the whole model flat on top (Units.ts, MELT_FLAT);
#   - the hat's crown (Hat, HatTip) lags behind every move of the head and flops after it.
#
# - idle (2.6 s): the wax breathes (the heap and the chest swell and sag out of step), a slow sway, the head tilting
#   as she watches, the hat's tip swinging, her fingers drumming one after another.
# - walk (1.1 s), run (0.62 s): the glide above; the run leans further and the lobes ooze further and faster.
# - hit (0.45 s): knocked back, the wax wobbling through the heap, the hat flopping.
# - drip (0.67 s, the drop at 0.45): the right hand drawn up beside her chest with the fingers pinched, then flicked
#   out ahead, the fingers snapping open as the drop leaves them.
# - hex (1.1 s, thrown at 0.55): the Hex Candle. The right hand reaches up to the candle on the right of her brim and
#   pinches its flame (0.25), draws it back past her head with the body twisted away (the telegraph through the
#   wind-up), and throws it overhand ahead, the hand opening. The Short Wick plays it too.
# - jinx (0.67 s, at 0.45): a jab of the left hand's pointing finger ahead, the other fingers curled.
# - seal (0.4 s, held): the Wax Seal's stance. Drawn up tall and still, hands brought together before her chest,
#   fingertips touching like a flame, the hat upright. Its last frame is held for the stance.
# - melt (0.4 s, held), rise (0.6 s): she slumps into her heap, the torso sinking into it as it swells, the arms laid
#   out over it, the head bowed and the hat lowered onto the wax; held while she is under. Rising, she bursts up out of
#   it taller than she stands, arms flung out and fingers splayed (the root that sets on whoever is near), and settles.
# - snuff (0.55 s): the Snuffer sent: the right hand swept out ahead, open, then the thumb and finger pinched shut as a
#   candle is snuffed.
# - effigy (0.9 s, raised at 0.55): both hands lifted high and wide, fingers hooked like a puppeteer's (the wind-up,
#   she cannot move), then thrust down ahead, fingers splayed, as the effigy rises before her.
# The ability clips set the hands by two-bone IK (ik(): the wrist at an offset from the shoulder, the elbow toward a
# pole), starting and ending on the stance's own hands. A hand's fingers are set by their curl (each finger's own,
# about its x, which wick_rig.py lays on the palm) and the fan's spread; the wrist by its flex toward the palm.

import math
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

FPS = 30
F, U, L = Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((1, 0, 0))
# How fast the walk and run travel at time scale 1, in m/s as drawn (characters.ts `gait`): her speed is 6.6 m/s, so
# the run plays at its own pace at full speed and a lobe oozes ahead about two metres a cycle.
GAIT = {"walk": 2.2, "run": 6.6}
FINGERS = ("Thumb", "Index", "Middle", "Ring")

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
    if delta.length < 1e-7:
        return
    bpy.context.view_layer.update()
    pb = rig.pose.bones[name]
    pb.matrix = Ai @ Matrix.Translation(delta) @ A @ pb.matrix


def local(name, axis, deg):
    """Turn a bone about one of its own axes ("X", "Y", "Z"), on top of what it has."""
    if abs(deg) < 1e-6:
        return
    pb = rig.pose.bones[name]
    pb.rotation_quaternion = pb.rotation_quaternion @ Quaternion(Vector({"X": (1, 0, 0), "Y": (0, 1, 0), "Z": (0, 0, 1)}[axis]), math.radians(deg))


def ik(side, off, pole):
    """Two-bone IK of an arm: the hand (its wrist) to the shoulder + `off` (meters, her frame), the elbow toward `pole`."""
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
    want = math.acos(max(-1.0, min(1.0, (a * a + b * b - d * d) / (2 * a * b))))
    turn(fore, n, math.degrees((-u).angle(v) - want))
    bpy.context.view_layer.update()
    q = (world_head(hand) - S).rotation_difference(T - S)
    turn(arm, q.axis, math.degrees(q.angle))
    bpy.context.view_layer.update()
    ax = (T - S).normalized()
    e = world_head(fore) - S
    e -= ax * e.dot(ax)
    w = pole - ax * pole.dot(ax)
    if e.length > 1e-6 and w.length > 1e-6:
        turn(arm, ax, math.degrees(e.angle(w)) * (1 if e.cross(w).dot(ax) > 0 else -1))


def at(x, f, z):
    """A vector in her frame by (her left, ahead, up)."""
    return Vector((x, -f, z))


def reset():
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix()


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def mix(v0, v1, s):
    """Between two values, two tuples, or two vectors (round the origin: the direction slerped, the length blended, so
    a hand going round the shoulder does not pass through it)."""
    if isinstance(v0, Vector) and v0.length > 1e-6 and v1.length > 1e-6:
        a, b = v0.normalized(), v1.normalized()
        return a.slerp(b, s, a.lerp(b, s)) * (v0.length + (v1.length - v0.length) * s)
    if isinstance(v0, tuple):
        return tuple(mix(x, y, s) for x, y in zip(v0, v1))
    return v0 + (v1 - v0) * s


def keyed(keys, t):
    """Smooth steps between (time, value) keys."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            return mix(v0, v1, smooth((t - t0) / (t1 - t0)))
    return keys[-1][1]


def cyc(keys, p):
    """A looping keyed curve: keys over 0..1 with the first repeated at 1."""
    return keyed(keys + [(1.0, keys[0][1])], p % 1.0)


S = math.sin
TAU = 2 * math.pi

# The stance's hands: each finger's curl (thumb, index, middle, ring), degrees at each of its three joints, and the
# fan's spread. A loose claw.
RELAXED = (12, 16, 16, 18)
POINT = (35, 0, 75, 85)  # the index straight, the rest curled in (the Jinx)
PINCH = (38, 42, 70, 80)  # thumb and index met (a flame pinched, a candle snuffed)
SPLAY = (-4, -6, -6, -6)  # flung wide open, a little bent back
HOOK = (20, 55, 55, 60)  # a puppeteer's hooks
FIST = (40, 70, 75, 80)
SHRUG = {"lift": 14, "reach": 8}


def hand(side, curl=RELAXED, spread=0.0, flex=0.0):
    """A hand's fingers and wrist: `curl` per finger (degrees at each joint, the tip joint a little less), the fan
    opened by `spread` degrees (the thumb twice as far), the wrist flexed toward the palm by `flex`."""
    local(side + "Hand", "X", flex)
    for name, c in zip(FINGERS, curl):
        for k in (1, 2, 3):
            local(f"{side}Hand{name}{k}", "X", c * (1.0, 1.0, 0.8)[k - 1])
    # Spread: the outer fingers turned away from the middle about the palm's normal (each base's own z).
    for name, k in (("Thumb", -2.0), ("Index", -1.0), ("Ring", 1.0)):
        local(f"{side}Hand{name}1", "Z", k * spread * (1 if side == "Left" else -1))


def shrug(side, sgn, off):
    """Turn `side`'s clavicle for an IK arm whose hand is at `off` from the shoulder: raised with the hand, drawn
    forward or back with it, so the shawl's shoulder goes with the arm."""
    d, d0 = off.normalized(), STANCE[side][0].normalized()
    el = math.degrees(math.asin(max(-1.0, min(1.0, d.z)))) - math.degrees(math.asin(d0.z))
    turn(side + "Shoulder", F, sgn * SHRUG["lift"] * smooth(el / 120))
    turn(side + "Shoulder", U, -sgn * SHRUG["reach"] * max(-1.0, min(1.0, -d.y + d0.y)))


STANCE = {}


def pose(p):
    """p: a dict of what to turn. Keys: hips_s, heap_s, chest_s (even scales of the hips, the heap and the chest),
    hips_z, hips_f (m), hips [(axis, deg)], heap [(axis, deg)] (Spine02, the upper heap), sink (m: the torso moved down
    into the heap), spine [(axis, deg)] shared by Spine01 and Spine, neck/head [(axis, deg)], hat [(axis, deg)] (the
    crown, its tip turned half as much again), lobe_l/lobe_r (ahead, out, m: a lobe of the puddle moved along the
    floor), arm_l/arm_r (raise, forward, elbow) degrees on top of the stance, or ik_l/ik_r (the hand's offset from the
    shoulder and the elbow's pole), hand_l/hand_r (curl, spread, flex)."""
    reset()
    rig.pose.bones["Hips"].scale = Vector((1, 1, 1)) * p.get("hips_s", 1.0)
    rig.pose.bones["Spine02"].scale = Vector((1, 1, 1)) * p.get("heap_s", 1.0)
    rig.pose.bones["Spine01"].scale = Vector((1, 1, 1)) * p.get("chest_s", 1.0)
    move("Hips", at(0, p.get("hips_f", 0), p.get("hips_z", 0)))
    for axis, d in p.get("hips", []):
        turn("Hips", axis, d)
    for axis, d in p.get("heap", []):
        turn("Spine02", axis, d)
    move("Spine01", at(0, 0, -p.get("sink", 0)))
    for axis, d in p.get("spine", []):
        for b in ("Spine01", "Spine"):
            turn(b, axis, d / 2)
    for axis, d in p.get("neck", []):
        turn("neck", axis, d)
    for axis, d in p.get("head", []):
        turn("Head", axis, d)
    for axis, d in p.get("hat", []):
        turn("Hat", axis, d)
        turn("HatTip", axis, d * 1.5)
    for side, sgn in (("Left", 1), ("Right", -1)):
        f, o = p.get("lobe_" + side[0].lower(), (0, 0))
        move(side + "UpLeg", at(sgn * o, f, 0))
    for side, sgn in (("Left", 1), ("Right", -1)):
        key = side[0].lower()
        if "ik_" + key in p:
            shrug(side, sgn, p["ik_" + key][0])
            ik(side, *p["ik_" + key])
        else:
            raise_, fwd, elbow = p.get("arm_" + key, (0, 0, 0))
            turn(side + "Arm", F, sgn * -(10 - raise_))
            turn(side + "Arm", U, -sgn * (16 + fwd))
            turn(side + "ForeArm", U, -sgn * (22 + elbow))
        curl, spread, flex = p.get("hand_" + key, (RELAXED, 0.0, 10.0))
        hand(side, curl, spread, flex)
    bpy.context.view_layer.update()


# ---------- locomotion and the flinch ----------


def idle(t):
    b = S(TAU * t)
    d = [12 * max(0.0, S(TAU * (2 * t - k * 0.12))) for k in range(4)]  # the fingers drum one after another
    return {
        "heap_s": 1 + 0.018 * b,
        "chest_s": 1 + 0.02 * S(TAU * t + 1.4),
        "hips": [(F, 1.5 * S(TAU * t + 0.8))],
        "heap": [(F, -1.5 * S(TAU * t + 0.8)), (L, 1.2 * b)],
        "spine": [(L, -2.5 * b), (U, 4 * S(TAU * t - 0.5))],
        "neck": [(F, 4 * S(TAU * t - 0.9))],
        "head": [(U, 6 * S(TAU * t)), (F, 3 * S(TAU * t - 1.3))],
        "hat": [(F, -4 * S(TAU * t - 1.6)), (L, 2 * S(TAU * t - 2.0))],
        "lobe_l": (0.03 * S(TAU * t), 0.02 * S(TAU * t + 1)),
        "lobe_r": (0.03 * S(TAU * t + 2.2), 0.02 * S(TAU * t + 3)),
        "arm_l": (3 * b, 2 * S(TAU * t + 1), 4 * b),
        "arm_r": (2.5 * b, 2 * S(TAU * t + 2), 3 * b),
        "hand_l": (tuple(c + x for c, x in zip(RELAXED, d)), 4 * b, 10),
        "hand_r": (tuple(c + x for c, x in zip(RELAXED, reversed(d))), 4 * b, 10),
    }


def glide(t, lean, ooze, sway, bob):
    """A glide cycle: the heap leans into the way she goes; the left lobe oozes ahead in the first half while the
    right is drawn in, then the other way; the body rolls a little onto the lobe that is ahead and the hat trails."""
    w = S(TAU * t)  # +: the left lobe ahead
    return {
        "hips_z": bob * (0.5 + 0.5 * math.cos(2 * TAU * t)),
        "hips_s": 1 + 0.015 * math.cos(2 * TAU * t),
        "hips": [(F, sway * w), (L, 0.3 * lean)],
        "heap": [(L, 0.7 * lean + 2 * math.cos(2 * TAU * t)), (U, -4 * w)],
        "spine": [(L, 0.3 * lean), (U, 6 * w), (F, -0.6 * sway * w)],
        "neck": [(L, -0.5 * lean)],
        "head": [(L, -0.3 * lean), (U, -3 * w)],
        "hat": [(L, -0.9 * lean - 5 * math.cos(2 * TAU * t - 0.8)), (F, 4 * w)],
        "lobe_l": (ooze * w, 0.02 * abs(w)),
        "lobe_r": (-ooze * w, 0.02 * abs(w)),
        # The arms held out a little behind, as a gliding thing trails them, swinging against the lobes.
        "arm_l": (6, -10 - 8 * w, 10),
        "arm_r": (6, -10 + 8 * w, 10),
        "hand_l": (tuple(c + 8 for c in RELAXED), 0, 15),
        "hand_r": (tuple(c + 8 for c in RELAXED), 0, 15),
    }


def walk(t):
    return glide(t, lean=8, ooze=0.11, sway=3, bob=0.02)


def run(t):
    return glide(t, lean=16, ooze=0.17, sway=4, bob=0.03)


def hit(t):
    j = keyed([(0, 0), (0.12, 1), (0.45, 0.45), (1, 0)], t)
    wob = S(TAU * 2 * (t - 0.1)) * (1 - t) if t > 0.1 else 0
    return {
        "heap_s": 1 - 0.04 * j + 0.03 * wob,
        "chest_s": 1 + 0.03 * wob,
        "heap": [(L, -6 * j)],
        "spine": [(L, -16 * j), (F, 5 * j)],
        "neck": [(L, -10 * j), (U, -10 * j + 4 * wob)],
        "head": [(L, -8 * j), (F, -6 * j)],
        "hat": [(L, 14 * j - 8 * wob)],
        "arm_l": (20 * j, -10 * j, -8 * j),
        "arm_r": (16 * j, -8 * j, -6 * j),
        "hand_l": (mix(RELAXED, SPLAY, j), 10 * j, 10 - 20 * j),
        "hand_r": (mix(RELAXED, SPLAY, j), 10 * j, 10 - 20 * j),
    }


# ---------- ability clips (IK arms) ----------
pose({})
for _side in ("Left", "Right"):
    _s, _e, _h = world_head(_side + "Arm"), world_head(_side + "ForeArm"), world_head(_side + "Hand")
    STANCE[_side] = (_h - _s, (_e - (_s + _h) / 2).normalized())
SR, SL = STANCE["Right"], STANCE["Left"]
OUT_R, OUT_L = at(-1, -0.2, -0.5).normalized(), at(1, -0.2, -0.5).normalized()  # elbows out, a little back, down
UP_R = at(-1, 0.2, 0.3).normalized()  # the right elbow raised out (a hand by the head)
BACK_R = at(-0.5, -0.8, -0.3).normalized()  # the right elbow back (an overhand throw)
REST = (RELAXED, 0.0, 10.0)
print(f"[wick] stance: right hand {SR[0].x:+.2f} {-SR[0].y:+.2f} {SR[0].z:+.2f} m from the shoulder (left, ahead, up)")

DRIP_STRIKE = 0.45


def drip(t):
    """Drip: the right hand drawn up beside her chest, fingers pinched round the drop (to 0.3), then flicked out ahead
    and a little across, the fingers snapping open at the strike, the wrist whipping; back to the stance."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    s = DRIP_STRIKE
    yaw = k([(0, 0), (0.3, -14), (s, 10), (0.65, 8), (1, 0)])
    return {
        "spine": [(U, yaw), (L, k([(0, 0), (0.3, -3), (s, 6), (1, 0)]))],
        "neck": [(U, -0.5 * yaw)],
        "hat": [(U, -0.4 * yaw)],
        "ik_r": (
            k([(0, SR[0]), (0.3, at(0.06, 0.08, -0.08)), (s, at(0.05, 0.36, -0.06)), (0.65, at(0.03, 0.34, -0.08)), (1, SR[0])]),
            k([(0, SR[1]), (0.2, OUT_R), (0.8, OUT_R), (1, SR[1])]).normalized(),
        ),
        "hand_r": k([(0, REST), (0.3, (PINCH, 0.0, 30.0)), (s - 0.04, (PINCH, 0.0, 20.0)), (s + 0.04, (SPLAY, 14.0, -25.0)),
                     (0.7, (SPLAY, 10.0, -10.0)), (1, REST)]),
    }


HEX_STRIKE = 0.55


def hex_(t):
    """Hex Candle: the right hand reaches up to the candle on the right of her brim and pinches its flame (0.25), then
    draws it back past her head with the body twisted away and reared (the telegraph, through 0.45), and throws it
    overhand ahead at the strike, the hand opening; a short follow-through and back."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    s = HEX_STRIKE
    yaw = k([(0, 0), (0.25, 6), (0.45, -26), (s, 16), (0.7, 12), (1, 0)])
    bow = k([(0, 0), (0.25, -4), (0.45, -12), (s, 10), (0.7, 8), (1, 0)])
    candle = at(-0.02, 0.1, 0.36)  # the brim's right candle, from the right shoulder
    return {
        "heap": [(L, 0.3 * bow)],
        "spine": [(U, yaw), (L, bow)],
        "neck": [(U, -0.5 * yaw), (L, -0.4 * bow)],
        "hat": [(U, -0.6 * yaw), (L, -0.7 * bow)],
        "ik_r": (
            k([(0, SR[0]), (0.25, candle), (0.45, at(-0.1, -0.16, 0.3)), (s, at(0.0, 0.4, 0.08)), (0.7, at(0.04, 0.36, -0.06)), (1, SR[0])]),
            k([(0, SR[1]), (0.15, UP_R), (0.45, BACK_R), (s, OUT_R), (1, SR[1])]).normalized(),
        ),
        # The free hand held out toward the mark through the wind-up.
        "ik_l": (
            k([(0, SL[0]), (0.3, at(0.14, 0.3, -0.1)), (0.45, at(0.12, 0.34, -0.06)), (s, at(0.2, 0.06, -0.24)), (1, SL[0])]),
            k([(0, SL[1]), (0.3, OUT_L), (1, SL[1])]).normalized(),
        ),
        "hand_r": k([(0, REST), (0.2, (SPLAY, 6.0, 0.0)), (0.27, (PINCH, 0.0, 10.0)), (s - 0.03, (PINCH, 0.0, 30.0)),
                     (s + 0.04, (SPLAY, 16.0, -20.0)), (0.75, (SPLAY, 10.0, -5.0)), (1, REST)]),
        "hand_l": k([(0, REST), (0.3, (HOOK, 8.0, 0.0)), (0.6, (HOOK, 8.0, 0.0)), (1, REST)]),
    }


JINX_STRIKE = 0.45


def jinx(t):
    """Jinx: the left hand drawn in by her shoulder, its finger cocked, then jabbed out ahead pointing at the mark at
    the strike, the body turned behind it; held a beat and back."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    s = JINX_STRIKE
    yaw = k([(0, 0), (0.3, 16), (s, -12), (0.7, -10), (1, 0)])
    return {
        "spine": [(U, yaw), (L, k([(0, 0), (0.3, -4), (s, 7), (1, 0)]))],
        "neck": [(U, -0.6 * yaw)],
        "hat": [(U, -0.4 * yaw), (L, k([(0, 0), (s, 8), (1, 0)]))],
        "ik_l": (
            k([(0, SL[0]), (0.3, at(0.06, 0.04, 0.02)), (s, at(-0.04, 0.42, 0.0)), (0.7, at(-0.03, 0.4, -0.02)), (1, SL[0])]),
            k([(0, SL[1]), (0.2, OUT_L), (0.8, OUT_L), (1, SL[1])]).normalized(),
        ),
        "hand_l": k([(0, REST), (0.3, (POINT, 0.0, 25.0)), (s, (POINT, 0.0, -10.0)), (0.7, (POINT, 0.0, -10.0)), (1, REST)]),
    }


def seal(t):
    """Wax Seal: drawn up tall and still, both hands brought together before her chest with the fingertips touching,
    pointing up like a flame, the hat upright. The clip is the way into the stance; its last frame is held."""
    s = smooth(t)
    return {
        "heap_s": 1 + 0.03 * s,
        "chest_s": 1 + 0.03 * s,
        "hips_z": 0.04 * s,
        "spine": [(L, -5 * s)],
        "neck": [(L, -3 * s)],
        "hat": [(L, 6 * s)],
        "ik_r": (mix(SR[0], at(0.27, 0.2, 0.02), s), mix(SR[1], OUT_R, s).normalized()),
        "ik_l": (mix(SL[0], at(-0.27, 0.2, 0.02), s), mix(SL[1], OUT_L, s).normalized()),
        "hand_r": mix(REST, ((6, 6, 6, 6), -4.0, -60.0), s),
        "hand_l": mix(REST, ((6, 6, 6, 6), -4.0, -60.0), s),
    }


MELTED = {
    "sink": 0.42,
    "heap_s": 1.22,
    "chest_s": 0.85,
    "hips_z": -0.03,
    "spine": [(L, 26)],
    "neck": [(L, 14)],
    "head": [(L, 10)],
    "hat": [(L, -12)],
    "lobe_l": (0.06, 0.14),
    "lobe_r": (0.06, 0.14),
    # The arms laid out over the heap, out and down.
    "ik_l": (at(0.36, 0.14, -0.3), at(0, 0, 1)),
    "ik_r": (at(-0.36, 0.14, -0.3), at(0, 0, 1)),
    "hand_l": (SPLAY, 14.0, -30.0),
    "hand_r": (SPLAY, 14.0, -30.0),
}


def blend(p0, p1, s):
    """Two pose dicts mixed key by key (a list of turns mixed by angle, axis by axis)."""
    outp = {}
    for key in set(p0) | set(p1):
        a, b = p0.get(key), p1.get(key)
        if isinstance(a, list) or isinstance(b, list):
            turns = {}
            for axis, d in a or []:
                turns.setdefault(tuple(axis), [0, 0])[0] += d
            for axis, d in b or []:
                turns.setdefault(tuple(axis), [0, 0])[1] += d
            outp[key] = [(Vector(ax), x + (y - x) * s) for ax, (x, y) in turns.items()]
        elif key in ("ik_l", "ik_r"):
            side = "Left" if key == "ik_l" else "Right"
            a = a or STANCE[side]
            b = b or STANCE[side]
            outp[key] = (mix(a[0], b[0], s), mix(a[1], b[1], s).normalized())
        elif key in ("hand_l", "hand_r"):
            outp[key] = mix(a or REST, b or REST, s)
        else:
            neutral = 1.0 if key.endswith("_s") else ((0, 0) if key.startswith("lobe") else 0.0)
            outp[key] = mix(a if a is not None else neutral, b if b is not None else neutral, s)
    return outp


def melt(t):
    """Melt: slumped into her heap over the clip (an overshoot of the slump and back), held there."""
    return blend({}, MELTED, keyed([(0, 0), (0.75, 1.06), (1, 1)], t))


def rise(t):
    """Rising out of the Melt: bursting up taller than she stands, arms flung out and up with the fingers splayed, the
    hat jolted up (0.3); then settling into the stance."""
    up = {
        "heap_s": 0.94,
        "chest_s": 1.06,
        "hips_z": 0.08,
        "spine": [(L, -10)],
        "neck": [(L, -6)],
        "hat": [(L, 14)],
        "lobe_l": (0.04, 0.12),
        "lobe_r": (0.04, 0.12),
        "ik_l": (at(0.3, 0.1, 0.2), at(1, -0.2, -0.3).normalized()),
        "ik_r": (at(-0.3, 0.1, 0.2), at(-1, -0.2, -0.3).normalized()),
        "hand_l": (SPLAY, 18.0, -30.0),
        "hand_r": (SPLAY, 18.0, -30.0),
    }
    if t < 0.3:
        return blend(MELTED, up, smooth(t / 0.3))
    return blend(up, {}, smooth((t - 0.3) / 0.7))


def snuff(t):
    """The Snuffer sent: the right hand swept out ahead and open toward where it flies (0.45), then the thumb and finger
    pinched shut as a candle is snuffed; back to the stance."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    yaw = k([(0, 0), (0.2, -10), (0.45, 12), (0.7, 8), (1, 0)])
    return {
        "spine": [(U, yaw), (L, k([(0, 0), (0.45, 6), (1, 0)]))],
        "neck": [(U, -0.5 * yaw)],
        "hat": [(U, -0.5 * yaw)],
        "ik_r": (
            k([(0, SR[0]), (0.2, at(-0.1, 0.12, 0.02)), (0.45, at(0.02, 0.42, 0.06)), (0.75, at(0.02, 0.4, 0.04)), (1, SR[0])]),
            k([(0, SR[1]), (0.2, OUT_R), (0.8, OUT_R), (1, SR[1])]).normalized(),
        ),
        "hand_r": k([(0, REST), (0.45, (SPLAY, 12.0, -10.0)), (0.6, (PINCH, 0.0, 10.0)), (0.8, (PINCH, 0.0, 10.0)), (1, REST)]),
    }


EFFIGY_STRIKE = 0.55


def effigy(t):
    """Effigy: both hands lifted high and wide with the fingers hooked like a puppeteer's on its strings, the body
    reared (the wind-up), then thrust down ahead with the fingers splayed as the effigy rises before her, bowing into
    it; held a beat and back."""
    k = lambda keys: keyed(keys, t)  # noqa: E731
    s = EFFIGY_STRIKE
    bow = k([(0, 0), (0.4, -12), (s, 16), (0.75, 12), (1, 0)])
    hr = k([(0, SR[0]), (0.4, at(-0.24, 0.1, 0.3)), (s, at(-0.1, 0.4, -0.1)), (0.75, at(-0.1, 0.38, -0.12)), (1, SR[0])])
    hl = k([(0, SL[0]), (0.4, at(0.24, 0.1, 0.3)), (s, at(0.1, 0.4, -0.1)), (0.75, at(0.1, 0.38, -0.12)), (1, SL[0])])
    fingers = k([(0, REST), (0.4, (HOOK, 10.0, 20.0)), (s - 0.03, (HOOK, 10.0, 20.0)), (s + 0.03, (SPLAY, 18.0, -30.0)),
                 (0.8, (SPLAY, 14.0, -20.0)), (1, REST)])
    return {
        "heap_s": k([(0, 1.0), (0.4, 1.03), (s, 0.97), (1, 1.0)]),
        "heap": [(L, 0.3 * bow)],
        "spine": [(L, bow)],
        "neck": [(L, -0.4 * bow)],
        "hat": [(L, -0.8 * bow)],
        "ik_r": (hr, k([(0, SR[1]), (0.3, OUT_R), (1, SR[1])]).normalized()),
        "ik_l": (hl, k([(0, SL[1]), (0.3, OUT_L), (1, SL[1])]).normalized()),
        "hand_r": fingers,
        "hand_l": fingers,
    }


CLIPS = {
    "idle": (idle, 2.6, True),
    "walk": (walk, 1.1, True),
    "run": (run, 0.62, True),
    "hit": (hit, 0.45, False),
    "drip": (drip, 0.3 / DRIP_STRIKE, False),
    "hex": (hex_, 0.6 / HEX_STRIKE, False),
    "jinx": (jinx, 0.3 / JINX_STRIKE, False),
    "seal": (seal, 0.4, False),
    "melt": (melt, 0.4, False),
    "rise": (rise, 0.6, False),
    "snuff": (snuff, 0.55, False),
    "effigy": (effigy, 0.5 / EFFIGY_STRIKE, False),
}

# Bones whose scale a clip sets: keyed in every clip, so a clip that does not set it puts it back.
SCALED = ("Hips", "Spine02", "Spine01")

rig.animation_data_create()
for name, (fn, length, loop) in CLIPS.items():
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    n = max(2, round(length * FPS))
    last = {}
    kq = []
    for f in range(n + 1):
        t = (f % n) / n if loop else f / n
        pose(fn(t))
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
    jump = max((math.degrees(kq[i][b].rotation_difference(kq[i + 1][b]).angle), b, i) for i in range(n) for b in kq[0])
    print(f"[wick] {name}: {n} frames; largest turn between keys {jump[0]:.0f} deg ({jump[1]}, key {jump[2]})")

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
print(f"[wick] gait (set, not measured: she glides): walk {GAIT['walk']}, run {GAIT['run']} m/s")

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
print(f"[wick] wrote {out}")
