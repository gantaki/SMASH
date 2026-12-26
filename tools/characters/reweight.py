# Mends the skin weights of a built champion, leaving its bones, clips, shape and texture as they are (docs/MODELS.md §4).
#
#   python3 tools/characters/reweight.py <id> <unpacked build.glb> <out.glb> [--texture <packed.glb>]
#
# For builds whose rig cannot be weighted again (Meshy's raw rigs are not in git) or was weighted wrong. It takes the
# unpacked build (art-source/README.md) and writes an unpacked one, to be packed as any (`pnpm models:pack`). Needs numpy.
#
# What an auto-rig gets wrong on a body in an A-pose, and what is done about it, in this order:
#   bind    a held or worn thing is not a limb: whole pieces of surface inside a box ride one bone outright (Gochu's
#           tongs, whose tips had gone to the shin they hang beside).
#   sleeve  a wide sleeve or fur on an arm that hangs against the flank (Phalena) cannot be told from the flank by how near
#           it is, but by which way it faces: the arm's surface looks away from the arm's axis, the flank's looks at it.
#           What looks away within `sleeve` metres is the arm's, what looks at it is the trunk's.
#   limbs   an arm keeps a vertex only near its own segments: fully within the inner radius, not at all past the outer
#           one. A leg keeps what hangs below its hip joint (a skirt goes with the thighs) and lets go of what is above
#           it over RISE. An arm and a leg never share a vertex: the nearer one, measured in its own radii, keeps it;
#           and what is mostly a forearm's or a hand's is wholly the arm's (Efua's thumbs hung half on her hips).
#           What they let go of goes to the trunk, to the two joints of it the vertex lies between by height.
#   cut     a face from a forearm or a hand to the trunk or a leg is two surfaces that touched in the reference and were
#           fused; it can only stretch into a strip, so it goes (Grakk's shield strap to his skirt).
#   smooth  where neighbours still follow different bones, the change is spread over the rings around it, so the skin
#           of an armpit or a waist gives over its whole width and not along one row of faces. Bound pieces are left out.
#   layers  clothes over a body are surfaces of their own a centimetre or two apart (a coat, a vest, an apron over
#           trousers): off the arms, each vertex takes the mean of what is around it whatever the surface, so one layer
#           does not come out through another. Not where two bare legs meet: `layers` gives the reach
#           and the lowest and highest y.
# --texture takes the pictures out of the packed game file when that one was scaled down after the build (Tala's atlas).

import json
import re
import struct
import sys

import numpy as np

