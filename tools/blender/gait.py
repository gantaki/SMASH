# Prints a built model's gait (ModelAnim.gait in apps/client/src/game/render/characters.ts): for the walk and the run,
# the backward speed of the sole's contact patch relative to the hips while it is within 2 cm of the floor, the median
# over quarter-frame samples, times the view's 1.22 (BODY_SCALE). Checked against Jana's build (2.07 and 7.18, her
# entry 2.07 and 7.14).
#
#   blender -b --factory-startup --python tools/blender/gait.py -- <unpacked build.glb>
import bpy, sys, re, statistics
from mathutils import Vector
src = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
acts = {re.sub(r"_Armature(\.\d+)?$", "", a.name): a for a in bpy.data.actions}
sc = bpy.context.scene; sc.render.fps = 24
names = {g.index: g.name for g in body.vertex_groups}
feet = {}
for side in ("Left", "Right"):
    ids = [v.index for v in body.data.vertices if sum(g.weight for g in v.groups if names[g.group] in (side + "Foot", side + "ToeBase")) > 0.5]
    feet[side] = ids
arm.animation_data_create()
# Ahead: the way the face points from the head, at rest.
F = (arm.matrix_world.to_3x3() @ (arm.data.bones["headfront"].head_local - arm.data.bones["Head"].head_local)); F.z = 0; F.normalize()
for clip in ("walk", "run"):
    a = acts[clip]; arm.animation_data.action = a
    f0, f1 = a.frame_range
    samples = []
    t = f0
    while t <= f1:
        sc.frame_set(int(t), subframe=t - int(t))
        dg = bpy.context.evaluated_depsgraph_get()
        ev = body.evaluated_get(dg); me = ev.to_mesh()
        hips = (arm.matrix_world @ arm.pose.bones["Hips"].head)
        row = {}
        for side, ids in feet.items():
            pts = [ev.matrix_world @ me.vertices[i].co for i in ids]
            low = min(p.z for p in pts)
            patch = [p for p in pts if p.z < low + 0.01]
            c = sum(patch, Vector()) / len(patch)
            row[side] = (low, (c - hips).dot(F))
        ev.to_mesh_clear()
        samples.append((t, row))
        t += 0.25
    speeds = []
    for (t0, r0), (t1, r1) in zip(samples, samples[1:]):
        for side in ("Left", "Right"):
            if r0[side][0] < 0.02 and r1[side][0] < 0.02:
                speeds.append(-(r1[side][1] - r0[side][1]) / ((t1 - t0) / 24))
    print(f"[gait] {clip}: {statistics.median(speeds) * 1.22:.2f} m/s over {len(speeds)} samples")
