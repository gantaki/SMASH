#!/usr/bin/env python3
"""Drop the maps a raw Tripo (or Meshy) export carries that the game never uses (docs/MODELS.md §3).

usage: strip_pbr.py <in.glb> <out.glb> [--jpeg]

The build keeps a model's colour map, and an emissive map when there is one; Tripo also bakes a metallic-roughness
map (a large PNG, most of the file) and a normal map. This removes those two from every material, with their
textures, images and buffer views (the metal and roughness factors are set to plain matte), and writes the rest
unchanged: meshes, skin, bones, UVs and the colour map are copied byte for byte, so the result is the same export,
only smaller, for keeping a raw body in git.

With --jpeg, a colour map that came as a PNG with no alpha (Efua's export: a 16 MB PNG at 4096 px) is encoded again as
a JPEG of quality 95, as Tripo gives most bodies (3-4 MB); the build bakes it down to 1024 px anyway.
"""
import io
import json
import struct
import sys

DROP = ("normalTexture", "occlusionTexture")
DROP_PBR = ("metallicRoughnessTexture",)


def read_glb(path):
    b = open(path, "rb").read()
    magic, version, _ = struct.unpack("<III", b[:12])
    assert magic == 0x46546C67 and version == 2, "not a glTF 2 binary"
    n, kind = struct.unpack("<II", b[12:20])
    assert kind == 0x4E4F534A
    gltf = json.loads(b[20:20 + n])
    off = 20 + n
    bin_ = b""
    if off < len(b):
        m, kind = struct.unpack("<II", b[off:off + 8])
        assert kind == 0x004E4942
        bin_ = b[off + 8:off + 8 + m]
    return gltf, bin_


def write_glb(path, gltf, bin_):
    j = json.dumps(gltf, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    bin_ += b"\0" * (-len(bin_) % 4)
    total = 12 + 8 + len(j) + 8 + len(bin_)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(j), 0x4E4F534A) + j)
        f.write(struct.pack("<II", len(bin_), 0x004E4942) + bin_)


def as_jpeg(data):
    """The PNG as a JPEG of quality 95, or None if it is not an opaque PNG."""
    from PIL import Image

    im = Image.open(io.BytesIO(data))
    if im.format != "PNG" or im.mode not in ("RGB", "L"):
        return None
    out = io.BytesIO()
    im.save(out, "JPEG", quality=95)
    return out.getvalue()


def main(src, dst, jpeg=False):
    g, bin_ = read_glb(src)
    assert len(g.get("buffers", [])) == 1, "one embedded buffer expected"
    dropped_tex = set()
    for m in g.get("materials", []):
        for k in DROP:
            if k in m:
                dropped_tex.add(m.pop(k)["index"])
        pbr = m.get("pbrMetallicRoughness", {})
        for k in DROP_PBR:
            if k in pbr:
                dropped_tex.add(pbr.pop(k)["index"])
                # Without its map the factors default to bare metal, which a viewer with no environment draws black:
                # say plain matte instead (the game's toon material reads neither).
                pbr["metallicFactor"] = 0.0
                pbr["roughnessFactor"] = 1.0
    texs = g.get("textures", [])
    # A texture still named by any material is kept, even if another dropped it.
    used = set()
    for m in g.get("materials", []):
        for v in [m, m.get("pbrMetallicRoughness", {}), *m.get("extensions", {}).values()]:
            for k, t in v.items():
                if k.endswith("Texture") and isinstance(t, dict):
                    used.add(t["index"])
    keep_tex = [i for i in range(len(texs)) if i in used or i not in dropped_tex]
    tex_map = {o: n for n, o in enumerate(keep_tex)}
    keep_img = sorted({texs[i]["source"] for i in keep_tex if "source" in texs[i]})
    img_map = {o: n for n, o in enumerate(keep_img)}
    imgs = g.get("images", [])
    dead_views = {imgs[i]["bufferView"] for i in range(len(imgs)) if i not in img_map and "bufferView" in imgs[i]}
    png_views = {imgs[i]["bufferView"]: imgs[i] for i in keep_img
                 if jpeg and imgs[i].get("mimeType") == "image/png" and "bufferView" in imgs[i]}
    # Rebuild the buffer from the views that stay, in order, each 4-byte aligned.
    views = g["bufferViews"]
    view_map, out = {}, bytearray()
    for i, v in enumerate(views):
        if i in dead_views:
            continue
        out += b"\0" * (-len(out) % 4)
        start = v.get("byteOffset", 0)
        chunk = bin_[start:start + v["byteLength"]]
        if i in png_views:
            encoded = as_jpeg(chunk)
            if encoded is not None:
                chunk = encoded
                v["byteLength"] = len(chunk)
                png_views[i]["mimeType"] = "image/jpeg"
        v["byteOffset"] = len(out)
        out += chunk
        view_map[i] = len(view_map)
    g["bufferViews"] = [v for i, v in enumerate(views) if i not in dead_views]
    for a in g.get("accessors", []):
        if "bufferView" in a:
            a["bufferView"] = view_map[a["bufferView"]]
        sp = a.get("sparse")
        if sp:
            sp["indices"]["bufferView"] = view_map[sp["indices"]["bufferView"]]
            sp["values"]["bufferView"] = view_map[sp["values"]["bufferView"]]
    g["images"] = [imgs[i] for i in keep_img]
    for im in g["images"]:
        if "bufferView" in im:
            im["bufferView"] = view_map[im["bufferView"]]
    g["textures"] = [texs[i] for i in keep_tex]
    for t in g["textures"]:
        if "source" in t:
            t["source"] = img_map[t["source"]]
    for m in g.get("materials", []):
        for v in [m, m.get("pbrMetallicRoughness", {}), *m.get("extensions", {}).values()]:
            for k, t in v.items():
                if k.endswith("Texture") and isinstance(t, dict):
                    t["index"] = tex_map[t["index"]]
    for k in ("images", "textures"):
        if not g[k]:
            del g[k]
    g["buffers"][0]["byteLength"] = len(out) + (-len(out) % 4)
    write_glb(dst, g, bytes(out))
    print(f"{src}: dropped {len(texs) - len(keep_tex)} textures, {len(bin_) // 1024} KB -> {len(out) // 1024} KB")


if __name__ == "__main__":
    main(*sys.argv[1:3], jpeg="--jpeg" in sys.argv[3:])
