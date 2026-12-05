# Rigs and animates Hystrix's Owl (ADR 0008): Meshy only auto-rigs humanoids, so the flying companion gets a skeleton
# and clips made here, as the Hound does in hound_rig.py.
#
#   blender -b --factory-startup --python tools/blender/owl_rig.py -- <output.glb>
#
# Input: art-source/characters/owl/meshy.glb (the image-to-3D mesh of art-source/characters/owl/reference.png: an owl
# hovering, facing +Z, wings spread flat to the sides). The mesh is normalised to the space the bone positions below
# are given in: centred on x and z, its lowest point (the tail) at 0 and 1 tall to the wing tips, measure space x to
# the owl's left, y up, z forward, read off ortho_views.py's views and tools' extents. Weights go to the nearest bone
# segment (wings and legs only on their own side), and the clips are keyed pose by pose from the functions below,
# so nothing is hand-painted and a re-run rebuilds everything.
#
# The model's origin is the middle of the body, not the tail: the Owl hovers, and the client lifts it to its flying
# height (Units.ts) the way it lifts the placeholder.
#
# Clips (24 fps): idle (hovering on deep, slow wingbeats), walk and run (flying, leant into the flight, faster beats),
# attack (wings flung forward, a feather volley), hit.

import math
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

SRC = "art-source/characters/owl/meshy.glb"
HEIGHT = 0.95  # wing tips in game meters (span about 1.8 m); the placeholder's body was about 0.7 tall
CENTER_Y = 0.55  # the body's middle in measure space, which becomes the model's origin
TEXTURE = 1024
FPS = 24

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
xs = [v.co.x for v in me.vertices]
ys = [v.co.y for v in me.vertices]
zs = [v.co.z for v in me.vertices]
lo, hi = min(zs), max(zs)
k = 1.0 / (hi - lo)
cx = (min(xs) + max(xs)) / 2
cy = (min(ys) + max(ys)) / 2
me.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-cx, -cy, -lo)))
me.update()

# ---------- skeleton ----------
# name: (head, tail, parent), in measure space. The wings lie flat a little behind the body's middle (z -0.06), from
# the shoulder (x 0.16) out to the tips (x 0.94), rising gently toward the tips.

BONES = {
    "Body": ((0, 0.30, -0.02), (0, 0.64, 0.0), None),
    "Head": ((0, 0.64, 0.02), (0, 0.88, 0.04), "Body"),
    "Tail": ((0, 0.30, -0.08), (0, 0.02, -0.14), "Body"),
}
for side, sx in (("L", 1), ("R", -1)):
    BONES.update(
        {
            f"WingUpper.{side}": ((sx * 0.16, 0.66, -0.05), (sx * 0.42, 0.72, -0.06), "Body"),
            f"WingFore.{side}": ((sx * 0.42, 0.72, -0.06), (sx * 0.68, 0.80, -0.06), f"WingUpper.{side}"),
            f"WingTip.{side}": ((sx * 0.68, 0.80, -0.06), (sx * 0.95, 0.88, -0.06), f"WingFore.{side}"),
            f"Leg.{side}": ((sx * 0.07, 0.40, 0.04), (sx * 0.09, 0.18, 0.08), "Body"),
        }
    )

arm_data = bpy.data.armatures.new("OwlRig")
rig = bpy.data.objects.new("OwlRig", arm_data)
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
# short span; a wing or leg bone takes only vertices on its own side of the body.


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
# side-to-side axis (+ tips the head up, - leans the body into the flight), YAW is up (+ turns toward the owl's
# left, so -sx·angle sweeps a wing forward), FORWARD points ahead (+ raises the left wing and lowers the right one, so a wing's beat is sx·angle).

PITCH = Vector((-1, 0, 0))
YAW = Vector((0, 0, 1))
FORWARD = Vector((0, -1, 0))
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