# Radii in metres of the model as built (before the view's ×1.22): (inner, outer) for each segment.
# helpers: bones that carry a prop and fold it to a point when it is put away: what rides them is cut hard from the
# hand on purpose (anim_import.py `helpers`) and is not touched.
# arms: False leaves the limbs alone, for a body
# weighted by hand (Rosmar, haul_rig.py), and only smooths.
# bind: (bone, box min, box max) on the rest pose; every vertex inside. loose: the same, but only pieces of surface joined
# to nothing that lie wholly inside. smooth: rings of spreading.
CONFIG = {
    "grakk": {
        "arm": (0.13, 0.21), "forearm": (0.13, 0.2), "hand": (0.28, 0.42), "thigh": (0.17, 0.26),
        "smooth": 14,
    },
    "gochu": {
        # The claws ride the upper arms from far off them (anim_import.py, `reweight`): the upper arm is not narrowed.
        "arm": (0.6, 0.9), "forearm": (0.13, 0.2), "hand": (0.28, 0.42), "thigh": (0.14, 0.22),
        "smooth": 14,
        "bind": [("RightHand", (-0.62, 0.55, 0.02), (-0.36, 1.03, 0.2))],
    },
    "tally": {
        "arm": (0.09, 0.15), "forearm": (0.1, 0.16), "hand": (0.28, 0.42), "thigh": (0.16, 0.28),
        "smooth": 14, "layers": (0.09, 1.2, 1.8), "helpers": ["Revolver"],
    },
    "hush": {
        "arm": (0.14, 0.24), "forearm": (0.12, 0.18), "hand": (0.28, 0.5), "thigh": (0.2, 0.3), "sleeve": 0.18,
        "smooth": 14,
        # The lantern, whole: the client gives it and the wings pivots of their own by their vertex counts (mothRig.ts).
        "loose": [("RightHand", (-0.67, 0.62, 0.28), (-0.42, 0.98, 0.5))],
    },
    "haul": {"arms": False, "smooth": 14, "helpers": ["Harpoon"]},
    "efua": {
        "arm": (0.09, 0.15), "forearm": (0.08, 0.14), "hand": (0.28, 0.42), "thigh": (0.2, 0.3),
        "smooth": 20, "helpers": ["SpiritMask", "Braid.*"],
    },
    "cairn": {
        "arm": (0.17, 0.27), "forearm": (0.18, 0.28), "hand": (0.28, 0.42), "thigh": (0.24, 0.36),
        "smooth": 14, "layers": (0.1, 0.45, 1.25),
    },
}
# How far above its hip joint a thigh still holds the skin, in metres: all of it, none of it.
RISE = (0.02, 0.22)
# A piece of surface joined to nothing and no larger than this across is rigid, in metres.
SMALL = 0.22
TRUNK = ["Hips", "Spine02", "Spine01", "Spine"]
CTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    """A GLB as its JSON and one byte string per buffer view, so a view can be replaced by one of another length."""

    def __init__(self, path):
        raw = open(path, "rb").read()
        n = struct.unpack("<I", raw[12:16])[0]
        self.json = json.loads(raw[20 : 20 + n])
        if "EXT_meshopt_compression" in self.json.get("extensionsUsed", []):
            sys.exit(f"{path} is packed: give the unpacked build")
        data = raw[28 + n :]
        self.views = [data[v.get("byteOffset", 0) :][: v["byteLength"]] for v in self.json["bufferViews"]]

    def read(self, i):
        a = self.json["accessors"][i]
        t, w = CTYPE[a["componentType"]], WIDTH[a["type"]]
        assert not a.get("byteOffset") and "byteStride" not in self.json["bufferViews"][a["bufferView"]]
        return np.frombuffer(self.views[a["bufferView"]], t, a["count"] * w).reshape(-1, w).copy()

    def write(self, i, values):
        a = self.json["accessors"][i]
        self.views[a["bufferView"]] = values.astype(CTYPE[a["componentType"]]).tobytes()
        a["count"] = len(values)

    def save(self, path):
        out = b""
        for v, data in zip(self.json["bufferViews"], self.views):
            out += b"\0" * (-len(out) % 4)
            v["byteOffset"], v["byteLength"] = len(out), len(data)
            out += data
        out += b"\0" * (-len(out) % 4)
        self.json["buffers"] = [{"byteLength": len(out)}]
        head = json.dumps(self.json, separators=(",", ":")).encode()
        head += b" " * (-len(head) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(out)))
            f.write(struct.pack("<II", len(head), 0x4E4F534A) + head + struct.pack("<II", len(out), 0x004E4942) + out)


def ease(x, inner, outer):
    """1 up to `inner`, 0 past `outer`, smooth between."""
    t = np.clip((outer - x) / (outer - inner), 0, 1)
    return t * t * (3 - 2 * t)


