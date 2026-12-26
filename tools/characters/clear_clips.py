# Takes a champion's arms, and what is in them, out of the body in the clips of a built model (docs/MODELS.md §5.3).
#
#   python3 tools/characters/clear_clips.py <id> <unpacked build.glb> <out.glb> [--dry]
#
# For a clip whose motion is right and whose hand passes a few centimetres inside a belly or a thigh. Nothing is keyed
# again: at every frame it looks for the smallest turn of the upper arm at the shoulder (and of a held prop in the fist)
# that brings the forearm, the hand and the prop out of the body by MARGIN, then spreads the turns over time, so the arm
# swings round the body and does not jump. Only those bones' rotation tracks are written, at 30 keys a second.
# The body is taken as the client poses it: a stride is tried straight and turned to either side (animator.ts
# STRIDE_TURN), so an arm cleared here is clear in a sideways run as well. Needs numpy and scipy. It reads the unpacked
# build, not its own output, and it is packed as any (`pnpm models:pack`).

import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.optimize import least_squares
from scipy.spatial import cKDTree

from reweight import WIDTH, Glb

FPS = 30
# How far outside the body a hand is brought, in metres, and how deep it may stay (a palm on a belly is no fault).
MARGIN = 0.02
# The most a joint is turned, in degrees: past it the pose itself is wrong, and is to be keyed again.
ROUNDS = 5
MOST = {"arm": 20, "prop": 16}
# clips: name -> the part of it (from, to as shares of its length) an arm is cleared in; the turn is eased in and out.
# level: clips where the prop is aimed (a thrust): it keeps its direction, and only the arm carries it aside.
# most: a clip whose hand is wholly under a cloth, let turn further than MOST.
# pitch: clips of two hands held together: the arms go only ahead and up, so the hands stay where they meet.
# turned: the hips' yaw each side in a sideways run, in degrees: the model's STRIDE_TURN share of a quarter turn.
ALL = (0, 1)
CONFIG = {
    "haul": {
        "turned": 38,
        "arms": {
            "Right": {"prop": "Harpoon", "level": ["gaff"], "clips": {"walk": ALL, "run": ALL, "blubber": ALL, "gaff": ALL, "harpoon": (0.88, 1)}},
            "Left": {"clips": {"walk": ALL, "run": ALL, "blubber": ALL, "harpoon": (0.6, 1)}},
        },
    },
    "borza": {
        "turned": 38,
        "arms": {
            # Not her aiming clips: the Windlass is held on the last pose of `draw` and let go from the same in `loose`.
            "Left": {"clips": {"walk": ALL, "snare": ALL, "sic": ALL}},
        },
    },
    "feint": {"turned": 38, "arms": {"Left": {"clips": {"walk": ALL, "run": ALL}}, "Right": {"clips": {"walk": ALL, "run": ALL}}}},
    "wick": {
        "turned": 0,
        "most": {"drip": 40, "jinx": 40, "seal": 34},
        "pitch": ["seal"],
        # The gather of the throw and of the jab, not the blow; and not `hex`, whose hand is at the candle on the brim.
        "arms": {"Right": {"clips": {"drip": (0, 0.36), "seal": ALL}}, "Left": {"clips": {"jinx": (0, 0.33), "seal": ALL}}},
    },
    "cairn": {
        "turned": 58,
        # Not the two-handed swing: the left hand is on the haft there.
        "arms": {
            "Left": {"clips": {"walk": ALL, "run": ALL, "hit": ALL, "slam": (0, 0.1)}},
            "Right": {"clips": {"ram": ALL}},
        },
    },
}
# What a champion holds: never part of the body another hand is cleared from.
PROPS = ["Harpoon", "Crossbow"]
LOOPS = {"idle", "walk", "run"}
STRIDES = {"walk", "run"}
CTYPE_MAX = {5120: 127, 5121: 255, 5122: 32767, 5123: 65535}


def quat_matrix(q):
    x, y, z, w = np.moveaxis(q / np.linalg.norm(q, axis=-1, keepdims=True), -1, 0)
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(*q.shape[:-1], 3, 3)


