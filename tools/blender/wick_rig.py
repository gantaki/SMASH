# Rigs Tenebra's wax body (a candle witch made of melted tallow: no legs, a bell-shaped mound of wax that spreads into
# a puddle on the floor, a torso and two long-fingered arms rising out of it, a melting face under a big witch's hat)
# on the game's humanoid skeleton: Meshy's 24 bones by name (ADR 0008), so the animator (hips and legs are the lower
# half), the ragdoll (BoneRagdoll.ts) and the clip tools take her as they take any champion, plus the fingers, the
# hat's crown and four helpers at the candles' wicks.
#
#   blender -b --factory-startup --python tools/blender/wick_rig.py -- <in.glb> <out.glb>
#
# Input: Tripo's export, art-source/characters/wick/tripo/wick_tripo.glb (facing glTF +z, z up in Blender, normalised
# by Tripo to 1 tall to the top of the hat). Tripo's own rig (its Mixamo preset) is thrown away: its auto-rig read her
# upside down (the hips and legs in the hat, the head chain pointing down into the mound, which rode the Head bone) and
# mirrored (its left arm in her right). Joints below are given in the input's space (x her left, -y ahead, z up), read
# off its slices. Output: a rigged GLB, no clips, in the space the other builds are in (the puddle on the floor at the
# origin, `HEIGHT` to the top of the hat, the skeleton in Meshy's units under an Armature node scaled 0.01:
# tripo_rig.py step 6).
#
# What each part of her rides (weights set here, by shell, capsule and height, not by bone heat):
#   - the mound and its puddle: the leg chains are laid in it, from inside the mound out to the puddle's lip at the
#     front-left and front-right, a soft wide capsule each (`LOBE`), so a clip can push a lobe of the puddle forward
#     (a creep instead of a stride) or spread both out (sinking into the Melt); the rest of the mound rides Hips and
#     Spine02 by height, so scaling those slumps the whole heap;
#   - the torso, the shawl and the belt: the spine by height (each bone's share a tent centred on its segment); the belt
#     and its buckle ride Spine01 alone, so the band stays a ring;
#   - the arms: a narrow capsule round each (`ARM_R`), so the shawl over the shoulder stays on the chest when an arm
#     rises; everything past the wrist is the hand's, the four fingers found on the mesh (below);
#   - the head: an ellipsoid round the face (`HEAD`) rides the Head alone, blended to the neck; the eyes, the teeth,
#     the hat's brim and band and the two candles on the brim ride it rigidly;
#   - the hat's crown, above its band: `Hat` and `HatTip`, a chain laid along the crown and its hooked tip by the
#     distance over the cloth from the band, so a clip can make it nod and flop;
#   - the two candles on the shoulders ride their clavicle (`LeftShoulder`, `RightShoulder`) rigidly.
#
# The fingers. Her hands are spread wide, a thumb and three long wax fingers each (a cartoon's four), and image-to-3D gives no clue where they are, so
# they are found on the surface: the distance over the hand from the wrist is measured, and the hand is swept from the
# fingertips down that distance; each fingertip starts a piece of its own, and a finger's base is where its piece runs
# into another (the elder piece, the longer finger, goes on). The thumb is the end finger of the fan that is shorter.
# Each finger is three bones and a tip, Mixamo's names as tripo_rig.py keeps them (`LeftHandIndex1`..`LeftHandIndex4`):
# Thumb, Index, Middle and Ring; there is no Pinky (key_clips.py's `spread` and `curl` name all four of a human hand).
#
# The candles' flames are not modelled (the game draws them, and their motion, as effects): `CandleHatL`,
# `CandleHatR`, `CandleShoulderL`, `CandleShoulderR` stand on the wicks' tops, pointing up, and ride what the candle
# rides. An effect finds them by name.

import heapq
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import intersect_point_line

