"""Solara's sun hammer, built straight off its drawing (art-source/props/solara_hammer/sheet.png: front and side, one
scale). Every part is measured in the sheet's pixels, and the same pixels are its texture: a face is painted by the view
it looks at, so the drawing falls where it was drawn. No generated mesh: about a thousand triangles, clean edges.

    blender -b --factory-startup --python tools/blender/sun_hammer.py -- <sheet.png> <out.glb>
    (or python3.11 with the bpy 4.3 module, as in art-source/characters/solara/README.md)

The origin is where her fist holds it, +y (in the game) runs up the haft to the head, the head's bar lies along z.
"""
import math
import os
import sys
import tempfile

import bpy

import bmesh  # (after bpy: the pip module brings it)
import numpy as np
from mathutils import Vector

sheet, out = sys.argv[sys.argv.index("--") + 1 :][:2]

FRONT, SIDE = 528.5, 1097.5  # the two views' middle lines, px
FIST = 770  # the row of the fist on the haft
SCALE = 0.002  # metres a pixel
# The parts of the sheet that go in the texture: (left, right) of each view, top and bottom, and its height in px.
CROPS = ((288, 769), (990, 1205))
TOP, BOTTOM = 6, 1002
TEX_H = 768

bpy.ops.wm.read_factory_settings(use_empty=True)
src = bpy.data.images.load(os.path.abspath(sheet))
w, h = src.size
px = np.empty(w * h * 4, dtype="f")
src.pixels.foreach_get(px)
px = px.reshape(h, w, 4)[::-1]
atlas = np.concatenate([px[TOP:BOTTOM, a:b] for a, b in CROPS], axis=1)
ah, aw = atlas.shape[:2]

bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")


def at(bar, depth, row):
    """A point `bar` px along the head, `depth` px out of the front, at sheet row `row`."""
    return Vector((depth * SCALE, bar * SCALE, (FIST - row) * SCALE))


