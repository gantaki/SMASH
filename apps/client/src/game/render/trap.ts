import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { share } from "./gfx.ts";

// One shared mesh in trigger-radius units. Bake the facets into the colours so the
// steel stays readable under the same unlit material as the other floor markers.
function jawTrap() {
  const pieces: THREE.BufferGeometry[] = [];
  const light = new THREE.Vector3(-0.5, 1, 0.4).normalize();
  function add(geo: THREE.BufferGeometry, tint: number) {
    const flat = geo.index ? geo.toNonIndexed() : geo;
    flat.computeVertexNormals();
    const n = new THREE.Vector3();
    const base = new THREE.Color(tint);
    const colors: number[] = [];
    for (let i = 0; i < flat.attributes.normal!.count; i++) {
      n.fromBufferAttribute(flat.attributes.normal!, i);
      const k = 0.32 + 0.8 * Math.max(0, n.dot(light));
      colors.push(base.r * k, base.g * k, base.b * k);
    }
    flat.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    pieces.push(flat);
  }

  const iron = 0x776b69, brass = 0xe69444, steel = 0xffedc8;
  add(new THREE.BoxGeometry(1.86, 0.06, 0.13).translate(0, 0.04, 0), iron);
  add(new THREE.CylinderGeometry(0.29, 0.34, 0.1, 8).translate(0, 0.1, 0), iron);
  add(new THREE.CylinderGeometry(0.22, 0.26, 0.04, 8).translate(0, 0.17, 0), brass);
  add(new THREE.BoxGeometry(0.17, 0.02, 0.17).rotateY(Math.PI / 4).translate(0, 0.2, 0), iron);
  for (const side of [-1, 1]) {
    const start = side === 1 ? 0 : Math.PI;
    const arc = Math.PI - 0.26;
    add(new THREE.TorusGeometry(0.85, 0.11, 8, 24, arc)
      .rotateZ(start + 0.13).rotateX(-Math.PI / 2).translate(0, 0.12, 0), iron);
    for (let i = 0; i < 7; i++) {
      const angle = start + 0.13 + (i + 0.5) * arc / 7;
      add(new THREE.ConeGeometry(0.145, 0.38, 4).rotateY(Math.PI / 4)
        .rotateZ(1.16).translate(0.66, 0.255, 0).rotateY(angle), steel);
    }
    add(new THREE.CylinderGeometry(0.13, 0.15, 0.2, 8).translate(side * 0.85, 0.13, 0), brass);
    add(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 6).translate(side * 0.85, 0.25, 0), iron);
  }
  return share(mergeGeometries(pieces));
}

export const trapGeometry = jawTrap();