HEIGHT = 2.5  # meters to the top of the hat, before the view's ×1.22 (her placeholder's hat stood at 2.6)
TEXTURE = 1024
TRIANGLES = 14000  # collapsed to about this after weighting (Tripo gives ~32 k; docs/PERFORMANCE.md §4)

# Joints in the input's space: (x, y, z), x her left, -y ahead.
SPINE = [  # bone: from this joint to the next
    ("Hips", (0, 0.0, 0.06)),
    ("Spine02", (0, 0.0, 0.22)),
    ("Spine01", (0, 0.0, 0.39)),  # the belt
    ("Spine", (0, 0.0, 0.50)),
    ("neck", (0, 0.005, 0.595)),
    ("Head", (0, 0.005, 0.64)),
    ("head_end", (0, 0.02, 0.84)),  # the crown under the hat (the ragdoll's crown)
]
# Left side; the right is mirrored. The hand's end is put on the middle finger's base once the fingers are found.
ARM = [
    ("Shoulder", (0.03, 0.02, 0.585)),
    ("Arm", (0.145, 0.03, 0.56)),
    ("ForeArm", (0.205, 0.035, 0.495)),
    ("Hand", (0.262, 0.04, 0.44)),
]
LEG = [  # a lobe of the mound: from inside it, down and out to the puddle's lip at the front-left
    ("UpLeg", (0.07, -0.03, 0.15)),
    ("Leg", (0.14, -0.08, 0.085)),
    ("Foot", (0.20, -0.14, 0.04)),
    ("ToeBase", (0.245, -0.19, 0.018)),
    (None, (0.275, -0.225, 0.008)),
]
# Capsules round the chains (inner, outer): within the inner radius a vertex is the chain's, beyond the outer it is
# not, smoothly between. The arm is as thin as the arm (the shawl hangs 0.06 above it); a lobe takes a wide soft share
# of the mound round it, which fades into the hips.
ARM_R = (0.032, 0.052)
LOBE = (0.06, 0.15)
# The head: an ellipsoid (centre, radii) inside which everything rides the Head, fading to the neck over `blend`.
HEAD = {"centre": (0, -0.02, 0.69), "radii": (0.085, 0.09, 0.07), "blend": 0.03}
# The hat's crown starts above its band: the cloth of the hat's shell above `crown` rides the Hat chain, by the
# distance over the cloth from there, fading in over `fade`.
HAT = {"crown": 0.835, "fade": 0.03}
# A finger is a piece of the hand that lasts at least this far (input units) before running into another: the drips
# on the back of the hand do not.
FINGER_MIN = 0.012
# A finger takes over from the palm over this far above its base (input units), so its first joint bends the knuckle,
# not a crease across the web between two fingers.
FINGER_BLEND = 0.022

argv = sys.argv[sys.argv.index("--") + 1 :]
src, out = argv[0], argv[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.data.uv_layers and len(o.data.vertices) > 1000)
bpy.context.view_layer.update()
mw = body.matrix_world.copy()
body.parent = None
body.matrix_world = mw
for o in list(bpy.data.objects):
    if o is not body:
        bpy.data.objects.remove(o)
for m in list(body.modifiers):
    body.modifiers.remove(m)
body.vertex_groups.clear()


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
face = min(v.co.y for v in me.vertices if abs(v.co.z - 0.67) < 0.02 and abs(v.co.x) < 0.04)
assert face < -0.06, "the model does not face -y (glTF +z)"
print(f"[wick] welded {n0} -> {len(me.vertices)} vertices, {len(me.polygons)} faces")

V = [v.co.copy() for v in me.vertices]
parent = list(range(len(V)))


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
for i in range(len(V)):
    shells.setdefault(find(i), []).append(i)
shell_of = [find(i) for i in range(len(V))]
nbrs = [[] for _ in V]
for ed in me.edges:
    i, j = ed.vertices
    nbrs[i].append(j)
    nbrs[j].append(i)


