# Turns a generated or bought character mesh into a game-ready champion model (ADR 0007).
#
#   blender -b --factory-startup --python tools/blender/rig_import.py -- <champion> <input.glb|.fbx|.obj> <output.glb>
#
# Steps: import, join into one mesh, face +Z, scale to the champion's height with the feet on the ground, reduce the
# polygon count, shrink the texture, then skin it to a small armature whose bones are the rig's named pivots
# (arm, shield, leg_L, leg_R, focus). Weights come from per-champion regions in game space, not from automatic
# weights: an image-to-3D mesh is one fused shell, and the regions say plainly which part is the claw.
#
# Every bone points straight up with no roll, so it has no rest rotation in glTF: the client's code animation sets
# pivot rotations outright (rig.arm.rotation.y = …), which only works from an identity rest pose.
#
# Game space: x right, y up, z forward (the direction the champion faces), meters, before the view's ×1.22.

import math
import sys

import bpy
from mathutils import Matrix, Vector

# ---------- per-champion setup ----------
#
# height: top of the model (eye stalks included) in meters while measuring; bones and regions are in this space.
# scale: the model's final size against that (1 = as measured). It matches the champion's on-screen size to the
#   roster (every champion has the same hitbox, radius 0.7) without re-measuring the bones.
# yaw: extra turn in degrees if the source faces another way (positive = counter-clockwise seen from above).
# bones: name -> (head position, parent). Heads are the pivots the client rotates about.
# regions: bone -> list of zones; a zone is a list of half-spaces (axis, ">" or "<", value) in game space that must
#   all hold, and a vertex belongs to the bone if it is in any of its zones. `axis` is "x", "y", "z" or a tuple of
#   coefficients (ax, ay, az) for a slanted plane. `blend` is the width over which a region fades into the root, so
#   joints bend instead of shearing. Whatever no region claims rides the root.
# pose: bone -> list of (axis, degrees) turns about game axes, applied in order about the bone's head. The turned
#   pose is baked into the mesh before skinning (the bones keep no rest rotation): it turns a generator's A-pose
#   into the champion's stance. Bones with no region of their own (lower arms) exist only for this.

# The upper arm and the lower arm cross the same x range, so they are told apart by a slanted plane through the gap
# between them: 0.83·|x| + y > 1.38 is the upper arm's side (it passes between the shoulders at (0.12, 1.28) and
# between the elbows at (0.3, 1.13)).
UPPER_ARM = ((0.83, 1, 0), 1.38)
UPPER_ARM_L = ((-0.83, 1, 0), 1.38)

