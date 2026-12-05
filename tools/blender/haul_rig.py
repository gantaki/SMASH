# Rigs Rosmar's legless body (a walrus sitting up on his blubber, a flipper at each side and two behind) on the game's
# humanoid skeleton: Meshy's 24 bones by name (ADR 0008), so the animator (hips and legs are the lower half), the
# ragdoll (BoneRagdoll.ts) and the clip tools take him as they take any champion. He has no legs: the leg chains are
# laid in his side flippers, which he walks on; the two flippers behind ride the hips.
#
#   blender -b --factory-startup --python tools/blender/haul_rig.py -- <in.glb> <out.glb>
#
# Input: Tripo's unrigged export with its colour map painted (paint_shade.py), art-source/characters/haul/tripo/
# haul_shaded.glb (git-ignored like every source mesh): facing glTF +z, z up in Blender, normalised by Tripo to 1 tall
# to the harpoon's point. Joints below are given in that space (x his left, -y ahead, z up), read off its slices.
# Output: a rigged GLB, no clips, in the space the other builds are in (feet on the floor at the origin, `HEIGHT` to
# the top of his hat, the skeleton in Meshy's units under an Armature node scaled 0.01: tripo_rig.py step 6).
#
# Weights are set here, not by bone heat (Tripo's shells are not closed, and the harpoon runs through his fist):
#   - the harpoon's shells ride the Harpoon alone (a helper bone on RightHand, its copy: the clips hide the harpoon by
#     scaling it to 0 while it flies, and extract_prop.py cuts it from the build by it, without the fist), the hat's and
#     the eyes' the Head alone;
#   - the tusks and the moustache (found by their ivory in the colour map) and everything inside `HEAD` ride the Head,
#     blended to the neck;
#   - a limb bone keeps a vertex within a capsule round its chain (inner and outer radius), the arms' own shells
#     wholly; along the chain the weight is shared by tents centred on each bone's segment, so a joint bends smoothly;
#   - the vest's short sleeves (part of the vest's shell, wider than the capsule) ride the upper arm and forearm, found
#     over the cloth from their cuffs and fading out over the shoulder cap (`SLEEVE`), the studs on them too;
#   - what no limb keeps goes to the spine chain by height (the same tents), the hips taking all below them.

import heapq
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import intersect_point_line

HEIGHT = 2.1  # meters to the top of the hat, before the view's ×1.22 (the placeholder's hat stood at 2.12)
TEXTURE = 1024
TRIANGLES = 18000  # collapsed to about this after weighting (Tripo gives ~37 k; docs/PERFORMANCE.md §4)
HAT_TOP = 0.945  # in the input's units

# Joints in the input's space: (x, y, z), x his left, -y ahead.
SPINE = [  # bone: from this joint to the next
    ("Hips", (0, -0.06, 0.14)),
    ("Spine02", (0, -0.07, 0.30)),
    ("Spine01", (0, -0.08, 0.44)),
    ("Spine", (0, -0.085, 0.56)),
    ("neck", (0, -0.08, 0.69)),
    ("Head", (0, -0.08, 0.77)),
    ("head_end", (0, -0.09, HAT_TOP)),
]
# Left side; the right is mirrored, except the hand, which grips the harpoon further forward.
ARM = [
    ("Shoulder", (0.045, -0.08, 0.655)),
    ("Arm", (0.165, -0.085, 0.635)),
    ("ForeArm", (0.245, -0.09, 0.575)),
    ("Hand", (0.325, -0.095, 0.505)),
    (None, (0.392, -0.105, 0.445)),
]
ARM_R = {"Hand": (-0.33, -0.16, 0.51), None: (-0.372, -0.235, 0.495)}
LEG = [  # the side flipper: from inside the blubber out to the flipper's nails
    ("UpLeg", (0.12, -0.03, 0.16)),
    ("Leg", (0.22, -0.01, 0.07)),
    ("Foot", (0.29, -0.01, 0.025)),
    ("ToeBase", (0.33, -0.08, 0.015)),
    (None, (0.35, -0.145, 0.01)),
]
# Capsule radii round each chain, (inner, outer), input units.
RADII = {"arm": (0.055, 0.085), "leg": (0.05, 0.1)}
# The vest's short sleeves are part of the vest's shell, and the arm hangs close by his side: a sleeve is told from the
# vest's side panel under the arm not by its distance from the arm's line (the panel lies as near) but over the vest's
# surface, from its cuff (`cuff`: the band round the upper arm, between those shares of its length, within `r` of its
# line). The arm's capsule takes nothing of the vest. What lies within `hold` of the cuff along the cloth rides the
# arm wholly; beyond, the arm's share fades out by `fade` over the shoulder cap onto the vest's shoulder. Not down the
# panel: what lies further than `under` below the upper arm's line loses it over `under_fade` (a panel taken along let
# his side show through it, and a raised arm lifted it like a cape). The studs on the sleeve are shells of their own
# and ride the arm.
SLEEVE = {"cuff": (0.38, 0.56), "r": 0.085, "hold": 0.065, "fade": 0.1, "under": 0.06, "under_fade": 0.04}
# The head: an ellipsoid (centre, radii) inside which everything rides the Head, fading to the neck over `blend`.
HEAD = {"centre": (0, -0.12, 0.845), "radii": (0.13, 0.16, 0.1), "blend": 0.04}