def matrix_quat(m):
    q = np.empty(4)
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q[:] = (m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4
    else:
        i = int(np.argmax(np.diag(m)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = np.sqrt(1 + m[i, i] - m[j, j] - m[k, k]) * 2
        q[i], q[j], q[k], q[3] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s, (m[k, j] - m[j, k]) / s
    return q


def rotation(v):
    """The turn about `v` by its length (radians)."""
    a = np.linalg.norm(v)
    if a < 1e-9:
        return np.eye(3)
    x, y, z = v / a
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


class Model:
    def __init__(self, g):
        self.g = g
        nodes = g.json["nodes"]
        self.names = [n.get("name", "") for n in nodes]
        self.parent = [-1] * len(nodes)
        for i, n in enumerate(nodes):
            for c in n.get("children", []):
                self.parent[c] = i
        self.order = []
        stack = [i for i, p in enumerate(self.parent) if p < 0]
        while stack:
            i = stack.pop()
            self.order.append(i)
            stack += nodes[i].get("children", [])
        self.rest = [(np.array(n.get("translation", [0, 0, 0]), float), np.array(n.get("rotation", [0, 0, 0, 1]), float), np.array(n.get("scale", [1, 1, 1]), float)) for n in nodes]
        skin = g.json["skins"][0]
        self.joints = skin["joints"]
        self.inverse = self.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        pos, nrm, jnt, wgt, tri, base = [], [], [], [], [], 0
        for m in g.json["meshes"]:
            for p in m["primitives"]:
                a = p["attributes"]
                pos.append(self.read(a["POSITION"]))
                nrm.append(self.read(a["NORMAL"]))
                jnt.append(self.read(a["JOINTS_0"]).astype(int))
                wgt.append(self.read(a["WEIGHTS_0"]))
                tri.append(self.read(p["indices"]).astype(int).reshape(-1, 3) + base)
                base += len(pos[-1])
        self.pos, self.nrm, self.jnt, self.wgt = map(np.vstack, (pos, nrm, jnt, wgt))
        self.tris = np.vstack(tri)
        top = self.jnt[np.arange(len(self.jnt)), self.wgt.argmax(1)]
        self.bone = np.array([self.names[self.joints[j]] for j in top])

    def read(self, i):
        """An accessor as numbers, whatever its packing (a build unpacked by unpack.ts keeps its clips packed)."""
        from reweight import CTYPE

        a = self.g.json["accessors"][i]
        v = self.g.json["bufferViews"][a["bufferView"]]
        t, w = CTYPE[a["componentType"]], WIDTH[a["type"]]
        size = np.dtype(t).itemsize * w
        stride = v.get("byteStride", size)
        raw = np.frombuffer(self.g.views[a["bufferView"]], np.uint8)
        at = a.get("byteOffset", 0) + np.arange(a["count"])[:, None] * stride + np.arange(size)
        x = raw[at].copy().view(t).reshape(a["count"], w).astype(float)
        return np.maximum(x / CTYPE_MAX[a["componentType"]], -1) if a.get("normalized") else x

    def clip(self, anim):
        """The clip sampled at FPS: node -> path -> values by frame."""
        tracks, end = {}, 0
        for c in anim["channels"]:
            s = anim["samplers"][c["sampler"]]
            times = self.read(s["input"])[:, 0]
            end = max(end, times[-1])
            tracks[c["target"]["node"], c["target"]["path"]] = (times, self.read(s["output"]), s.get("interpolation", "LINEAR"))
        frames = max(2, round(end * FPS) + 1)
        t = np.linspace(0, end, frames)
        out = {}
        for key, (times, values, kind) in tracks.items():
            i = np.clip(np.searchsorted(times, t, side="right") - 1, 0, max(0, len(times) - 2))
            if len(times) == 1:
                out[key] = np.repeat(values, frames, 0)
                continue
            f = np.clip((t - times[i]) / np.maximum(times[i + 1] - times[i], 1e-9), 0, 1)[:, None]
            if kind == "STEP":
                f = (f >= 1).astype(float)
            a, b = values[i], values[i + 1]
            if key[1] == "rotation":
                b = np.where((a * b).sum(1, keepdims=True) < 0, -b, b)
            v = a + (b - a) * f
            out[key] = v / np.linalg.norm(v, axis=1, keepdims=True) if key[1] == "rotation" else v
        return t, out

    def world(self, clip, frame, yaw=0.0):
        """Every node's matrix at a frame, the stride turned by `yaw` (radians): the hips by it, the spine back."""
        m = [None] * len(self.parent)
        for i in self.order:
            t, q, s = self.rest[i]
            t = clip[i, "translation"][frame] if (i, "translation") in clip else t
            q = clip[i, "rotation"][frame] if (i, "rotation") in clip else q
            s = clip[i, "scale"][frame] if (i, "scale") in clip else s
            local = np.eye(4)
            local[:3, :3] = quat_matrix(q) * s
            local[:3, 3] = t
            m[i] = local if self.parent[i] < 0 else m[self.parent[i]] @ local
            if yaw and self.names[i] in ("Hips", "Spine02", "Spine01", "Spine"):
                share = 1 if self.names[i] == "Hips" else -1 / 3
                turn_about(m, i, rotation(np.array([0, yaw * share, 0])))
        return m

    def turns(self, clip, frame, i):
        """A node's turn in the world without the scales, which a hidden prop has at 0."""
        r = np.eye(3)
        while i >= 0:
            r = quat_matrix(clip[i, "rotation"][frame] if (i, "rotation") in clip else self.rest[i][1]) @ r
            i = self.parent[i]
        return r

    def skin(self, m, at):
        j = np.stack([m[n] @ self.inverse[k] for k, n in enumerate(self.joints)])
        p = np.c_[self.pos[at], np.ones(len(at))]
        x = np.einsum("nk,nkij,nj->ni", self.wgt[at], j[self.jnt[at]][:, :, :3, :], p)
        n = np.einsum("nk,nkij,nj->ni", self.wgt[at], j[self.jnt[at]][:, :, :3, :3], self.nrm[at])
        return x, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def turn_about(m, i, r):
    """Turns a node's matrix about its own head, in the world."""
    m[i] = m[i].copy()
    m[i][:3, :3] = r @ m[i][:3, :3]


def clear(model, name, anim, side, spec, span, turned, level, most_arm, pitch):
    """The arm's (and the prop's) turns for each frame, in the world, and how deep it was and is."""
    t, clip = model.clip(anim)
    frames = len(t)
    node = {n: i for i, n in enumerate(model.names)}
    prop = node[spec["prop"]] if "prop" in spec else None
    limb = [side + "ForeArm"] + [n for n in model.names if n.startswith(side + "Hand")] + ([spec["prop"]] if prop is not None else [])
    moving = np.flatnonzero(np.isin(model.bone, limb))
    # The elbow's end of a forearm lies against the body in many a good pose: only the half toward the hand is judged.
    rest = {n: np.linalg.inv(model.inverse[model.joints.index(node[side + n])])[:3, 3] for n in ("ForeArm", "Hand")}
    axis = rest["Hand"] - rest["ForeArm"]
    along = ((model.pos[moving] - rest["ForeArm"]) @ axis) / (axis @ axis)
    moving = moving[(model.bone[moving] != side + "ForeArm") | (along > 0.45)]
    moving = moving[:: max(1, len(moving) // 260)]
    held = model.bone[moving] == spec.get("prop", "")
    body = np.flatnonzero(~np.char.startswith(model.bone, "LeftArm") & ~np.char.startswith(model.bone, "RightArm") & ~np.isin(model.bone, [s + n for s in ("Left", "Right") for n in ("ForeArm", "Hand", "Shoulder")] + PROPS) & ~np.char.startswith(model.bone, side + "Hand"))
    body = body[~np.isin(model.bone[body], [n for n in model.names if "Hand" in n])]
    shoulder, fist = node[side + "Arm"], prop
    yaws = [0.0] + ([np.radians(turned), -np.radians(turned)] if turned else [])
    scenes = []
    for f in range(frames):
        views = []
        for yaw in yaws:
            m = model.world(clip, f, yaw)
            x, n = model.skin(m, body)
            p, _ = model.skin(m, moving)
            gone = prop is not None and np.linalg.norm(m[prop][:3, 0]) < 0.5 * np.linalg.norm(m[node[side + "Hand"]][:3, 0])
            views.append((cKDTree(x), x, n, p[~held] if gone else p, held[~held] if gone else held, m[shoulder][:3, 3], m[fist][:3, 3] if prop is not None else None))
        scenes.append(views)

    def depth(views, v):
        out = []
        r = rotation(v[:3])
        for tree, x, n, p, h, s, k in views:
            q = s + (p - s) @ r.T
            if k is not None:
                k2 = s + r @ (k - s)
                q = np.where(h[:, None], k2 + (p - k if level else (q - k2) @ rotation(v[3:]).T), q)
            d, i = tree.query(q, k=4)
            # How far inside: along the normals of the nearest skin, only where that skin is truly the nearest.
            inside = -np.einsum("nkj,nkj->nk", q[:, None] - x[i], n[i]).mean(1)
            out.append(np.where(d[:, 0] < 0.35, inside, -1))
        return np.concatenate(out)

    size = 6 if prop is not None and not level else 3
    free = np.array([1.0, 0, 0] + [1.0] * (size - 3)) if pitch else np.ones(size)
    most = free * np.radians(np.array([most_arm] * 3 + ([MOST["prop"]] * 3 if size == 6 else [])))
    at = np.arange(frames) / (frames - 1)
    on = (at >= span[0] - 1e-9) & (at <= span[1] + 1e-9)
    # What is deep at the shoulder end of the forearm is the joint itself, not a fault.
    start = [np.maximum(depth(v, np.zeros(size)), 0).max() for v in scenes]
    turns = np.zeros((frames, size))
    # Over a good part of a stride: an arm held a little out all the way reads better than one flicked round a hip.
    wide = max(2.0, frames / 6) if name in LOOPS else 2.4
    mode = "wrap" if name in LOOPS else "nearest"
    out = 1 if side == "Left" else -1
    swings = np.radians([[-14, 0, 0], [-28, 0, 0]] if pitch else [[0, 0, 18 * out], [-14, 0, 12 * out], [14, 0, 12 * out]])
    # What each frame still lacks is added spread over its neighbours, so no single frame's need shows as a jerk.
    for _ in range(ROUNDS):
        lack = np.zeros_like(turns)
        for f in np.flatnonzero(on):
            if depth(scenes[f], turns[f]).max() < 0.005:
                continue
            fit = lambda v: np.r_[8 * np.maximum(depth(scenes[f], v * free) + MARGIN, 0), 0.35 * v[:3], 0.25 * v[3:]]  # noqa: E731, B023
            # From where it is, and from the arm swung out, ahead and back: deep between two layers of cloth the nearest
            # skin points the wrong way.
            tries = [turns[f]] + ([np.r_[v, np.zeros(size - 3)] for v in swings] if (name in LOOPS or most_arm > MOST["arm"]) and depth(scenes[f], turns[f]).max() > 0.03 else [])
            fits = [least_squares(fit, v, diff_step=1e-3, max_nfev=8) for v in tries]
            lack[f] = np.clip(min(fits, key=lambda v: v.cost).x, -most, most) - turns[f]
        if not lack.any():
            break
        turns = np.clip(turns + gaussian_filter1d(lack, wide, axis=0, mode=mode), -most, most)
        if name in LOOPS:
            turns[0] = turns[-1] = (turns[0] + turns[-1]) / 2
    if span[0] > 0:
        turns *= np.clip((at - span[0] + 0.12) / 0.12, 0, 1)[:, None]
    if span[1] < 1:
        turns *= np.clip((span[1] + 0.16 - at) / 0.16, 0, 1)[:, None]
    end = [np.maximum(depth(v, w), 0).max() for v, w in zip(scenes, turns)]
    return t, clip, turns, np.array(start), np.array(end)


def solve(job):
    src, k, side, spec, span, turned, level, most_arm, pitch = job
    model = Model(Glb(src))
    return clear(model, model.g.json["animations"][k]["name"], model.g.json["animations"][k], side, spec, span, turned, level, most_arm, pitch)


def main():
    champion, src, out = [a for a in sys.argv[1:] if a != "--dry"]
    cfg = CONFIG[champion]
    g = Glb(src)
    model = Model(g)
    node = {n: i for i, n in enumerate(model.names)}
    jobs = [
        (src, k, side, spec, spec["clips"][anim["name"]], cfg["turned"] if anim["name"] in STRIDES else 0, anim["name"] in spec.get("level", []), cfg.get("most", {}).get(anim["name"], MOST["arm"]), anim["name"] in cfg.get("pitch", []))
        for k, anim in enumerate(g.json["animations"])
        for side, spec in cfg["arms"].items()
        if anim["name"] in spec["clips"]
    ]
    with ProcessPoolExecutor() as pool:
        solved = list(pool.map(solve, jobs))
    for (_, k, side, spec, _, _, level, _, _), (t, clip, turns, start, end) in zip(jobs, solved):
        anim = g.json["animations"][k]
        most = np.degrees(np.linalg.norm(turns[:, :3], axis=1)).max()
        jerk = np.degrees(np.linalg.norm(np.diff(turns[:, :3], axis=0), axis=1)).max()
        grip = np.degrees(np.linalg.norm(turns[:, 3:], axis=1)).max() if turns.shape[1] > 3 else 0
        print(f"{anim['name']:9} {side:5} deepest {start.max() * 100:5.1f} -> {end.max() * 100:5.1f} cm, mean {start.mean() * 100:5.1f} -> {end.mean() * 100:5.1f}; arm up to {most:4.1f}° ({jerk:3.1f}° a frame), prop {grip:4.1f}°")
        if most < 0.5 and grip < 0.5:
            continue
        bones = [(node[side + "Arm"], 0)] + ([(node[spec["prop"]], 3)] if turns.shape[1] > 3 or level else [])
        for bone, part in bones:
            keys = np.empty((len(t), 4))
            for f in range(len(t)):
                up, own = model.turns(clip, f, model.parent[bone]), model.turns(clip, f, bone)
                # The prop is turned after the arm has carried it round.
                arm = rotation(turns[f, :3])
                whole = arm if part else np.eye(3)
                r = arm.T if part and level else rotation(turns[f, part : part + 3])
                keys[f] = matrix_quat((whole @ up).T @ r @ whole @ own)
                if f and keys[f] @ keys[f - 1] < 0:
                    keys[f] *= -1
            write_track(g, anim, bone, t, keys)
    if "--dry" not in sys.argv:
        g.save(out)


def write_track(g, anim, bone, times, keys):
    def accessor(values, kind):
        g.json["bufferViews"].append({"buffer": 0})
        g.views.append(values.astype(np.float32).tobytes())
        a = {"bufferView": len(g.views) - 1, "componentType": 5126, "count": len(values), "type": kind}
        if kind == "SCALAR":
            a["min"], a["max"] = [float(values.min())], [float(values.max())]
        g.json["accessors"].append(a)
        return len(g.json["accessors"]) - 1

    sampler = {"input": accessor(times, "SCALAR"), "output": accessor(keys, "VEC4"), "interpolation": "LINEAR"}
    anim["samplers"].append(sampler)
    for c in anim["channels"]:
        if c["target"] == {"node": bone, "path": "rotation"}:
            c["sampler"] = len(anim["samplers"]) - 1
            return
    anim["channels"].append({"sampler": len(anim["samplers"]) - 1, "target": {"node": bone, "path": "rotation"}})


if __name__ == "__main__":
    main()