CONFIGS = {
    # Measured on the ortho views of art-source/characters/gochu/meshy.glb (Meshy smart topology, symmetry off).
    "gochu": {
        "height": 1.72,
        # Thin limbs read small from the game camera: at 1.3 he stands about as tall (2.7 m with the view's x1.22)
        # and as wide (1.5 m) as the rest of the roster and fills his hitbox.
        "scale": 1.3,
        "yaw": 0.0,
        "faces": 18000,
        "texture": 1024,
        "blend": 0.06,
        "bones": {
            "root": ((0.0, 0.8, 0.0), None),
            "leg_L": ((-0.12, 0.8, 0.0), "root"),
            "leg_R": ((0.13, 0.8, 0.0), "root"),
            # The big claw is on +x, the small one on -x.
            "arm": ((0.14, 1.36, 0.0), "root"),
            "shield": ((-0.14, 1.36, 0.0), "root"),
            "lower_L": ((-0.1, 1.17, 0.0), "root"),
            "lower_R": ((0.1, 1.17, 0.0), "root"),
            "focus": ((0.36, 1.42, 0.17), "arm"),
        },
        "regions": {
            "leg_L": [[("y", "<", 0.7), ("x", "<", 0.0)]],
            "leg_R": [[("y", "<", 0.7), ("x", ">", 0.0)]],
            "arm": [[("x", ">", 0.15), (UPPER_ARM[0], ">", UPPER_ARM[1])]],
            # Below the headband's tails, which hang on this side.
            "shield": [[("x", "<", -0.16), (UPPER_ARM_L[0], ">", UPPER_ARM_L[1]), ("y", "<", 1.52)]],
            # Above the hips, so the thighs (out to |x| 0.2) stay on the legs; the skewers hanging from the right hand
            # down to y 0.5 are claimed by a narrower zone past the thigh.
            "lower_L": [[("x", "<", -0.16), (UPPER_ARM_L[0], "<", UPPER_ARM_L[1]), ("y", ">", 0.74)]],
            "lower_R": [
                [("x", ">", 0.16), (UPPER_ARM[0], "<", UPPER_ARM[1]), ("y", ">", 0.74)],
                [("x", ">", 0.27), ("y", ">", 0.45), ("y", "<", 0.8)],
            ],
        },
        # The model already holds its claws up in a guard; tip them forward a little (they sit above the shoulder,
        # so a positive turn about x brings them forward) and tuck the lower arms in.
        "pose": {
            "arm": [("x", 20)],
            "shield": [("x", 20)],
            "lower_R": [("z", -12), ("x", -15)],
            "lower_L": [("z", 12), ("x", -15)],
        },
    },
    # Measured on the ortho views of each art-source/characters/<id>/meshy.glb (tools/blender/ortho_views.py).
    # Weapons are in the hand on +x (the viewer's right in the front view); the reference images were drawn or
    # mirrored that way.
    "pyra": {
        "height": 1.72,
        "scale": 1.4,
        "yaw": 0.0,
        "faces": 18000,
        "texture": 1024,
        "blend": 0.06,
        # No leg bones: the robe falls to her shins, and a stride would tear it at the slit; she glides.
        "bones": {
            "root": ((0.0, 0.9, 0.0), None),
            "arm": ((0.12, 1.3, 0.0), "root"),
            "focus": ((0.35, 1.51, 0.1), "arm"),
        },
        "regions": {
            # Sleeve and hand; the staff below the sleeve stands just outside the robe's hem (|x| 0.27); the staff
            # head rises past the shoulder (x 0.22).
            "arm": [
                [("x", ">", 0.17), ("y", ">", 0.85), ("y", "<", 1.38)],
                [("x", ">", 0.29), ("y", "<", 0.9)],
                [("x", ">", 0.25), ("y", ">", 1.38)],
            ],
        },
    },
    "grakk": {
        "height": 1.72,
        "scale": 1.4,
        "yaw": 0.0,
        "faces": 18000,
        "texture": 1024,
        "blend": 0.05,
        "bones": {
            "root": ((0.0, 0.62, 0.0), None),
            "leg_L": ((-0.11, 0.62, 0.0), "root"),
            "leg_R": ((0.11, 0.62, 0.0), "root"),
            "arm": ((0.2, 1.28, 0.0), "root"),
            "shield": ((-0.2, 1.28, 0.0), "root"),
            "focus": ((0.35, 0.58, 0.17), "arm"),
        },
        "regions": {
            "leg_L": [[("y", "<", 0.58), ("x", "<", 0.0), ("x", ">", -0.24)]],
            "leg_R": [[("y", "<", 0.58), ("x", ">", 0.0), ("x", "<", 0.24)]],
            # The arm hangs down the right side; the axe head beside the thigh starts past the greaves (x 0.22).
            "arm": [[("x", ">", 0.22), ("y", ">", 0.7)], [("x", ">", 0.26), ("y", ">", 0.38)]],
            "shield": [[("x", "<", -0.22), ("y", ">", 0.45)]],
        },
    },
    "cairn": {
        "height": 1.72,
        "scale": 1.4,
        "yaw": 0.0,
        "faces": 18000,
        "texture": 1024,
        "blend": 0.06,
        "bones": {
            "root": ((0.0, 0.62, 0.0), None),
            "leg_L": ((-0.18, 0.6, 0.0), "root"),
            "leg_R": ((0.18, 0.6, 0.0), "root"),
            "arm": ((0.3, 1.25, 0.0), "root"),
            "focus": ((-0.23, 0.3, 0.4), "arm"),
        },
        "regions": {
            # The legs end where the apron does; the maul lying in front of the left leg is told apart by depth.
            "leg_L": [[("y", "<", 0.55), ("x", "<", 0.0), ("z", "<", 0.17)]],
            "leg_R": [[("y", "<", 0.55), ("x", ">", 0.0), ("z", "<", 0.17)]],
            # The right arm and hand hold the maul's handle; the handle runs forward and down to the head in front
            # of the left foot, all of it ahead of the apron (z 0.3) below the belt.
            "arm": [
                [("x", ">", 0.27), ("y", ">", 0.5)],
                [("z", ">", 0.33), ("y", "<", 0.75)],
                [("z", ">", 0.18), ("y", "<", 0.52), ("x", "<", -0.02)],
            ],
        },
    },
    "lune": {
        "height": 1.72,
        "scale": 1.35,
        "yaw": 0.0,
        "faces": 18000,
        "texture": 1024,
        "blend": 0.05,
        "bones": {
            "root": ((0.0, 0.85, 0.0), None),
            "leg_L": ((-0.08, 0.85, 0.0), "root"),
            "leg_R": ((0.08, 0.85, 0.0), "root"),
            "arm": ((0.1, 1.27, 0.0), "root"),
            "focus": ((0.36, 1.33, 0.12), "arm"),
        },
        "regions": {
            # Bare legs below the hem; the ribbons hanging beside them (past |x| 0.2) stay on the body.
            "leg_L": [[("y", "<", 0.8), ("x", "<", 0.0), ("x", ">", -0.19)]],
            "leg_R": [[("y", "<", 0.8), ("x", ">", 0.0), ("x", "<", 0.19)]],
            # The orb arm held out to the side at shoulder height.
            "arm": [[("x", ">", 0.16), ("y", ">", 1.05), ("y", "<", 1.45)]],
        },
    },
}

