"""Cuts a held prop out of a built champion model into a model of its own (a thrown weapon drawn as the one in hand).

    python3 tools/characters/extract_prop.py grakk RightHand assets/characters/grakk_axe.glb
    python3 tools/characters/extract_prop.py haul Harpoon assets/characters/haul_harpoon.glb --whole
    python3 tools/characters/extract_prop.py trill Fork assets/characters/trill_fork.glb --whole   (his R on the field)

Takes assets/characters/<champion>.glb as tools/blender/anim_import.py built it (before `pnpm models:pack`: a packed
model is refused), keeps the triangles whose three vertices are bound only to `bone` (weight > 0.98: a prop rides its
bone rigidly, ADR 0008), and of those the largest connected piece (the hand's palm is bound to the same bone, but is a piece of its own),
or with --whole every piece (a helper bone that carries the prop alone, made of more than one shell: Rosmar's harpoon). The piece is laid out for
flight: its longest axis (the haft) along +z with the heavier end (the head) forward, its flattest axis (the blade's
normal) along +y, so it lies flat seen from above, and the origin at its centre of mass (area-weighted), which it spins
about. Sizes stay as in the model. The texture is cropped to what the piece uses and at most TEXTURE px. Needs numpy and Pillow.
"""

import io
import json
import struct
import sys

import numpy as np
from PIL import Image

WEIGHT = 0.98
TEXTURE = 512
COMPONENT = {"VEC3": 3, "VEC2": 2, "VEC4": 4, "SCALAR": 1, "MAT4": 16}
DTYPE = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}


def read_glb(path):
    data = open(path, "rb").read()
    json_len = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + json_len])
    if "EXT_meshopt_compression" in doc.get("extensionsUsed", []):
        sys.exit(f"{path} is packed (pnpm models:pack, ADR 0039): cut the prop from the unpacked build, before packing it.")
    return doc, data, 20 + json_len + 8


def accessor(doc, data, base, index):
    a = doc["accessors"][index]
    view = doc["bufferViews"][a["bufferView"]]
    n = COMPONENT[a["type"]]
    arr = np.frombuffer(data, DTYPE[a["componentType"]], a["count"] * n, base + view.get("byteOffset", 0) + a.get("byteOffset", 0))
    return arr.reshape(a["count"], n) if n > 1 else arr


def largest_piece(tris, positions):
    """The largest set of triangles connected through shared corners (welded by position: UV seams split vertices)."""
    weld = {}
    ids = np.array([weld.setdefault(tuple(np.round(p, 5)), len(weld)) for p in positions])
    parent = list(range(len(weld)))

    def root(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for t in tris:
        a, b, c = ids[t]
        parent[root(a)] = root(b)
        parent[root(c)] = root(b)
    pieces = {}
    for t in tris:
        pieces.setdefault(root(ids[t[0]]), []).append(t)
    return np.array(max(pieces.values(), key=len))


def main(champion, bone, out, whole=False):
    doc, data, base = read_glb(f"assets/characters/{champion}.glb")
    prim = doc["meshes"][0]["primitives"][0]
    attr = prim["attributes"]
    pos = accessor(doc, data, base, attr["POSITION"]).astype(np.float64)
    nor = accessor(doc, data, base, attr["NORMAL"]).astype(np.float64)
    uv = accessor(doc, data, base, attr["TEXCOORD_0"]).astype(np.float64)
    joints = accessor(doc, data, base, attr["JOINTS_0"])
    weights = accessor(doc, data, base, attr["WEIGHTS_0"])
    tris = accessor(doc, data, base, prim["indices"]).reshape(-1, 3)
    names = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]]
    j = names.index(bone)

    rigid = ((joints == j) * weights).sum(1) > WEIGHT
    bound = tris[rigid[tris].all(1)]
    piece = bound if whole else largest_piece(bound, pos)
    used, local = np.unique(piece.ravel(), return_inverse=True)
    tris = local.reshape(-1, 3)
    pos, nor, uv = pos[used], nor[used], uv[used]

    # Centre of mass of the surface, then its axes: longest first, flattest last.
    corners = pos[tris]
    area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
    centre = (corners.mean(1) * area[:, None]).sum(0) / area.sum()
    q = pos - centre
    _, _, axes = np.linalg.svd(q, full_matrices=False)
    z, _, y = axes
    # The head is the heavier end: the centre of mass lies on its side of the middle of the haft.
    along = q @ z
    if (along.max() + along.min()) / 2 > 0:
        z = -z
    x = np.cross(y, z)
    rot = np.stack([x, y, z])
    pos = q @ rot.T
    nor = nor @ rot.T

    # Crop the texture to the piece's UVs, with a margin for filtering.
    image = doc["images"][doc["textures"][doc["materials"][prim["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]]
    view = doc["bufferViews"][image["bufferView"]]
    tex = Image.open(io.BytesIO(data[base + view.get("byteOffset", 0) : base + view.get("byteOffset", 0) + view["byteLength"]])).convert("RGB")
    w, h = tex.size
    margin = 4
    x0, y0 = np.floor(uv.min(0) * [w, h]).astype(int) - margin
    x1, y1 = np.ceil(uv.max(0) * [w, h]).astype(int) + margin
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    crop = tex.crop((x0, y0, x1, y1))
    # A prop is drawn far smaller than its champion's texture is made for.
    crop.thumbnail((TEXTURE, TEXTURE), Image.LANCZOS)
    uv = (uv * [w, h] - [x0, y0]) / [x1 - x0, y1 - y0]
    jpeg = io.BytesIO()
    crop.save(jpeg, "JPEG", quality=92)
    write_glb(out, pos.astype(np.float32), nor.astype(np.float32), uv.astype(np.float32), tris.astype(np.uint16), jpeg.getvalue(), f"{champion}_{bone}_prop")

    size = pos.max(0) - pos.min(0)
    print(f"{out}: {len(tris)} triangles, {len(pos)} vertices, size x {size[0]:.3f} y {size[1]:.3f} z {size[2]:.3f} m, texture {crop.size}")


def write_glb(out, pos, nor, uv, tris, jpeg, name):
    blobs = [pos.tobytes(), nor.tobytes(), uv.tobytes(), tris.tobytes(), jpeg]
    views, offset, binary = [], 0, b""
    for blob in blobs:
        pad = (4 - len(binary) % 4) % 4
        binary += b"\0" * pad
        offset = len(binary)
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(blob)})
        binary += blob
    binary += b"\0" * ((4 - len(binary) % 4) % 4)
    for i in range(3):
        views[i]["target"] = 34962
    views[3]["target"] = 34963
    doc = {
        "asset": {"version": "2.0", "generator": "tools/characters/extract_prop.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": name}],
        "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, "indices": 3, "material": 0}]}],
        "materials": [{"name": name, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0}}],
        "textures": [{"source": 0, "sampler": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "images": [{"bufferView": 4, "mimeType": "image/jpeg"}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": pos.min(0).tolist(), "max": pos.max(0).tolist()},
            {"bufferView": 1, "componentType": 5126, "count": len(nor), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(uv), "type": "VEC2"},
            {"bufferView": 3, "componentType": 5123, "count": tris.size, "type": "SCALAR"},
        ],
        "bufferViews": views,
        "buffers": [{"byteLength": len(binary)}],
    }
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * ((4 - len(text) % 4) % 4)
    total = 12 + 8 + len(text) + 8 + len(binary)
    with open(out, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        f.write(struct.pack("<II", len(binary), 0x004E4942) + binary)


if __name__ == "__main__":
    main(*sys.argv[1:4], whole="--whole" in sys.argv[4:])
