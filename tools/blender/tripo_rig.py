# Turns a character rigged in Tripo (its "Mixamo" skeleton preset) into the game's humanoid rig: the bones named as
# Meshy's (ADR 0008), so the animator, the ragdoll and anim_import.py's clip handling take it as they take a Meshy rig.
#
#   blender -b --factory-startup --python tools/blender/tripo_rig.py -- <champion> <tripo.glb> <out.glb>
#
# Input: art-source/characters/<champion>/tripo/*.glb, Tripo's export with the Mixamo preset (git-ignored like every
# source mesh). Output: a rigged GLB, no clips, in the space anim_import.py builds in (z up and facing -y in Blender,
# +z forward in glTF; feet on the floor at the origin; `height` meters tall).
#
# Steps:
#   1. Tripo writes every face with vertices of its own: the faces are welded where they meet (weights, smoothing and
#      decimation need a connected surface; UV seams stay, they are per face corner).
#   2. `cut` deletes whole faces: what image-to-3D added that the reference does not have (Hystrix's tail).
#      `cut_pieces` deletes whole connected pieces by a joint: a prop modelled in a fist (Trill's fork).
#   3. Reweight. The auto-rig spreads the arm and leg bones far past the limbs, onto whatever is near: Hystrix's crown of
#      quills rode his arms and tore open when they rose, and his snout rode the chest. A limb bone keeps its weight
#      only within a capsule round its own segments (`limbs`, radii in meters at the final size, fading between the
#      inner and the outer radius); what it loses goes to the spine chain, by height along it (each bone's share a tent
#      centred on its segment, so the bend is spread smoothly). Inside `head` (an ellipsoid round the Head joint) the
#      chain takes over outright, and the face rides the Head bone alone.
#   4. Rename the bones (Mixamo -> Meshy), fold the toe ends into the toes (the head top and the finger tips stay,
#      unweighted), add `headfront` (the point the ragdoll turns the face toward), keep the fingers (an open palm is a
#      pose the Meshy rig could not make).
#   5. Scale to `height` with the feet at the origin, shrink the texture to `texture`, keep only the colour.
#   6. Put the skeleton in the units of Meshy's builds: an Armature node scaled 0.01 over bones a hundred times larger.
# `props`: a prop made on its own (its `<prop>_tripo.glb` beside the body) put where a cut piece was, along that piece's
# long axis through the fist, on a bone of its own that carries it alone, joined into the body, its colour map laid in
# a strip under the body's so the model keeps one material (Trill's Fork). A colour map Tripo put behind a Mix node (a
# base colour factor of 0.8) is wired straight into Base Color.

import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import intersect_point_line