argv = sys.argv[sys.argv.index("--") + 1 :]
src, out = argv[0], argv[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = next(o for o in bpy.data.objects if o.type == "MESH")
bpy.context.view_layer.update()
mw = body.matrix_world.copy()
body.parent = None
body.matrix_world = mw
for o in list(bpy.data.objects):
    if o is not body:
        bpy.data.objects.remove(o)


def select_only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


select_only(body)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = body.data

# ---------- weld, and the shells ----------
bm = bmesh.new()
bm.from_mesh(me)
n0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(me)
bm.free()
zs = [v.co.z for v in me.vertices]
assert abs(max(zs) - 1) < 0.02 and abs(min(zs)) < 0.02, "expected Tripo's normalised export (0..1 tall)"
snout = min(v.co.y for v in me.vertices if abs(v.co.z - 0.84) < 0.03 and abs(v.co.x) < 0.05)
assert snout < -0.15, "the model does not face -y (glTF +z)"
print(f"[haul] welded {n0} -> {len(me.vertices)} vertices, {len(me.polygons)} faces")

# ---------- the ivory: tusks and moustache, cut free ----------
# Found by their colour in the map: sure seeds (bright, warm, in front of the face and chest), grown over the mesh
# through anything still pale and not blue (the painted shade darkens the tips). The tusks' tips touch his chest and
# Tripo joined them to it: the faces wholly ivory are split off along their border, so the tusks ride the head and
# leave the chest behind when he turns it, instead of dragging a sheet of skin.
mat = body.active_material
tex = next(n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE").image
W, H = tex.size
px = tex.pixels[:]
uv = me.uv_layers.active.data
vert_uv = {}
for loop in me.loops:
    vert_uv.setdefault(loop.vertex_index, uv[loop.index].uv.copy())


def lin2srgb(c):
    return 1.055 * c ** (1 / 2.4) - 0.055 if c > 0.0031308 else 12.92 * c


def colour(i):
    u, v = vert_uv[i]
    x = min(W - 1, max(0, int(u % 1 * W)))
    y = min(H - 1, max(0, int(v % 1 * H)))
    k = (y * W + x) * 4
    return tuple(lin2srgb(px[k + j]) for j in range(3))


def near_face(co):
    return co.z > 0.6 and abs(co.x) < 0.16 and co.y < -0.05


def sure(c):
    return sum(c) / 3 > 0.72 and 0.03 < c[0] - c[2] < 0.22


def pale(c):
    return sum(c) / 3 > 0.6 and c[2] - c[0] < 0.02


bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
ivory = {v.index for v in bm.verts if near_face(v.co) and sure(colour(v.index))}
todo = list(ivory)
while todo:
    v = bm.verts[todo.pop()]
    for e in v.link_edges:
        o = e.other_vert(v)
        if o.index not in ivory and near_face(o.co) and pale(colour(o.index)):
            ivory.add(o.index)
            todo.append(o.index)
tusk_faces = {f for f in bm.faces if all(v.index in ivory for v in f.verts)}
border = [e for e in bm.edges if len({f in tusk_faces for f in e.link_faces}) > 1]
bmesh.ops.split_edges(bm, edges=border)
bm.verts.index_update()
ivory = {v.index for v in bm.verts if v.link_faces and all(f in tusk_faces for f in v.link_faces)}
bm.to_mesh(me)
bm.free()
print(f"[haul] ivory (tusks, moustache): {len(ivory)} vertices, cut free along {len(border)} edges")

parent = list(range(len(me.vertices)))


def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


for e in me.edges:
    a, b = find(e.vertices[0]), find(e.vertices[1])
    if a != b:
        parent[a] = b
shells = {}
for v in me.vertices:
    shells.setdefault(find(v.index), []).append(v.index)
shell_of = {i: r for r, vs in shells.items() for i in vs}


def bounds(vs):
    cs = [me.vertices[i].co for i in vs]
    return [min(c[k] for c in cs) for k in range(3)], [max(c[k] for c in cs) for k in range(3)]


rigid = {}  # shell root -> the bone it rides alone
for r, vs in shells.items():
    lo, hi = bounds(vs)
    if hi[0] < -0.32 and lo[2] > 0.1:
        rigid[r] = "Harpoon"  # the harpoon: shaft and head (not the right flipper's nails, as far out on the floor)
    elif lo[2] > 0.78:
        rigid[r] = "Head"  # the hat, the eyes
    elif lo[0] > 0.16 and lo[2] > 0.38:
        rigid[r] = "arm:Left"
    elif hi[0] < -0.17 and lo[2] > 0.38:
        rigid[r] = "arm:Right"
print("[haul] shells:", {b: sum(1 for x in rigid.values() if x == b) for b in set(rigid.values())}, f"of {len(shells)}")

# ---------- skeleton ----------
mirror = lambda p: (-p[0], p[1], p[2])
J = {}  # bone -> (head, tail) in input units
for (n, p), (_, q) in zip(SPINE, SPINE[1:]):
    J[n] = (Vector(p), Vector(q))
J["head_end"] = (Vector(SPINE[-1][1]), Vector(SPINE[-1][1]) + Vector((0, 0, 0.04)))
CHAINS = {}
for side in ("Left", "Right"):
    for kind, chain in (("arm", ARM), ("leg", LEG)):
        pts = []
        for n, p in chain:
            if side == "Right":
                p = ARM_R.get(n, mirror(p)) if kind == "arm" and n in ARM_R else mirror(p)
            pts.append((n, Vector(p)))
        CHAINS[(side, kind)] = pts
        for (n, p), (_, q) in zip(pts, pts[1:]):
            J[side + n] = (p, q)

arm_data = bpy.data.armatures.new("Armature")
rig = bpy.data.objects.new("Armature", arm_data)
bpy.context.scene.collection.objects.link(rig)
select_only(rig)
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones
PARENT = {
    "Spine02": "Hips", "Spine01": "Spine02", "Spine": "Spine01", "neck": "Spine", "Head": "neck", "head_end": "Head",
}
for s in ("Left", "Right"):
    PARENT.update({s + "Shoulder": "Spine", s + "Arm": s + "Shoulder", s + "ForeArm": s + "Arm", s + "Hand": s + "ForeArm"})
    PARENT.update({s + "UpLeg": "Hips", s + "Leg": s + "UpLeg", s + "Foot": s + "Leg", s + "ToeBase": s + "Foot"})
for n, (h, t) in J.items():
    b = eb.new(n)
    b.head, b.tail = h, t
    # Rolls square to the body: the bone's z toward the front (spine, legs) or up (arms).
    b.align_roll(Vector((0, 0, 1)) if "Arm" in n or "Hand" in n or "Shoulder" in n else Vector((0, -1, 0)))
for n, p in PARENT.items():
    eb[n].parent = eb[p]
    eb[n].use_connect = False
eb["head_end"].use_deform = False
front = eb.new("headfront")
front.head = Vector((0, snout, J["Head"][0].z))
front.tail = front.head + Vector((0, -0.04, 0))
front.parent = eb["Head"]
front.use_deform = False
harpoon = eb.new("Harpoon")
harpoon.head, harpoon.tail, harpoon.roll = eb["RightHand"].head.copy(), eb["RightHand"].tail.copy(), eb["RightHand"].roll
harpoon.parent = eb["RightHand"]
bpy.ops.object.mode_set(mode="OBJECT")
print(f"[haul] bones: {len(arm_data.bones)}")

# ---------- weights ----------


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def tents(s, mids):
    """Weights over bones whose segment middles are at `mids` (sorted (bone, s)): a tent between neighbours."""
    if s <= mids[0][1]:
        return {mids[0][0]: 1.0}
    if s >= mids[-1][1]:
        return {mids[-1][0]: 1.0}
    for (b0, m0), (b1, m1) in zip(mids, mids[1:]):
        if m0 <= s <= m1:
            t = (s - m0) / (m1 - m0)
            return {b0: 1 - t, b1: t}
    return {mids[-1][0]: 1.0}


def chain_param(p, pts):
    """Distance from the chain's polyline, and the arc length along it of the nearest point."""
    best, at, run = 1e9, 0.0, 0.0
    for (_, a), (_, e) in zip(pts, pts[1:]):
        q, t = intersect_point_line(p, a, e)
        t = max(0.0, min(1.0, t))
        q = a + (e - a) * t
        d = (p - q).length
        if d < best:
            best, at = d, run + t * (e - a).length
        run += (e - a).length
    return best, at


def chain_mids(pts):
    mids, run = [], 0.0
    for (n, a), (_, e) in zip(pts, pts[1:]):
        L = (e - a).length
        mids.append((n, run + L / 2))
        run += L
    return mids


spine_mids = [(n, (J[n][0].z + J[n][1].z) / 2) for n, _ in SPINE[:-2]]  # Hips .. neck by height
spine_mids.append(("Head", J["Head"][0].z + 0.02))
hc, hr = Vector(HEAD["centre"]), Vector(HEAD["radii"])


def head_factor(p):
    d = p - hc
    e = math.sqrt((d.x / hr.x) ** 2 + (d.y / hr.y) ** 2 + (d.z / hr.z) ** 2)
    return 1.0 - smooth((e - 1) * (hr.x + hr.y + hr.z) / 3 / HEAD["blend"])


def sleeve_shares(side):
    """The arm's share of each vertex of the vest round the upper arm of `side` (0..1): by the distance over the cloth
    from the sleeve's cuff (Dijkstra along the edges of the vest's shell)."""
    pts = CHAINS[(side, "arm")]
    a, e = pts[1][1], pts[2][1]  # the Arm joint and the elbow
    L = (e - a).length
    ax = (e - a) / L
    c0, c1 = SLEEVE["cuff"]
    seeds = []
    for v in me.vertices:
        if shell_of[v.index] in rigid:
            continue
        t = (v.co - a).dot(ax)
        if c0 * L <= t <= c1 * L and (v.co - a - ax * t).length < SLEEVE["r"]:
            seeds.append(v.index)
    assert seeds, f"no vertex of the vest in the {side} cuff band (SLEEVE['cuff'], SLEEVE['r']): move it"
    vest = max({shell_of[i] for i in seeds}, key=lambda r: sum(1 for i in seeds if shell_of[i] == r))
    seeds = [i for i in seeds if shell_of[i] == vest]
    vests.add(vest)
    far = SLEEVE["hold"] + SLEEVE["fade"]
    dist = {i: 0.0 for i in seeds}
    heap = [(0.0, i) for i in seeds]
    while heap:
        g, i = heapq.heappop(heap)
        if g > dist.get(i, 1e9) or g > far:
            continue
        for j in nbrs[i]:
            h = g + (me.vertices[i].co - me.vertices[j].co).length
            if h < dist.get(j, 1e9) and h <= far:
                dist[j] = h
                heapq.heappush(heap, (h, j))
    print(f"[haul] {side} sleeve: {len(seeds)} cuff vertices, {len(dist)} within {far} of it")
    up = Vector((0, 0, 1))
    up = (up - ax * up.dot(ax)).normalized()  # square to the upper arm, up

    def share(i, g):
        if g <= SLEEVE["hold"]:
            return 1.0
        below = -(me.vertices[i].co - a).dot(up)
        return (1.0 - smooth((g - SLEEVE["hold"]) / SLEEVE["fade"])) * (1.0 - smooth((below - SLEEVE["under"]) / SLEEVE["under_fade"]))

    return {i: share(i, g) for i, g in dist.items()}


nbrs = {v.index: [] for v in me.vertices}
for ed in me.edges:
    i, j = ed.vertices
    nbrs[i].append(j)
    nbrs[j].append(i)
vests = set()  # the vest's shell: the arms take it by its sleeves alone, not by their capsules
sleeves = {side: sleeve_shares(side) for side in ("Left", "Right")}


groups = {}


def add(n, i, w):
    if n not in groups:
        groups[n] = body.vertex_groups.new(name=n)
    groups[n].add([i], w, "REPLACE")


for v in me.vertices:
    p = v.co
    i = v.index
    r = rigid.get(shell_of[i])
    if r in ("Harpoon", "Head"):
        add(r, i, 1.0)
        continue
    w = {}
    free = 1.0
    for (side, kind), pts in CHAINS.items():
        d, s = chain_param(p, pts)
        r_in, r_out = RADII[kind]
        own = r == f"arm:{side}" and kind == "arm"
        if own:
            keep = 1.0
        elif kind == "arm" and shell_of[i] in vests:
            keep = 0.0
        else:
            keep = 1.0 - smooth((d - r_in) / (r_out - r_in))
        mids = chain_mids(pts)
        if kind == "arm":
            ks = sleeves[side].get(i, 0.0)
            if ks > keep:
                keep, mids = ks, mids[1:]
        keep = min(keep, free)
        if keep <= 1e-4:
            continue
        for n, x in tents(s, mids).items():
            w[side + n] = w.get(side + n, 0) + keep * x
        free -= keep
    if free > 1e-4:
        for n, x in tents(p.z, spine_mids).items():
            w[n] = w.get(n, 0) + free * x
    h = 1.0 if i in ivory else head_factor(p)
    if h > 1e-4:
        w = {n: x * (1 - h) for n, x in w.items()}
        w["Head"] = w.get("Head", 0) + h
    s = sum(w.values())
    for n, x in w.items():
        if x / s > 1e-3:
            add(n, i, x / s)
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = rig
body.parent = rig
bare = [v.index for v in me.vertices if not v.groups]
assert not bare, f"{len(bare)} vertices ride no bone"
print("[haul] weights:", ", ".join(f"{n} {sum(1 for v in me.vertices for g in v.groups if g.group == grp.index)}" for n, grp in sorted(groups.items())))

# ---------- size, floor, units ----------
# His feet are the middle of his base: the origin under the hips, the floor at 0, `HEIGHT` to the top of the hat; then
# Meshy's units (tripo_rig.py step 6).
k = HEIGHT / HAT_TOP
hips = J["Hips"][0]
UNIT = 0.01
body.parent = None
for o in (rig, body):
    o.matrix_world = Matrix.Scale(k / UNIT, 4) @ Matrix.Translation(Vector((-hips.x, -hips.y, 0))) @ o.matrix_world
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
rig.scale = (UNIT, UNIT, UNIT)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()

# ---------- triangles ----------
# Collapsed after weighting: the collapse carries the UVs and the vertex groups, and the shells and the tusks' cut have
# done their work by now.
tris = sum(len(f.vertices) - 2 for f in me.polygons)
if tris > TRIANGLES:
    dec = body.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = TRIANGLES / tris
    body.modifiers.move(len(body.modifiers) - 1, 0)
    select_only(body)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    print(f"[haul] triangles {tris} -> {sum(len(f.vertices) - 2 for f in body.data.polygons)}")

# ---------- material ----------
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Metallic"].default_value = 0
bsdf.inputs["Roughness"].default_value = 0.9
if tex.size[0] > TEXTURE:
    tex.scale(TEXTURE, TEXTURE)

select_only(rig, body)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_skins=True,
    export_animations=False,
    export_image_format="JPEG",
)
print(f"[haul] wrote {out}")
