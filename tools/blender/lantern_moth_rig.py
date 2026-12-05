# Rigs and animates Phalena's Lantern Moth (ADR 0008): Meshy only auto-rigs humanoids, so the flying companion gets a
# skeleton and clips made here, as the Owl does in owl_rig.py.
#
#   blender -b --factory-startup --python tools/blender/lantern_moth_rig.py -- <output.glb>
#
# Input: art-source/characters/lanternMoth/meshy.glb, the image-to-3D mesh of art-source/characters/lanternMoth/
# reference.png. The reference is drawn from straight above (a pinned specimen: head at the top, wings spread flat), so
# image-to-3D gives a relief facing -Y: the back of the moth toward -Y, a flat sheet behind it at the largest y. That
# sheet is turned to lie flat, the back facing up and the head forward (+Z in game), and normalised to the space the
# bone positions below are given in: 1 wide from wing tip to wing tip, centred on x and z, the wing sheet at y 0,
# measure space x to the moth's left, y up, z forward (read off the views of the raw mesh: x = (u - 400) * 0.001375,
# z = (400 - v) * 0.001375 on an 800 px front render at ortho scale 2.2 of the mesh scaled to 2 wide).
#
# The relief is reshaped before it is rigged: the body's dome is raised, a rounded belly is pushed out of the flat
# back under it (image-to-3D has nothing there), and the wings are thinned to a sheet. Weights go to the nearest bone
# segment less the bone's own radius (wings only on their own side), the glowing foxfire parts of the texture (the
# abdomen, the eye-spots) become an emissive map, and the clips are keyed pose by pose from the functions below, so
# nothing is hand-painted and a re-run rebuilds everything.
#
# The model's origin is the middle of the body: the moth hovers, and the client lifts it to its flying height
# (Units.ts) the way it lifts the placeholder.
#
# Clips (30 fps; the wingbeat is a quick, small flutter around the flat wing, so the eye-spots read from above):
# idle (hovering), walk and run (flying, leant into the flight), hang (tipped up, the glowing abdomen hanging under it
# like a lantern while it holds its light; played instead of idle while it hangs), hit.

import math
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree

SRC = "art-source/characters/lanternMoth/meshy.glb"
SPAN = 1.5  # wing tip to wing tip in game meters; the Owl spans about 1.8, Phalena stands about 2.1
CENTER = (0.0, 0.05, -0.02)  # the body's middle in measure space, which becomes the model's origin
TEXTURE = 1024
FPS = 30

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
k = 1.0 / (max(xs) - min(xs))
cx = (min(xs) + max(xs)) / 2
cz = (min(zs) + max(zs)) / 2
back = max(ys)
# Raw (x right as drawn, y into the picture, z toward the head) to measure space (x = -raw x, y = back - raw y,
# z = raw z), then to Blender through M: a proper rotation (determinant +1), scaled.
me.transform(
    Matrix(
        (
            (-k, 0, 0, k * cx),
            (0, 0, -k, k * cz),
            (0, -k, 0, k * back),
            (0, 0, 0, 1),
        )
    )
)
me.update()

# ---------- reshaping ----------
# In measure space: y is the height above the wing sheet. The back's dome (body, head and abdomen) rises to about
# 0.11 and the wings to about 0.03; the flat underside is at 0.
DOME = 0.035  # above this the relief is the body's, below it a wing's
RAISE = 1.6  # the dome raised by this much
BELLY = 0.5  # the belly pushed down by this share of the dome's height above it
WING_X = 0.22  # out from here only wings
WING_THIN = 0.5

pts = [(v.co.x, v.co.y, v.co.z) for v in me.vertices]  # Blender: measure (x, -z, y)
normals = [v.normal.copy() for v in me.vertices]
tops = KDTree(len(pts))
for i, (x, by, bz) in enumerate(pts):
    if bz > 0.01:
        tops.insert((x, by, 0), i)
tops.balance()
for v, (x, by, h), n in zip(me.vertices, pts, normals):
    if n.z < -0.5 and h < 0.012:
        # The flat underside: under the dome, pushed down into a belly as deep as half the dome above it.
        near = tops.find_n((x, by, 0), 4)
        dome = sum(pts[i][2] for _, i, _ in near) / len(near)
        if dome > 0.03:
            h -= BELLY * (dome - 0.03)
    elif h > DOME:
        h = DOME + (h - DOME) * RAISE
    elif abs(x) > WING_X:
        h *= WING_THIN
    v.co.z = h
me.update()

# ---------- skeleton ----------
# name: (head, tail, parent, radius), in measure space. The body is a ball of fur about 0.41 wide (z -0.17..0.10),
# the head in front of it (to z 0.21), the glowing abdomen behind (to z -0.43). The forewings lie in the sheet from
# the shoulder out to the tips at (0.49, 0.25), the hindwings to (0.34, -0.30); the feathery antennae fan forward and
# out from the top of the head to (0.29, 0.33). A bone's radius is taken off the distance to it, so the fur of a fat
# body stays on the body and not on the wing roots under it.

