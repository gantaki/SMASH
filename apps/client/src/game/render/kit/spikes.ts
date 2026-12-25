// Model the silhouette once per row. A forged point sits in a square ferrule.
// A shard of ice tapers twice, from a wide root to a narrow splinter.
import * as THREE from "three";
import { drawnPaint } from "./drawn.ts";

export function spikeRow(radius: number, length: number, kind: "steel" | "ice" | "tooth" = "steel") {
  const ice = kind === "ice";
  // Radius and height as fractions of the original cone. Its axis is +Y, centred on the origin.
  const profile = ice
    ? [[1.14, 0], [0.78, 0.42], [0, 1]] as const
    : kind === "tooth"
      ? [[1.24, 0], [1.24, 0.19], [0.9, 0.27], [0, 1]] as const
      : [[1.24, 0], [1.02, 0.24], [0, 1]] as const;
  const lathe = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * radius, (y - 0.5) * length)), ice ? 5 : 4);
  // At the tip the lathe makes two triangles per facet, one with both corners at
  // the same point. Drop that triangle before instancing hundreds of these.
  const index = lathe.getIndex()!;
  const faces: number[] = [];
  const tip = (i: number) => i % profile.length === profile.length - 1;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (Number(tip(a)) + Number(tip(b)) + Number(tip(c)) < 2) faces.push(a, b, c);
  }
  lathe.setIndex(faces);
  const geometry = lathe.toNonIndexed();
  lathe.dispose();
  geometry.computeVertexNormals();
  const pos = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / length + 0.5;
    // The blade catches the light above a dark socket. Sample inside one panel, clear of its seams.
    const light = ice ? 0.66 + h : h < 0.2 ? 0.32 : 0.64 + h * 0.84;
    colors.setXYZ(i, light, light, light);
    if (!ice) uv.setXY(i, 0.34 + 0.32 * uv.getX(i), 0.12 + 0.76 * h);
  }
  geometry.setAttribute("color", colors);
  const material = drawnPaint(ice ? "glacial-ice" : "steel");
  if (ice) {
    material.color.setRGB(2.4, 1.5, 1.25);
    material.emissive.setHex(0x5278a6);
  } else {
    material.color.setRGB(1.9, 2.35, 2.75);
    // Upright teeth on top of a wall stay darker than the horizontal impact spikes.
    if (kind === "tooth") material.color.multiplyScalar(0.48);
  }
  return { geometry, material };
}