CONFIGS = {
    "quill": {
        "height": 2.3,
        "texture": 1024,
        # The tail Tripo gave him (a beaver's paddle, a rod at hip height straight back): every face whose corners
        # are all behind the hips by more than `behind`, within `half_width` of the middle and `band` of the hips'
        # height. Meters at the final size.
        "cut": [{"behind": 0.22, "half_width": 0.12, "band": (-0.25, 0.25)}],
        # Inner and outer radius about each limb segment, meters at the final size. The upper arm carries the
        # pauldron on his left shoulder, which sits further out than the arm.
        "limbs": {
            "clavicle": (0.10, 0.16),
            "upper_arm": (0.20, 0.27),
            "forearm": (0.14, 0.19),
            "hand": (0.16, 0.22),
            "thigh": (0.24, 0.32),
            "shin": (0.17, 0.23),
            "foot": (0.15, 0.20),
        },
        # The head: an ellipsoid about a point `up` above the Head joint and `ahead` in front of it, with these radii
        # (x across, y front-back, z up); within `inner` of its surface everything rides the Head bone alone, fading
        # to the chain over `blend` outside. The jaw and the snout are inside.
        "head": {"up": 0.10, "ahead": 0.12, "radii": (0.24, 0.30, 0.26), "blend": 0.10},
    },
    "feint": {
        "height": 2.3,
        "texture": 1024,
        # Tripo's 32 k, collapsed: up to six of her stand on the field at once (her Double, the Hall of Mirrors).
        "tris": 12000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            # Her feather mantle lies over the shoulders, 0.08-0.30 from the upper arm's line, and Tripo hung it on the
            # arms down to the chest: it tore into spikes when they rose. Her arms are thin (0.03-0.07): the capsules
            # hold the arm, the mantle goes to the chest.
            "clavicle": (0.08, 0.13),
            "upper_arm": (0.075, 0.105),
            "forearm": (0.07, 0.10),
            # The hand mirror in her left fist reaches 0.33 from the hand's line: all of it rides the hand.
            "hand": (0.34, 0.38),
            # The wing cape's two panels hang 0.13-0.46 from the thigh's line (her leg 0.05-0.10): they keep part of
            # the thigh, less the further out, so each panel goes with its leg partly and a long stride does not push
            # the leg through a panel that only the hips move.
            "thigh": (0.12, 0.45),
            "shin": (0.08, 0.13),
            "foot": (0.08, 0.13),
        },
        "head": {"up": 0.13, "ahead": 0.03, "radii": (0.17, 0.20, 0.20), "blend": 0.05},
    },
    "trill": {
        # The antennae arc 0.2 m over his head top (2.27 m): the head stands as tall as the roster's.
        "height": 2.45,
        "texture": 1024,
        # Tripo's 30 k, collapsed: the jabot's ruffles and twenty buttons are most of it.
        "tris": 13000,
        "keep_face": {"ahead": 0.05, "factor": 1.0},
        # The fork Tripo modelled in his left fist is a piece of its own (600 faces): it goes whole, and the Fork made
        # on its own takes its place (`props`).
        "cut_pieces": [{"near": "LeftHand", "radius": 0.4, "above": 0.5}],
        "props": [
            {
                # His Fork (art-source/characters/trill/tripo/fork_tripo.glb), fitted to the place and height of the
                # piece cut above, on a bone of its own in the left fist: the client hides it while the Fork stands on
                # the field. Its colour map goes into a strip under the body's (`atlas` pixels square), so the model
                # keeps one material.
                "src": "fork_tripo.glb",
                "fit": 0,
                "bone": "Fork",
                "parent": "LeftHand",
                "atlas": 128,
            }
        ],
        "limbs": {
            # His sleeves are slim (0.04-0.07 from the arm's line); the stand-up collar sits on the clavicles and
            # stays on the chest.
            "clavicle": (0.07, 0.12),
            "upper_arm": (0.085, 0.12),
            "forearm": (0.08, 0.115),
            "hand": (0.13, 0.17),
            # The coat's wing-veined tails hang behind and beside the thighs down to the knee: a wide, soft thigh
            # capsule, as Jana's cape, so each tail goes partly with its leg.
            "thigh": (0.12, 0.40),
            "shin": (0.07, 0.11),
            "foot": (0.08, 0.12),
        },
        "head": {"up": 0.12, "ahead": 0.03, "radii": (0.16, 0.18, 0.19), "blend": 0.05},
    },
    "fold": {
        "height": 2.3,
        "texture": 1024,
        # Tripo's 20.6 k, collapsed to the budget; her face is a dozen paper planes and the beak, spared.
        "tris": 14000,
        "keep_face": {"ahead": 0.06, "factor": 1.0},
        "limbs": {
            "clavicle": (0.07, 0.12),
            # The kimono's wide sleeves hang 0.10-0.20 from the arm's line: they ride the arm. Her arms are thin
            # (0.03-0.05) and the armpit is open in the A-pose, so the chest stays out of reach.
            "upper_arm": (0.16, 0.21),
            "forearm": (0.18, 0.23),
            "hand": (0.12, 0.16),
            # The jacket to mid-thigh: its skirt keeps part of the thigh, less the further out, as Jana's cape does.
            "thigh": (0.11, 0.30),
            "shin": (0.08, 0.13),
            "foot": (0.09, 0.14),
        },
        # The crane's head: from the beak's tip, hanging ahead to the collar, up to the crest and back to its folded
        # rear point; the neck under it is short and rides it, the collar does not.
        "head": {"up": 0.12, "ahead": 0.06, "radii": (0.18, 0.30, 0.25), "blend": 0.04},
    },
}