def keyed(keys, t):
    """Value at t from [(t, value), ...], eased between keys."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0))
    return keys[-1][1]


def wings(pose, phase, amp, sweep, fold):
    """One wingbeat at `phase` (0..1): the wing goes up from -amp to +amp and back, the forearm and the tip
    following a little later (the beat travels out along the wing), swept forward on the downstroke and folded a
    little on the upstroke so it does not push the air back down."""
    w = math.cos(2 * math.pi * phase)  # +1 top, -1 bottom
    down = math.sin(2 * math.pi * phase)  # > 0 while the wing goes down
    lag1 = math.cos(2 * math.pi * (phase - 0.08))
    lag2 = math.cos(2 * math.pi * (phase - 0.16))
    for side, sx in (("L", 1), ("R", -1)):
        pose[f"WingUpper.{side}"] = [(FORWARD, sx * amp * w), (YAW, -sx * sweep * max(0.0, down))]
        pose[f"WingFore.{side}"] = [(FORWARD, sx * amp * 0.45 * (lag1 - w)), (YAW, sx * fold * max(0.0, -down))]
        pose[f"WingTip.{side}"] = [(FORWARD, sx * amp * 0.5 * (lag2 - lag1)), (YAW, sx * fold * 0.6 * max(0.0, -down))]
    # The body rises on the downstroke.
    return 0.03 * amp / 40 * -math.sin(2 * math.pi * phase - 0.6)


def idle(t):
    """Hovering in place: two deep beats per loop, the body upright, the head turning to look about."""
    pose = {}
    lift = wings(pose, (2 * t) % 1.0, 38, 12, 14)
    pose["Body"] = [(PITCH, -6 + 3 * math.sin(4 * math.pi * t))]
    pose["Head"] = [(YAW, 22 * math.sin(2 * math.pi * t)), (PITCH, 6 - 3 * math.sin(4 * math.pi * t))]
    pose["Tail"] = [(PITCH, 6 * math.sin(4 * math.pi * t - 1))]
    for s in "LR":
        pose[f"Leg.{s}"] = [(PITCH, 10 + 6 * math.sin(4 * math.pi * t - 0.8))]
    return pose, lift


def fly(lean, amp):
    def clip(t):
        pose = {}
        lift = wings(pose, t, amp, 18, 20)
        pose["Body"] = [(PITCH, -lean + 2 * math.sin(2 * math.pi * t))]
        # The head stays level while the body leans into the flight.
        pose["Head"] = [(PITCH, lean * 0.8)]
        pose["Tail"] = [(PITCH, lean * 0.4 + 4 * math.sin(2 * math.pi * t - 1))]
        for s in "LR":
            pose[f"Leg.{s}"] = [(PITCH, -lean * 1.6)]  # talons tucked back
        return pose, lift

    return clip


def attack(t):
    """Rears back with the wings raised high, then flings them forward and down (the feather volley) and recovers."""
    up = keyed([(0, 0), (0.3, 1), (0.45, -0.6), (0.7, -0.4), (1, 0)], t)
    fling = keyed([(0, 0), (0.3, 0), (0.45, 1), (0.7, 0.6), (1, 0)], t)
    pose = {
        "Body": [(PITCH, 10 * up - 16 * fling)],
        "Head": [(PITCH, -8 * fling + 6 * up)],
        "Tail": [(PITCH, -10 * up)],
    }
    for side, sx in (("L", 1), ("R", -1)):
        pose[f"WingUpper.{side}"] = [(FORWARD, sx * 45 * up), (YAW, -sx * 40 * fling)]
        pose[f"WingFore.{side}"] = [(FORWARD, sx * 15 * up), (YAW, -sx * 20 * fling)]
        pose[f"WingTip.{side}"] = [(YAW, -sx * 15 * fling)]
        pose[f"Leg.{side}"] = [(PITCH, 30 * fling)]  # talons thrown forward
    return pose, 0.05 * up


def hit(t):
    j = keyed([(0, 0), (0.25, 1), (1, 0)], t)
    pose = {
        "Body": [(PITCH, 16 * j)],
        "Head": [(PITCH, 14 * j), (YAW, -18 * j)],
    }
    for side, sx in (("L", 1), ("R", -1)):
        pose[f"WingUpper.{side}"] = [(FORWARD, sx * 30 * j)]
        pose[f"WingFore.{side}"] = [(FORWARD, -sx * 25 * j)]
    return pose, 0.06 * j


CLIPS = {
    "idle": (idle, 1.1, True),
    "walk": (fly(12, 32), 0.42, True),
    "run": (fly(24, 40), 0.36, True),
    "attack": (attack, 0.5, False),
    "hit": (hit, 0.35, False),
}

# ---------- clips ----------

rig.animation_data_create()
body_rest = rest["Body"]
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
        root = rig.pose.bones["Body"]
        root.location = body_rest.inverted() @ Vector((0, 0, lift))
        root.keyframe_insert("location", frame=f)
    print(f"[owl] {name}: {n} frames")

for t in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(t)
for act in [a for a in bpy.data.actions if a.name in CLIPS]:
    track = rig.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, 0, act)
    if hasattr(strip, "action_slot") and act.slots:
        strip.action_slot = act.slots[0]
rig.animation_data.action = None

# ---------- origin, size and export ----------
# The rig object moves down so the body's middle sits at the origin; the mesh rides it.

rig.location = Vector((0, 0, -CENTER_Y * HEIGHT))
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
print(f"[owl] exported {out}")