def loft(rings, caps=(True, True)):
    """Joins rings of points (each the same count) with quads, and closes the ends."""
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(vs[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if caps[0]:
        bm.faces.new(vs[0])
    if caps[1]:
        bm.faces.new(vs[-1])


def lathe(profile, sides, turn=0.5):
    """A solid round the haft: (row, radius) from top to bottom."""
    ring = lambda row, r: [at(r * math.sin((i + turn) * math.tau / sides), r * math.cos((i + turn) * math.tau / sides), row) for i in range(sides)]
    loft([ring(*p) for p in profile])


def octagon(top, bottom, half, cut):
    """The head's cross-section: (depth, row) corners, `cut` the share of its half-width its corners are cut by."""
    c = half * cut
    return [(-half + c, top), (half - c, top), (half, top + c), (half, bottom - c), (half - c, bottom), (-half + c, bottom), (-half, bottom - c), (-half, top + c)]


def bar(stations):
    loft([[at(x, d, r) for d, r in octagon(*o)] for x, o in stations])


# The head's middle: waisted between the caps, swelling to the enamel plate.
bar([(-160, (112, 300, 84, 0.42)), (-122, (120, 288, 72, 0.42)), (-92, (116, 284, 82, 0.36)), (-64, (107, 286, 90, 0.32)),
     (64, (107, 286, 90, 0.32)), (92, (116, 284, 82, 0.36)), (122, (120, 288, 72, 0.42)), (160, (112, 300, 84, 0.42))])
for s in (-1, 1):
    # A cap: bevelled in, square across, bevelled out to the striking face; the rim, the sunk plate, the boss.
    bar([(s * 154, (100, 302, 92, 0.5)), (s * 168, (90, 312, 100, 0.5)), (s * 198, (90, 312, 100, 0.5)), (s * 211, (104, 298, 87, 0.5))])
    boss = lambda x, r, n=12: [at(s * x, r * math.sin(i * math.tau / n), 203 + r * math.cos(i * math.tau / n)) for i in range(n)]
    loft([boss(209, 52), boss(219, 47), boss(234, 1.5)])
    # The rising sun, raised off the enamel on both faces of the head.
    arc = lambda r, d: [at(-r * math.cos(k * math.pi / 8), s * d, 256 - r * math.sin(k * math.pi / 8)) for k in range(9)]
    loft([arc(59, 88), arc(56, 99), arc(30, 104)])
    # Its plinth.
    loft([[at(x, s * d, r) for d, r in ((86, 258), (99, 258), (99, 288), (86, 288))] for x in (-88, 88)])
# The crown: a low base and three rays.
loft([[at(x * k, d * k, r) for x, d in ((-55, -20), (-55, 20), (-30, 34), (30, 34), (55, 20), (55, -20), (30, -34), (-30, -34))] for r, k in ((108, 1), (99, 0.92), (91, 0.6))])
for shape in ([(-14, 94), (-20, 28), (0, 14), (20, 28), (14, 94)], [(-58, 94), (-81, 68), (-67, 48), (-44, 54), (-26, 90)], [(58, 94), (81, 68), (67, 48), (44, 54), (26, 90)]):
    loft([[at(x, d, r) for x, r in shape] for d in (-14, 14)])
# The throat under the head, the haft with its rings, the pommel.
lathe([(283, 84), (296, 62), (309, 46)], 8)
lathe([(307, 46), (309, 50), (327, 50), (331, 45), (350, 45), (362, 34)], 12)
lathe([(360, 34), (536, 34)], 12)
lathe([(531, 38), (541, 46), (567, 46), (578, 36)], 12)
lathe([(576, 34), (840, 35)], 12)
lathe([(836, 42), (846, 50), (870, 50), (882, 41)], 12)
lathe([(880, 42), (925, 71), (957, 60), (995, 24)], 8)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bmesh.ops.triangulate(bm, faces=list(bm.faces))
bm.normal_update()


def texel(view, across, row):
    """The atlas point of a view's px: measured from its middle line."""
    a, b = CROPS[view]
    x = (FRONT, SIDE)[view] + across
    left = 0 if view == 0 else CROPS[0][1] - CROPS[0][0]
    return ((left + min(max(x, a + 2), b - 2) - a) / aw, 1 - (row - TOP) / ah)


for f in bm.faces:
    n = f.normal
    middle = f.calc_center_median()
    for loop in f.loops:
        depth, along, up = (c / SCALE for c in loop.vert.co)
        row = FIST - up
        if abs(n.y) > 0.72 * max(abs(n.x), abs(n.z), 0.01) and abs(n.y) >= abs(n.x):
            # Looks along the bar: the side view.
            spot = texel(1, depth * 0.97, row)
        else:
            if abs(n.z) > abs(n.x):
                # Looks up or down: the front view's own edge, a little inside its ink.
                row += 11 if n.z > 0 else -11
                along = along * 0.97
            spot = texel(0, along * 0.985, row)
        loop[uv].uv = spot

mesh = bpy.data.meshes.new("SunHammer")
bm.to_mesh(mesh)
bm.free()
hammer = bpy.data.objects.new("SunHammer", mesh)
bpy.context.scene.collection.objects.link(hammer)
bpy.context.view_layer.objects.active = hammer
hammer.select_set(True)
# Flat facets where the drawing has them, round where it is round.
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(34))

img = bpy.data.images.new("hammer", aw, ah, alpha=False)
img.pixels.foreach_set(atlas[::-1].astype("f").ravel())
img.scale(round(aw * TEX_H / ah), TEX_H)
img.filepath_raw = os.path.join(tempfile.mkdtemp(), "hammer.png")
img.file_format = "PNG"
img.save()
img.pack()
mat = bpy.data.materials.new("SunHammer")
mat.use_nodes = True
tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = img
mat.node_tree.links.new(tex.outputs[0], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
mesh.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(out), export_format="GLB", export_image_format="JPEG", export_jpeg_quality=92, export_animations=False)
print(f"[hammer] {len(mesh.polygons)} triangles, texture {img.size[0]}x{img.size[1]}, {hammer.dimensions[2]:.2f} m long, head {hammer.dimensions[1]:.2f} m wide")
