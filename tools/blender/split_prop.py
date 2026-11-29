# Cuts a held prop out of a Meshy mesh before auto-rigging (ADR 0008), for a character whose prop the auto-rig
# misreads as a limb (Cairn's maul head became his right knee).
#
#   blender -b --factory-startup --python tools/blender/split_prop.py -- <in.glb> <body.glb> <prop.glb> "<zones>"
#
# <zones> is a Python list of zones as in anim_import.py (a vertex inside any zone belongs to the prop), measured in
# the space ortho_views.py draws the whole mesh in (feet centred, 1.72 tall). body.glb is the rest, textured, for
# `meshy rigging create --model-url`; prop.glb is the prop in the measuring space of the body alone (feet centred
# without the prop), which is where anim_import.py measures the rigged body and puts the prop back ("attach").

import ast
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

src, body_out, prop_out, zones_src = sys.argv[sys.argv.index("--") + 1 :][:4]
zones = ast.literal_eval(zones_src)
HEIGHT = 1.72

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
if len(meshes) > 1:
    bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
for o in list(bpy.context.scene.objects):
    if o is not obj:
        bpy.data.objects.remove(o)


def frame(cos):
    """The measuring frame of a set of points: (scale, centre x, centre y, floor z)."""
    lo = min(c.z for c in cos)
    hi = max(c.z for c in cos)
    feet = [c for c in cos if c.z < lo + (hi - lo) * 0.15]
    return HEIGHT / (hi - lo), sum(c.x for c in feet) / len(feet), sum(c.y for c in feet) / len(feet), lo


def measure(c, f):
    k, cx, cy, lo = f
    return Vector(((c.x - cx) * k, (c.z - lo) * k, -(c.y - cy) * k))


def inside(g, zone):
    for axis, op, value in zone:
        d = g["xyz".index(axis)]
        if (d <= value) if op == ">" else (d >= value):
            return False
    return True


whole = frame([v.co for v in obj.data.vertices])
in_prop = {v.index for v in obj.data.vertices if any(inside(measure(v.co, whole), z) for z in zones)}
body_frame = frame([v.co for v in obj.data.vertices if v.index not in in_prop])
print(f"[split] prop {len(in_prop)} of {len(obj.data.vertices)} vertices")

# The prop: a copy with everything else removed, moved into the body's measuring space (Blender axes: x, -forward, up).
prop = obj.copy()
prop.data = obj.data.copy()
bpy.context.scene.collection.objects.link(prop)
for o, keep in ((prop, True), (obj, False)):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if (v.index in in_prop) != keep], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
k, cx, cy, lo = body_frame
prop.data.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-cx, -cy, -lo)))
prop.data.update()

for o, path in ((obj, body_out), (prop, prop_out)):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True)
    print(f"[split] wrote {path} ({len(o.data.vertices)} vertices)")
