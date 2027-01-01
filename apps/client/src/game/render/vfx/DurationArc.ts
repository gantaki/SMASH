import * as THREE from "three";
import type { CompanionUnit } from "@smash/sim";
import { basic } from "../gfx.ts";

// A rider is inside its host. It shares the bubble's visibility, including the host's fog.
export function showDeployment(c: CompanionUnit, team: 0 | 1, hidden: ReadonlySet<number>): boolean {
  if (c.dead || hidden.has(c.id)) return false;
  if (c.mode === "ride") return !hidden.has(c.target);
  if (c.inside >= 0) return false;
  if (c.mode === "double") return c.team === team;
  return c.mode === "cover" || c.mode === "stand" || c.mode === "dome" || c.mode === "sentry" || c.mode === "lantern";
}

// A full circle opens from the back. A guard drains from both tips towards the facing direction.
// Each instance owns its draw range. Changing it on a cached telegraph would affect every player.
const SEGMENTS = 96;

export class DurationArc extends THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
  constructor(radius: number, width: number, color: THREE.ColorRepresentation, half = Math.PI) {
    super(
      new THREE.RingGeometry(radius - width, radius, SEGMENTS, 1, -Math.PI / 2 - half, 2 * half).rotateX(-Math.PI / 2),
      basic(color, 0.94),
    );
    this.position.y = 0.019;
    this.renderOrder = 5;
  }

  setTime(left: number, duration: number): void {
    const share = duration > 0 ? THREE.MathUtils.clamp(left / duration, 0, 1) : 0;
    const sides = Math.ceil(share * SEGMENTS / 2);
    this.geometry.setDrawRange((SEGMENTS / 2 - sides) * 6, sides * 12);
  }
}
