import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { glowMap, toonCopy, toonFrom } from "./toon.ts";

describe("a glowing model's material", () => {
  it("keeps its emissive map, as a texture, in every copy of the model", () => {
    const map = new THREE.Texture();
    const src = new THREE.MeshStandardMaterial({ emissiveMap: map, emissive: 0xffffff });
    const loaded = toonFrom(src);
    const copy = toonCopy(loaded) as THREE.MeshToonMaterial;
    // A hit flash takes the map off and puts back what glowMap gives: it must be the texture itself, not a plain
    // object a clone's JSON copy of userData would leave (the renderer threw on it every frame).
    expect(glowMap(loaded)).toBe(map);
    expect(glowMap(copy)).toBe(map);
    expect(copy.emissiveMap).toBe(map);
  });

  it("has none for a material that does not glow", () => {
    const copy = toonCopy(toonFrom(new THREE.MeshStandardMaterial()));
    expect(glowMap(copy)).toBeUndefined();
  });
});