def bounds(vs):
    return [min(V[i][k] for i in vs) for k in range(3)], [max(V[i][k] for i in vs) for k in range(3)]


# What each shell is, by where it lies.
kind = {}
for r, vs in shells.items():
    lo, hi = bounds(vs)
    n = len(vs)
    if n > 3000 and lo[2] < 0.01:
        kind[r] = "mound"
    elif n > 3000:
        kind[r] = "body"
    elif n > 1000 and hi[2] > 0.98:
        kind[r] = "hat"
    elif n > 200 and lo[2] > 0.74:
        kind[r] = "candleHatL" if lo[0] > 0 else "candleHatR"
    elif n > 200 and lo[2] > 0.58:
        kind[r] = "candleShoulderL" if lo[0] > 0 else "candleShoulderR"
    elif lo[2] > 0.33 and hi[2] < 0.44:
        kind[r] = "belt"  # the band, the buckle, the rivets on it
    elif lo[2] > 0.64:
        kind[r] = "head"  # the eyes, the teeth, the rivets on the hat's band
    else:
        raise SystemExit(f"[wick] a shell of {n} vertices at {lo}..{hi} is nothing known: say what it rides")
census = {}
for r, k in kind.items():
    census[k] = census.get(k, 0) + 1
print("[wick] shells:", census)
for k in ("mound", "body", "hat", "candleHatL", "candleHatR", "candleShoulderL", "candleShoulderR"):
    assert census.get(k) == 1, f"expected one {k} shell, found {census.get(k, 0)}"
shell = {k: r for r, k in kind.items() if k not in ("belt", "head")}


def dijkstra(seeds, allowed, limit=1e9):
    dist = {i: 0.0 for i in seeds}
    heap = [(0.0, i) for i in seeds]
    while heap:
        g, i = heapq.heappop(heap)
        if g > dist.get(i, 1e9):
            continue
        for j in nbrs[i]:
            if j not in allowed:
                continue
            h = g + (V[i] - V[j]).length
            if h < dist.get(j, 1e9) and h <= limit:
                dist[j] = h
                heapq.heappush(heap, (h, j))
    return dist


def centre(vs):
    s = Vector()
    for i in vs:
        s += V[i]
    return s / len(vs)


def line(dist, members, g, band=0.004):
    """The middle of the cross-section of `members` at distance `g` over the surface (a centreline point)."""
    ring = [i for i in members if abs(dist[i] - g) < band]
    while not ring:
        band *= 2
        ring = [i for i in members if abs(dist[i] - g) < band]
    return centre(ring)