def segment_distance(p, a, b):
    t = np.clip(((p - a) @ (b - a)) / max(1e-9, (b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * (b - a)), axis=1)


def islands(count, tris):
    """The connected pieces of the surface, as lists of vertices."""
    root = np.arange(count)

    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i

    for a, b, c in tris:
        root[find(a)] = root[find(c)] = find(b)
    of = np.array([find(i) for i in range(count)])
    order = np.argsort(of, kind="stable")
    return np.split(order, np.flatnonzero(np.diff(of[order])) + 1)


def free_limbs(p, w, tris, joint, index, cfg, bound, pieces, hand_of, old):
    """The limbs and cut steps, on `w` in place. Returns which faces are fused."""
    # Each limb's hold on every vertex by segment, and its distance in its own radii.
    limbs = {}
    for side in ("Left", "Right"):
        j = lambda n: joint[side + n]  # noqa: E731
        reach = j("Hand") + (j("Hand") - j("ForeArm")) * 0.35
        limbs[side + "Arm"] = [("Arm", j("Arm"), j("ForeArm"), cfg["arm"]), ("ForeArm", j("ForeArm"), j("Hand"), cfg["forearm"]), ("Hand", j("Hand"), reach, cfg["hand"])]
        limbs[side + "Leg"] = [("UpLeg", j("UpLeg"), j("Leg"), cfg["thigh"]), ("Leg", j("Leg"), j("Foot"), cfg["thigh"])]
    near = {k: np.min([segment_distance(p, a, b) / r[1] for _, a, b, r in segs], axis=0) for k, segs in limbs.items()}
    before = w.copy()
    for limb, segs in limbs.items():
        side = "Left" if limb.startswith("Left") else "Right"
        if limb.endswith("Leg"):
            w[:, index[side + "UpLeg"]] *= np.where(bound, 1, ease(p[:, 1] - joint[side + "UpLeg"][1], *RISE))
            continue
        for name, a, b, (inner, outer) in segs:
            keep = np.where(bound, 1, ease(segment_distance(p, a, b), inner, outer))
            w[:, hand_of[side] if name == "Hand" else [index[side + name]]] *= keep[:, None]
    of = lambda limb: (  # noqa: E731
        [index[limb], index[limb[:-3] + "ForeArm"], *hand_of[limb[:-3]]]
        if limb.endswith("Arm")
        else [index[limb[:-3] + n] for n in ("UpLeg", "Leg", "Foot", "ToeBase")]
    )
    for arm in ("LeftArm", "RightArm"):
        for leg in ("LeftLeg", "RightLeg"):
            both = ~bound & (w[:, of(arm)].sum(1) > 0) & (w[:, of(leg)].sum(1) > 0)
            # Judged by what it was as well as where it is: a skirt beside a fist was mostly the leg's.
            arms = near[arm] - before[:, of(arm)].sum(1) < near[leg] - before[:, of(leg)].sum(1)
            w[np.ix_(both & arms, of(leg))] = 0
            w[np.ix_(both & ~arms, of(arm))] = 0

    low = np.array([i for s in ("Left", "Right") for i in (index[s + "ForeArm"], *hand_of[s])])
    body = np.array([index[n] for n in TRUNK] + [index[s + n] for s in ("Left", "Right") for n in ("UpLeg", "Leg", "Foot", "ToeBase")])
    w[np.ix_(~pieces & (w[:, low].sum(1) > 0.5), body)] = 0

    # What was let go of: to the trunk by height, unless a limb still holds most of the vertex.
    heights = np.array([joint[n][1] for n in TRUNK])
    trunk = np.zeros_like(w)
    k = np.clip(np.searchsorted(heights, p[:, 1]) - 1, 0, len(TRUNK) - 2)
    t = np.clip((p[:, 1] - heights[k]) / (heights[k + 1] - heights[k]), 0, 1)
    rows = np.arange(len(p))
    ids = np.array([index[n] for n in TRUNK])
    trunk[rows, ids[k]] += 1 - t
    trunk[rows, ids[k + 1]] += t
    lost = np.clip(1 - w.sum(1), 0, 1)
    limb_only = w[:, [i for limb in limbs for i in of(limb)]].sum(1) > 0.5
    w[~limb_only] += lost[~limb_only, None] * trunk[~limb_only]
    w /= w.sum(1, keepdims=True)

    # Faces fused across surfaces that only touched.
    fore = w[:, low].sum(1)
    trunky = w[:, body].sum(1)
    fused = (fore[tris] > 0.5).any(1) & (trunky[tris] > 0.5).any(1)
    # And the scraps that leaves hanging in the air.
    was = np.zeros(len(p), int)
    for x in old:
        was[x] = len(x)
    if fused.any():
        for piece in islands(len(p), tris[~fused]):
            if len(piece) < was[piece[0]] and np.linalg.norm(np.ptp(p[piece], axis=0)) < SMALL:
                fused |= np.isin(tris[:, 0], piece)
    if fused.any():
        c = p[tris[fused]].mean(1)
        print("  cut", int(fused.sum()), "faces between", c.min(0).round(2), "and", c.max(0).round(2))
    return fused


def mend(p, facing, w, tris, joint, index, cfg, fixed):
    """`p` welded positions, `facing` their normals, `w` weights by bone, `tris` faces over them, `fixed` the vertices of a prop on a helper
    bone, left as they are. Returns the new weights and which faces are kept."""
    # What the build already gave to an arm outright (a shield, an axe, a claw, a finger) stays so. A small piece of
    # surface on its own (a rivet, a tool in a belt) is rigid: on the bone it already rides outright, or else with the
    # skin it sits on (`riders`, once that is settled).
    pieces = fixed.copy()
    hand_of = {s: [i for n, i in index.items() if n.startswith(s + "Hand")] for s in ("Left", "Right")}
    arms_of = [i for s in ("Left", "Right") for i in (index[s + "Arm"], index[s + "ForeArm"], *hand_of[s])]
    bound = fixed | (w[:, arms_of].sum(1) > 0.95)
    old, riders = islands(len(p), tris), []
    for piece in old:
        if fixed[piece].any():
            continue
        if np.linalg.norm(np.ptp(p[piece], axis=0)) < SMALL:
            mean = w[piece].mean(0)
            if mean.max() < 0.95:
                riders.append(piece)
            w[piece] = mean / mean.sum()
            bound[piece] = pieces[piece] = True
    for bone, lo, hi in cfg.get("bind", []):
        inside = ((p >= lo) & (p <= hi)).all(1)
        w[inside] = 0
        w[inside, index[bone]] = 1
        bound |= inside
        pieces |= inside

    for bone, lo, hi in cfg.get("loose", []):
        for piece in old:
            if ((p[piece] >= lo) & (p[piece] <= hi)).all():
                w[piece] = 0
                w[piece, index[bone]] = 1
                bound[piece] = pieces[piece] = True
    if "sleeve" in cfg:
        for side in ("Left", "Right"):
            chain = [joint[side + n] for n in ("Arm", "ForeArm", "Hand")]
            d, out, along = [], [], []
            for a, b in zip(chain, chain[1:]):
                t = ((p - a) @ (b - a)) / ((b - a) @ (b - a))
                v = p - (a + np.clip(t, 0, 1)[:, None] * (b - a))
                d.append(np.linalg.norm(v, axis=1))
                out.append((v * facing).sum(1) / np.maximum(d[-1], 1e-6))
                along.append(t)
            low = d[1] < d[0]
            near, away = np.where(low, d[1], d[0]), np.where(low, out[1], out[0])
            own = ~bound & (near < cfg["sleeve"]) & (away > 0.1) & np.where(low, along[1] < 1.1, along[0] > 0)
            # From the shoulder down it is ever more the arm's; at the elbow one bone gives over to the other.
            hold = np.where(low, 1, 1 - ease(along[0], 0.05, 0.45))
            bend = np.where(low, 0.5 + np.clip(along[1] / 0.3, 0, 1) / 2, np.clip((along[0] - 0.7) / 0.6, 0, 0.5))
            arm = np.zeros_like(w)
            arm[:, index[side + "Arm"]], arm[:, index[side + "ForeArm"]] = 1 - bend, bend
            w[own] = (1 - hold[own, None]) * w[own] + hold[own, None] * arm[own]
            flank = ~bound & ~own & (away < 0) & (near < 2 * cfg["sleeve"])
            w[np.ix_(flank, [index[side + "ForeArm"], *hand_of[side]])] = 0
            w[flank] += 1e-9
            bound |= own & (hold > 0.5)
        w /= w.sum(1, keepdims=True)
    fused = np.zeros(len(tris), bool)
    if cfg.get("arms", True):
        fused = free_limbs(p, w, tris, joint, index, cfg, bound, pieces, hand_of, old)
    kept = tris[~fused]

    # Spread the steps that are left.
    e = np.unique(np.sort(np.vstack([kept[:, [0, 1]], kept[:, [1, 2]], kept[:, [2, 0]]]), axis=1), axis=0)
    e = e[e[:, 0] != e[:, 1]]
    step = np.abs(w[e[:, 0]] - w[e[:, 1]]).sum(1)
    hot = np.zeros(len(p), bool)
    hot[e[step > cfg.get("step", 0.35)].ravel()] = True
    for _ in range(cfg.get("rings", 4)):
        grown = hot.copy()
        grown[e[hot[e[:, 0]], 1]] = True
        grown[e[hot[e[:, 1]], 0]] = True
        hot = grown
    hot &= ~pieces
    # A piece bound here hangs from what it touches, and does not pull it along.
    free = ~(pieces[e[:, 0]] | pieces[e[:, 1]])
    e = e[free]
    degree = np.maximum(1, np.bincount(e.ravel(), minlength=len(p)))[:, None]
    for _ in range(cfg["smooth"]):
        s = np.zeros_like(w)
        np.add.at(s, e[:, 0], w[e[:, 1]])
        np.add.at(s, e[:, 1], w[e[:, 0]])
        w[hot] = 0.5 * w[hot] + 0.5 * (s / degree)[hot]
        w /= w.sum(1, keepdims=True)
    if "layers" in cfg:
        reach, floor, top = cfg["layers"]
        cloth = np.flatnonzero(~pieces & (w[:, arms_of].sum(1) < 0.5) & (p[:, 1] > floor - reach) & (p[:, 1] < top + reach))
        mean = np.zeros((len(cloth), w.shape[1]))
        for at in range(0, len(cloth), 1000):
            d = np.linalg.norm(p[cloth[at : at + 1000], None] - p[cloth][None], axis=2)
            k = ease(d, 0, reach)
            mean[at : at + 1000] = k @ w[cloth] / k.sum(1, keepdims=True)
        full = (ease(floor - p[cloth, 1], 0, reach) * ease(p[cloth, 1] - top, 0, reach))[:, None]
        w[cloth] = full * mean + (1 - full) * w[cloth]
    skin = np.flatnonzero(~pieces)
    for piece in riders:
        d = np.linalg.norm(p[skin][:, None] - p[piece][None], axis=2).min(1)
        w[piece] = w[skin[np.argsort(d)[:4]]].mean(0)
    return w, ~fused


def main():
    args = sys.argv[1:]
    texture = args.pop(args.index("--texture") + 1) if "--texture" in args else None
    args = [a for a in args if a != "--texture"]
    champion, src, out = args
    cfg = CONFIG[champion]
    g = Glb(src)
    skin = g.json["skins"][0]
    names = [g.json["nodes"][n]["name"] for n in skin["joints"]]
    index = {n: i for i, n in enumerate(names)}
    inverse = g.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
    joint = {n: np.linalg.inv(m)[:3, 3] for n, m in zip(names, inverse)}
    # The body: the primitive with the most vertices. Carried props (Tala's rifles) ride bones of their own.
    prims = [p for m in g.json["meshes"] for p in m["primitives"]]
    prim = max(prims, key=lambda p: g.json["accessors"][p["attributes"]["POSITION"]]["count"])
    at = prim["attributes"]
    pos, jnt, wgt = g.read(at["POSITION"]).astype(float), g.read(at["JOINTS_0"]), g.read(at["WEIGHTS_0"]).astype(float)
    tris = g.read(prim["indices"]).reshape(-1, 3)
    # Weld the seams: a vertex split by its texture coordinates is one vertex to its bones, except where the split parts
    # ride different bones on purpose (a prop cut hard from the hand).
    dense = np.zeros((len(pos), len(names)))
    for k in range(4):
        np.add.at(dense, (np.arange(len(pos)), jnt[:, k]), wgt[:, k])
    helpers = [i for i, n in enumerate(names) if re.fullmatch("|".join(cfg.get("helpers", ["-"])), n)]
    mark = dense[:, helpers].sum(1).round() if helpers else np.zeros(len(pos))
    _, first, weld = np.unique(np.column_stack([pos.round(4), mark]), axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    p, w = pos[first], dense[first]
    normal = np.zeros_like(p)
    np.add.at(normal, weld, g.read(at["NORMAL"]).astype(float) if "sleeve" in cfg else 0)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    w, kept = mend(p, normal, w, weld[tris], joint, index, cfg, mark[first] > 0)
    top = np.argsort(-w, axis=1)[:, :4]
    val = np.take_along_axis(w, top, axis=1)
    val[val < 0.01] = 0
    val /= val.sum(1, keepdims=True)
    top[val == 0] = 0
    g.write(at["JOINTS_0"], top[weld])
    g.write(at["WEIGHTS_0"], val[weld])
    g.write(prim["indices"], tris[kept].reshape(-1, 1))
    if texture:
        other = Glb.__new__(Glb)
        raw = open(texture, "rb").read()
        n = struct.unpack("<I", raw[12:16])[0]
        other.json = json.loads(raw[20 : 20 + n])
        data = raw[28 + n :]
        for mine, theirs in zip(g.json["images"], other.json["images"]):
            v = other.json["bufferViews"][theirs["bufferView"]]
            g.views[mine["bufferView"]] = data[v.get("byteOffset", 0) :][: v["byteLength"]]
    g.save(out)
    print(f"{champion}: {len(p)} vertices, {int((~kept).sum())} fused faces cut of {len(tris)}")


if __name__ == "__main__":
    main()