RENAME = {
    "Hips": "Hips",
    "Spine": "Spine02",
    "Spine1": "Spine01",
    "Spine2": "Spine",
    "Neck": "neck",
    "Head": "Head",
    "HeadTop_End": "head_end",
}
for side in ("Left", "Right"):
    for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"):
        RENAME[side + b] = side + b
# The chain the limbs give their weight back to, bottom to top: the bone and the joint its segment ends at.
CHAIN = [("Hips", "Spine"), ("Spine", "Spine1"), ("Spine1", "Spine2"), ("Spine2", "Neck"), ("Neck", "Head"), ("Head", "HeadTop_End")]

argv = sys.argv[sys.argv.index("--") + 1 :]
champion, src, out = argv[0], argv[1], argv[2]
cfg = CONFIGS[champion]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.find_armature() == rig)
# The armature sits under empties that stand the file up (their turns are quaternions): off them, where it stands.
bpy.context.view_layer.update()
mw = rig.matrix_world.copy()
rig.parent = None
rig.matrix_world = mw
for o in list(bpy.data.objects):
    if o not in (rig, body):
        bpy.data.objects.remove(o)
PRE = "mixamorig:" if any(b.name.startswith("mixamorig:") for b in rig.data.bones) else ""


def select_only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


# ---------- the transforms into the data ----------
# Tripo's file is z up with +x forward, and the importer turns the armature object to stand it up: put that turn into
# the bones and the mesh so both objects are identity.
# Each object on its own (applied together, the child is turned twice): the mesh off its parent, keeping where it
# stands, then both applied, then the mesh back under the armature.
mw = body.matrix_world.copy()
body.parent = None
body.matrix_world = mw
for o in (rig, body):
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()

# ---------- weld ----------

bm = bmesh.new()
bm.from_mesh(body.data)
n0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(body.data)
bm.free()
print(f"[tripo] welded {n0} -> {len(body.data.vertices)} vertices, {len(body.data.polygons)} faces")

# ---------- size ----------
# Scale both objects about the feet so the model stands `height` tall on the floor, then apply it.

zs = [v.co.z for v in body.data.vertices]
lo, hi = min(zs), max(zs)
k = cfg["height"] / (hi - lo)
bone = lambda n: rig.data.bones[PRE + n]
feet = (bone("LeftFoot").head_local + bone("RightFoot").head_local) / 2
body.parent = None
for o in (rig, body):
    o.matrix_world = Matrix.Scale(k, 4) @ Matrix.Translation(Vector((-feet.x, -feet.y, -lo))) @ o.matrix_world
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()
# The model must face -y (glTF +z): the snout is ahead of the Head joint. A model turned round in Tripo would be
# rigged and shipped walking backwards; stop here instead.
snout_y = min(v.co.y for v in body.data.vertices if abs(v.co.z - rig.data.bones[PRE + "Head"].head_local.z) < 0.15)
head_y = rig.data.bones[PRE + "Head"].head_local.y
print(f"[tripo] snout at y {snout_y:.2f} (Head joint at {head_y:.2f}): facing -y")
assert snout_y < head_y, "the model does not face -y (glTF +z): turn it in Tripo before exporting"
print(f"[tripo] height {hi - lo:.3f} -> {cfg['height']}")

J = {b.name[len(PRE) :]: b.head_local.copy() for b in rig.data.bones}
J_TAIL = {b.name[len(PRE) :]: b.tail_local.copy() for b in rig.data.bones}

# ---------- cut ----------

hips = J["Hips"]
cut_faces = set()
for c in cfg.get("cut", []):
    lo_band, hi_band = c["band"]
    for p in body.data.polygons:
        if all(
            body.data.vertices[i].co.y > hips.y + c["behind"]
            and abs(body.data.vertices[i].co.x - hips.x) < c["half_width"]
            and lo_band < body.data.vertices[i].co.z - hips.z < hi_band
            for i in p.vertices
        ):
            cut_faces.add(p.index)
