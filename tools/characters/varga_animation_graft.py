"""Replace only Varga animation channels, preserving corrected geometry/skin byte-for-byte.

Usage: python tools/characters/varga_animation_graft.py CORRECTED_BUILD NEW_CLIPS_BUILD OUT
Both inputs must be unpacked Blender GLBs generated from the same corrected source rig.
The exporter can round normals, positions or skin weights again when regenerating clips.
This conservative graft requires exactly matching rig transforms, mesh layout, original
clip names and durations, then copies the corrected build's non-animation data verbatim.
It deliberately fails on a changed rig/export layout rather than silently remapping bones.
"""
import json
import struct
import sys
from pathlib import Path


def load(path):
    raw = Path(path).read_bytes()
    magic, version, file_len, json_len, json_type = struct.unpack_from("<5I", raw)
    assert (magic, version, file_len, json_type) == (0x46546C67, 2, len(raw), 0x4E4F534A)
    doc = json.loads(raw[20:20+json_len])
    bin_len, bin_type = struct.unpack_from("<2I", raw, 20+json_len)
    data = raw[28+json_len:]
    assert bin_type == 0x004E4942 and len(data) == bin_len
    assert len(doc["buffers"]) == 1 and not doc.get("extensionsUsed"), "Expected unpacked Blender GLB"
    return doc, data


def write(path, doc, data):
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    data += b"\0" * (-len(data) % 4)
    Path(path).write_bytes(
        struct.pack("<5I", 0x46546C67, 2, 28+len(text)+len(data), len(text), 0x4E4F534A)
        + text + struct.pack("<2I", len(data), 0x004E4942) + data
    )


def boundary(doc):
    anim_accessors = {s[k] for a in doc["animations"] for s in a["samplers"] for k in ("input", "output")}
    anim_views = {doc["accessors"][i]["bufferView"] for i in anim_accessors}
    a, v = min(anim_accessors), min(anim_views)
    assert anim_accessors == set(range(a, len(doc["accessors"])))
    assert anim_views == set(range(v, len(doc["bufferViews"])))
    offset = doc["bufferViews"][v]["byteOffset"]
    assert all(x.get("byteOffset", 0)+x["byteLength"] <= offset for x in doc["bufferViews"][:v])
    return a, v, offset


def durations(doc):
    return {a["name"]: max(doc["accessors"][s["input"]]["max"][0] for s in a["samplers"])
            for a in doc["animations"]}


def graft(base, fresh, out):
    original, og = load(base)
    new, ng = load(fresh)
    for k in ("nodes", "skins", "meshes", "materials", "textures", "images", "samplers", "scenes"):
        assert new[k] == original[k], f"Unsafe animation graft: {k} changed"
    a, v, offset = boundary(original)
    assert (a, v, offset) == boundary(new), "Pre-animation layout changed"
    assert original["bufferViews"][:v] == new["bufferViews"][:v]
    assert durations(original) == durations(new), "Clip timings changed"
    for old, cur in zip(original["accessors"][:a], new["accessors"][:a]):
        assert {k: val for k, val in old.items() if k not in ("min", "max")} == {
            k: val for k, val in cur.items() if k not in ("min", "max")}
    new["accessors"][:a] = original["accessors"][:a]
    write(out, new, og[:offset] + ng[offset:])
    actual, raw = load(out)
    assert raw[:offset] == og[:offset]
    assert actual["animations"] == new["animations"]
    print(f"Preserved all {offset} pre-animation buffer bytes exactly; {len(new['animations'])} clips replaced without timing changes")


if __name__ == "__main__":
    graft(*sys.argv[1:])
