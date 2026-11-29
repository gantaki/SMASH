# Turns a Meshy auto-rig and its animation clips into an animated game model (ADR 0008).
#
#   blender -b --factory-startup --python tools/blender/anim_import.py -- <champion> <output.glb>
#
# Inputs, all in art-source/characters/<champion>/ (git-ignored, see art-source/README.md):
#   rig_out/rigged_character.glb   the skinned character on Meshy's humanoid skeleton (Hips, Spine…, LeftArm…)
#   rig_out/walking_armature_glb.glb, rig_out/running_armature_glb.glb   the rig's bundled locomotion clips
#   anim_out/*.glb                 the library actions applied to that rig, one clip per action in request order
#
# Steps: take the rigged mesh, optionally mirror it so the weapon sits in the right hand (library attacks swing the
# right arm), keep only the colour texture, collect the clips under game names, take the travel out of the
# locomotion clips (the sim moves the champion), scale to the roster's size and export one GLB with every clip.
#
# Game space: x right, y up, z forward, meters, before the view's ×1.22.

import glob
import os
import sys

import bpy
import math

from mathutils import Matrix, Quaternion, Vector

# ---------- per-champion setup ----------
# height: the model's height in body space (before the view's ×1.22), matched to the roster.
# mirror: flip the model left-right and swap the Left/Right bone weights. Set when the reference has the weapon in
#   the character's left hand: library attacks and casts move the right arm.
# texture: largest texture side in pixels.
# clips: game clip name -> (file glob relative to the champion folder, the clip's name in that file or None for the
#   file's only clip, and optionally (first, last) frame at 24 fps to keep). Library clips are named after the action's
#   key (Combat_Stance, Left_Slash…). The windows cut a library clip down to its blow: a game attack lasts about half
#   a second, and the client fits the clip to the ability's timing. They were read off the weapon hand's speed per
#   frame (fast frames are the swing).
# reweight: bone -> zones, applied before mirroring. A zone is a list of half-spaces (axis, ">" or "<", value) in
#   the measuring space of rig_import.py and tools/blender/ortho_views.py (feet centred at the origin, 1.72 tall,
#   x right, y up, z forward); `axis` may be a tuple of coefficients for a slanted plane. Vertices in a zone move to
#   that bone, fading over `blend` meters at its edges. For a body the auto-rig misreads: Gochu has four arms, and
#   the rig takes the lower pair for the arms, leaving the claws stuck to the chest.
# adjust: per clip, "yaw" (degrees, + turns the body from its right toward ahead) turns the whole clip about the
#   vertical, "detrend" takes the body's net turn out of the clip's window (the client spins the body for a spinning
#   ability, so the clip keeps only its own rhythm around that turn), "seam" (frames) blends a looping clip's last
#   frames into the ones before its first, so it wraps without a pop, and "lean" (degrees, [(frame, factor), ...])
#   bends the spine forward at its base, the factor eased
#   between the keys.
# attach: {"file", "bone", "turn", optionally "from_grip"}: a prop cut off before rigging (split_prop.py) and put back
#   on its bone: the point of it at `from_grip` (in the file) goes to the palm, and it turns about it.
# props: held weapons and shields made rigid, in the same space and before mirroring: {"bone", "zones", "blend"} and
#   optionally "grip" (a point) and "turn" (from direction, to direction), or "upright": a clip name, turning the
#   prop about its bone so that in that clip's first frame it stands as it does in the reference (a staff held
#   upright in the idle instead of across the body). The auto-rig spreads a weapon over the hand
#   and forearm, so it bends with the wrist; a prop rides one bone outright. A turn swings the prop about the grip:
#   library motions expect a weapon held across the fist, pointing forward, and an A-pose reference has it hanging
#   down along the arm, which makes every swing run in the wrong plane.

# The plane between Gochu's upper and lower arms (rig_import.py has the derivation).
UPPER_ARM = ((0.83, 1, 0), 1.38)
UPPER_ARM_L = ((-0.83, 1, 0), 1.38)