# `cut_pieces`: whole connected pieces of the mesh (a prop modelled in a fist: Trill's fork) that lie within `radius`
# of a joint across the floor and reach more than `above` over it. Their points are kept for a prop put in their place.
CUT_BOUNDS = []
if cfg.get("cut_pieces"):
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    seen = set()
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, piece = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop()
            piece.append(g.index)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        vs = {v.co.copy().freeze() for i in piece for v in bm.faces[i].verts}
        for c in cfg["cut_pieces"]:
            j = J[c["near"]]
            if all(math.hypot(v.x - j.x, v.y - j.y) < c["radius"] for v in vs) and max(v.z for v in vs) > j.z + c["above"]:
                cut_faces.update(piece)
                lo_b = Vector([min(v[i] for v in vs) for i in range(3)])
                hi_b = Vector([max(v[i] for v in vs) for i in range(3)])
                CUT_BOUNDS.append([Vector(v) for v in vs])
                print(f"[tripo] piece of {len(piece)} faces by {c['near']}: {tuple(round(x, 3) for x in lo_b)} .. {tuple(round(x, 3) for x in hi_b)}")
    bm.free()
if cut_faces:
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in cut_faces], context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(body.data)
    bm.free()
print(f"[tripo] cut {len(cut_faces)} faces")

# ---------- reweight ----------


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def limb_chains(side):
    """(bone, segment start, segment end, radii) for one arm and one leg; the hand reaches to its middle finger."""
    s = side
    r = cfg["limbs"]
    hand_end = J.get(s + "HandMiddle4", J_TAIL[s + "Hand"])
    toe_end = J.get(s + "Toe_End", J_TAIL[s + "ToeBase"])
    return [
        (s + "Shoulder", J[s + "Shoulder"], J[s + "Arm"], r["clavicle"]),
        (s + "Arm", J[s + "Arm"], J[s + "ForeArm"], r["upper_arm"]),
        (s + "ForeArm", J[s + "ForeArm"], J[s + "Hand"], r["forearm"]),
        (s + "Hand", J[s + "Hand"], hand_end, r["hand"]),
        (s + "UpLeg", J[s + "UpLeg"], J[s + "Leg"], r["thigh"]),
        (s + "Leg", J[s + "Leg"], J[s + "Foot"], r["shin"]),
        (s + "Foot", J[s + "Foot"], toe_end, r["foot"]),
    ]


SEGMENTS = limb_chains("Left") + limb_chains("Right")


def limb_of(name):
    """The limb bone a vertex group belongs to (fingers belong to their hand, toe ends to their foot), or None."""
    for s in ("Left", "Right"):
        if name.startswith(s + "Hand"):
            return s + "Hand"
        if name in (s + "ToeBase", s + "Toe_End"):
            return s + "Foot"
        for b in ("Shoulder", "Arm", "ForeArm", "UpLeg", "Leg", "Foot"):
            if name == s + b:
                return name
    return None


# Which segments keep a limb group: the group's own segment and its neighbours along the limb (a vertex at the elbow
# is in reach of both the upper arm and the forearm).
LIMB_SEGS = {}
for i, (b, a, e, r) in enumerate(SEGMENTS):
    LIMB_SEGS.setdefault(b, []).append(i)
NEIGHBOURS = {}
for chain in (["Shoulder", "Arm", "ForeArm", "Hand"], ["UpLeg", "Leg", "Foot"]):
    for s in ("Left", "Right"):
        names = [s + c for c in chain]
        for i, n in enumerate(names):
            NEIGHBOURS[n] = names[max(0, i - 1) : i + 2]


def keep_factor(p, limb):
    """1 inside the capsules of the limb bone and its neighbours, fading to 0 at their outer radius."""
    best = 0.0
    for n in NEIGHBOURS[limb]:
        for i in LIMB_SEGS[n]:
            _, a, e, (r_in, r_out) = SEGMENTS[i]
            q, t = intersect_point_line(p, a, e)
            q = a if t < 0 else e if t > 1 else q
            d = (p - q).length
            best = max(best, 1.0 - smooth((d - r_in) / (r_out - r_in)))
    return best


