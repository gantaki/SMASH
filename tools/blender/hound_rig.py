# Rigs and animates Grakk's Hound (ADR 0008): Meshy only auto-rigs humanoids, so the four-legged companion gets a
# skeleton and clips made here.
#
#   blender -b --factory-startup --python tools/blender/hound_rig.py -- <output.glb>
#
# Input: art-source/characters/hound/meshy.glb (the image-to-3D mesh, facing +Z). The mesh is normalised to the
# space the bone positions below are given in: feet centred at the origin, 1 tall to the ear tips, and (measure space)
# x to the hound's left, y up, z forward, read off ortho_views.py's side view.
#
# Weights: Blender's bone-heat weighting fails on the raw Meshy mesh (it is not closed), so it runs on a voxel-remeshed
# copy and the weights are carried over to the real mesh by nearest face; a leg then keeps only its own side.
#
# Clips (30 fps): idle, walk (trot), run (rotary gallop), bite, pounce (the landing on a target), hit. The body (spine,
# neck, head, tail) is keyed by angles; the legs by where each paw's toe should be: a two-bone solve in the side plane
# places the upper and lower leg so the paw lands there, the paw keeps its own angle (it rolls over the toe as it
# leaves the floor and folds in the air), and a planted paw stays still on the floor whatever the body does. A leg that
# cannot reach slides its shoulder (the scapula) toward the paw. Nothing is hand-painted; a re-run rebuilds everything.
# The walk and run speeds at time scale 1 (game m/s, the planted paws' speed) are printed for characters.ts.

import math
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

SRC = "art-source/characters/hound/meshy.glb"
HEIGHT = 1.3  # ear tips in game meters; the placeholder's head sat at about 1.2
TEXTURE = 1024
FPS = 30
LEG_X = 0.065
VOXEL = 0.008  # remesh size of the weighting copy, in measure units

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
zs = [v.co.z for v in me.vertices]
lo, hi = min(zs), max(zs)
k = 1.0 / (hi - lo)
feet = [v.co for v in me.vertices if v.co.z < lo + (hi - lo) * 0.1]
cx = sum(c.x for c in feet) / len(feet)
cy = sum(c.y for c in feet) / len(feet)
me.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-cx, -cy, -lo)))
me.update()

# ---------- skeleton ----------
# name: (head, tail, parent), in measure space. A leg is upper (shoulder to elbow, hip to stifle), lower (to the wrist
# or hock) and paw (to the toe tip, on the floor).

BONES = {
    "Pelvis": ((0, 0.66, -0.30), (0, 0.70, -0.05), None),
    "Chest": ((0, 0.70, -0.05), (0, 0.68, 0.25), "Pelvis"),
    "Neck": ((0, 0.66, 0.27), (0, 0.80, 0.45), "Chest"),
    "Head": ((0, 0.80, 0.45), (0, 0.80, 0.67), "Neck"),
    "Tail1": ((0, 0.70, -0.34), (0, 0.71, -0.58), "Pelvis"),
    "Tail2": ((0, 0.71, -0.58), (0, 0.72, -0.86), "Tail1"),
}
for side, sx in (("L", 1), ("R", -1)):
    x = sx * LEG_X
    BONES.update(
        {
            f"FrontUpper.{side}": ((x, 0.55, 0.27), (x, 0.37, 0.26), "Chest"),
            f"FrontLower.{side}": ((x, 0.37, 0.26), (x, 0.12, 0.25), f"FrontUpper.{side}"),
            f"FrontPaw.{side}": ((x, 0.12, 0.25), (x, 0.02, 0.29), f"FrontLower.{side}"),
            f"HindUpper.{side}": ((x, 0.58, -0.33), (x, 0.40, -0.25), "Pelvis"),
            f"HindLower.{side}": ((x, 0.40, -0.25), (x, 0.18, -0.40), f"HindUpper.{side}"),
            f"HindPaw.{side}": ((x, 0.18, -0.40), (x, 0.02, -0.37), f"HindLower.{side}"),
        }
    )

