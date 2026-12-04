# Moves every clip of a built game model onto another rig with the same bone names (a champion's model remade, e.g.
# Quill's Tripo body rigged by tripo_rig.py, keeping the clips the old build had).
#
#   blender -b --factory-startup --python tools/blender/retarget_clips.py -- <old build.glb> <new rig.glb> <out.glb>
#
# The old build must be unpacked (Blender's importer reads no meshopt, ADR 0039): take assets/characters/<id>.glb from a
# revision before it was packed. Pack the result with `pnpm models:pack`.
#
# Each bone is turned in world space as the old one turns from its rest. The two rest poses differ (the arms' A-pose
# angle, the forearms by 25 degrees), so each new bone's rest is first turned the least way that points it where the
# old one points: a pose then gives the same directions, not the same turns from rest. Bones only the new rig has
# (fingers, headfront) follow their parent. The hips' travel is scaled by the ratio of the hips' heights.
import sys

import bpy
from mathutils import Matrix, Vector

src_path, dst_path, out = sys.argv[sys.argv.index("--") + 1 :][:3]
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
for act in actions:
    src.animation_data.action = act
    f0, f1 = (int(round(x)) for x in act.frame_range)
    # One target action of the same name.
    tact = bpy.data.actions.new(act.name.removesuffix("_Armature"))
    dst.animation_data.action = tact
    frames = []
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        S_pose = {pb.name: src.matrix_world @ pb.matrix for pb in src.pose.bones}
        world = {}
        basis = {}
        for b in order:
            n = b.name
            p = b.parent
            # Where the bone's head is: under its parent's pose, or for the root the hips' travel scaled.
            if p is None:
                if n in S_pose:
                    head = T_rest[n].translation + (S_pose[n].translation - S_rest[n].translation) * hips_ratio
                else:
                    head = T_rest[n].translation
            else:
                head = (world[p.name] @ (T_rest[p.name].inverted() @ T_rest[n])).translation
            if n in S_pose:
                d = S_pose[n].to_quaternion() @ S_rest[n].to_quaternion().inverted()
                rot = d @ T_aligned[n]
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