chain_z = [(b, J[b].z, J[e].z) for b, e in CHAIN]


def chain_weights(p):
    """Spine-chain weights by height: each bone's a tent from the middle of the segment below to that of the one above."""
    mids = [(b, (z0 + z1) / 2) for b, z0, z1 in chain_z]
    z = p.z
    if z <= mids[0][1]:
        return {mids[0][0]: 1.0}
    if z >= mids[-1][1]:
        return {mids[-1][0]: 1.0}
    for (b0, m0), (b1, m1) in zip(mids, mids[1:]):
        if m0 <= z <= m1:
            t = (z - m0) / (m1 - m0)
            return {b0: 1 - t, b1: t}
    return {mids[-1][0]: 1.0}


hc = cfg["head"]
head_c = J["Head"] + Vector((0, -hc["ahead"], hc["up"]))
hr = Vector(hc["radii"])


def head_factor(p):
    d = p - head_c
    e = math.sqrt((d.x / hr.x) ** 2 + (d.y / hr.y) ** 2 + (d.z / hr.z) ** 2)
    # e is 1 on the surface; the blend is measured in meters out from it (roughly, along the mean radius).
    out = (e - 1) * (hr.x + hr.y + hr.z) / 3
    return 1.0 - smooth(out / hc["blend"])


groups = {g.index: g.name[len(PRE) :] for g in body.vertex_groups}
by_name = {g.name[len(PRE) :]: g for g in body.vertex_groups}


def group(n):
    if n not in by_name:
        by_name[n] = body.vertex_groups.new(name=PRE + n)
        groups[by_name[n].index] = n
    return by_name[n]


moved = 0
headed = 0
for v in body.data.vertices:
    p = v.co
    w = {groups[g.group]: g.weight for g in v.groups if g.weight > 0}
    total = sum(w.values())
    if total <= 0:
        continue
    w = {n: x / total for n, x in w.items()}
    freed = 0.0
    new = {}
    for n, x in w.items():
        limb = limb_of(n)
        if limb is None:
            new[n] = new.get(n, 0) + x
            continue
        # Below the knee there is nothing but leg: the claws reach past the toe's end, out of the foot's capsule,
        # and handing them to the hips would stretch them back to the floor in a stride.
        side = "Left" if limb.startswith("Left") else "Right"
        below_knee = limb[len(side) :] in ("UpLeg", "Leg", "Foot") and p.z < J[side + "Leg"].z
        k_keep = 1.0 if below_knee else keep_factor(p, limb)
        new[n] = new.get(n, 0) + x * k_keep
        freed += x * (1 - k_keep)
    if freed > 1e-4:
        moved += 1
        for n, x in chain_weights(p).items():
            new[n] = new.get(n, 0) + freed * x
    h = head_factor(p)
    if h > 1e-4:
        headed += 1
        # Toward the Head bone alone, by the head factor; what is not limb keeps the rest.
        new = {n: x * (1 - h) for n, x in new.items()}
        new["Head"] = new.get("Head", 0) + h
    for n in list(w):
        by_name[n].remove([v.index])
    s = sum(new.values())
    for n, x in new.items():
        if x / s > 1e-3:
            group(n).add([v.index], x / s, "REPLACE")
print(f"[tripo] reweighted: {moved} vertices gave limb weight back to the spine, {headed} ride the head")

# ---------- triangles ----------
# `tris`: collapsed to about this many after weighting (the collapse carries the UVs and the vertex groups), when
# Tripo's lowest face count is still over the budget (docs/PERFORMANCE.md §4).