# ---------- the hands and their fingers ----------
mirror = lambda p: Vector((-p[0], p[1], p[2]))
body_set = set(shells[shell["body"]])
FINGERS = ("Thumb", "Index", "Middle", "Ring")  # what her hand has: no pinky
hands = {}  # side -> {"geo": {i: d}, "fingers": {name: (members, [joint points])}, "end": Vector}
for side in ("Left", "Right"):
    pts = [Vector(p) if side == "Left" else mirror(p) for _, p in ARM]
    elbow, wrist = pts[2], pts[3]
    axis = (wrist - elbow).normalized()
    sx = 1 if side == "Left" else -1
    region = {i for i in body_set if (V[i] - wrist).dot(axis) > -0.004 and (V[i] - wrist).length < 0.16 and V[i].x * sx > 0.2}
    ring = [i for i in region if (V[i] - wrist).dot(axis) < 0.004]
    assert ring, f"no vertex at the {side} wrist: move ARM's Hand"
    geo = dijkstra(ring, region)
    hand = [i for i in region if i in geo]
    # Sweep down from the fingertips: union-find over the vertices taken in order of falling distance.
    order = sorted(hand, key=lambda i: -geo[i])
    up = {}
    tip_of = {}  # piece root -> its tip's distance (the elder piece is the one whose tip is further)
    deaths = []  # (tip distance, base distance, root of the piece that ran into an elder one)

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for i in order:
        up[i] = i
        tip_of[i] = geo[i]
        for j in nbrs[i]:
            if j not in up:
                continue
            a, b = root(i), root(j)
            if a == b:
                continue
            young, old = (a, b) if tip_of[a] < tip_of[b] else (b, a)
            if tip_of[young] - geo[i] >= FINGER_MIN and young != i:
                deaths.append((tip_of[young], geo[i], young))
            up[young] = old
    # The pieces that lasted: three fingers ran into an elder one; the elder of all (the longest) never did.
    lasting = deaths
    assert len(lasting) == len(FINGERS) - 1, f"{side} hand: found {len(lasting) + 1} fingers, expected {len(FINGERS)}"
    elder = root(order[0])
    # The elder's base: where its neighbours' are (the median of the others').
    pieces = [(d[2], d[1]) for d in lasting] + [(elder, sorted(d[1] for d in lasting)[len(lasting) // 2])]
    # A piece's root is its tip: a vertex joins the piece it touches under that piece's root, and of two pieces that
    # meet the younger goes under the elder's.
    tips = dict(pieces)
    # Re-sweep to collect members: flood from each tip over vertices with distance >= its base, never crossing into
    # a vertex nearer another tip's flood first (by distance from the tip).
    owner = {}
    heap = []
    for t in tips:
        owner[t] = t
        heap.append((0.0, t, t))
    heapq.heapify(heap)
    best = {t: 0.0 for t in tips}
    while heap:
        g, i, t = heapq.heappop(heap)
        if g > best.get(i, 1e9) or owner.get(i) != t:
            continue
        for j in nbrs[i]:
            if j not in geo or geo[j] < tips[t] - 0.004:
                continue
            h = g + (V[i] - V[j]).length
            if h < best.get(j, 1e9):
                best[j] = h
                owner[j] = t
                heapq.heappush(heap, (h, j, t))
    members = {t: [i for i, o in owner.items() if o == t] for t in tips}
    # Name them along the fan: the order of the tips across the hand, the thumb at the end that is shorter.
    tip_dir = centre(list(tips)) - wrist
    a = tip_dir.normalized()
    proj = {t: (V[t] - wrist) - a * (V[t] - wrist).dot(a) for t in tips}
    spread = max(((p, q) for p in tips for q in tips), key=lambda pq: (proj[pq[0]] - proj[pq[1]]).length)
    s = (proj[spread[0]] - proj[spread[1]]).normalized()
    fan = sorted(tips, key=lambda t: proj[t].dot(s))
    length = lambda t: geo[t] - tips[t]
    if length(fan[-1]) < length(fan[0]):
        fan.reverse()
    named = dict(zip(FINGERS, fan))
    fingers = {}
    for name, t in named.items():
        base, end = tips[t], geo[t]
        mem = members[t]
        js = [line(geo, mem, base + (end - base) * f) for f in (0.0, 0.45, 0.75)] + [V[t].copy()]
        fingers[name] = (set(mem), js, base, end)
        print(f"[wick] {side} {name}: {len(mem)} vertices, {end - base:.3f} long, base {js[0].x:+.3f} {js[0].y:+.3f} {js[0].z:+.3f}")
    # The palm faces ahead (her hands are held open toward whoever she hexes): its normal is square to the hand's
    # length and the fan's spread, on the side of -y. The fingers' and the hand's rolls put their z on it, so a turn
    # about a finger's own x curls it into the palm.
    palm = (fingers["Middle"][1][0] - wrist).cross(s).normalized()
    if palm.y > 0:
        palm = -palm
    hands[side] = {"geo": geo, "region": set(hand), "fingers": fingers, "end": fingers["Middle"][1][0], "tips": tips, "palm": palm}

# ---------- the hat's crown ----------
hat_set = set(shells[shell["hat"]])
crown = {i for i in hat_set if V[i].z > HAT["crown"] - 0.02}
band = [i for i in crown if V[i].z < HAT["crown"]]
hat_geo = dijkstra(band, crown)
far = max(hat_geo.values())
hat_tip = max(hat_geo, key=hat_geo.get)
hat_mem = [i for i in crown if i in hat_geo]
HAT_J = [line(hat_geo, hat_mem, 0.0, 0.006), line(hat_geo, hat_mem, far * 0.5, 0.006), V[hat_tip].copy()]
print(f"[wick] hat crown: {len(hat_mem)} vertices, {far:.3f} over the cloth to the tip at {V[hat_tip].x:+.3f} {V[hat_tip].y:+.3f} {V[hat_tip].z:+.3f}")

# ---------- the candles' wicks ----------
wick_top = {}
for k in ("candleHatL", "candleHatR", "candleShoulderL", "candleShoulderR"):
    vs = shells[shell[k]]
    top = max(V[i].z for i in vs)
    wick_top[k] = centre([i for i in vs if V[i].z > top - 0.004])

# ---------- skeleton ----------
J = {}  # bone -> (head, tail) in input units
for (n, p), (_, q) in zip(SPINE, SPINE[1:]):
    J[n] = (Vector(p), Vector(q))
J["head_end"] = (Vector(SPINE[-1][1]), Vector(SPINE[-1][1]) + Vector((0, 0, 0.04)))
CHAINS = {}
for side in ("Left", "Right"):
    for kind_, chain in (("arm", ARM), ("leg", LEG)):
        pts = [(n, Vector(p) if side == "Left" else mirror(p)) for n, p in chain]
        if kind_ == "arm":
            pts.append((None, hands[side]["end"]))
        CHAINS[(side, kind_)] = pts
        for (n, p), (_, q) in zip(pts, pts[1:]):
            J[side + n] = (p, q)
    for name, (_, js, _, _) in hands[side]["fingers"].items():
        for k in range(3):
            J[f"{side}Hand{name}{k + 1}"] = (js[k], js[k + 1])
        J[f"{side}Hand{name}4"] = (js[3], js[3] + (js[3] - js[2]).normalized() * 0.01)
J["Hat"] = (HAT_J[0], HAT_J[1])
J["HatTip"] = (HAT_J[1], HAT_J[2])
CANDLE_BONES = {
    "candleHatL": ("CandleHatL", "Head"),
    "candleHatR": ("CandleHatR", "Head"),
    "candleShoulderL": ("CandleShoulderL", "LeftShoulder"),
    "candleShoulderR": ("CandleShoulderR", "RightShoulder"),
}
for k, (n, _) in CANDLE_BONES.items():
    J[n] = (wick_top[k] + Vector((0, 0, 0.004)), wick_top[k] + Vector((0, 0, 0.03)))

PARENT = {
    "Spine02": "Hips", "Spine01": "Spine02", "Spine": "Spine01", "neck": "Spine", "Head": "neck", "head_end": "Head",
    "Hat": "Head", "HatTip": "Hat",
}
for s in ("Left", "Right"):
    PARENT.update({s + "Shoulder": "Spine", s + "Arm": s + "Shoulder", s + "ForeArm": s + "Arm", s + "Hand": s + "ForeArm"})
    PARENT.update({s + "UpLeg": "Hips", s + "Leg": s + "UpLeg", s + "Foot": s + "Leg", s + "ToeBase": s + "Foot"})
    for name in FINGERS:
        PARENT[f"{s}Hand{name}1"] = s + "Hand"
        for k in (2, 3, 4):
            PARENT[f"{s}Hand{name}{k}"] = f"{s}Hand{name}{k - 1}"
for n, p in CANDLE_BONES.values():
    PARENT[n] = p
NO_DEFORM = {"head_end", "headfront"} | {n for n, _ in CANDLE_BONES.values()} | {f"{s}Hand{f}4" for s in ("Left", "Right") for f in FINGERS}

arm_data = bpy.data.armatures.new("Armature")
rig = bpy.data.objects.new("Armature", arm_data)
bpy.context.scene.collection.objects.link(rig)
select_only(rig)
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones
for n, (h, t) in J.items():
    b = eb.new(n)
    b.head, b.tail = h, t
    # Rolls square to the body: the bone's z toward the front (spine, legs, hat) or up (arms); the hands and fingers
    # are rolled to the palm below.
    b.align_roll(Vector((0, 0, 1)) if any(k in n for k in ("Arm", "Hand", "Shoulder")) else Vector((0, -1, 0)))
for side in ("Left", "Right"):
    for n in [side + "Hand"] + [f"{side}Hand{f}{k}" for f in FINGERS for k in (1, 2, 3, 4)]:
        eb[n].align_roll(hands[side]["palm"])
for n, p in PARENT.items():
    eb[n].parent = eb[p]
    eb[n].use_connect = False
front = eb.new("headfront")
front.head = Vector((0, face, J["Head"][0].z))
front.tail = front.head + Vector((0, -0.04, 0))
front.parent = eb["Head"]
for n in NO_DEFORM:
    eb[n].use_deform = False
bpy.ops.object.mode_set(mode="OBJECT")
print(f"[wick] bones: {len(arm_data.bones)}")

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


RIGID = {"belt": "Spine01", "head": "Head", "hat": "Head", "candleHatL": "Head", "candleHatR": "Head",
         "candleShoulderL": "LeftShoulder", "candleShoulderR": "RightShoulder"}
hat_mid = (hat_geo[hat_tip]) * 0.5
hat_mids = [("Hat", hat_mid * 0.5), ("HatTip", hat_mid * 1.5)]
weights = [None] * len(V)
for i, p in enumerate(V):
    k = kind[shell_of[i]]
    w = {}
    if k == "hat" and i in hat_geo:
        g = hat_geo[i]
        share = smooth(g / HAT["fade"])
        for n, x in tents(g, hat_mids).items():
            w[n] = share * x
        w["Head"] = 1 - share
        weights[i] = w
        continue
    if k in RIGID:
        weights[i] = {RIGID[k]: 1.0}
        continue
    free = 1.0
    for (side, kc), pts in CHAINS.items():
        if (kc == "arm") != (k == "body"):
            continue  # the arms take nothing of the mound, the lobes nothing of the torso
        hand = hands[side]
        if kc == "arm" and i in hand["region"]:
            # Past the wrist: the hand's, and a finger's above its base.
            keep = free
            wh = {}
            g = hand["geo"][i]
            for name, (mem, js, base, end) in hand["fingers"].items():
                if i in mem:
                    share = smooth((g - base + 0.004) / FINGER_BLEND)
                    fl = [(f"{side}Hand{name}{n + 1}", base + (end - base) * f) for n, f in enumerate((0.22, 0.6, 0.88))]
                    for n, x in tents(g, fl).items():
                        wh[n] = share * x
                    wh[side + "Hand"] = 1 - share
                    break
            else:
                d, s = chain_param(p, pts)
                for n, x in tents(s, chain_mids(pts)).items():
                    wh[side + n] = x
            for n, x in wh.items():
                w[n] = w.get(n, 0) + keep * x
            free = 0.0
            continue
        d, s = chain_param(p, pts)
        r_in, r_out = ARM_R if kc == "arm" else LOBE
        keep = min(1.0 - smooth((d - r_in) / (r_out - r_in)), free)
        if kc == "leg":
            keep *= 1.0 - smooth((p.z - 0.16) / 0.06)  # the lobes are the bottom of the heap, not its shoulders
        if keep <= 1e-4:
            continue
        for n, x in tents(s, chain_mids(pts)).items():
            w[side + n] = w.get(side + n, 0) + keep * x
        free -= keep
    if free > 1e-4:
        for n, x in tents(p.z, spine_mids).items():
            w[n] = w.get(n, 0) + free * x
    if k == "body":
        h = head_factor(p)
        if h > 1e-4:
            w = {n: x * (1 - h) for n, x in w.items()}
            w["Head"] = w.get("Head", 0) + h
    weights[i] = w

groups = {}
for i, w in enumerate(weights):
    # At most four bones a vertex (glTF's one set of joints), the rest given back to the strongest.
    top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
    s = sum(x for _, x in top)
    for n, x in top:
        if x / s > 1e-3:
            if n not in groups:
                groups[n] = body.vertex_groups.new(name=n)
            groups[n].add([i], x / s, "REPLACE")
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = rig
body.parent = rig
bare = [v.index for v in me.vertices if not v.groups]
assert not bare, f"{len(bare)} vertices ride no bone"
counts = {n: 0 for n in groups}
for v in me.vertices:
    for g in v.groups:
        counts[body.vertex_groups[g.group].name] += 1
print("[wick] weights:", ", ".join(f"{n} {c}" for n, c in sorted(counts.items())))

# ---------- size, floor, units ----------
# Her middle is the middle of her puddle: the origin under the hips, the floor at 0, `HEIGHT` to the top of the hat;
# then Meshy's units (tripo_rig.py step 6).
k = HEIGHT / max(zs)
hips = J["Hips"][0]
UNIT = 0.01
body.parent = None
for o in (rig, body):
    o.matrix_world = Matrix.Scale(k / UNIT, 4) @ Matrix.Translation(Vector((-hips.x, -hips.y, -min(zs)))) @ o.matrix_world
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
rig.scale = (UNIT, UNIT, UNIT)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()

# ---------- triangles ----------
# Collapsed after weighting (the collapse carries the UVs and the vertex groups). The detail that must survive (the
# face's eyes and teeth, the rivets, the candles, the fingers) is spared by a vertex group; the mound's drips and the
# hat take the cut: they are painted as much as modelled.
tris = sum(len(f.vertices) - 2 for f in me.polygons)
if tris > TRIANGLES:
    spare = body.vertex_groups.new(name="_spare")
    fine = set()
    for i in range(len(V)):
        kk = kind[shell_of[i]]
        if kk in ("head", "belt") or kk.startswith("candle") or any(i in hands[s]["region"] for s in hands):
            fine.add(i)
        elif kk == "body" and head_factor(V[i]) > 0.5:
            fine.add(i)
    spare.add(list(fine), 1.0, "REPLACE")
    dec = body.modifiers.new("Decimate", "DECIMATE")
    dec.vertex_group = spare.name
    dec.invert_vertex_group = True
    dec.vertex_group_factor = 1.0
    body.modifiers.move(len(body.modifiers) - 1, 0)
    # The ratio that lands near TRIANGLES with the spared part kept: found by a few tries.
    lo_r, hi_r = 0.05, 1.0
    for _ in range(8):
        dec.ratio = (lo_r + hi_r) / 2
        dg = bpy.context.evaluated_depsgraph_get()
        ev = body.evaluated_get(dg)
        n = sum(len(f.vertices) - 2 for f in ev.data.polygons)
        if n > TRIANGLES:
            hi_r = dec.ratio
        else:
            lo_r = dec.ratio
    dec.ratio = lo_r
    select_only(body)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    body.vertex_groups.remove(body.vertex_groups["_spare"])
    print(f"[wick] triangles {tris} -> {sum(len(f.vertices) - 2 for f in body.data.polygons)} (ratio {lo_r:.3f}, {len(fine)} vertices spared)")

# ---------- material ----------
mat = body.active_material
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Metallic"].default_value = 0
bsdf.inputs["Roughness"].default_value = 0.9
tex = next(n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE").image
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
print(f"[wick] wrote {out}")
