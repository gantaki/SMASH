# Turns a generated or bought prop mesh (no skeleton) into a game-ready model: the arena's orb and the like.
#
#   blender -b --factory-startup --python tools/blender/prop_import.py -- [--upright deg] <input.glb> <output.glb> [height] [faces] [texture] [preview.png]
#
# Steps: import, join into one mesh, turn it `--upright` degrees about the x axis if it came leaning (Tripo's powder
# barrel stood on the edge of its foot, 24° forward: -24 sets its foot flat), centre it (x, z and its vertical middle at the origin), scale it to `height`
# meters tall (default 1), reduce the polygon count to `faces` (default 6000), keep only the colour texture and
# shrink it to `texture` px (default 512). The client draws props in its own cel look (toon.ts), so normal and
# metallic-roughness maps are dropped. With a preview path, also renders a three-quarter view of the result.

import math
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1 :]
upright = 0.0
if args and args[0] == "--upright":
    upright = float(args[1])
    args = args[2:]
src, out = args[0], args[1]
height = float(args[2]) if len(args) > 2 else 1.0
target_faces = int(args[3]) if len(args) > 3 else 6000
texture = int(args[4]) if len(args) > 4 else 512
preview = args[5] if len(args) > 5 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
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
mesh = body.data
if upright:
    # The game's x is Blender's x, and a turn about it is the same angle either way up.
    mesh.transform(Matrix.Rotation(math.radians(upright), 4, "X"))

# Blender is z-up; the glTF exporter turns z into the game's y.
xs = [v.co.x for v in mesh.vertices]
ys = [v.co.y for v in mesh.vertices]
zs = [v.co.z for v in mesh.vertices]
k = height / (max(zs) - min(zs))
centre = Vector(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, (max(zs) + min(zs)) / 2))
mesh.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation(-centre))
mesh.update()
print(f"[prop] size {(max(xs) - min(xs)) * k:.2f} x {(max(ys) - min(ys)) * k:.2f} x {height:.2f} m")

# Image-to-3D meshes often come as a triangle soup with split UV seams: merge first so the decimator keeps the
# shell closed.
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.0001)
bpy.ops.object.mode_set(mode="OBJECT")

faces = len(mesh.polygons)
if faces > target_faces:
    dec = body.modifiers.new("decimate", "DECIMATE")
    dec.ratio = target_faces / faces
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=dec.name)
for p in mesh.polygons:
    p.use_smooth = True
print(f"[prop] {faces} faces -> {len(mesh.polygons)}")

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
        node.inputs["Roughness"].default_value = 0.8
    for node in list(mat.node_tree.nodes):
        if node.type in ("TEX_IMAGE", "NORMAL_MAP", "SEPARATE_COLOR") and not any(
            l for o in node.outputs for l in o.links
        ):
            mat.node_tree.nodes.remove(node)
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > texture:
        img.scale(texture, texture)

bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    export_yup=True,
    use_selection=True,
    export_animations=False,
    export_image_format="JPEG",
    export_extras=False,
)
print(f"[prop] exported {out}")

if preview:
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    d = height * 2.2
    cam.location = (d * math.sin(math.radians(35)), -d * math.cos(math.radians(35)), d * 0.45)
    cam.rotation_euler = (math.radians(68), 0, math.radians(35))
    scene.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (math.radians(40), 0, math.radians(20))
    scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new("w")
    scene.world.color = (0.35, 0.35, 0.38)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = scene.render.resolution_y = 640
    scene.render.filepath = preview
    bpy.ops.render.render(write_still=True)
    print(f"[prop] preview {preview}")