if cfg.get("tris"):
    me = body.data
    tris = sum(len(f.vertices) - 2 for f in me.polygons)
    if tris > cfg["tris"]:
        dec = body.modifiers.new("Decimate", "DECIMATE")
        dec.ratio = cfg["tris"] / tris
        if cfg.get("keep_face"):
            # The face is spared, by this factor, what the rest pays for it: collapsed as hard as the rest, its seams
            # smeared the mouth's corners. The face is the head ellipsoid's front, ahead of the Head joint by more than
            # `ahead` (the hair, behind and above, is where most of a head's faces are, and is collapsed with the rest).
            keep = body.vertex_groups.new(name="_keep")
            for v in me.vertices:
                h = head_factor(v.co) * smooth((J["Head"].y - v.co.y) / cfg["keep_face"]["ahead"])
                if h > 1e-3:
                    keep.add([v.index], h, "REPLACE")
            dec.vertex_group = keep.name
            dec.invert_vertex_group = True
            dec.vertex_group_factor = cfg["keep_face"]["factor"]
        body.modifiers.move(len(body.modifiers) - 1, 0)
        select_only(body)
        bpy.ops.object.modifier_apply(modifier=dec.name)
        if "_keep" in body.vertex_groups:
            body.vertex_groups.remove(body.vertex_groups["_keep"])
        on_head = sum(1 for f in body.data.polygons if head_factor(f.center) > 0.5)
        on_face = sum(1 for f in body.data.polygons if head_factor(f.center) > 0.5 and J["Head"].y - f.center.y > 0.06)
        print(f"[tripo] triangles {tris} -> {sum(len(f.vertices) - 2 for f in body.data.polygons)} ({on_head} faces on the head, {on_face} on the face)")
        # Applying a modifier leaves the vertex group handles taken above stale.
        groups = {g.index: g.name[len(PRE) :] for g in body.vertex_groups}
        by_name = {g.name[len(PRE) :]: g for g in body.vertex_groups}

# ---------- bones ----------
# Senba the toe ends' weight (none, as a rule) into the toes and drop them, then rename. The head top and the finger
# tips stay: the head top is the ragdoll's crown (BoneRagdoll.ts), the finger tips frame the hand (key_clips.py).

DROPPED = {s + "Toe_End": s + "ToeBase" for s in ("Left", "Right")}
# A vertex left on a bone that is gone would stay where it stood at rest: its weight goes to the parent first.
for v in body.data.vertices:
    for g in list(v.groups):
        n = groups[g.group]
        if n in DROPPED and g.weight > 0:
            group(DROPPED[n]).add([v.index], g.weight, "ADD")
for n in DROPPED:
    if n in by_name:
        body.vertex_groups.remove(by_name.pop(n))

select_only(rig)
bpy.ops.object.mode_set(mode="EDIT")
eb = rig.data.edit_bones
for n in DROPPED:
    t = eb.get(PRE + n)
    if t:
        eb.remove(t)
head = eb[PRE + "Head"]
front = eb.new("headfront")
# The face's front: the snout tip's distance ahead of the Head joint, at its height (as Meshy places it).
snout = min((v.co for v in body.data.vertices if abs(v.co.z - head.head.z) < 0.08 and abs(v.co.x - head.head.x) < 0.1), key=lambda c: c.y)
front.head = Vector((head.head.x, snout.y, head.head.z))
front.tail = front.head + Vector((0, -0.1, 0))
front.parent = head
front.use_deform = False
for b in eb:
    if b.name.startswith(PRE):
        base = b.name[len(PRE) :]
        b.name = RENAME.get(base, base)
bpy.ops.object.mode_set(mode="OBJECT")
for g in body.vertex_groups:
    if g.name.startswith(PRE):
        base = g.name[len(PRE) :]
        g.name = RENAME.get(base, base)
rig.name = "Armature"
deform = {b.name for b in rig.data.bones if b.use_deform}
names_now = {g.index: g.name for g in body.vertex_groups}
bare = [v.index for v in body.data.vertices if not any(g.weight > 0 and names_now[g.group] in deform for g in v.groups)]
assert not bare, f"{len(bare)} vertices ride no bone"
print(f"[tripo] bones: {len(rig.data.bones)}, every vertex on a bone")

# ---------- props ----------
# `props`: a prop made on its own (Tripo, unrigged), put where the piece `fit` of `cut_pieces` was (scaled to its
# height, centred on it across the floor, standing on its lowest point), on a bone of its own (`bone`, a child of
# `parent`, from the grip up along the prop) that carries it alone. Joined into the body; its colour map is laid in a
# strip under the body's in `atlas_after` below.

