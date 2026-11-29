# Rigs and animates Grakk's Hound (ADR 0008): Meshy only auto-rigs humanoids, so the four-legged companion gets a
# skeleton and clips made here.
#
#   blender -b --factory-startup --python tools/blender/hound_rig.py -- <output.glb>
#
# Input: art-source/characters/hound/meshy.glb (the image-to-3D mesh, facing +Z). The mesh is normalised to the
# space the bone positions below are given in: feet centred at the origin, 1 tall to the ear tips, and (measure space)
# x to the hound's left, y up, z forward, read off ortho_views.py's side view. Weights go to the nearest bone segment
# (legs only on their own side), and the clips are keyed pose by pose from the gait functions below, so nothing is
# hand-painted and a re-run rebuilds everything.
#
# Clips (24 fps): idle, walk (trot), run (gallop), bite, pounce (the leap onto a target), hit. The walk and run
# speeds at time scale 1 (in game m/s) are printed for characters.ts.

import math
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

SRC = "art-source/characters/hound/meshy.glb"
HEIGHT = 1.3  # ear tips in game meters; the placeholder's head sat at about 1.2
TEXTURE = 1024
FPS = 24
LEG_X = 0.065

out = sys.argv[sys.argv.index("--") + 1 :][0]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS


def M(x, y, z):
    """Measure space (x left, y up, z forward) to Blender (x, -forward, up)."""
    return Vector((x, -z, y))


# ---------- mesh ----------

bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in scene.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
if len(meshes) > 1:
    bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
for o in list(scene.objects):
    if o is not body:
        bpy.data.objects.remove(o)
me = body.data
zs = [v.co.z for v in me.vertices]
lo, hi = min(zs), max(zs)
k = 1.0 / (hi - lo)
feet = [v.co for v in me.vertices if v.co.z < lo + (hi - lo) * 0.1]
cx = sum(c.x for c in feet) / len(feet)
cy = sum(c.y for c in feet) / len(feet)
me.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-cx, -cy, -lo)))
me.update()

# ---------- skeleton ----------
# name: (head, tail, parent), in measure space.

BONES = {
    "Pelvis": ((0, 0.66, -0.30), (0, 0.70, -0.05), None),
    "Chest": ((0, 0.70, -0.05), (0, 0.68, 0.25), "Pelvis"),
    "Neck": ((0, 0.66, 0.27), (0, 0.80, 0.45), "Chest"),
    "Head": ((0, 0.80, 0.45), (0, 0.80, 0.67), "Neck"),
    "Tail1": ((0, 0.70, -0.34), (0, 0.71, -0.58), "Pelvis"),
    "Tail2": ((0, 0.71, -0.58), (0, 0.72, -0.86), "Tail1"),
}
for side, sx in (("L", 1), ("R", -1)):
    x = sx * LEG_X
    BONES.update(
        {
            f"FrontUpper.{side}": ((x, 0.55, 0.27), (x, 0.37, 0.26), "Chest"),
            f"FrontLower.{side}": ((x, 0.37, 0.26), (x, 0.12, 0.25), f"FrontUpper.{side}"),
            f"FrontPaw.{side}": ((x, 0.12, 0.25), (x, 0.02, 0.29), f"FrontLower.{side}"),
            f"HindUpper.{side}": ((x, 0.58, -0.33), (x, 0.40, -0.25), "Pelvis"),
            f"HindLower.{side}": ((x, 0.40, -0.25), (x, 0.18, -0.40), f"HindUpper.{side}"),
            f"HindPaw.{side}": ((x, 0.18, -0.40), (x, 0.02, -0.37), f"HindLower.{side}"),
        }
    )

