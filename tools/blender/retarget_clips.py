# Moves every clip of a built game model onto another rig with the same bone names (a champion's model remade, e.g.
# Hystrix's Tripo body rigged by tripo_rig.py, keeping the clips the old build had).
#
#   blender -b --factory-startup --python tools/blender/retarget_clips.py -- <old build.glb> <new rig.glb> <out.glb> [--plant] [--abduct DEG]
#
# The old build must be unpacked (Blender's importer reads no meshopt, ADR 0039): take assets/characters/<id>.glb from a
# revision before it was packed. Pack the result with `pnpm models:pack`.
#
# Each bone is turned in world space as the old one turns from its rest. The two rest poses differ (the arms' A-pose
# angle, the forearms by 25 degrees), so each new bone's rest is first turned the least way that points it where the
# old one points: a pose then gives the same directions, not the same turns from rest. Bones only the new rig has
# (fingers, headfront) follow their parent. The hips' travel is scaled by the ratio of the hips' heights.
#
# --plant: the legs by the ankles instead. Turned by direction alone, legs of other proportions than the old rig's
# put the feet elsewhere: a planted foot sinks into the floor or floats (Jana's on Lune's idle: 9 cm under it). With
# it each ankle stands off its own hip joint as the old one stands off its (scaled as the hips), not off its own rest:
# the two rests' stances differ (Jana's A-pose feet are twice as far apart as Lune's), and a travel from rest added to
# a wide rest straddles. It goes up as far as puts the foot's lowest point at the old sole's height (an ankle's height
# over the sole differs between bodies). Each foot pitches as the old one pitches from its rest, and points where the
# hips face, toes a little out (`SPLAY`): a rest that splays the toes is not carried into every pose. The knee is solved by a two-bone IK, bent the way the old knee bends off its
# hip-ankle line (toward the toes where the old leg is straight), and the hips come down where a leg would not reach.
import math
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

args = sys.argv[sys.argv.index("--") + 1 :]
PLANT = "--plant" in args
# --abduct DEG: the upper arms and forearms turned out from the body by this much in every frame, about where the hips
# face: a donor's arms that hang close (Hystrix's) sink into a wider body (Chanchu's belly).
ABDUCT = float(args[args.index("--abduct") + 1]) if "--abduct" in args else 0.0
if "--abduct" in args:
    del args[args.index("--abduct") : args.index("--abduct") + 2]
src_path, dst_path, out = [a for a in args if not a.startswith("--")][:3]
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    return arm, new


src, src_objs = load(src_path)
actions = [a for a in bpy.data.actions]
dst, dst_objs = load(dst_path)
for a in list(bpy.data.actions):
    if a not in actions:
        bpy.data.actions.remove(a)
print("[retarget] clips", [a.name for a in actions])

# Rest matrices in world space.
S_rest = {b.name: src.matrix_world @ b.matrix_local for b in src.data.bones}
T_rest = {b.name: dst.matrix_world @ b.matrix_local for b in dst.data.bones}
shared = [n for n in T_rest if n in S_rest]
print("[retarget] shared bones", len(shared), "target only", [n for n in T_rest if n not in S_rest][:12], "source only", [n for n in S_rest if n not in T_rest])
hips_ratio = T_rest["Hips"].translation.z / S_rest["Hips"].translation.z
print("[retarget] hips height", round(S_rest["Hips"].translation.z, 3), "->", round(T_rest["Hips"].translation.z, 3))

# The two rigs' rest poses differ (the arms' A-pose angle): turn each target bone, in its rest, the least way that
# points it where the source's points, so a source pose gives the same directions, not the same turns from rest.
T_aligned = {}
for n in shared:
    sd = S_rest[n].to_quaternion() @ Vector((0, 1, 0))
    td = T_rest[n].to_quaternion() @ Vector((0, 1, 0))
    T_aligned[n] = td.rotation_difference(sd) @ T_rest[n].to_quaternion()
    ang = td.angle(sd)
    if ang > 0.1:
        print(f"[retarget] align {n}: {ang * 57.3:.0f} deg")
