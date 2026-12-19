# Paints shade into a body's colour map: what image-to-3D leaves flat (Rosmar's blubber came out of Tripo as one fill).
#
#   blender -b --factory-startup --python tools/blender/paint_shade.py -- <id> <in.glb> <out.glb>
#
# The toon material (apps/client/src/game/render/toon.ts) lights the colour map in bands, so no light is painted
# here: only what a light cannot give a cel drawing, the painted detail of docs/MODELS.md §3.
#   1. Creases and folds: ambient occlusion over a short distance, so a fold of fat or the edge of a cuff gets its line.
#   2. Contact: ambient occlusion over a longer distance, gently: under the coat's hem, under the arms, where the body
#      meets the flippers.
#   3. Form: the back and the underside a touch darker than the front, and the last of the height above the floor
#      (the floor is not in the mesh, so occlusion does not see it).
# Everything multiplies the colour map and is baked to a new one on the same UVs (Cycles, an emission bake). Only the
# image inside the .glb is replaced, byte for byte: the mesh, its UVs, a skin if it is rigged already, stay as they
# were, so it runs on Tripo's raw export or on a rigged one alike.
#
# The config (CONFIG["<id>"]): `size` of the baked map (the build scales it down to its own `texture`), `crease` and
# `contact` as (distance as a fraction of the height, strength 0..1), `back`, `under` (how much darker a surface facing
# straight back or straight down is), `floor` (height fraction, how much darker at the floor), and optionally `folds`:
# ink lines of rolls of fat drawn round the hide (only where the colour map is the hide's blue) between two heights,
# `count` of them, wavy (`warp`), sagging toward the middle of each side as rolls hang (`sag`) and broken into strokes,
# for a body whose folds the mesh does not have. PAINT_PREVIEW=1 bakes small and fast, to tune the config by.
import bpy, sys, os, json, struct, tempfile, mathutils

CONFIG = {
    "solara": {
        # The Tripo albedo already carries the facial lines and gold trim.
        "size": 1024,
        "crease": (0.009, 0.38),
        "contact": (0.045, 0.22),
        "back": 0.06,
        "under": 0.13,
        "floor": (0.05, 0.14),
        "samples": 32,
    },
    "haul": {
        "size": 2048,
        "crease": (0.012, 0.55),
        "contact": (0.07, 0.35),
        "back": 0.12,
        "under": 0.25,
        "floor": (0.06, 0.25),
        # The rolls of blubber below the coat, drawn on as in his references (the mesh is a smooth sack there).
        "folds": {"bottom": 0.05, "top": 0.38, "count": 4, "width": 0.07, "warp": 0.45, "sag": 0.6, "strength": 0.5},
        "samples": 64,
    },
}

argv = sys.argv[sys.argv.index("--") + 1 :]
cid, src, dst = argv[0], argv[1], argv[2]
cfg = dict(CONFIG[cid])
if os.environ.get("PAINT_PREVIEW"):  # a quick, noisy bake to tune the config by
    cfg.update(size=1024, samples=12)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if cid == "solara":
    # The glTF importer can create an unskinned custom bone shape.
    meshes = [o for o in meshes if o.find_armature()]
assert len(meshes) == 1, f"one mesh expected, found {len(meshes)}"
ob = meshes[0]
mat = ob.active_material
assert mat and len(ob.material_slots) == 1, "one material expected"
pts = [ob.matrix_world @ mathutils.Vector(c) for c in ob.bound_box]
z0, z1 = min(p.z for p in pts), max(p.z for p in pts)
h = z1 - z0

nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
tex = bsdf.inputs["Base Color"].links[0].from_node
assert tex.type == "TEX_IMAGE", "the base colour must be an image"
N = nt.nodes.new
L = nt.links.new


def ao(distance, strength):
    """1 - strength * (1 - occlusion): white where open, darker in a crease."""
    a = N("ShaderNodeAmbientOcclusion")
    a.only_local = True
    a.samples = 16
    a.inputs["Distance"].default_value = distance * h
    m = N("ShaderNodeMath")
    m.operation = "MULTIPLY_ADD"  # occlusion * strength + (1 - strength)
    L(a.outputs["AO"], m.inputs[0])
    m.inputs[1].default_value = strength
    m.inputs[2].default_value = 1 - strength
    return m.outputs[0]


