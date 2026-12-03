# Keys clips by hand on a built, rigged champion and adds them to its file (replacing any of the same name); drops
# the clips the game no longer plays on it (`drop`).
#
#   blender -b --factory-startup --python tools/blender/key_clips.py -- <champion> <in.glb> <out.glb>
#
# The input is an unpacked build (Blender's importer reads no meshopt, ADR 0039): for a body remade in Tripo, the
# output of retarget_clips.py. Pack the result with `pnpm models:pack`.
#
# A clip is a few key poses at 24 fps, each built on a base pose (the first frame of a clip in the file, so the clip
# leaves and returns to the stance the game blends from) by turning bones in the character's own frame:
#   F ahead, U up, O out to the side of the limb (left for the left arm, right for the right), and for the body S, the
#   character's left. Directions are mixes of these, e.g. {"F": 1, "O": 0.25}.
# Per pose, per side ("both" mirrors a limb onto the other side), in this order:
#   square share of the turn that brings the chest (and the head) round to face ahead, from a stance that stands
#          half-turned, so both arms leave from square shoulders;
#   lean   [(axis, degrees)] turns of Spine02, Spine01, Spine (shared out evenly), about S (+ bows forward) or U;
#   clav   degrees: the shoulder turned about U, + forward (the shoulders come round ahead when he pushes);
#   arm, forearm   a direction the bone points along;
#   hand   (fingers' direction, palm's direction): the palm is laid square to the fingers;
#   spread degrees the fingers fan apart in the palm's plane, and curl degrees each finger joint bends into the palm.
# Bones a pose does not name keep the base pose (the legs stay planted in the stance).
import math
import re
import sys

import bpy
from mathutils import Matrix, Vector

CLIPS = {
    "quill": {
        # The retargeted clips no ability of his plays any more: the one-handed throw the spray was, the back jump,
        # the trap's throw down (characters.ts).
        "drop": ["shot", "hop", "trap"],
        "clips": {
            # Quill Spray, both paws (the fan leaves the middle of him): the paws drawn in to the chest, palms out,
            # elbows back; then shoved out ahead together, arms straight and a little apart (the fan's two edges),
            # palms open ahead and the fingers spread; held a moment and back to the stance. The chest squares up from
            # the half-turned stance so both arms leave alike. The shove lands on frame 8 of 19: `strike` 0.42 in
            # characters.ts, where the client fits it to the 0.3 s wind-up.
            "spray": {
                "base": "idle",
                "keys": [(0, "base"), (5, "gather"), (8, "shove"), (11, "shove_hold"), (19, "base")],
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
                },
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


def vec(d, side):
    o = S if side == "Left" else -S
    return (F * d.get("F", 0) + U * d.get("U", 0) + o * d.get("O", 0)).normalized()


def world(n):
    return MW @ P[n].matrix


def turn(n, R):
    """Turns pose bone n by the world rotation R (3x3) about its head."""
    w = world(n)
    head = w.translation
    m = Matrix.Translation(head) @ R.to_4x4() @ Matrix.Translation(-head) @ w
    P[n].matrix = MWi @ m
    bpy.context.view_layer.update()


def aim(n, d):
    y = (world(n).to_3x3() @ Vector((0, 1, 0))).normalized()
    turn(n, y.rotation_difference(d).to_matrix())


def palm(side):
    h = MW @ P[side + "Hand"].head
    i = MW @ P[side + "HandIndex1"].head
    p = MW @ P[side + "HandPinky1"].head
    n = (i - h).cross(p - h).normalized()
    # The cross of index and pinky points out of the back of the left hand and the palm of the right.
    return -n if side == "Left" else n


def frame(a, b):
    """An orthonormal basis (columns) with a first and b laid square to it."""
    a = a.normalized()
    b = (b - a * a.dot(b)).normalized()
    return Matrix((a, b, a.cross(b))).transposed()


def set_hand(side, fingers, palm_dir):
    n = side + "Hand"
    y = (world(n).to_3x3() @ Vector((0, 1, 0))).normalized()
    cur = frame(y, palm(side))
    tgt = frame(fingers, palm_dir)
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
                y = (world(b).to_3x3() @ Vector((0, 1, 0))).normalized()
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
    line = MW @ P["LeftArm"].head - MW @ P["RightArm"].head
    a = flat_angle(line, S) * k
    for b in ("Spine02", "Spine01", "Spine"):
        turn(b, Matrix.Rotation(a / 3, 3, U))
    look = MW @ P["headfront"].head - MW @ P["Head"].head
    turn("neck", Matrix.Rotation(flat_angle(look, F) * k, 3, U))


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
    if pose.get("square"):
        square(pose["square"])
    for axis, deg in pose.get("lean", []):
        ax = S if axis == "S" else U
        for b in ("Spine02", "Spine01", "Spine"):
            turn(b, Matrix.Rotation(math.radians(-deg / 3 if axis == "S" else deg / 3), 3, ax))
    for side in ("Left", "Right"):
        if "clav" in pose:
            turn(side + "Shoulder", Matrix.Rotation(math.radians(pose["clav"] if side == "Right" else -pose["clav"]), 3, U))
        if "arm" in pose:
            aim(side + "Arm", vec(pose["arm"], side))
        if "forearm" in pose:
            aim(side + "ForeArm", vec(pose["forearm"], side))
        if "hand" in pose:
            fd, pd = pose["hand"]
            set_hand(side, vec(fd, side), vec(pd, side))
        if "spread" in pose or "curl" in pose:
            fingers(side, pose.get("spread", 0), pose.get("curl", 0))


for name in cfg.get("drop", []):
    bpy.data.actions.remove(actions.pop(name))
for name, clip in cfg["clips"].items():
    basis = base_pose(clip["base"])
    if name in actions:
        bpy.data.actions.remove(actions.pop(name))
    act = bpy.data.actions.new(name)
    arm.animation_data.action = act
    prev = {}
    for f, key in clip["keys"]:
        apply(basis, None if key == "base" else clip["poses"][key])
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