order = []
def walk(b):
    order.append(b)
    for c in b.children:
        walk(c)
for b in dst.data.bones:
    if b.parent is None:
        walk(b)

src.animation_data_create()
dst.animation_data_create()
Tinv = dst.matrix_world.inverted()
scene = bpy.context.scene
scene.render.fps = 24
clip_names = {}

# --plant: each ankle is put where its sole meets the old one's height, the legs reach it by a two-bone IK, and the
# hips come down where a leg cannot reach.
SIDES = ("Left", "Right")
LEG_IK = {}
FLAT = {side + b for side in SIDES for b in ("Foot", "ToeBase")}
for side in SIDES:
    LEG_IK[side + "UpLeg"] = (side, "thigh")
    LEG_IK[side + "Leg"] = (side, "shin")
LEN = {}
for side in SIDES:
    LEN[side] = (
        (T_rest[side + "Leg"].translation - T_rest[side + "UpLeg"].translation).length,
        (T_rest[side + "Foot"].translation - T_rest[side + "Leg"].translation).length,
    )


def soles(objs):
    """Per side, points (world, at rest) of the mesh that rides the foot or the toes, with the one they ride: where a
    sole can touch."""
    mesh = max((o for o in objs if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    names = {g.index: g.name for g in mesh.vertex_groups}
    out = {}
    for side in SIDES:
        pts = []
        for v in mesh.data.vertices:
            w = {names[g.group]: g.weight for g in v.groups}
            foot, toe = w.get(side + "Foot", 0), w.get(side + "ToeBase", 0)
            if max(foot, toe) > 0.5:
                pts.append((mesh.matrix_world @ v.co, side + ("ToeBase" if toe > foot else "Foot")))
        out[side] = pts[:: max(1, len(pts) // 400)]
    return out


if PLANT:
    SOLE_S, SOLE_T = soles(src_objs), soles(dst_objs)


def turn_of(S_pose, n):
    return S_pose[n].to_quaternion() @ S_rest[n].to_quaternion().inverted()


UP = Vector((0, 0, 1))
AHEAD = Vector((0, -1, 0))  # a built model faces -y in Blender (+z in glTF)
# How far each foot's toes turn out from where the hips face (her left is +x).
SPLAY = {"Left": 0.21, "Right": -0.21}


def flat(v):
    v = v.copy()
    v.z = 0
    return v.normalized() if v.length > 1e-6 else AHEAD.copy()


def foot_yaw(side, S_pose):
    """The turn about the vertical that points the new foot (pitched from its rest as the old one is from its) where
    the hips face, toes a little out. Not where the old foot points: a high heel's foot bone stands near upright, and
    its heading is lost in the pitch; and a rest that splays the toes (Jana's) is not carried into every pose."""
    foot = side + "Foot"
    want = Matrix.Rotation(SPLAY[side], 3, "Z") @ flat(turn_of(S_pose, "Hips") @ AHEAD)
    toes = flat(T_rest[side + "ToeBase"].translation - T_rest[foot].translation)
    got = flat(turn_of(S_pose, foot) @ toes)
    return got.rotation_difference(want), want


def knee_pole(side, S_pose, toes):
    """Which way the knee goes off the hip-ankle line: as the old one does, and toward the toes where the old leg is
    straight."""
    hip, knee, ankle = (S_pose[side + n].translation for n in ("UpLeg", "Leg", "Foot"))
    axis = (ankle - hip).normalized()
    off = (knee - hip) - axis * (knee - hip).dot(axis)
    return off / max((S_rest[side + "Leg"].translation - S_rest[side + "UpLeg"].translation).length, 1e-6) + toes * 0.05


def ankle_target(side, S_pose):
    """Where the new ankle goes (world): the old ankle's travel from rest, scaled as the hips', across; and up, as
    high as puts the new foot's lowest point, foot and toes turned as the old ones are, at the old sole's height."""
    foot, toe = side + "Foot", side + "ToeBase"
    moved = {n: S_pose[n] @ S_rest[n].inverted() for n in (foot, toe)}
    low_old = min((moved[n] @ p).z for p, n in SOLE_S[side])
    ankle, toe_rest = T_rest[foot].translation, T_rest[toe].translation
    turn_foot, turn_toe = turn_of(S_pose, foot), turn_of(S_pose, toe)
    toe_at = turn_foot @ (toe_rest - ankle)
    low_new = min((turn_foot @ (p - ankle) if n == foot else toe_at + turn_toe @ (p - toe_rest)).z for p, n in SOLE_T[side])
    hip = side + "UpLeg"
    t = T_rest[hip].translation + (S_pose[foot].translation - S_rest[hip].translation) * hips_ratio
    t.z = low_old * hips_ratio - low_new
    return t


def hips_drop(S_pose, targets):
    """How far the root must come down for both legs to reach their ankles (0 if they do)."""
    root = T_rest["Hips"].translation + (S_pose["Hips"].translation - S_rest["Hips"].translation) * hips_ratio
    R = (S_pose["Hips"].to_quaternion() @ S_rest["Hips"].to_quaternion().inverted()) @ T_aligned["Hips"]
    drop = 0.0
    for side in SIDES:
        hip = root + (R @ (T_rest["Hips"].inverted() @ T_rest[side + "UpLeg"]).translation) / K
        v = hip - targets[side]
        L = sum(LEN[side]) * 0.995
        across = v.x * v.x + v.y * v.y
        if v.length > L and L * L > across:
            drop = max(drop, v.z - (L * L - across) ** 0.5)
    return drop


# A thigh's or a shin's line, in its own frame: the way to the next joint's head (not always its y axis).
LINE = {}
for side in SIDES:
    for bone, child in (("UpLeg", "Leg"), ("Leg", "Foot")):
        LINE[side + bone] = (T_rest[side + bone].inverted() @ T_rest[side + child]).translation.normalized()


def aim(n, rot, direction):
    """rot turned the least way that points bone n's line to its next joint along direction."""
    line = rot @ LINE[n]
    return line.rotation_difference(direction.normalized()) @ rot


# The chain below the root is built in the armature's units (a child's head is its parent's pose times the rest offset
# between them, the armature's 0.01 scale cancelled): there, every place is the root's head plus K times its offset
# in metres. Only the turns are kept, so that is harmless, but the IK has to work in the same space.
K = (T_rest["LeftUpLeg"].inverted() @ T_rest["LeftLeg"]).translation.length / LEN["Left"][0]


def leg_ik(n, head, rot, ik, world):
    side, part = LEG_IK[n]
    if part == "shin":
        return aim(n, rot, ik[side] - head)
    a, b = (K * x for x in LEN[side])
    root = world["Hips"].translation
    target = root + (ik["target" + side] - root) * K
    reach = target - head
    d = min(max(reach.length, 1e-4), (a + b) * 0.9999)
    axis = reach.normalized()
    # The knee's side: where the direction-turned thigh puts it, off the hip-ankle line.
    pole = ik["pole" + side] - axis * ik["pole" + side].dot(axis)
    if pole.length < 1e-6:
        knee0 = head + (rot @ LINE[n]) * a
        pole = (knee0 - head) - axis * (knee0 - head).dot(axis)
    pole.normalize()
    x = (a * a - b * b + d * d) / (2 * d)
    h = max(a * a - x * x, 0) ** 0.5
    knee = head + axis * x + pole * h
    ik[side] = head + axis * d
    return aim(n, rot, knee - head)
for act in actions:
    src.animation_data.action = act
    f0, f1 = (int(round(x)) for x in act.frame_range)
    # One target action of the same name (given once the source's are gone: Blender 5's importer names a clip
    # without the "_Armature" suffix, so the name is taken until then).
    tact = bpy.data.actions.new(act.name.removesuffix("_Armature") + "_new")
    clip_names[tact] = act.name.removesuffix("_Armature")
    dst.animation_data.action = tact
    frames = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        S_pose = {pb.name: src.matrix_world @ pb.matrix for pb in src.pose.bones}
        world = {}
        basis = {}
        ik = {}
        drop = 0.0
        if PLANT:
            for side in SIDES:
                ik["target" + side] = ankle_target(side, S_pose)
                ik["yaw" + side], toes = foot_yaw(side, S_pose)
                ik["pole" + side] = knee_pole(side, S_pose, toes)
            drop = hips_drop(S_pose, {side: ik["target" + side] for side in SIDES})
        for b in order:
            n = b.name
            p = b.parent
            # Where the bone's head is: under its parent's pose, or for the root the hips' travel scaled.
            if p is None:
                if n in S_pose:
                    head = T_rest[n].translation + (S_pose[n].translation - S_rest[n].translation) * hips_ratio
                    head.z -= drop
                else:
                    head = T_rest[n].translation
            else:
                head = (world[p.name] @ (T_rest[p.name].inverted() @ T_rest[n])).translation
            if n in S_pose:
                d = S_pose[n].to_quaternion() @ S_rest[n].to_quaternion().inverted()
                rot = d @ T_aligned[n]
                if PLANT and n in FLAT:
                    # A foot stands flat at rest in both rigs, whichever way their foot bones point: it turns from
                    # its own rest as the old one turns from its, unaligned, or it would dig in a toe; then about the
                    # vertical to point where the old one points.
                    rot = ik["yaw" + ("Left" if n.startswith("Left") else "Right")] @ d @ T_rest[n].to_quaternion()
                if PLANT and n in LEG_IK:
                    rot = leg_ik(n, head, rot, ik, world)
                if ABDUCT and n in ("LeftArm", "LeftForeArm", "RightArm", "RightForeArm"):
                    facing = flat(S_pose["Hips"].to_quaternion() @ S_rest["Hips"].to_quaternion().inverted() @ AHEAD)
                    out_deg = ABDUCT if n.startswith("Left") else -ABDUCT
                    rot = Quaternion(facing, math.radians(out_deg)) @ rot
            else:
                rot = (world[p.name] @ (T_rest[p.name].inverted() @ T_rest[n])).to_quaternion() if p else T_rest[n].to_quaternion()
            world[n] = Matrix.Translation(head) @ rot.to_matrix().to_4x4()
            # pose_mat(b) = pose_mat(p) @ rel @ basis, all in armature space.
            pm = Tinv @ world[n]
            rel = b.matrix_local if p is None else p.matrix_local.inverted() @ b.matrix_local
            ppm = Matrix() if p is None else Tinv @ world[p.name]
            basis[n] = (ppm @ rel).inverted() @ pm
        frames.append((f, basis))
    prev = {}
    for f, basis in frames:
        for n, m in basis.items():
            pb = dst.pose.bones[n]
            loc, q, _ = m.decompose()
            if n in prev and prev[n].dot(q) < 0:
                q.negate()
            prev[n] = q
            pb.location = loc
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = q
            pb.scale = (1, 1, 1)
            pb.keyframe_insert("location", frame=f, group=n)
            pb.keyframe_insert("rotation_quaternion", frame=f, group=n)
            pb.keyframe_insert("scale", frame=f, group=n)
    tact.use_fake_user = True
    print(f"[retarget] {act.name}: frames {f0}-{f1}")

# Leave only the target in the scene, with every action on an NLA track so the exporter takes them all.
for o in src_objs:
    bpy.data.objects.remove(o, do_unlink=True)
for a in actions:
    bpy.data.actions.remove(a)
for a, name in clip_names.items():
    a.name = name
# Imported second, the target came in as "Armature.001": the built model names its armature as the others do.
dst.name = "Armature"
dst.data.name = "Armature"
dst.animation_data.action = None
for a in bpy.data.actions:
    tr = dst.animation_data.nla_tracks.new()
    tr.name = a.name
    tr.strips.new(a.name, int(a.frame_range[0]), a)
for pb in dst.pose.bones:
    pb.matrix_basis = Matrix()
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format="GLB",
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_skins=True,
    export_image_format="JPEG",
    export_yup=True,
)
print("[retarget] wrote", out)