arm_data = bpy.data.armatures.new("HoundRig")
rig = bpy.data.objects.new("HoundRig", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, (h, t, parent) in BONES.items():
    eb = arm_data.edit_bones.new(name)
    eb.head, eb.tail = M(*h), M(*t)
    eb.roll = 0
for name, (_, _, parent) in BONES.items():
    if parent:
        eb = arm_data.edit_bones[name]
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = False  # the shoulders and hips may slide (see solve_leg)
bpy.ops.object.mode_set(mode="OBJECT")

# ---------- weights ----------


def only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


proxy = body.copy()
proxy.data = body.data.copy()
scene.collection.objects.link(proxy)
remesh = proxy.modifiers.new("remesh", "REMESH")
remesh.mode = "VOXEL"
remesh.voxel_size = VOXEL
only(proxy)
bpy.ops.object.modifier_apply(modifier="remesh")
only(proxy, rig)
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
missing = [n for n in BONES if n not in proxy.vertex_groups]
assert not missing, f"bone heat left out {missing}"
for n in BONES:
    body.vertex_groups.new(name=n)
transfer = body.modifiers.new("transfer", "DATA_TRANSFER")
transfer.object = proxy
transfer.use_vert_data = True
transfer.data_types_verts = {"VGROUP_WEIGHTS"}
transfer.vert_mapping = "POLYINTERP_NEAREST"
transfer.layers_vgroup_select_src = "ALL"
transfer.layers_vgroup_select_dst = "NAME"
only(body)
bpy.ops.object.modifier_apply(modifier="transfer")
bpy.data.objects.remove(proxy)
# A leg keeps only its own side; what it held across the middle goes to the other bones, renormalised.
index = {g.index: g.name for g in body.vertex_groups}
for v in me.vertices:
    ws = {index[g.group]: g.weight for g in v.groups if g.weight > 0}
    keep = {n: w for n, w in ws.items() if not (n.endswith(".L") and v.co.x < -0.01 or n.endswith(".R") and v.co.x > 0.01)}
    if not keep:
        keep = {"Chest" if v.co.y < 0 else "Pelvis": 1.0}
    total = sum(keep.values())
    for n in ws:
        body.vertex_groups[n].remove([v.index])
    for n, w in keep.items():
        body.vertex_groups[n].add([v.index], w / total, "REPLACE")
body.parent = rig
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = rig

# ---------- materials ----------
# Only the colour texture is used (the client draws characters in its own cel look).

for mat in bpy.data.materials:
    if not mat.node_tree:
        continue
    for node in mat.node_tree.nodes:
        if node.type != "BSDF_PRINCIPLED":
            continue
        for inp in node.inputs:
            if inp.name not in ("Base Color", "Alpha"):
                for link in list(inp.links):
                    mat.node_tree.links.remove(link)
        node.inputs["Metallic"].default_value = 0.0

# ---------- pose machinery ----------
# Axes are in armature space: PITCH is the side-to-side axis (+ turns a bone's far end up and forward: tips a leg's
# foot forward, lifts a head, lowers the tail), YAW is up (+ turns toward the hound's left), ROLL is forward.
# A clip function returns (body, root, legs) for t in 0..1:
#   body  {bone: [(axis, degrees), ...]} relative to the parent, for the spine, neck, head and tail;
#   root  (forward, up): the pelvis' shift from rest, in measure units;
#   legs  {"FL"|"FR"|"HL"|"HR": (forward, up, paw)}: the toe tip's offset from rest and the paw's angle (degrees of
#         PITCH in armature space: + rolls the heel up over the toe, - folds the paw back); a leg left out stands.

PITCH = Vector((-1, 0, 0))
YAW = Vector((0, 0, 1))
ROLL = Vector((0, -1, 0))
rest = {b.name: b.matrix_local.to_quaternion() for b in arm_data.bones}
LEGS = {"FL": ("Front", "L"), "FR": ("Front", "R"), "HL": ("Hind", "L"), "HR": ("Hind", "R")}
SLIDE = 0.06  # how far a shoulder or hip may slide toward a paw it cannot reach otherwise


def turn(turns):
    q = Quaternion()
    for axis, deg in turns:
        q = Quaternion(axis, math.radians(deg)) @ q
    return q


def local(bone, q):
    """An armature-space rotation as the bone's own (rest-frame) rotation."""
    b = rest[bone]
    return b.inverted() @ q @ b


def fu(v):
    """Side-plane coordinates (forward, up) of an armature-space point."""
    return Vector((-v.y, v.z))


def angle(v):
    return math.atan2(v.y, v.x)


def side_point(bone, end):
    p = BONES[bone][end]
    return Vector((p[2], p[1]))


LEG_REST = {}
for key, (part, s) in LEGS.items():
    a = side_point(f"{part}Upper.{s}", 0)
    b = side_point(f"{part}Lower.{s}", 0)
    c = side_point(f"{part}Paw.{s}", 0)
    d = side_point(f"{part}Paw.{s}", 1)
    LEG_REST[key] = {
        "l1": (b - a).length,
        "l2": (c - b).length,
        "a1": angle(b - a),
        "a2": angle(c - b),
        "paw": d - c,
        "toe": d,
        "x": BONES[f"{part}Upper.{s}"][0][0],
        "bend": -1 if part == "Front" else 1,  # the elbow points back, the stifle forward
    }
reach_misses = {}


def solve_leg(key, toe_off, up, paw_deg, clip):
    """Poses one leg so its toe tip is at rest + (toe_off forward, up) with the paw at paw_deg."""
    part, s = LEGS[key]
    r = LEG_REST[key]
    upper = rig.pose.bones[f"{part}Upper.{s}"]
    lower = rig.pose.bones[f"{part}Lower.{s}"]
    paw = rig.pose.bones[f"{part}Paw.{s}"]
    parent = upper.parent
    qp = parent.matrix.to_quaternion() @ rest[parent.name].inverted()
    head = upper.head.copy()
    a = fu(head)
    pr = math.radians(paw_deg)
    c = r["toe"] + Vector((toe_off, up)) - Matrix.Rotation(pr, 2) @ r["paw"]
    l1, l2 = r["l1"], r["l2"]
    d = (c - a).length
    slide = Vector((0, 0))
    if d > (l1 + l2) * 0.998:
        need = d - (l1 + l2) * 0.998
        slide = (c - a).normalized() * min(need, SLIDE)
        reach_misses[clip] = max(reach_misses.get(clip, 0.0), need - min(need, SLIDE))
        a = a + slide
        d = (c - a).length
    d = max(min(d, (l1 + l2) * 0.9999), abs(l1 - l2) + 1e-4)
    al = math.acos(max(-1.0, min(1.0, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
    t1 = angle(c - a) + r["bend"] * al
    b = a + Vector((math.cos(t1), math.sin(t1))) * l1
    t2 = angle(c - b)
    # The shoulder may have moved sideways with the body's roll; the leg leans back under it so the paw stays put.
    lean = Quaternion(ROLL, -math.asin(max(-0.5, min(0.5, (head.x - r["x"]) / 0.5))))
    q1 = lean @ Quaternion(PITCH, t1 - r["a1"])
    q2 = lean @ Quaternion(PITCH, t2 - r["a2"])
    q3 = lean @ Quaternion(PITCH, pr)
    upper.location = (qp @ rest[upper.name]).inverted() @ Vector((0, -slide.x, slide.y))
    upper.rotation_quaternion = local(upper.name, qp.inverted() @ q1)
    lower.rotation_quaternion = local(lower.name, q1.inverted() @ q2)
    paw.rotation_quaternion = local(paw.name, q2.inverted() @ q3)


def apply(frame, clip):
    body_pose, (fwd, up), legs = frame
    for pb in rig.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = local(pb.name, turn(body_pose.get(pb.name, [])))
        pb.location = (0, 0, 0)
    rig.pose.bones["Pelvis"].location = rest["Pelvis"].inverted() @ Vector((0, -fwd, up))
    bpy.context.view_layer.update()
    for key in LEGS:
        solve_leg(key, *legs.get(key, (0.0, 0.0, 0.0)), clip)


# ---------- curves ----------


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


def linear(keys, t):
    """Like keyed, but straight between keys."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return keys[-1][1]


def hermite(p0, p1, m0, m1, s):
    s2, s3 = s * s, s * s * s
    return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * m1


def step(phase, stance, stride, lift, center, front, carry=0.4):
    """One leg of a gait at `phase` (0..1, 0 = touchdown): (toe forward, toe up, paw angle). On the floor for the
    first `stance` of the cycle, the toe going back at an even speed from center + stride/2 to center - stride/2 and
    rolling the heel up toward the end; then it lifts, folds and swings forward on a curve whose ends keep `carry` of
    the stance speed, and opens the paw to land."""
    p = phase % 1.0
    if p < stance:
        u = p / stance
        heel = (34 if front else 30) * smooth((u - 0.55) / 0.45)
        return center + stride * (0.5 - u), 0.0, heel
    s = (p - stance) / (1 - stance)
    m = -stride * (1 - stance) / stance * carry
    fwd = hermite(center - stride / 2, center + stride / 2, m, m, s)
    up = lift * math.sin(math.pi * min(1.0, s * 1.12)) ** 0.8
    if front:
        paw = linear([(0, 34), (0.3, -75), (0.7, -45), (0.92, 8), (1, 0)], s)
    else:
        paw = linear([(0, 30), (0.25, 38), (0.65, 12), (1, 0)], s)
    return fwd, up, paw


# ---------- clips ----------

WALK_T, WALK_STANCE, WALK_STRIDE = 0.46, 0.56, 0.34
RUN_T, RUN_STANCE, RUN_STRIDE = 0.34, 0.27, 0.42


def walk(t):
    """Trot: diagonal pairs (left fore with right hind) step together, half a cycle apart. The body dips as each pair
    takes the weight, the hips roll toward the leg in the air, the head nods a beat late and the tail swings."""
    phases = {"FL": t, "HR": t + 0.02, "FR": t + 0.5, "HL": t + 0.52}
    legs = {}
    for key, ph in phases.items():
        front = key[0] == "F"
        legs[key] = step(ph, WALK_STANCE, WALK_STRIDE, 0.085 if front else 0.075, 0.0, front)
    dip = math.cos(4 * math.pi * (t - WALK_STANCE / 2))
    side = math.sin(2 * math.pi * t)
    nod = math.cos(4 * math.pi * (t - WALK_STANCE / 2 - 0.07))
    body = {
        "Pelvis": [(ROLL, 3 * side), (YAW, 2 * side)],
        "Chest": [(ROLL, -4 * side), (YAW, -3 * side), (PITCH, 1 * dip)],
        "Neck": [(PITCH, -4 + 3 * nod), (YAW, 2 * side)],
        "Head": [(PITCH, -1.5 * nod)],
        "Tail1": [(PITCH, -10), (YAW, 14 * math.sin(2 * math.pi * t - 0.6))],
        "Tail2": [(PITCH, 4), (YAW, 18 * math.sin(2 * math.pi * t - 1.7))],
    }
    return body, (0.0, -0.026 - 0.012 * dip), legs


def run(t):
    """Rotary gallop: hind left, hind right, fore right, fore left. The back curls as the hind legs reach under the
    body (the gathered flight after the forelegs leave the floor) and stretches as they push off and the forelegs
    reach out; the head stays steady and the tail streams behind."""
    phases = {"HL": t, "HR": t - 0.09, "FR": t - 0.38, "FL": t - 0.47}
    centers = {"HL": 0.06, "HR": 0.06, "FR": -0.02, "FL": -0.02}
    legs = {}
    for key, ph in phases.items():
        front = key[0] == "F"
        legs[key] = step(ph, RUN_STANCE, RUN_STRIDE, 0.17 if front else 0.15, centers[key], front, carry=0.25)
    flex = math.cos(2 * math.pi * (t - 0.9))  # +1 gathered (back curled), -1 stretched
    tilt = math.cos(2 * math.pi * (t - 0.2))  # + nose up while the hind legs drive, - while the forelegs take it
    pelvis = 4 * tilt + 9 * flex
    chest = -16 * flex
    neck_abs = -16 + 5 * math.cos(2 * math.pi * (t - 0.55))
    body = {
        "Pelvis": [(PITCH, pelvis)],
        "Chest": [(PITCH, chest)],
        "Neck": [(PITCH, neck_abs - (pelvis + chest))],
        "Head": [(PITCH, -2 - neck_abs * 0.4)],
        "Tail1": [(PITCH, 6 + 12 * flex)],
        "Tail2": [(PITCH, 10 * math.cos(2 * math.pi * (t - 0.9) - 1.2))],
    }
    return body, (0.02 * flex, -0.035 + 0.03 * math.cos(2 * math.pi * (t - 0.85))), legs


def idle(t):
    """Standing alert: quick breaths that lift the chest, the head looking about, the tail wagging."""
    breath = math.sin(2 * math.pi * 4 * t)
    look = math.sin(2 * math.pi * t)
    body = {
        "Pelvis": [(PITCH, 0.6 * breath)],
        "Chest": [(PITCH, -1.6 * breath), (ROLL, 1.5 * look)],
        "Neck": [(YAW, 12 * look), (PITCH, 3 * math.sin(2 * math.pi * 2 * t + 0.5) - 1.2 * breath)],
        "Head": [(ROLL, -5 * math.sin(2 * math.pi * t + 0.8)), (PITCH, 2 * breath)],
        "Tail1": [(PITCH, -14), (YAW, 16 * math.sin(2 * math.pi * 6 * t))],
        "Tail2": [(YAW, 22 * math.sin(2 * math.pi * 6 * t - 1.3))],
    }
    return body, (0.0, -0.008 + 0.006 * breath), {}


def bite(t):
    """Draws the head back over a set stance, then lunges: the body drives forward over planted paws and the neck
    stretches out level so the jaws snap ahead at the target's height; a shake, and it lets go."""
    reach = keyed([(0, 0), (0.18, -0.04), (0.32, 0.11), (0.64, 0.09), (1, 0)], t)
    drop = keyed([(0, 0), (0.18, 0.01), (0.32, -0.03), (0.64, -0.025), (1, 0)], t)
    neck = keyed([(0, 0), (0.18, 16), (0.32, -22), (0.64, -18), (1, 0)], t)
    head = keyed([(0, 0), (0.18, -4), (0.32, 16), (0.64, 12), (1, 0)], t)
    lean = keyed([(0, 0), (0.18, 3), (0.32, -4), (0.64, -3), (1, 0)], t)
    shake = 14 * math.sin(2 * math.pi * 2.5 * (t - 0.34) / 0.3) * (1 - smooth((t - 0.34) / 0.3)) if t > 0.34 else 0
    body = {
        "Pelvis": [(PITCH, lean * 0.5)],
        "Chest": [(PITCH, lean)],
        "Neck": [(PITCH, neck), (YAW, shake)],
        "Head": [(PITCH, head), (ROLL, -shake * 0.7)],
        "Tail1": [(PITCH, keyed([(0, -10), (0.32, -20), (1, -10)], t))],
        "Tail2": [(PITCH, -4)],
    }
    return body, (reach, drop), {}


def pounce(t):
    """The landing on a target: a quick crouch, a spring forward (forelegs reaching, hind legs thrown back), the
    forepaws slamming down ahead to pin it with the head driving down and shaking, then a few steps back to stand."""
    crouch = keyed([(0, 0), (0.1, 1), (0.2, 0), (1, 0)], t)
    fly = keyed([(0, 0), (0.12, 0), (0.28, 1), (0.4, 0), (1, 0)], t)
    pin = keyed([(0, 0), (0.32, 0), (0.42, 1), (0.66, 1), (0.92, 0), (1, 0)], t)
    fwd = keyed([(0, 0), (0.1, -0.04), (0.3, 0.22), (0.42, 0.3), (0.68, 0.28), (1, 0)], t)
    up = -0.07 * crouch + 0.16 * fly - 0.05 * pin
    shake = 12 * math.sin(2 * math.pi * 2 * (t - 0.44) / 0.22) * (1 - smooth((t - 0.44) / 0.22)) if 0.44 < t < 0.66 else 0
    body = {
        "Pelvis": [(PITCH, 3 * fly - 7 * pin - 4 * crouch)],
        "Chest": [(PITCH, -3 * crouch + 2 * fly)],
        "Neck": [(PITCH, -12 * crouch - 6 * fly - 26 * pin), (YAW, shake)],
        "Head": [(PITCH, 6 * crouch + 10 * fly + 14 * pin), (ROLL, -0.6 * shake)],
        "Tail1": [(PITCH, 12 * crouch - 20 * fly - 10 * pin)],
        "Tail2": [(PITCH, -10 * fly)],
    }
    legs = {}
    for i, s in enumerate("LR"):
        o = 0.07 * i  # the right legs step back a beat after the left
        legs[f"F{s}"] = (
            keyed([(0, 0), (0.12, -0.01), (0.28, 0.42), (0.42, 0.44), (0.68 + o, 0.44), (0.86 + o, 0)], t),
            keyed([(0, 0), (0.12, 0), (0.27, 0.2), (0.42, 0), (0.68 + o, 0), (0.77 + o, 0.07), (0.86 + o, 0)], t),
            keyed([(0, 0), (0.1, 30), (0.19, -35), (0.3, 15), (0.42, 0)], t),
        )
        legs[f"H{s}"] = (
            keyed([(0, 0), (0.2, 0), (0.4, 0.3), (0.72 + o, 0.3), (0.9 + o, 0)], t),
            keyed([(0, 0), (0.2, 0), (0.28, 0.1), (0.4, 0), (0.72 + o, 0), (0.81 + o, 0.06), (0.9 + o, 0)], t),
            keyed([(0, 0), (0.18, 50), (0.3, 40), (0.4, 0)], t),
        )
    return body, (fwd, up), legs


def hit(t):
    """A flinch: the body jolts back and down, the head jerks up and away, the tail tucks; then it shakes it off."""
    j = keyed([(0, 0), (0.1, 1), (0.4, 0.4), (1, 0)], t)
    wob = math.sin(2 * math.pi * 1.5 * (t - 0.1)) * (1 - t) if t > 0.1 else 0
    body = {
        "Pelvis": [(PITCH, -4 * j), (ROLL, -4 * j)],
        "Chest": [(PITCH, 6 * j), (ROLL, 10 * j), (YAW, -6 * j)],
        "Neck": [(PITCH, 20 * j), (YAW, -26 * j + 8 * wob)],
        "Head": [(PITCH, -10 * j), (ROLL, 14 * j)],
        "Tail1": [(PITCH, -8 + 40 * j)],
        "Tail2": [(PITCH, 16 * j)],
    }
    return body, (-0.08 * j, -0.05 * j), {}


CLIPS = {
    "idle": (idle, 2.4, True),
    "walk": (walk, WALK_T, True),
    "run": (run, RUN_T, True),
    "bite": (bite, 0.55, False),
    "pounce": (pounce, 0.8, False),
    "hit": (hit, 0.4, False),
}

rig.animation_data_create()
for name, (fn, length, loop) in CLIPS.items():
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    n = max(2, round(length * FPS))
    for f in range(n + 1):
        t = (f / n) if not loop else (f % n) / n
        apply(fn(t), name)
        for pb in rig.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=f)
            pb.keyframe_insert("location", frame=f)
    print(f"[hound] {name}: {n} frames, out of reach by {reach_misses.get(name, 0.0):.3f}")

for t in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(t)
for act in [a for a in bpy.data.actions if a.name in CLIPS]:
    track = rig.animation_data.nla_tracks.new()
    track.name = act.name
    strip = track.strips.new(act.name, 0, act)
    if hasattr(strip, "action_slot") and act.slots:
        strip.action_slot = act.slots[0]
rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.rotation_quaternion = Quaternion()
    pb.location = (0, 0, 0)

# Travel at time scale 1: a planted toe sweeps the stride during the stance.
walk_speed = WALK_STRIDE / (WALK_STANCE * WALK_T) * HEIGHT
run_speed = RUN_STRIDE / (RUN_STANCE * RUN_T) * HEIGHT
print(f"[hound] gait walk {walk_speed:.2f} run {run_speed:.2f} m/s")

# ---------- size and export ----------

rig.scale = (HEIGHT, HEIGHT, HEIGHT)
for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > TEXTURE:
        img.scale(TEXTURE, TEXTURE)
only(body, rig)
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
print(f"[hound] exported {out}")