args = sys.argv[sys.argv.index("--") + 1 :]
if len(args) != 3 or args[0] not in CONFIGS:
    sys.exit(f"usage: blender -b --python rig_import.py -- <{'|'.join(CONFIGS)}> <input> <output.glb>")
champion, src, out = args
cfg = CONFIGS[champion]


def P(x, y, z):
    """Game space to Blender space (Z up, -Y forward)."""
    return Vector((x, -z, y))


def G(v):
    """Blender space to game space."""
    return (v.x, v.z, -v.y)


# ---------- import and join ----------

bpy.ops.wm.read_factory_settings(use_empty=True)
ext = src.lower().rsplit(".", 1)[-1]
if ext in ("glb", "gltf"):
    bpy.ops.import_scene.gltf(filepath=src)
elif ext == "fbx":
    bpy.ops.import_scene.fbx(filepath=src)
elif ext == "obj":
    bpy.ops.wm.obj_import(filepath=src)
else:
    sys.exit(f"unsupported input: {src}")

scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == "MESH"]
if not meshes:
    sys.exit("no mesh in the input")

bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
for o in list(scene.objects):
    if o.type != "MESH":
        bpy.data.objects.remove(o, do_unlink=True)
# Shape modifiers of a source model (subdivision, skin…) become real geometry before joining.
for o in meshes:
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
body.name = champion
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# ---------- orient, scale, ground ----------

mesh = body.data
if cfg["yaw"]:
    mesh.transform(Matrix.Rotation(math.radians(cfg["yaw"]), 4, "Z"))
zs = [v.co.z for v in mesh.vertices]
lo, hi = min(zs), max(zs)
k = cfg["height"] / (hi - lo)
# Centre on the feet, not on the whole bounding box: a big claw on one side must not shift the stance.
feet = [v.co for v in mesh.vertices if v.co.z < lo + (hi - lo) * 0.15]
cx = sum(c.x for c in feet) / len(feet)
cy = sum(c.y for c in feet) / len(feet)
mesh.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-cx, -cy, -lo)))
mesh.update()