arm_data = bpy.data.armatures.new("HoundRig")
rig = bpy.data.objects.new("HoundRig", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, (h, t, parent) in BONES.items():
    eb = arm_data.edit_bones.new(name)
    eb.head, eb.tail = M(*h), M(*t)
    eb.roll = 0
for name, (_, _, parent) in BONES.items():
    if parent:
        eb = arm_data.edit_bones[name]
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = (eb.head - eb.parent.tail).length < 1e-4
bpy.ops.object.mode_set(mode="OBJECT")

# ---------- weights ----------
# Each vertex goes to its nearest bones by distance to the segment (1/d⁶, the two nearest), so joints blend over a
# short span; a leg bone takes only vertices on its own side of the body.


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


segs = {n: (M(*h), M(*t)) for n, (h, t, _) in BONES.items()}
groups = {n: body.vertex_groups.new(name=n) for n in BONES}
for v in me.vertices:
    p = v.co
    cands = []
    for n, (a, b) in segs.items():
        if n.endswith(".L") and p.x < -0.005 or n.endswith(".R") and p.x > 0.005:
            continue
        cands.append((seg_dist(p, a, b), n))
    cands.sort()
    best = cands[:2]
    ws = [1.0 / (d**6 + 1e-9) for d, _ in best]
    total = sum(ws)
    for (d, n), w in zip(best, ws):
        groups[n].add([v.index], w / total, "REPLACE")
body.parent = rig
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = rig

# ---------- materials ----------
# Only the colour texture is used (the client draws characters in its own cel look).

for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    for node in mat.node_tree.nodes:
        if node.type != "BSDF_PRINCIPLED":
            continue
        for inp in node.inputs:
            if inp.name not in ("Base Color", "Alpha"):
                for link in list(inp.links):
                    mat.node_tree.links.remove(link)
        node.inputs["Metallic"].default_value = 0.0

# ---------- poses ----------
# A pose is {bone: [(axis, degrees), ...]} plus an optional body lift; axes are in armature space: PITCH is the
# side-to-side axis (+ tips a leg's foot forward, lifts a head), YAW is up (+ turns toward the hound's left).

PITCH = Vector((-1, 0, 0))
YAW = Vector((0, 0, 1))
ROLL = Vector((0, -1, 0))
rest = {b.name: b.matrix_local.to_quaternion() for b in arm_data.bones}


def local(bone, turns):
    q = Quaternion()
    for axis, deg in turns:
        q = Quaternion(axis, math.radians(deg)) @ q
    b = rest[bone]
    return b.inverted() @ q @ b


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def leg(phase, stance, swing, lift, front):
    """Upper and lower angles of one leg at `phase` (0..1): on the ground for the first `stance` of the cycle, swept
    from +swing (reached forward) to -swing, then lifted (the lower leg folds by `lift`) and carried forward again."""
    p = phase % 1.0
    if p < stance:
        up = swing * (1 - 2 * p / stance)
        low = 0.0
    else:
        s = (p - stance) / (1 - stance)
        up = -swing + 2 * swing * smooth(s)
        low = -lift * math.sin(math.pi * s)
    # A hind leg folds at the hock the other way, and its thigh leads the shin.
    return (up, low) if front else (up * 0.8, -low * 0.7)


def legs_pose(pose, phases, stance, swing, lift):
    for name, ph in phases.items():
        front = name.startswith("F")
        up, low = leg(ph, stance, swing, lift, front)
        side = name[-1]
        part = "Front" if front else "Hind"
        pose[f"{part}Upper.{side}"] = pose.get(f"{part}Upper.{side}", []) + [(PITCH, up)]
        pose[f"{part}Lower.{side}"] = pose.get(f"{part}Lower.{side}", []) + [(PITCH, low)]
        pose[f"{part}Paw.{side}"] = pose.get(f"{part}Paw.{side}", []) + [(PITCH, -low * 0.5)]


def walk(t):
    """Trot: diagonal pairs together, half a cycle apart."""
    pose = {}
    legs_pose(pose, {"FL": t, "HR": t, "FR": t + 0.5, "HL": t + 0.5}, 0.5, WALK_SWING, 34)
    pose["Neck"] = [(PITCH, -4 + 2 * math.sin(4 * math.pi * t))]
    pose["Tail1"] = [(YAW, 12 * math.sin(2 * math.pi * t)), (PITCH, 6)]
    pose["Tail2"] = [(YAW, 14 * math.sin(2 * math.pi * t - 1))]
    pose["Chest"] = [(ROLL, 2 * math.sin(2 * math.pi * t))]
    return pose, 0.012 * math.cos(4 * math.pi * t)


def run(t):
    """Gallop: the forelegs land one after the other, then the hind legs half a cycle later; the back curls as the
    hind legs reach under and stretches as the forelegs reach out."""
    pose = {}
    legs_pose(pose, {"FL": t, "FR": t + 0.1, "HL": t + 0.5, "HR": t + 0.6}, RUN_STANCE, RUN_SWING, 60)
    flex = math.sin(2 * math.pi * (t - 0.3))
    pose["Pelvis"] = [(PITCH, -6 * flex)]
    pose["Chest"] = [(PITCH, 8 * flex)]
    pose["Neck"] = [(PITCH, -12 - 6 * flex)]
    pose["Head"] = [(PITCH, 6 * flex)]
    pose["Tail1"] = [(PITCH, 10 + 8 * flex)]
    pose["Tail2"] = [(PITCH, -6 * flex)]
    return pose, 0.03 * math.sin(2 * math.pi * (t - 0.15))


def idle(t):
    w = math.sin(2 * math.pi * t * 2)
    pose = {
        "Neck": [(YAW, 9 * math.sin(2 * math.pi * t)), (PITCH, 2 * math.sin(2 * math.pi * t * 2))],
        "Head": [(ROLL, 4 * math.sin(2 * math.pi * t))],
        "Chest": [(PITCH, 1.5 * w)],
        "Tail1": [(YAW, 18 * math.sin(2 * math.pi * t * 3)), (PITCH, 8)],
        "Tail2": [(YAW, 20 * math.sin(2 * math.pi * t * 3 - 1.2))],
    }
    return pose, 0.004 * w


def keyed(keys, t):
    """Value at t from [(t, value), ...], eased between keys."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0))
    return keys[-1][1]


def bite(t):
    """Draws the head back, snaps it forward and down, shakes, lets go."""
    neck = keyed([(0, 0), (0.2, 16), (0.38, -26), (0.7, -22), (1, 0)], t)
    shake = 12 * math.sin(2 * math.pi * 3 * max(0.0, t - 0.4)) * (1 - smooth((t - 0.4) / 0.6)) if t > 0.4 else 0
    lean = keyed([(0, 0), (0.2, -4), (0.38, 8), (0.7, 6), (1, 0)], t)
    pose = {
        "Neck": [(PITCH, neck), (YAW, shake)],
        "Head": [(PITCH, -neck * 0.3)],
        "Chest": [(PITCH, -lean)],
        "FrontUpper.L": [(PITCH, lean * 1.5)],
        "FrontUpper.R": [(PITCH, lean * 1.5)],
        "Tail1": [(PITCH, 14)],
    }
    return pose, -0.02 * smooth(t / 0.38) * (1 - smooth((t - 0.7) / 0.3))


def pounce(t):
    """Crouch, spring with the forelegs out and the hind legs thrown back, land on the target, settle."""
    crouch = keyed([(0, 0), (0.2, 1), (0.32, 0), (1, 0)], t)
    fly = keyed([(0, 0), (0.22, 0), (0.42, 1), (0.62, 0.3), (0.75, 0), (1, 0)], t)
    land = keyed([(0, 0), (0.55, 0), (0.7, 1), (1, 0)], t)
    pose = {
        "Pelvis": [(PITCH, 16 * fly - 6 * land)],
        "Chest": [(PITCH, -6 * crouch + 4 * fly - 8 * land)],
        "Neck": [(PITCH, -10 * crouch + 10 * fly - 20 * land)],
        "Tail1": [(PITCH, 20 * fly)],
    }
    for s in "LR":
        pose[f"FrontUpper.{s}"] = [(PITCH, 50 * fly - 25 * crouch + 15 * land)]
        pose[f"FrontLower.{s}"] = [(PITCH, -30 * crouch - 20 * fly)]
        pose[f"HindUpper.{s}"] = [(PITCH, -45 * fly + 20 * crouch)]
        pose[f"HindLower.{s}"] = [(PITCH, 30 * crouch - 10 * fly)]
    return pose, 0.28 * fly - 0.1 * crouch - 0.05 * land


def hit(t):
    j = keyed([(0, 0), (0.25, 1), (1, 0)], t)
    pose = {
        "Neck": [(PITCH, 18 * j), (YAW, -14 * j)],
        "Chest": [(ROLL, 6 * j)],
        "Tail1": [(PITCH, -16 * j)],
    }
    return pose, -0.02 * j


WALK_SWING, WALK_T = 22, 0.6
RUN_SWING, RUN_T, RUN_STANCE = 38, 0.4, 0.4
CLIPS = {
    "idle": (idle, 2.0, True),
    "walk": (walk, WALK_T, True),
    "run": (run, RUN_T, True),
    "bite": (bite, 0.5, False),
    "pounce": (pounce, 0.75, False),
    "hit": (hit, 0.35, False),
}

# ---------- clips ----------

rig.animation_data_create()
pelvis_rest = rest["Pelvis"]
for name, (fn, length, loop) in CLIPS.items():
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    n = max(2, round(length * FPS))
    for f in range(n + 1):
        t = (f / n) if not loop else (f % n) / n
        pose, lift = fn(t)
        for pb in rig.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = local(pb.name, pose.get(pb.name, []))
            pb.keyframe_insert("rotation_quaternion", frame=f)
        root = rig.pose.bones["Pelvis"]
        root.location = pelvis_rest.inverted() @ Vector((0, 0, lift))
        root.keyframe_insert("location", frame=f)
    print(f"[hound] {name}: {n} frames")

for t in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(t)
for act in [a for a in bpy.data.actions if a.name in CLIPS]:
    track = rig.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, 0, act)
    if hasattr(strip, "action_slot") and act.slots:
        strip.action_slot = act.slots[0]
rig.animation_data.action = None

# Travel at time scale 1: the planted foot sweeps 2·L·sin(swing) during the stance. L, the leg's length, is the
# shoulder's height.
leg_len = 0.55
walk_speed = 2 * leg_len * math.sin(math.radians(WALK_SWING)) / (0.5 * WALK_T) * HEIGHT
run_speed = 2 * leg_len * math.sin(math.radians(RUN_SWING)) / (RUN_STANCE * RUN_T) * HEIGHT
print(f"[hound] gait walk {walk_speed:.2f} run {run_speed:.2f} m/s")

# ---------- size and export ----------

rig.scale = (HEIGHT, HEIGHT, HEIGHT)
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > TEXTURE:
        img.scale(TEXTURE, TEXTURE)
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
body.select_set(True)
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
print(f"[hound] exported {out}")
