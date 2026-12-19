import * as THREE from "three";
import { basic, TAU } from "./gfx.ts";

/** A clockwise arc on a mechanism's top. Only the index count changes during play. */
export class FixtureGauge extends THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  constructor(inner: number, outer: number, colour: number) {
    super(new THREE.RingGeometry(inner, outer, 80, 1, Math.PI / 2), basic(colour));
    this.rotation.x = -TAU / 4;
    this.scale.x = -1;
  }

  fill(fraction: number): void {
    this.geometry.setDrawRange(0, 6 * Math.round(80 * THREE.MathUtils.clamp(fraction, 0, 1)));
  }
}

export function padHeight(flight?: { progress: number }): number {
  return flight ? 16 * flight.progress * (1 - flight.progress) : 0;
}
