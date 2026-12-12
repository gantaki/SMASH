// Ivy, as drawings on flat cards (assets/art/arena/ivy-*.webp): a curtain that repeats along a wall, a single drape
// that hangs from its top, and a clump seen from above that lies on a wall's cap. The drawings carry their own ink
// line, so the cards get no outline hull; they are cel-shaded like everything else and cut out by their alpha.

import * as THREE from "three";
import { arenaTexture, hash, type ArenaArtId } from "./arenaLook.ts";
import { keep, share } from "./gfx.ts";
import { toon } from "./toon.ts";

/** Below this much of a drawing's alpha a pixel is not drawn: the cards have hard, inked edges. */
const CUTOUT = 0.5;
/** The curtain drawing is this wide for its height, and hangs this far down a wall. */
const CURTAIN_ASPECT = 1.5;
const CURTAIN_DROP = 2.1;
/** A single drape, and a clump: meters wide (a drape is half again as tall), before each one's own jitter. */
const DRAPE_WIDTH = 1.5;
const CLUMP_SIZE = 1.7;
/** Ivy is a shade quieter than its drawing, so a champion in green still stands out against it (ART_STYLE §8). */
const IVY_TINT = 0x96d0aa;

const materials = new Map<string, THREE.MeshToonMaterial>();

/** The cut-out material of one ivy drawing, shared by every card of it. */
function ivyMaterial(id: ArenaArtId, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping): THREE.MeshToonMaterial {
  const key = `${id}:${wrap}`;
  let m = materials.get(key);
  if (!m) {
    m = keep(toon(IVY_TINT, arenaTexture(id, wrap), "thing", true, id === "ivy-clump" ? undefined : "ivy"));
    m.alphaTest = CUTOUT;
    m.side = THREE.DoubleSide;
    materials.set(key, m);
  }
  return m;
}

/** A unit card standing in the XY plane with its top edge at y = 0: a drape hangs from where it is put. */
const HANGING = share(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0));
/** A unit card standing in the XY plane, centred. */
const STANDING = share(new THREE.PlaneGeometry(1, 1));
/** A unit card lying in the XZ plane, facing up. */
const LYING = share(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

function card(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.noInk = true;
  return m;
}

/**
 * A curtain of ivy `width` meters long hanging from y = 0, in the XY plane, centred on x. The drawing repeats along
 * it (mirrored at each seam) from a place in it picked by `seed`, so two walls do not hang the same leaves.
 */
export function ivyCurtain(width: number, seed: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(width, CURTAIN_DROP).translate(0, -CURTAIN_DROP / 2, 0);
  const uv = geometry.getAttribute("uv");
  const repeats = width / (CURTAIN_DROP * CURTAIN_ASPECT);
  const start = Math.floor(hash(seed) * 4) / 2;
  for (let i = 0; i < uv.count; i++) uv.setX(i, start + uv.getX(i) * repeats);
  return card(geometry, ivyMaterial("ivy-curtain", THREE.MirroredRepeatWrapping));
}

/** One drape hanging from y = 0 in the XY plane; `seed` picks its size and which way round it hangs. */
export function ivyDrape(seed: number, scale = 1): THREE.Mesh {
  const m = card(HANGING, ivyMaterial("ivy-drape"));
  const w = DRAPE_WIDTH * scale * (0.85 + hash(seed) * 0.4);
  m.scale.set(hash(seed + 1) < 0.5 ? -w : w, w * 1.5, 1);
  return m;
}

/** A clump lying flat, seen from above; `seed` picks its size and turn. */
export function ivyClump(seed: number, scale = 1): THREE.Mesh {
  const m = card(LYING, ivyMaterial("ivy-clump"));
  const s = CLUMP_SIZE * scale * (0.8 + hash(seed) * 0.45);
  m.scale.set(s, 1, s);
  m.rotation.y = hash(seed + 2) * Math.PI * 2;
  return m;
}

/** A clump standing in the XY plane, centred: it hides where a curtain ends. */
export function ivyTuft(seed: number, scale = 1): THREE.Mesh {
  const m = card(STANDING, ivyMaterial("ivy-clump"));
  const s = CLUMP_SIZE * scale * (0.75 + hash(seed) * 0.4);
  m.scale.set(s, s, 1);
  m.rotation.z = (hash(seed + 3) - 0.5) * 1.2;
  return m;
}