def mul(a, b):
    m = N("ShaderNodeMath")
    m.operation = "MULTIPLY"
    L(a, m.inputs[0])
    L(b, m.inputs[1])
    return m.outputs[0]


# Form: the world normal (glTF's +z, the front, is Blender's -y; up is +z).
geo = N("ShaderNodeNewGeometry")
sep = N("ShaderNodeSeparateXYZ")
L(geo.outputs["Normal"], sep.inputs[0])


def facing(axis_out, sign, k):
    """1 - k * max(0, sign * n): darker the more the surface faces that way."""
    m = N("ShaderNodeMath")
    m.operation = "MULTIPLY"
    L(axis_out, m.inputs[0])
    m.inputs[1].default_value = sign
    c = N("ShaderNodeMath")
    c.operation = "MAXIMUM"
    L(m.outputs[0], c.inputs[0])
    c.inputs[1].default_value = 0
    f = N("ShaderNodeMath")
    f.operation = "MULTIPLY_ADD"
    L(c.outputs[0], f.inputs[0])
    f.inputs[1].default_value = -k
    f.inputs[2].default_value = 1
    return f.outputs[0]


back = facing(sep.outputs["Y"], 1, cfg["back"])
under = facing(sep.outputs["Z"], -1, cfg["under"])
# Floor: a ramp over the lowest part of the height.
pos = N("ShaderNodeSeparateXYZ")
L(geo.outputs["Position"], pos.inputs[0])
ramp = N("ShaderNodeMapRange")
L(pos.outputs["Z"], ramp.inputs["Value"])
ramp.inputs["From Min"].default_value = z0
ramp.inputs["From Max"].default_value = z0 + cfg["floor"][0] * h
ramp.inputs["To Min"].default_value = 1 - cfg["floor"][1]
ramp.inputs["To Max"].default_value = 1

shade = mul(ao(*cfg["crease"]), ao(*cfg["contact"]))
shade = mul(shade, back)
shade = mul(shade, under)
shade = mul(shade, ramp.outputs[0])


def rng(value, a, b, lo, hi, smooth=False):
    m = N("ShaderNodeMapRange")
    m.clamp = True
    if smooth:
        m.interpolation_type = "SMOOTHSTEP"
    L(value, m.inputs["Value"])
    m.inputs["From Min"].default_value, m.inputs["From Max"].default_value = a, b
    m.inputs["To Min"].default_value, m.inputs["To Max"].default_value = lo, hi
    return m.outputs["Result"]


def op(kind, a, b=None, bv=None):
    m = N("ShaderNodeMath")
    m.operation = kind
    L(a, m.inputs[0])
    if b is not None:
        L(b, m.inputs[1])
    elif bv is not None:
        m.inputs[1].default_value = bv
    return m.outputs[0]


