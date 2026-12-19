"""Audit the exported Solara GLB in Blender 4.3. See the character README."""
import math
import os
import sys

import bpy
import numpy as np

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
bpy.ops.import_scene.gltf(filepath=os.path.abspath(sys.argv[-1]))
rig = bpy.data.objects["SolaraRig"]
body = bpy.data.objects["Solara"]
cape = bpy.data.objects["Mantle"]
rig.animation_data.use_nla = False
assert len(bpy.data.actions) == 15
assert sum(b.name.startswith("Cape") for b in rig.data.bones) == 20


def audit_weights(mesh):
    for v in mesh.data.vertices:
        groups = {mesh.vertex_groups[g.group].name: g.weight for g in v.groups if g.weight}
        assert 1 <= len(groups) <= 4 and abs(sum(groups.values()) - 1) < 1e-4, (v.index, groups)
        if mesh == cape:
            assert all(n.startswith("Cape") or n == "Spine" for n in groups)
            continue
        x, _, z = v.co
        for n in groups:
            assert not n.startswith("Cape")
            if n.startswith(("Left", "Right")):
                lateral = x if n.startswith("Left") else -x
                # The skirt spans the centre line. Only its upper-leg blend
                # can include both sides. No contralateral arm or boot.
                if n.endswith("UpLeg") and 80 < z < 130:
                    assert lateral > -11
                else:
                    assert lateral > 0, (v.index, n, v.co[:])
            if "Hand" in n or "ForeArm" in n:
                bone = rig.data.bones[n]
                segment = bone.tail_local - bone.head_local
                offset = v.co - bone.head_local
                t = min(1, max(0, offset.dot(segment) / segment.length_squared))
                assert (offset - segment*t).length < 19, (v.index, n)
            if abs(x) > 33 and z < 145:
                if n.endswith("Pauldron"):
                    assert z > 141 and groups[n] < .08, (v.index, n, v.co[:])
                else:
                    assert "Arm" in n or "Hand" in n, (v.index, n, v.co[:])


audit_weights(cape)
audit_weights(body)
edges = np.array([e.vertices[:] for e in body.data.edges])
points = np.empty((len(body.data.vertices), 3), dtype=np.float32)


def lengths(mesh):
    mesh.vertices.foreach_get("co", points.ravel())
    return np.linalg.norm(points[edges[:, 1]] - points[edges[:, 0]], axis=1)


rest = lengths(body.data)
graph = bpy.context.evaluated_depsgraph_get()
for action in bpy.data.actions:
    rig.animation_data.action = action
    worst = 0
    wrist = 0
    for frame in range(round(action.frame_range[1]) + 1):
        scene.frame_set(frame)
        stretch = lengths(body.evaluated_get(graph).data) - rest
        assert np.isfinite(stretch).all()
        worst = max(worst, float(stretch.max()))
        # The wrist only supplies the remaining roll after forearm pronation.
        for side in ("Left", "Right"):
            hand = rig.pose.bones[side + "Hand"]
            wrist = max(wrist, math.degrees(hand.matrix_basis.to_quaternion().angle))
    print(f"{action.name:26} max edge growth {worst:.2f} cm, wrist {wrist:.1f} degrees")
    assert wrist < 40 and worst < 6, action.name
