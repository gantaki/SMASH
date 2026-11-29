# Ortho front, side and back views of a source mesh, in the space rig_import.py measures in, for reading off bone
# pivots and region bounds (ADR 0007).
#
#   blender -b --factory-startup --python tools/blender/ortho_views.py -- <input.glb> <out_dir> [height]
#
# The mesh is normalised as rig_import.py does (feet centred at the origin, `height` tall, default 1.72) and rendered
# at 400 px per meter into 880×800 images: x = (column − 440) / 400, y = 1 + (400 − row) / 400. In the front view
# +x (game) is to the right, in the side view the model faces left (+z is to the left: z = (440 − column) / 400).

import math
import sys

import bpy
from mathutils import Matrix

args = sys.argv[sys.argv.index("--") + 1 :]
src, outdir = args[0], args[1]
height = float(args[2]) if len(args) > 2 else 1.72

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
me = bpy.context.view_layer.objects.active.data

zs = [v.co.z for v in me.vertices]
lo, hi = min(zs), max(zs)
k = height / (hi - lo)
feet = [v.co for v in me.vertices if v.co.z < lo + (hi - lo) * 0.15]
cx = sum(c.x for c in feet) / len(feet)
cy = sum(c.y for c in feet) / len(feet)
me.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-cx, -cy, -lo)))
me.update()
xs = [v.co.x for v in me.vertices]
ys = [v.co.y for v in me.vertices]
print(f"[views] x {min(xs):.2f}..{max(xs):.2f}  z (forward) {-max(ys):.2f}..{-min(ys):.2f}")

scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.color_type = "TEXTURE"
scene.display.shading.light = "FLAT"
scene.render.resolution_x = 880
scene.render.resolution_y = 800
cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 2.2
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
for name, loc, rot in (
    ("front", (0, -5, 1.0), (math.pi / 2, 0, 0)),
    ("side", (5, 0, 1.0), (math.pi / 2, 0, math.pi / 2)),
    ("back", (0, 5, 1.0), (math.pi / 2, 0, math.pi)),
):
    cam.location = loc
    cam.rotation_euler = rot
    scene.render.filepath = f"{outdir}/{name}.png"
    bpy.ops.render.render(write_still=True)