fo = cfg.get("folds")
if fo:
    # Bands along the height, warped by noise; a line where a band ends.
    noise = N("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.2 / h
    noise.inputs["Detail"].default_value = 1
    L(geo.outputs["Position"], noise.inputs["Vector"])
    hz = rng(pos.outputs["Z"], z0, z1, 0, 1)
    # Sag: a line hangs lower in the middle of the belly and of the back than on the flanks, smoothly round the body
    # (cos² of the angle round the vertical axis: 1 front and back, 0 at the flanks), `sag` tenths of the height.
    ang = op("ARCTAN2", pos.outputs["X"], pos.outputs["Y"])
    cs = op("COSINE", ang)
    sag = op("MULTIPLY", op("MULTIPLY", cs, cs), bv=fo["sag"] * 0.1)
    v = op("MULTIPLY", hz, bv=fo["count"] / fo["top"])
    v = op("ADD", v, op("MULTIPLY", op("SUBTRACT", noise.outputs["Fac"], bv=0.5), bv=2 * fo["warp"]))
    v = op("ADD", v, op("MULTIPLY", sag, bv=fo["count"] / fo["top"]))
    d = op("SUBTRACT", op("ABSOLUTE", op("SUBTRACT", op("FRACT", v), bv=0.5)), bv=0.5)  # 0 on the line, -0.5 between
    line = rng(op("ABSOLUTE", d), 0, fo["width"] / 2, 1, 0, smooth=True)
    # Only between the two heights, faded at both ends.
    region = op("MULTIPLY", rng(hz, fo["bottom"], fo["bottom"] + 0.04, 0, 1, True), rng(hz, fo["top"] - 0.05, fo["top"], 1, 0, True))
    # Only on the hide: blue clearly above red in the colour map (the coat, rope, tusks and harpoon are not).
    rgb = N("ShaderNodeSeparateColor")
    L(tex.outputs["Color"], rgb.inputs[0])
    hide = rng(op("SUBTRACT", rgb.outputs[2], rgb.outputs[0]), 0.04, 0.09, 0, 1)
    # Broken into strokes, as an inked line is.
    strokes = N("ShaderNodeTexNoise")
    strokes.inputs["Scale"].default_value = 6 / h
    L(geo.outputs["Position"], strokes.inputs["Vector"])
    stroke = rng(strokes.outputs["Fac"], 0.42, 0.56, 0, 1, True)
    ink = op("MULTIPLY", op("MULTIPLY", line, region), op("MULTIPLY", hide, stroke))
    dark = N("ShaderNodeMath")
    dark.operation = "MULTIPLY_ADD"  # 1 - strength * ink
    L(ink, dark.inputs[0])
    dark.inputs[1].default_value = -fo["strength"]
    dark.inputs[2].default_value = 1
    shade = mul(shade, dark.outputs[0])
col = N("ShaderNodeMix")
col.data_type = "RGBA"
col.blend_type = "MULTIPLY"
col.inputs["Factor"].default_value = 1
L(tex.outputs["Color"], col.inputs[6])
L(shade, col.inputs[7])
em = N("ShaderNodeEmission")
L(col.outputs[2], em.inputs[0])
out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
L(em.outputs[0], out.inputs["Surface"])

img = bpy.data.images.new("shaded", cfg["size"], cfg["size"])
target = N("ShaderNodeTexImage")
target.image = img
for n in nt.nodes:
    n.select = False
target.select = True
nt.nodes.active = target

sc = bpy.context.scene
if cid == "solara":
    sc.view_settings.view_transform = "Standard"  # Preserve the source albedo through save_render.
    sc.render.image_settings.file_format = "JPEG"
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = cfg["samples"]
sc.render.bake.margin = 16
sc.render.bake.margin_type = "EXTEND"
for o in bpy.context.scene.objects:
    o.select_set(False)
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.bake(type="EMIT")

tmp = os.path.join(tempfile.mkdtemp(), "shaded.jpg")
img.file_format = "JPEG"
sc.render.image_settings.quality = 92
img.save_render(tmp, scene=sc)
jpg = open(tmp, "rb").read()


# Replace the base colour image inside the .glb and write it out; nothing else changes.
def read_glb(path):
    b = open(path, "rb").read()
    jl = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20 : 20 + jl])
    bl = struct.unpack("<I", b[20 + jl : 24 + jl])[0]
    return j, b[28 + jl : 28 + jl + bl]


j, binc = read_glb(src)
assert len(j["buffers"]) == 1
m0 = j["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
iv = j["images"][j["textures"][m0]["source"]]["bufferView"]
j["images"][j["textures"][m0]["source"]]["mimeType"] = "image/jpeg"
views, chunks, off = j["bufferViews"], [], 0
for i, v in enumerate(views):
    data = jpg if i == iv else binc[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
    pad = (-off) % 4
    chunks.append(b"\0" * pad)
    off += pad
    v["byteOffset"] = off
    v["byteLength"] = len(data)
    chunks.append(data)
    off += len(data)
newbin = b"".join(chunks)
newbin += b"\0" * ((-len(newbin)) % 4)
j["buffers"][0]["byteLength"] = len(newbin)
js = json.dumps(j, separators=(",", ":")).encode()
js += b" " * ((-len(js)) % 4)
total = 12 + 8 + len(js) + 8 + len(newbin)
with open(dst, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, total))
    f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
    f.write(struct.pack("<II", len(newbin), 0x004E4942) + newbin)
print(f"paint_shade: {cid}: baked {cfg['size']} px into {dst}")