# ---------- reduce ----------

faces = len(mesh.polygons)
if faces > cfg["faces"]:
    dec = body.modifiers.new("decimate", "DECIMATE")
    dec.ratio = cfg["faces"] / faces
    bpy.ops.object.modifier_apply(modifier=dec.name)
for p in mesh.polygons:
    p.use_smooth = True
print(f"[rig] {faces} faces -> {len(mesh.polygons)}")

# Only the colour texture is used (the client draws characters in its own cel look): drop normal and
# metallic-roughness maps so they are not exported.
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
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > cfg["texture"]:
        img.scale(cfg["texture"], cfg["texture"])

# ---------- weights ----------


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def zone_weight(g, rules, w):
    weight = 1.0
    for axis, op, value in rules:
        coef = axis if isinstance(axis, tuple) else tuple(float(a == axis) for a in "xyz")
        d = sum(c * x for c, x in zip(coef, g)) - value
        if op == "<":
            d = -d
        weight *= smooth(0.5 + d / w)
    return weight


def vertex_weights(co):
    g = G(co)
    weights = {bone: max(zone_weight(g, rules, cfg["blend"]) for rules in zones) for bone, zones in cfg["regions"].items()}
    total = sum(weights.values())
    if total > 1:
        weights = {b: x / total for b, x in weights.items()}
        total = 1
    weights["root"] = 1 - total
    return {b: x for b, x in weights.items() if x > 1e-3}


weights = [vertex_weights(v.co) for v in mesh.vertices]

# ---------- stance ----------

heads = {name: Vector(head) for name, (head, _) in cfg["bones"].items()}
turns = {}
for bone, steps in cfg.get("pose", {}).items():
    r = Matrix.Identity(3)
    for axis, deg in steps:
        r = Matrix.Rotation(math.radians(deg), 3, axis.upper()) @ r
    turns[bone] = r


def posed(bone, g):
    """Where game-space point g goes when `bone` takes its stance."""
    r = turns.get(bone)
    return g if r is None else r @ (g - heads[bone]) + heads[bone]


if turns:
    for v, w in zip(mesh.vertices, weights):
        g = Vector(G(v.co))
        n = sum((posed(b, g) * x for b, x in w.items()), Vector((0, 0, 0)))
        v.co = P(*n)
    mesh.update()
    # A child bone's head follows its parent's stance (the wind-up glow stays on the claw tip).
    for name, (_, parent) in cfg["bones"].items():
        if parent in turns:
            heads[name] = posed(parent, heads[name])

# ---------- final size ----------

k = cfg.get("scale", 1.0)
if k != 1.0:
    mesh.transform(Matrix.Diagonal((k, k, k, 1)))
    mesh.update()
    heads = {name: h * k for name, h in heads.items()}

# ---------- armature ----------

arm_data = bpy.data.armatures.new(f"{champion}_rig")
rig = bpy.data.objects.new(f"{champion}_rig", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name in cfg["bones"]:
    b = arm_data.edit_bones.new(name)
    b.head = P(*heads[name])
    b.tail = P(*heads[name]) + Vector((0, 0, 0.1))
    b.roll = 0
for name, (_, parent) in cfg["bones"].items():
    if parent:
        arm_data.edit_bones[name].parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")

groups = {name: body.vertex_groups.new(name=name) for name in cfg["bones"] if name != "focus"}
for v, w in zip(mesh.vertices, weights):
    for bone, x in w.items():
        groups[bone].add([v.index], x, "REPLACE")

body.parent = rig
mod = body.modifiers.new("rig", "ARMATURE")
mod.object = rig

# ---------- export ----------

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_animations=False,
    export_image_format="JPEG",
    export_extras=False,
)
print(f"[rig] exported {out}")