CONFIGS = {
    "gochu": {
        "height": 2.24,
        "mirror": True,
        "texture": 1024,
        # The big claw (on +x before mirroring) rides the upper arm of that side, so the library's swings swing it;
        # the small claw rides the other upper arm. The lower arms keep the rig's weights and swing along.
        "blend": 0.06,
        "reweight": {
            "LeftArm": [[("x", ">", 0.15), (UPPER_ARM[0], ">", UPPER_ARM[1])]],
            "RightArm": [[("x", "<", -0.16), (UPPER_ARM_L[0], ">", UPPER_ARM_L[1]), ("y", "<", 1.52)]],
        },
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Combat_Stance"),
            "attack": ("anim_out/*.glb", "Left_Slash", (8, 40)),
            "heavy": ("anim_out/*.glb", "Charged_Slash", (14, 44)),
            "cast": ("anim_out/*.glb", "Charged_Spell_Cast", (28, 52)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
    },
    "grakk": {
        "height": 2.4,
        "mirror": True,
        "texture": 1024,
        # Before mirroring the axe hangs from the fist on +x (grip about (0.3, 0.77, 0.06)) with the head down by the
        # thigh, and the shield stands on -x. The axe turns to point forward, slightly down.
        "props": [
            {
                "bone": "LeftHand",
                "zones": [[("x", ">", 0.235), ("y", "<", 0.86), ("y", ">", 0.36)]],
                "blend": 0.02,
                "grip": (0.3, 0.77, 0.06),
                "turn": ((0.05, -0.21, 0.14), (0.0, -0.3, 1.0)),
            },
            # The shield and the hand holding it ride the forearm as one piece: its grip is fused to the hand, so
            # turning one without the other tears it.
            # The zones start below the shield's lower rim (y 0.52), so no blend band cuts across it, and stop under
            # the pauldron (from y 1.19) except for the plate outside the arm and the rims ahead of and behind it.
            {
                "bone": "RightForeArm",
                "zones": [
                    [("x", "<", -0.24), ("y", ">", 0.46), ("y", "<", 1.19)],
                    [("x", "<", -0.38), ("y", ">", 1.15), ("y", "<", 1.28)],
                    [("x", "<", -0.24), ("y", ">", 1.15), ("y", "<", 1.28), ("z", ">", 0.08)],
                    [("x", "<", -0.24), ("y", ">", 1.15), ("y", "<", 1.28), ("z", "<", -0.2)],
                ],
                "blend": 0.02,
            },
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out2/*.glb", "Combat_Stance"),
            "attack": ("anim_out/*.glb", "Charged_Axe_Chop", (95, 116)),
            # From the crouch behind the shield; the push (left hand at 12 m/s) is about halfway.
            "bash": ("anim_out/*.glb", "Shield_Push_Left", (16, 40)),
            "leap": ("anim_out/*.glb", "Basic_Jump", (38, 57)),
            # The harpoon: the axe raised overhead and the arm flung forward (a grapple's opening, standing).
            "cast": ("anim_out3/*.glb", "Armature|Over_Shoulder_Throw|baselayer", (12, 32)),
            # The Whirlwind, from a generated motion (Meshy text-to-motion, anim_out4): a coil with the axe raised and
            # the axe whipped out (spin_in), one full turn with the axe at arm's length that dips low and rises again
            # (spin, looped for the channel), and the axe coming up out of the dip to settle (spin_out). The library's
            # Axe_Spin_Attack is a single turn that swings the axe overhead, so it has nothing to loop.
            "spin_in": ("anim_out4/*.glb", "retarget_clip", (0, 18)),
            "spin": ("anim_out4/*.glb", "retarget_clip", (18, 62)),
            "spin_out": ("anim_out4/*.glb", "retarget_clip", (62, 76)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
        # The chop is drawn from a stance turned to the right and lands beside the right foot, the chest leaning
        # back: turned to land ahead, and leaning into the blow from the top of the swing (frame 96) to the strike.
        "adjust": {
            "attack": {"yaw": 60, "lean": (40, [(95, 0), (106, 1), (111, 1), (116, 0.6)])},
            "leap": {"ground": True},
            # The view spins the body for the channel (Units.ts, turns per loop in characters.ts): each part keeps
            # only the turn around its straight line (the coil back before the whip, the lurches within the turn).
            "spin_in": {"detrend": True},
            "spin": {"detrend": True, "seam": 6},
            "spin_out": {"detrend": True},
            "cast": {"drop": 0.06},
            # Meshy's walk and run float the planted foot 6-7 cm; the run's arms pump the shield across the body
            # (damped: it stays at his side) and its chest hardly turns with the stride.
            "walk": {"drop": 0.046},
            "run": {"drop": 0.04, "arms": {"Left": 0.3, "Right": 0.5}, "twist": -10},
        },
    },
    "pyra": {
        "height": 2.4,
        "mirror": False,
        "texture": 1024,
        # The staff stands in her left hand (+x): the shaft past the sleeve (x 0.3), the head above the hat brim and
        # the foot of the shaft below the sleeve, told from the robe's edge by standing in front of it (z 0.05), ride
        # the hand, so it stays straight; her right hand is free for the library's casts.
        "blend": 0.06,
        "props": [
            {
                "bone": "LeftHand",
                "zones": [
                    [("x", ">", 0.3), ("y", "<", 1.38)],
                    [("x", ">", 0.25), ("y", ">", 1.38)],
                    [("x", ">", 0.25), ("y", "<", 0.8), ("z", ">", 0.05)],
                ],
                "blend": 0.02,
                "upright": "idle",
            },
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Idle"),
            "bolt": ("anim_out/*.glb", "mage_soell_cast", (0, 28)),
            "fireball": ("anim_out/*.glb", "mage_soell_cast_2", (8, 56)),
            "ring": ("anim_out/*.glb", "mage_soell_cast_4", (0, 26)),
            "meteor": ("anim_out/*.glb", "Charged_Spell_Cast", (30, 54)),
            "shield": ("anim_out/*.glb", "Charged_Spell_Cast", (0, 34)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
    },
    "cairn": {
        "height": 2.4,
        "mirror": True,
        "texture": 1024,
        # The first model held the maul across his body, its head low in front of his feet, and the auto-rig took the
        # head for a knee; his fists against his thighs tore the trousers too. So the body is Meshy's A-pose remake
        # of the same reference, empty-handed, and the maul, cut from the first model (split_prop.py: z > 0.15
        # below y 0.6, and the pommel past x 0.5; its handle passed the fist at (0.33, 0.62, 0.1)), comes back on
        # the palm on +x (before mirroring), turned from running across his body to pointing forward, slightly down.
        "blend": 0.06,
        "attach": {
            "file": "maul.glb",
            "bone": "LeftHand",
            "from_grip": (0.33, 0.62, 0.1),
            "turn": ((-0.58, -0.37, 0.35), (0.0, -0.3, 1.0)),
        },
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Combat_Stance"),
            "attack": ("anim_out/*.glb", "Heavy_Hammer_Swing", (26, 44)),
            "slam": ("anim_out/*.glb", "Charged_Ground_Slam", (26, 54)),
            "stomp": ("anim_out/*.glb", "Angry_Ground_Stomp", (0, 32)),
            "brace": ("anim_out/*.glb", "Block1", (0, 30)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
    },
    "lune": {
        "height": 2.32,
        "mirror": False,
        "texture": 1024,
        # The moon orb sits on her left palm (+x, above y 1.27): it rides the hand.
        "blend": 0.06,
        "props": [
            {"bone": "LeftHand", "zones": [[("x", ">", 0.29), ("y", ">", 1.27), ("y", "<", 1.42)]], "blend": 0.02, "upright": "idle"},
        ],
        "clips": {
            "walk": ("rig_out/walking_armature_glb.glb", None),
            "run": ("rig_out/running_armature_glb.glb", None),
            "idle": ("anim_out/*.glb", "Idle_02"),
            "shard": ("anim_out/*.glb", "mage_soell_cast_7", (6, 32)),
            "lift": ("anim_out/*.glb", "mage_soell_cast_3", (10, 36)),
            "surge": ("anim_out/*.glb", "mage_soell_cast_1", (20, 46)),
            "well": ("anim_out/*.glb", "Charged_Spell_Cast_1", (8, 30)),
            "maelstrom": ("anim_out/*.glb", "Charged_Spell_Cast_1", (34, 56)),
            "hit": ("anim_out/*.glb", "Hit_Reaction", (0, 26)),
        },
    },
}

args = sys.argv[sys.argv.index("--") + 1 :]
champion, out = args[0], args[1]
cfg = CONFIGS[champion]
src_dir = os.path.join("art-source", "characters", champion)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def import_glb(path):
    """Imports a GLB and returns (new objects, new actions in file order)."""
    before_obj = set(bpy.data.objects)
    before_act = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before_obj]
    acts = [a for a in bpy.data.actions if a not in before_act]
    return objs, acts


# ---------- the rigged character ----------

objs, rest_acts = import_glb(os.path.join(src_dir, "rig_out", "rigged_character.glb"))
rig = next(o for o in objs if o.type == "ARMATURE")
meshes = [o for o in objs if o.type == "MESH" and o.find_armature() == rig]
for o in objs:
    if o.type == "MESH" and o not in meshes:
        bpy.data.objects.remove(o)
for a in rest_acts:
    bpy.data.actions.remove(a)
if rig.animation_data:
    rig.animation_data.action = None

# ---------- reweight ----------

MEASURE_HEIGHT = 1.72


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def zone_weight(g, rules, blend):
    w = 1.0
    for axis, op, value in rules:
        if isinstance(axis, tuple):
            d = axis[0] * g[0] + axis[1] * g[1] + axis[2] * g[2]
        else:
            d = g["xyz".index(axis)]
        side = d - value if op == ">" else value - d
        w = min(w, smooth(0.5 + side / blend))
    return w


if cfg.get("reweight") or cfg.get("props") or cfg.get("attach"):
    # The measuring space: Blender world (z up, -y forward) normalised like ortho_views.py.
    cos = [(o, v.index, o.matrix_world @ v.co) for o in meshes for v in o.data.vertices]
    lo = min(c.z for _, _, c in cos)
    hi = max(c.z for _, _, c in cos)
    k = MEASURE_HEIGHT / (hi - lo)
    feet = [c for _, _, c in cos if c.z < lo + (hi - lo) * 0.15]
    cx = sum(c.x for c in feet) / len(feet)
    cy = sum(c.y for c in feet) / len(feet)

    def to_measure(c):
        return Vector(((c.x - cx) * k, (c.z - lo) * k, -(c.y - cy) * k))

    def to_world(g):
        return Vector((g.x / k + cx, -g.z / k + cy, g.y / k + lo))

    def move_to(o, i, bone, w):
        target = o.vertex_groups.get(bone) or o.vertex_groups.new(name=bone)
        for ge in o.data.vertices[i].groups:
            ge.weight *= 1 - w
        target.add([i], w, "ADD")

    # A prop cut off before rigging (split_prop.py) comes back here: its file is in this body's measuring space, in
    # Blender axes. It rides its bone outright, turned about the bone's head.
    if cfg.get("attach"):
        att = cfg["attach"]
        objs, _ = import_glb(os.path.join(src_dir, att["file"]))
        piece = next(o for o in objs if o.type == "MESH")
        for o in objs:
            if o is not piece:
                bpy.data.objects.remove(o)
        piece.parent = None
        hand = rig.data.bones[att["bone"]]
        # The palm: a hand's length (9 cm at this size) past the wrist, along the bone (whose tail can be far off).
        wrist = rig.matrix_world @ hand.head_local
        grip = to_measure(wrist + (rig.matrix_world @ hand.tail_local - wrist).normalized() * 0.09)
        from_grip = Vector(att.get("from_grip", grip))
        turn = Vector(att["turn"][0]).rotation_difference(Vector(att["turn"][1]))
        for v in piece.data.vertices:
            c = piece.matrix_world @ v.co
            g = Vector((c.x, c.z, -c.y))
            v.co = to_world(grip + turn @ (g - from_grip))
        piece.matrix_world = Matrix.Identity(4)
        piece.vertex_groups.new(name=att["bone"]).add(list(range(len(piece.data.vertices))), 1.0, "REPLACE")
        bpy.ops.object.select_all(action="DESELECT")
        piece.select_set(True)
        meshes[0].select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        print(f"[anim] attached {att['file']} to {att['bone']}")

    moved = 0
    prop_verts = {id(p): [] for p in cfg.get("props", [])}
    for o, i, c in cos:
        g = to_measure(c)
        for bone, zones in cfg.get("reweight", {}).items():
            w = max(zone_weight(g, z, cfg["blend"]) for z in zones)
            if w > 0:
                move_to(o, i, bone, w)
                moved += 1
        for prop in cfg.get("props", []):
            w = max(zone_weight(g, z, prop["blend"]) for z in prop["zones"])
            if w <= 0:
                continue
            move_to(o, i, prop["bone"], w)
            prop_verts[id(prop)].append((o, i, w))
            moved += 1
            if "turn" in prop:
                grip = Vector(prop["grip"])
                turn = Vector(prop["turn"][0]).rotation_difference(Vector(prop["turn"][1]))
                turned = grip + turn @ (g - grip)
                o.data.vertices[i].co = o.matrix_world.inverted() @ to_world(g.lerp(turned, w))
    for o in meshes:
        o.data.update()
    print(f"[anim] reweighted {moved} vertices")

# ---------- mirror ----------
# Flip every vertex across the armature's x = 0 plane and swap Left/Right vertex groups: the skeleton is symmetric
# at rest, so the mirrored mesh rides the opposite bones.

if cfg["mirror"]:
    for o in meshes:
        to_rig = rig.matrix_world.inverted() @ o.matrix_world
        flip = to_rig.inverted() @ Matrix.Diagonal((-1, 1, 1, 1)) @ to_rig
        o.data.transform(flip)
        o.data.flip_normals()
        o.data.update()
        for g in o.vertex_groups:
            if "Left" in g.name:
                g.name = g.name.replace("Left", "@R@")
            elif "Right" in g.name:
                g.name = g.name.replace("Right", "Left")
        for g in o.vertex_groups:
            g.name = g.name.replace("@R@", "Right")
    print("[anim] mirrored")

# ---------- materials ----------
# Only the colour texture is used (the client draws characters in its own cel look).

for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    for node in mat.node_tree.nodes:
        if node.type != "BSDF_PRINCIPLED":
            continue
        for inp in node.inputs:
            if inp.name not in ("Base Color", "Alpha"):
                for link in list(inp.links):
                    mat.node_tree.links.remove(link)
        node.inputs["Metallic"].default_value = 0.0

# ---------- clips ----------

hips = "Hips"
clips = {}
for name, (pattern, key, *_) in cfg["clips"].items():
    files = sorted(glob.glob(os.path.join(src_dir, pattern)))
    if not files:
        print(f"[anim] {name}: no file for {pattern}, skipped")
        continue
    objs, acts = import_glb(files[0])
    for o in objs:
        bpy.data.objects.remove(o)
    found = [a for a in acts if key is None or a.name == key]
    if not found:
        print(f"[anim] {name}: no clip {key} in {files[0]} ({', '.join(a.name for a in acts)}), skipped")
        continue
    act = found[0]
    for a in acts:
        if a is not act and a.users == 0:
            bpy.data.actions.remove(a)
    act.name = name
    act.use_fake_user = True
    clips[name] = act

# The clips' travel is the sim's job: the hips stay over the rest spot in x and z. A pose-bone location is in the
# bone's own space, where y runs up the bone (the hips bone points up), so x and z are the floor plane; 0 is rest.
# Some library clips start off to the side (a stance turned sideways), so the keys go to rest, not to the first key.
def clip_fcurves(act):
    if hasattr(act, "fcurves"):
        yield from act.fcurves
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for bag in strip.channelbags:
                yield from bag.fcurves


for name, act in clips.items():
    for fc in clip_fcurves(act):
        if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index in (0, 2):
            for k in fc.keyframe_points:
                k.co[1] = k.handle_left[1] = k.handle_right[1] = 0.0

# Per-clip corrections. A pose rotation is in the bone's rest frame, so a turn about a direction in armature space is
# carried into that frame first: q' = B⁻¹·R·B·q for the root. The lean turns the lowest spine bone about the body's
# side-to-side axis in its own rest frame (q' = R·q), so it bends with the pelvis however the clip turns it.
def quat_curves(act, bone):
    path = f'pose.bones["{bone}"].rotation_quaternion'
    curves = {fc.array_index: fc for fc in clip_fcurves(act) if fc.data_path == path}
    return [curves[i] for i in range(4)] if len(curves) == 4 else None


def rotate_keys(act, bone, rot_at):
    curves = quat_curves(act, bone)
    if not curves:
        print(f"[anim] {act.name}: no rotation keys on {bone}, not adjusted")
        return
    frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
    values = {f: Quaternion([fc.evaluate(f) for fc in curves]) for f in frames}
    for fc in curves:
        fc.keyframe_points.clear()
    for f in frames:
        q = rot_at(f) @ values[f]
        for i, fc in enumerate(curves):
            fc.keyframe_points.insert(f, q[i], options={"FAST"})
    for fc in curves:
        fc.update()


def eased(keys, f):
    if f <= keys[0][0]:
        return keys[0][1]
    for (f0, v0), (f1, v1) in zip(keys, keys[1:]):
        if f <= f1:
            return v0 + (v1 - v0) * smooth((f - f0) / (f1 - f0))
    return keys[-1][1]


up = (rig.matrix_world.inverted().to_3x3() @ Vector((0, 0, 1))).normalized()
side = (rig.matrix_world.inverted().to_3x3() @ Vector((1, 0, 0))).normalized()
spine_base = next(b.name for b in rig.data.bones if b.parent and b.parent.name == hips and "Spine" in b.name)
# A bone named for the character's side (the model drawn mirrored has its sides' names swapped).
def bone_name(bone):
    if not cfg["mirror"]:
        return bone
    return bone.replace("Left", "@").replace("Right", "Left").replace("@", "Right")


for name, adj in cfg.get("adjust", {}).items():
    act = clips.get(name)
    if not act:
        continue
    rig.animation_data_create()
    if "yaw" in adj:
        b = rig.data.bones[hips].matrix_local.to_quaternion()
        turn = b.inverted() @ Quaternion(up, math.radians(adj["yaw"])) @ b
        rotate_keys(act, hips, lambda f: turn)
    window = cfg["clips"][name][2] if len(cfg["clips"][name]) > 2 else None
    if adj.get("detrend"):
        # The hips' turn about the vertical, unwrapped over the clip, minus the straight line from the window's first
        # frame to its last: the clip starts and ends facing ahead and keeps its turn's unevenness (a coil back, a
        # lurch). The line is extended past the window, so the frames a seam reads from stay continuous.
        b = rig.data.bones[hips].matrix_local.to_quaternion()
        curves = quat_curves(act, hips)
        frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
        turned, last = {}, None
        for f in frames:
            q = b @ Quaternion([fc.evaluate(f) for fc in curves]) @ b.inverted()
            y = 2 * math.atan2(Vector((q.x, q.y, q.z)).dot(up), q.w)
            if last is not None:
                y = last + (y - last + math.pi) % (2 * math.pi) - math.pi
            turned[f] = last = y
        at = lambda f: turned[min(frames, key=lambda g: abs(g - f))]
        f0, f1 = window or (frames[0], frames[-1])
        y0, y1 = at(f0), at(f1)
        line = lambda f: y0 + (y1 - y0) * (f - f0) / (f1 - f0)
        rotate_keys(act, hips, lambda f: b.inverted() @ Quaternion(up, -line(f)) @ b)
        print(f"[anim] {name}: took out a turn of {math.degrees(y1 - y0):.0f} degrees")
    if "seam" in adj and window:
        # A loop's last `seam` frames slide into the frames just before its first, so its last frame is its first.
        # The keys are moved where they are (a generated motion keys every 0.8 frames), and those just past the window
        # are moved all the way, so the last frame, read between two keys, is closed too.
        f0, f1 = window
        span, k = f1 - f0, adj["seam"]
        paths = {}
        for fc in clip_fcurves(act):
            paths.setdefault(fc.data_path, {})[fc.array_index] = fc
        for path, by_index in paths.items():
            curves = [by_index[i] for i in sorted(by_index)]
            rot = path.endswith("rotation_quaternion") and len(curves) == 4
            keys = [i for i, p in enumerate(curves[0].keyframe_points) if f1 - k <= p.co[0] <= f1 + 2]
            new = []
            for i in keys:
                f = curves[0].keyframe_points[i].co[0]
                w = smooth((f - (f1 - k)) / k)
                here = [fc.evaluate(f) for fc in curves]
                there = [fc.evaluate(f - span) for fc in curves]
                if rot:
                    qa, qb = Quaternion(here), Quaternion(there)
                    if qa.dot(qb) < 0:
                        qb = -qb
                    new.append((i, list(qa.slerp(qb, w))))
                else:
                    new.append((i, [a + (c - a) * w for a, c in zip(here, there)]))
            for i, values in new:
                for fc, v in zip(curves, values):
                    p = fc.keyframe_points[i]
                    d = v - p.co[1]
                    p.co[1] += d
                    p.handle_left[1] += d
                    p.handle_right[1] += d
            for fc in curves:
                fc.update()
    if "lean" in adj:
        deg, keys = adj["lean"]
        axis = rig.data.bones[spine_base].matrix_local.to_quaternion().inverted() @ side
        rotate_keys(act, spine_base, lambda f: Quaternion(axis, math.radians(deg * eased(keys, f))))
    if adj.get("ground"):
        # The game draws the jump's arc itself: the hips do not rise above standing (location y up the hips bone,
        # 0 = rest), so the crouch before and after stays and the clip's own leap goes.
        for fc in clip_fcurves(act):
            if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index == 1:
                for k in fc.keyframe_points:
                    over = max(0.0, k.co[1])
                    k.co[1] -= over
                    k.handle_left[1] -= over
                    k.handle_right[1] -= over
    if "arms" in adj:
        # Arms that swing less: each arm bone's key goes from its pose toward the clip's mean pose, keeping this
        # share of the swing per side ({"Left": 0.3, "Right": 0.5}), so a carried shield stays at the side.
        for side, keep in adj["arms"].items():
            for part in ("Shoulder", "Arm", "ForeArm", "Hand"):
                curves = quat_curves(act, bone_name(f"{side}{part}"))
                if not curves:
                    continue
                frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
                values = [Quaternion([fc.evaluate(f) for fc in curves]) for f in frames]
                mean = Quaternion((0, 0, 0, 0))
                for q in values:
                    mean += q if q.dot(values[0]) >= 0 else -q
                mean.normalize()
                for fc in curves:
                    fc.keyframe_points.clear()
                for f, q in zip(frames, values):
                    q = mean.slerp(q if q.dot(mean) >= 0 else -q, keep)
                    for i, fc in enumerate(curves):
                        fc.keyframe_points.insert(f, q[i], options={"FAST"})
                for fc in curves:
                    fc.update()
    if "twist" in adj:
        # More (or less) chest turn with the stride, in phase with the feet: degrees at the longest stride, turning
        # the side of the leading foot forward when positive, so negative brings the opposite shoulder forward. The
        # stride is read off the posed feet, the turn goes on the middle spine bone.
        saved = (rig.animation_data.action, getattr(rig.animation_data, "action_slot", None))
        rig.animation_data.action = act
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
        curves = quat_curves(act, "Spine01")
        frames = sorted({k.co[0] for fc in curves for k in fc.keyframe_points})
        lead = {}
        for f in frames:
            bpy.context.scene.frame_set(int(f))
            bpy.context.view_layer.update()
            pb = rig.pose.bones
            fwd = lambda b: -(rig.matrix_world @ pb[bone_name(b)].head).y
            lead[f] = fwd("LeftFoot") - fwd("RightFoot")
        span = max(abs(v) for v in lead.values()) or 1.0
        rig.animation_data.action = saved[0]
        axis = rig.data.bones["Spine01"].matrix_local.to_quaternion().inverted() @ up
        rotate_keys(act, "Spine01", lambda f: Quaternion(axis, math.radians(adj["twist"] * lead[f] / span)))
    if "drop" in adj:
        # A clip drawn with the feet off the floor: the hips go down by this much (in the rig as imported; the model
        # is scaled to its height after, so check the result with clip_review.py).
        local = adj["drop"] / (rig.matrix_world.to_3x3() @ Vector((0, 1, 0))).length
        for fc in clip_fcurves(act):
            if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index == 1:
                for k in fc.keyframe_points:
                    k.co[1] -= local
                    k.handle_left[1] -= local
                    k.handle_right[1] -= local
    print(f"[anim] {name}: adjusted {adj}")

# Props kept upright in a clip: the bone's turn from rest to that clip's first frame is undone on the prop's rest
# vertices (about the bone's head), so the pose turns them back to how they stand in the reference.
for prop in cfg.get("props", []):
    act = clips.get(prop.get("upright", ""))
    if not act:
        continue
    rig.animation_data_create()
    rig.animation_data.action = act
    if act.slots:
        rig.animation_data.action_slot = act.slots[0]
    scene.frame_set(int(act.frame_range[0]))
    bpy.context.view_layer.update()
    pb = rig.pose.bones[bone_name(prop["bone"])]
    posed = rig.matrix_world @ pb.matrix
    rest_m = rig.matrix_world @ pb.bone.matrix_local
    back = (posed.to_quaternion() @ rest_m.to_quaternion().inverted()).inverted()
    head = rest_m.to_translation()
    for o, i, w in prop_verts[id(prop)]:
        v = o.data.vertices[i]
        c = o.matrix_world @ v.co
        v.co = o.matrix_world.inverted() @ c.lerp(head + back @ (c - head), w)
    for o in meshes:
        o.data.update()
    rig.animation_data.action = None
    print(f"[anim] {prop['bone']} prop upright in {prop['upright']}")

# Each clip goes on its own NLA track: the exporter writes one glTF animation per track, named after it. Tracks the
# importer left (the rig's own rest clip) go first.
rig.animation_data_create()
for t in list(rig.animation_data.nla_tracks):
    rig.animation_data.nla_tracks.remove(t)
for name, act in clips.items():
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    start = int(act.frame_range[0])
    strip = track.strips.new(name, start, act)
    window = cfg["clips"][name][2] if len(cfg["clips"][name]) > 2 else None
    if window:
        strip.action_frame_start, strip.action_frame_end = window
        strip.frame_start, strip.frame_end = 0, window[1] - window[0]
    if hasattr(strip, "action_slot") and act.slots:
        strip.action_slot = act.slots[0]
    track.mute = False
rig.animation_data.action = None
print("[anim] clips:", ", ".join(f"{t.name} {t.strips[0].frame_end - t.strips[0].frame_start:.0f}f" for t in rig.animation_data.nla_tracks))

# ---------- size ----------
# Scale the armature object (the mesh rides it) so the model stands `height` tall with its feet on the ground.

bpy.context.view_layer.update()
zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
lo, hi = min(zs), max(zs)
k = cfg["height"] / (hi - lo)
rig.scale = [s * k for s in rig.scale]
rig.location.z -= lo * k
bpy.context.view_layer.update()
print(f"[anim] height {hi - lo:.2f} -> {cfg['height']:.2f}")

for img in list(bpy.data.images):
    if img.users == 0:
        bpy.data.images.remove(img)
for img in bpy.data.images:
    if img.size[0] > cfg["texture"]:
        img.scale(cfg["texture"], cfg["texture"])

# ---------- export ----------

bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
for o in meshes:
    o.select_set(True)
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
    export_extras=True,
)
print(f"[anim] exported {out}")
