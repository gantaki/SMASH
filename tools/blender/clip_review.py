# Frame-by-frame review of an animated game model's clips (ADR 0008): contact sheets and numbers to judge and fix
# them by.
#
#   blender -b --factory-startup --python tools/blender/clip_review.py -- <model.glb> <out_dir> [clip ...] [--every N]
#
# For each clip (all of them by default), every Nth frame (default 2) is drawn three times: from the game's camera
# (high, in front, looking down about 64°, the champion facing up the screen as it does when attacking north), from
# the champion's right side and from the front, eight frames to a sheet (<clip>_1.png, <clip>_2.png...), frame
# numbers and seconds under each column.
# Printed per clip, per sampled frame:
#   feet     the soles' height above the floor (m): the lowest mesh vertex weighted (> 0.5) to the foot and toe
#            bones, 0 in the rest pose; a planted foot should read about 0 (-0.01..+0.02): below sinks, above floats.
#            Not the bones: the toe base's head stands about 0.07 m above the sole;
#   hips     the hips' height (m), for crouches and jumps;
#   hand R   the right hand's speed (m/s), whose peak is the blow (hand L: the left one's, and where it is);
#   tip      where the weapon's farthest point is relative to the hips (x right, z forward), to check a swing lands
#            ahead of the champion and not beside it;
# and per clip: the pose step at the loop seam (loops) and the pose distance from the idle at the first and last
# frame (one-shots), in degrees summed over the bones — large values pop when the animator cross-fades.

import math
import os
import shutil
import subprocess
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
every = 2
if "--every" in argv:
    i = argv.index("--every")
    every = int(argv[i + 1])
    argv = argv[:i] + argv[i + 2 :]
