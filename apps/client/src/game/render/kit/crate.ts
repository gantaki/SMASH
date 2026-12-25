import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { share } from "../gfx.ts";

// The two triangular panels behind the frame and diagonal brace in crate.webp are recessed.
// Keep the outside of the transport box exactly one unit across and its drawing continuous.
function buildCrate(): THREE.BufferGeometry {
  const frame = new THREE.Shape();
  frame.moveTo(0, 0);
  frame.lineTo(1, 0);
  frame.lineTo(1, 1);
  frame.lineTo(0, 1);
  const panel = [[0.14, 0.34], [0.14, 0.86], [0.66, 0.86]] as const;
  for (const side of [1, -1]) {
    const corners = panel.map(([x, y]) => new THREE.Vector2(0.5 + side * (x - 0.5), 0.5 + side * (y - 0.5)));
    frame.holes.push(new THREE.Path(corners));
  }
  const surface = new THREE.ShapeGeometry(frame);
  const face = surface.toNonIndexed();
  surface.dispose();
  const positions = Array.from(face.getAttribute("position").array);
  face.dispose();
  for (const hole of frame.holes) {
    const corners = hole.getPoints();
    const centre = corners.reduce((a, b) => a.add(b), new THREE.Vector2()).divideScalar(3);
    const floor = corners.map(p => p.clone().lerp(centre, 0.15));
    const vertex = (p: THREE.Vector2, depth = 0) => positions.push(p.x, p.y, -depth);
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      vertex(corners[i]!); vertex(corners[j]!); vertex(floor[i]!, 0.052);
      vertex(floor[i]!, 0.052); vertex(corners[j]!); vertex(floor[j]!, 0.052);
    }
    for (const p of floor.reverse()) vertex(p, 0.052);
  }

  const front = new THREE.BufferGeometry();
  front.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  front.setAttribute("uv", new THREE.Float32BufferAttribute(positions.filter((_, i) => i % 3 !== 2), 2));
  front.translate(-0.5, -0.5, 0.5);
  front.computeVertexNormals();
  const faces = [0, 1, 2, 3].map(i => front.clone().rotateY(i * Math.PI / 2));
  faces.push(front.clone().rotateX(Math.PI / 2), front.rotateX(-Math.PI / 2));
  const crate = mergeGeometries(faces);
  for (const side of faces) side.dispose();
  return crate;
}

export const crateGeometry = share(buildCrate());