BONES = {
    "Body": ((0, 0.05, -0.15), (0, 0.06, 0.05), None, 0.14),
    "Head": ((0, 0.08, 0.06), (0, 0.09, 0.2), "Body", 0.06),
    "Abdomen": ((0, 0.05, -0.17), (0, 0.03, -0.41), "Body", 0.08),
}
for side, sx in (("L", 1), ("R", -1)):
    BONES.update(
        {
            f"Antenna.{side}": ((sx * 0.04, 0.1, 0.2), (sx * 0.29, 0.04, 0.33), "Head", 0.0),
            f"Wing.{side}": ((sx * 0.14, 0.015, 0.03), (sx * 0.31, 0.015, 0.14), "Body", 0.0),
            f"WingTip.{side}": ((sx * 0.31, 0.015, 0.14), (sx * 0.49, 0.015, 0.25), f"Wing.{side}", 0.0),
            f"HindWing.{side}": ((sx * 0.13, 0.015, -0.1), (sx * 0.34, 0.015, -0.3), "Body", 0.0),
        }
    )

arm_data = bpy.data.armatures.new("MothRig")
rig = bpy.data.objects.new("MothRig", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, (h, t, parent, _) in BONES.items():
    eb = arm_data.edit_bones.new(name)
    eb.head, eb.tail = M(*h), M(*t)
    eb.roll = 0
for name, (_, _, parent, _) in BONES.items():
    if parent:
        eb = arm_data.edit_bones[name]
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = (eb.head - eb.parent.tail).length < 1e-4
bpy.ops.object.mode_set(mode="OBJECT")

# ---------- weights ----------
# Each vertex goes to its nearest bones by distance to the segment less the bone's radius (1/d⁶, the two nearest),
# so joints blend over a short span; a wing or antenna bone takes only vertices on its own side of the body.


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


segs = {n: (M(*h), M(*t), r) for n, (h, t, _, r) in BONES.items()}
groups = {n: body.vertex_groups.new(name=n) for n in BONES}
for v in me.vertices:
    p = v.co
    cands = []
    for n, (a, b, r) in segs.items():
        if n.endswith(".L") and p.x < -0.005 or n.endswith(".R") and p.x > 0.005:
            continue
        cands.append((max(0.002, seg_dist(p, a, b) - r), n))
    cands.sort()
    best = cands[:2]
    ws = [1.0 / (d**6 + 1e-12) for d, _ in best]
    total = sum(ws)
    for (d, n), w in zip(best, ws):
        groups[n].add([v.index], w / total, "REPLACE")
body.parent = rig
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = rig

# ---------- materials ----------
# Only the colour texture is used (the client draws characters in its own cel look), plus an emissive map of the
# foxfire parts: the texture where it is sulphur-lime (green well over blue), so the abdomen and the eye-spots stay
# lit in the cel bands' shadow. The client scales it with the lantern's strength (Units.ts).

for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > TEXTURE:
        img.scale(TEXTURE, TEXTURE)

for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    for node in nodes:
        if node.type != "BSDF_PRINCIPLED":
            continue
        for inp in node.inputs:
            if inp.name not in ("Base Color", "Alpha"):
                for link in list(inp.links):
                    links.remove(link)
        node.inputs["Metallic"].default_value = 0.0
        base = node.inputs["Base Color"].links
        if not base or base[0].from_node.type != "TEX_IMAGE":
            continue
        src = base[0].from_node.image
        w, h = src.size
        px = np.empty(w * h * 4, dtype=np.float32)
        src.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        r, g, b = px[:, 0], px[:, 1], px[:, 2]
        lime = np.clip((g - b - 0.12) / 0.14, 0, 1) * np.clip((g - 0.45) / 0.15, 0, 1) * np.clip((r - 0.35) / 0.15, 0, 1)
        glow = np.empty_like(px)
        glow[:, :3] = px[:, :3] * lime[:, None]
        glow[:, 3] = 1
        em = bpy.data.images.new("glow", w, h)
        em.pixels.foreach_set(glow.ravel())
        em.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = em
        links.new(tex.outputs["Color"], node.inputs["Emission Color"])
        node.inputs["Emission Strength"].default_value = 1.0
        nodes.active = base[0].from_node  # the colour texture stays the one a textured viewport draws
        print(f"[moth] glow: {float((lime > 0.5).mean()) * 100:.1f}% of the texture")

# ---------- poses ----------
# A pose is {bone: [(axis, degrees), ...]} plus an optional body lift; axes are in armature space: PITCH is the
# side-to-side axis (+ tips the head up and the abdomen down), YAW is up (+ turns toward the moth's left), FORWARD
# points ahead (+ raises the left wing and lowers the right one, so a wing's beat is sx·angle).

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


def flutter(pose, phase, amp, sweep=0.0):
    """One quick, small wingbeat at `phase` (0..1) around a wing held a little above flat: the forewing goes up and
    down by `amp`, its tip a little later, the hindwing just behind it; swept forward a little on the downstroke."""
    w = math.cos(2 * math.pi * phase)  # +1 top, -1 bottom
    down = max(0.0, math.sin(2 * math.pi * phase))
    lag = math.cos(2 * math.pi * (phase - 0.1))
    hind = math.cos(2 * math.pi * (phase - 0.06))
    for side, sx in (("L", 1), ("R", -1)):
        pose[f"Wing.{side}"] = [(FORWARD, sx * (4 + amp * w)), (YAW, sx * sweep * down)]
        pose[f"WingTip.{side}"] = [(FORWARD, sx * amp * 0.4 * (lag - w))]
        pose[f"HindWing.{side}"] = [(FORWARD, sx * (2 + amp * 0.8 * hind)), (YAW, -sx * sweep * 0.5 * down)]
    # The body rises on the downstroke.
    return 0.006 * amp / 16 * -math.sin(2 * math.pi * phase - 0.6)


def antennae(pose, t, beats, deg):
    for side, sx in (("L", 1), ("R", -1)):
        pose[f"Antenna.{side}"] = [(PITCH, deg * math.sin(2 * math.pi * beats * t - 0.7)), (YAW, sx * deg * 0.5 * math.sin(2 * math.pi * t))]


def idle(t):
    """Hovering in place: six quick beats a second, the body bobbing and swaying a little, the abdomen swinging."""
    pose = {}
    lift = flutter(pose, (6 * t) % 1.0, 16, 6)
    pose["Body"] = [(PITCH, 4 + 3 * math.sin(2 * math.pi * t)), (FORWARD, 3 * math.sin(2 * math.pi * t + 1))]
    pose["Head"] = [(YAW, 10 * math.sin(2 * math.pi * t)), (PITCH, 4 * math.sin(2 * math.pi * t + 2))]
    pose["Abdomen"] = [(PITCH, 6 + 5 * math.sin(2 * math.pi * t - 1)), (YAW, 4 * math.sin(2 * math.pi * t))]
    antennae(pose, t, 2, 6)
    return pose, lift + 0.01 * math.sin(2 * math.pi * t)


def fly(lean, amp, beats):
    def clip(t):
        pose = {}
        lift = flutter(pose, (beats * t) % 1.0, amp, 12)
        pose["Body"] = [(PITCH, -lean)]
        # The head stays a little up while the body leans into the flight; the abdomen trails level behind.
        pose["Head"] = [(PITCH, lean * 0.6)]
        pose["Abdomen"] = [(PITCH, -lean * 0.4 + 3 * math.sin(2 * math.pi * t))]
        for side, sx in (("L", 1), ("R", -1)):
            pose[f"Antenna.{side}"] = [(PITCH, -lean * 0.5)]  # swept back by the air
        return pose, lift

    return clip


def hang(t):
    """Holding its light: tipped up, the glowing abdomen hanging under it like a lantern and swinging slowly, the
    wings beating a little wider to hold it there."""
    pose = {}
    lift = flutter(pose, (5 * t) % 1.0, 18, 4)
    pose["Body"] = [(PITCH, 14 + 2 * math.sin(2 * math.pi * t))]
    pose["Head"] = [(PITCH, -16), (YAW, 8 * math.sin(2 * math.pi * t))]
    pose["Abdomen"] = [(PITCH, 26 + 4 * math.sin(2 * math.pi * t - 1)), (FORWARD, 5 * math.sin(2 * math.pi * t))]
    antennae(pose, t, 1, 8)
    return pose, lift + 0.012 * math.sin(2 * math.pi * t)


def hit(t):
    """Knocked about: tipped back and over, wings flung up, then settling."""
    j = keyed([(0, 0), (0.25, 1), (1, 0)], t)
    pose = {
        "Body": [(PITCH, 20 * j), (FORWARD, 14 * j)],
        "Head": [(PITCH, 12 * j), (YAW, -16 * j)],
        "Abdomen": [(PITCH, -18 * j)],
    }
    for side, sx in (("L", 1), ("R", -1)):
        pose[f"Wing.{side}"] = [(FORWARD, sx * 38 * j)]
        pose[f"WingTip.{side}"] = [(FORWARD, -sx * 16 * j)]
        pose[f"HindWing.{side}"] = [(FORWARD, sx * 30 * j)]
        pose[f"Antenna.{side}"] = [(PITCH, -20 * j)]
    return pose, 0.05 * j


CLIPS = {
    "idle": (idle, 1.0, True),
    "walk": (fly(8, 18, 3), 0.4, True),
    "run": (fly(14, 20, 3), 0.4, True),
    "hang": (hang, 1.2, True),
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
    print(f"[moth] {name}: {n} frames")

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
# The rig object moves so the body's middle sits at the origin; the mesh rides it.

rig.location = -M(*CENTER) * SPAN
rig.scale = (SPAN, SPAN, SPAN)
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
print(f"[moth] exported {out}")