src, out_dir, wanted = argv[0], argv[1], argv[2:]
os.makedirs(out_dir, exist_ok=True)
LOOPS = {"idle", "walk", "run"}
PYTHON = shutil.which("python") or shutil.which("python3")
SHEET = """
import os, sys
from PIL import Image, ImageDraw
out, name, frames, f0, fps, *views = sys.argv[1:]
frames = [int(f) for f in frames.split(",")]
# Eight frames a sheet, so each stays readable: name_1.png, name_2.png...
for part in range(0, len(frames), 8):
    chunk = frames[part : part + 8]
    sheet = Image.new("RGB", (260 * len(chunk), 300 * len(views) + 24), "white")
    draw = ImageDraw.Draw(sheet)
    for c, f in enumerate(chunk):
        for r, view in enumerate(views):
            path = os.path.join(out, f"_{name}_{view}_{f:03d}.png")
            sheet.paste(Image.open(path).convert("RGB"), (260 * c, 300 * r))
            os.remove(path)
        draw.text((260 * c + 6, 300 * len(views) + 4), f"f{f} {(f - int(f0)) / float(fps):.2f}s", fill="black")
    sheet.save(os.path.join(out, f"{name}_{part // 8 + 1}.png"))
"""

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
scene = bpy.context.scene
arm = next(o for o in scene.objects if o.type == "ARMATURE")
# The body: the largest mesh (a model with carried props has another, smaller one with no feet).
mesh = max((o for o in scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
arm.animation_data_create()
for t in list(arm.animation_data.nla_tracks):
    arm.animation_data.nla_tracks.remove(t)
actions = {a.name: a for a in bpy.data.actions if "|" not in a.name}
# The workbench draws a material's active image: make it the colour texture, not an emissive map (the Lantern Moth's).
for mat in bpy.data.materials:
    for node in mat.node_tree.nodes if mat.use_nodes else []:
        if node.type == "BSDF_PRINCIPLED" and node.inputs["Base Color"].links:
            mat.node_tree.nodes.active = node.inputs["Base Color"].links[0].from_node

scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.color_type = "TEXTURE"
scene.display.shading.light = "FLAT"
scene.render.resolution_x, scene.render.resolution_y = 260, 300
scene.render.film_transparent = False
cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 3.6
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
# Blender axes: the model faces -y (glTF +z). Game camera: behind the champion (it faces up the screen), high.
pitch = math.atan2(26, 12.5)
VIEWS = {
    "game": ((0, 6 * math.cos(pitch), 1.1 + 6 * math.sin(pitch)), (math.pi / 2 - pitch, 0, math.pi)),
    "side": ((-6, 0, 1.2), (math.pi / 2, 0, -math.pi / 2)),
    "front": ((0, -6, 1.2), (math.pi / 2, 0, 0)),
}


def bone_world(name, tail=False):
    pb = arm.pose.bones.get(name)
    if not pb:
        return None
    return arm.matrix_world @ (pb.tail if tail else pb.head)


def pose_angles():
    return {pb.name: pb.matrix_basis.to_quaternion() for pb in arm.pose.bones}


def pose_distance(a, b):
    return sum(math.degrees(a[n].rotation_difference(b[n]).angle) for n in a)


def set_action(act):
    arm.animation_data.action = act
    if getattr(act, "slots", None):  # Blender 4.4+; older Blender has no action slots
        arm.animation_data.action_slot = act.slots[0]


def group_vertices(names, least):
    """Indices of the vertices weighted more than `least` to any of these vertex groups (read once per model)."""
    ids = {mesh.vertex_groups[n].index for n in names if n in mesh.vertex_groups}
    return [v.index for v in mesh.data.vertices if any(g.group in ids and g.weight > least for g in v.groups)]


# The soles: what the feet carry. The foot and toe bones' heads stand well above them (the toe base about 0.07 m on
# the Meshy rig), so the floor contact is read off the mesh.
SOLE = group_vertices([f"{s}{b}" for s in ("Left", "Right") for b in ("Foot", "ToeBase", "Toe_End")], 0.5)
WEAPON = group_vertices(["RightHand"], 0.9)


def mesh_measures():
    """The soles' lowest height and the weapon point farthest from the hips (its tip or head), from the posed mesh."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = mesh.evaluated_get(dg)
    me = ev.to_mesh()
    mw = ev.matrix_world
    sole = min((mw @ me.vertices[i].co).z for i in SOLE) if SOLE else float("nan")
    hips = bone_world("Hips")
    best = None
    for i in WEAPON:
        p = mw @ me.vertices[i].co
        if best is None or (p - hips).length > (best - hips).length:
            best = p
    ev.to_mesh_clear()
    return sole, (best - hips if best else None)


HUMANOID = bone_world("Hips") is not None
idle_pose = None
if "idle" in actions:
    set_action(actions["idle"])
    scene.frame_set(int(actions["idle"].frame_range[0]))
    idle_pose = pose_angles()

fps = scene.render.fps
for name, act in actions.items():
    if wanted and name not in wanted:
        continue
    set_action(act)
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    frames = list(range(f0, f1 + 1, every))
    if frames[-1] != f1:
        frames.append(f1)
    rows = []
    prev_hand = None
    prev_left = None
    for f in frames:
        scene.frame_set(f)
        bpy.context.view_layer.update()
        for view, (loc, rot) in VIEWS.items():
            cam.location, cam.rotation_euler = loc, rot
            scene.render.filepath = os.path.join(out_dir, f"_{name}_{view}_{f:03d}.png")
            bpy.ops.render.render(write_still=True)
        # The numbers are read off Meshy's humanoid skeleton; a companion's own skeleton (the Hound, the Owl) gets
        # the sheets only.
        if not HUMANOID:
            continue
        feet, tip = mesh_measures()
        hips = bone_world("Hips")
        hand = bone_world("RightHand")
        speed = (hand - prev_hand).length * fps / every if prev_hand is not None else 0.0
        prev_hand = hand.copy()
        left = bone_world("LeftHand") - hips
        lspeed = (left + hips - prev_left).length * fps / every if prev_left is not None else 0.0
        prev_left = left + hips
        rows.append((f, feet, hips.z, speed, tip, left, lspeed))
    print(f"[review] {name}: frames {f0}-{f1} ({(f1 - f0) / fps:.2f} s)")
    for f, feet, hz, speed, tip, left, lspeed in rows:
        t = f" tip x {tip.x:+.2f} z {-tip.y:+.2f} h {tip.z:+.2f}" if tip is not None else ""
        lh = f" | hand L {lspeed:4.1f} at x {left.x:+.2f} z {-left.y:+.2f} h {left.z:+.2f}"
        print(f"[review]   f{f:3d} {(f - f0) / fps:4.2f}s feet {feet:+.3f} hips {hz:.2f} hand R {speed:4.1f}{t}{lh}")
    scene.frame_set(f0)
    first = pose_angles()
    scene.frame_set(f1)
    last = pose_angles()
    if name in LOOPS:
        print(f"[review]   loop seam step {pose_distance(first, last):.0f}°")
    elif idle_pose:
        print(f"[review]   from idle at start {pose_distance(idle_pose, first):.0f}°, at end {pose_distance(idle_pose, last):.0f}°")
    # Blender's Python has no PIL: the system Python puts the sheet together.
    subprocess.run([PYTHON, "-c", SHEET, out_dir, name, ",".join(map(str, frames)), str(f0), str(fps), *VIEWS], check=True)