PROP_FACES = []
for pc in cfg.get("props", []):
    import os

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(src), pc["src"]))
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in before]
    prop = next(o for o in new if o.type == "MESH")
    mw = prop.matrix_world.copy()
    prop.parent = None
    prop.matrix_world = mw
    for o in new:
        if o is not prop:
            bpy.data.objects.remove(o)
    select_only(prop)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    pts = CUT_BOUNDS[pc["fit"]]
    # The piece's long axis (its points' principal direction, pointing up) and where it passes through the fist: the
    # point on that axis nearest the fist's middle (the stem in the grip).
    names_now = {gg.index: gg.name for gg in body.vertex_groups}
    fist = [
        v.co
        for v in body.data.vertices
        if sum(gg.weight for gg in v.groups if names_now[gg.group].startswith(pc["parent"])) > 0.5
    ]
    mean = sum(pts, Vector()) / len(pts)
    cov = Matrix(((0, 0, 0), (0, 0, 0), (0, 0, 0)))
    for q in pts:
        d = q - mean
        for i in range(3):
            for j in range(3):
                cov[i][j] += d[i] * d[j]
    axis = Vector((0, 0, 1))
    for _ in range(50):
        axis = (cov @ axis).normalized()
    if axis.z < 0:
        axis = -axis
    fc = Vector([(min(c[i] for c in fist) + max(c[i] for c in fist)) / 2 for i in range(3)])
    through = mean + axis * (fc - mean).dot(axis)
    print(f"[tripo] the piece's axis passes {(through - fc).length:.3f} m from the fist's middle")
    lo_t = min((q - through).dot(axis) for q in pts)
    hi_t = max((q - through).dot(axis) for q in pts)
    # The prop made on its own stands upright on +z from its lowest point: turned onto the axis, scaled to the piece's
    # length along it, its foot where the piece's was.
    pz = [v.co.z for v in prop.data.vertices]
    px = [v.co.x for v in prop.data.vertices]
    py = [v.co.y for v in prop.data.vertices]
    k_p = (hi_t - lo_t) / (max(pz) - min(pz))
    c_p = Vector(((max(px) + min(px)) / 2, (max(py) + min(py)) / 2, min(pz)))
    turn_p = Vector((0, 0, 1)).rotation_difference(axis).to_matrix().to_4x4()
    foot = through + axis * lo_t
    prop.data.transform(Matrix.Translation(foot) @ turn_p @ Matrix.Scale(k_p, 4) @ Matrix.Translation(-c_p))
    print(f"[tripo] piece's axis {tuple(round(x, 3) for x in axis)} through the grip at {tuple(round(x, 3) for x in through)}")
    bm = bmesh.new()
    bm.from_mesh(prop.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(prop.data)
    bm.free()
    g = prop.vertex_groups.new(name=pc["bone"])
    g.add([v.index for v in prop.data.vertices], 1.0, "REPLACE")
    prop_mat = prop.data.materials[0]
    # Its colour map (behind a Mix node in Tripo's material, which the clean-up below drops): kept for the atlas.
    prop_img = next(n.image for n in prop_mat.node_tree.nodes if n.type == "TEX_IMAGE")
    prop_img.use_fake_user = True
    grip = through
    select_only(rig)
    bpy.ops.object.mode_set(mode="EDIT")
    pb_ = rig.data.edit_bones.new(pc["bone"])
    pb_.head = grip
    pb_.tail = grip + axis * hi_t
    pb_.parent = rig.data.edit_bones[pc["parent"]]
    pb_.use_deform = True
    bpy.ops.object.mode_set(mode="OBJECT")
    n_body = len(body.data.polygons)
    n_prop = len(prop.data.polygons)
    select_only(body, prop)
    bpy.ops.object.join()
    PROP_FACES.append((prop_mat.name, prop_img, pc["atlas"]))
    print(f"[tripo] prop {pc['src']}: {n_prop} faces, x{k_p:.3f}, on {pc['bone']} from the grip at {tuple(round(x, 3) for x in grip)}, {round(hi_t - lo_t, 3)} m long")

# ---------- materials ----------

for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    # Some exports (Senba's) multiply the colour map by a base colour factor (a Mix node, 0.8): the map goes straight
    # into Base Color instead, unscaled like every other body's, or it would be dropped below as unlinked.
    if bsdf and bsdf.inputs["Base Color"].links:
        mix = bsdf.inputs["Base Color"].links[0].from_node
        if mix.type == "MIX" and mix.blend_type == "MULTIPLY":
            tex = next((l.from_node for i in mix.inputs for l in i.links if l.from_node.type == "TEX_IMAGE"), None)
            if tex:
                nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
                nt.nodes.remove(mix)
                print(f"[tripo] {mat.name}: the colour map's multiply by a base colour factor dropped")
    for n in list(nt.nodes):
        if n.type == "TEX_IMAGE" and bsdf and not any(l.to_socket == bsdf.inputs["Base Color"] for l in n.outputs[0].links):
            nt.nodes.remove(n)
    if bsdf:
        bsdf.inputs["Metallic"].default_value = 0
        bsdf.inputs["Roughness"].default_value = 0.9
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > cfg["texture"]:
        img.scale(cfg["texture"], cfg["texture"])

# ---------- atlas_after ----------
# A prop's colour map in a strip under the body's (one material, one draw): the image grows by `atlas` rows, the
# body's UVs are squeezed into the top, the prop's into an `atlas`-pixel square at the strip's left.

me = body.data
uv = me.uv_layers.active.data
for prop_mat_name, prop_img, size in PROP_FACES:
    slots = [m.name if m else None for m in me.materials]
    pi = slots.index(prop_mat_name)
    bi = next(i for i, n in enumerate(slots) if n != prop_mat_name)
    tex = lambda m: next(n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE")
    body_img = tex(me.materials[bi])
    W, H = body_img.size
    prop_img.scale(size, size)
    big = bpy.data.images.new(body_img.name + "_atlas", W, H + size)
    px_body = list(body_img.pixels)
    px_prop = list(prop_img.pixels)
    px = [0.0] * (W * (H + size) * 4)
    # Blender's rows run bottom to top: the strip is rows 0..size, the body above it.
    for r in range(size):
        px[r * W * 4 : r * W * 4 + size * 4] = px_prop[r * size * 4 : (r + 1) * size * 4]
    px[size * W * 4 :] = px_body
    big.pixels = px
    big.pack()
    prop_img.use_fake_user = False
    for n in me.materials[bi].node_tree.nodes:
        if n.type == "TEX_IMAGE":
            n.image = big
    for p in me.polygons:
        is_prop = p.material_index == pi
        for li in p.loop_indices:
            u_, v_ = uv[li].uv
            if is_prop:
                uv[li].uv = (u_ * size / W, v_ * size / (H + size))
            else:
                uv[li].uv = (u_, (size + v_ * H) / (H + size))
        p.material_index = bi
    select_only(body)
    body.active_material_index = pi
    bpy.ops.object.material_slot_remove()
    print(f"[tripo] atlas {W}x{H + size}: the prop's map in a {size} px square under the body's")
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)

# ---------- units ----------
# Meshy's builds keep the skeleton in centimetre-sized units under an Armature node scaled down (0.0135), and the
# client counts on it: what it hangs on a bone is scaled with the bone (the generic wind-up glow on the weapon hand
# stays a point, as the champions' own code effects draw their casts). The same here: the data a hundred times larger,
# the armature object a hundredth, the mesh under it.
UNIT = 0.01
body.parent = None
for o in (rig, body):
    o.matrix_world = Matrix.Scale(1 / UNIT, 4) @ o.matrix_world
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
rig.scale = (UNIT, UNIT, UNIT)
body.parent = rig
body.matrix_parent_inverse = Matrix()
bpy.context.view_layer.update()

# ---------- export ----------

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
print(f"[tripo] wrote {out}")
