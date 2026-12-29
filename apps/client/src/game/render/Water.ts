// Running water, drawn as cheaply as it can be and still run: one opaque mesh in one draw call, lit by nothing, with
// painted lantern reflections, no refraction, no transparency and no second pass. Everything that would cost per pixel is baked into
// the vertices when the mesh is built (which way the water runs there, and how far it is to the bank); the shader
// reads one small drawing of ripples twice, sliding it downstream at two speeds, and puts a line of foam along the
// bank. Per frame it takes one number: the time.

import * as THREE from "three";
import { arenaTexture } from "./arenaLook.ts";

export interface WaterSpec {
  /** The stretch of ground the water may lie on, meters. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** How high its surface lies. */
  level: number;
  /** Whether a point is water, and the velocity it runs at there (m/s; anything where it is not water). */
  wet(x: number, z: number): boolean;
  flow(x: number, z: number): { x: number; z: number };
  /** Lantern positions on the banks, used once to bake the light on the water. */
  lamps: readonly { x: number; z: number }[];
  colors: { deep: number; shallow: number; ripple: number; foam: number };
}

/**
 * How far up the leg the water stands on whoever wades (meters). A unit in water with a `depth` is drawn that much
 * lower, so the water's surface lies `depth - WADE_KNEE` under the floor (GameView wades, the Mill Quay lays its canals
 * there, a crate floats in it).
 */
export const WADE_KNEE = 0.45;
/** Where the surface of water `depth` deep lies: under the floor, which is y = 0. */
export const waterLevel = (depth: number): number => -(depth - WADE_KNEE);

/** The mesh's grid, meters: fine enough for the foam to follow a round bank. */
const CELL = 0.5;
/** How far from a bank the water is "by the bank": the foam and the paler shallows lie inside this. */
const SHORE = 1.3;
const SHORE_STEP = 0.13;
const SHORE_RAYS = 12;

const vertex = /* glsl */ `
attribute vec2 aFlow;
attribute float aShore;
attribute float aLamp;
varying vec2 vAlong;
varying float vSpeed;
varying float vShore;
varying float vLamp;
#include <fog_pars_vertex>
void main() {
  // The ripples lie along the current: u runs downstream, v across it.
  float speed = length(aFlow);
  vec2 dir = speed > 1e-4 ? aFlow / speed : vec2(1.0, 0.0);
  vAlong = vec2(dot(position.xz, dir), dot(position.xz, vec2(-dir.y, dir.x)));
  vSpeed = speed;
  vShore = aShore;
  vLamp = aLamp;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragment = /* glsl */ `
uniform sampler2D uRipples;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uRipple;
uniform vec3 uFoam;
varying vec2 vAlong;
varying float vSpeed;
varying float vShore;
varying float vLamp;
#include <fog_pars_fragment>
void main() {
  float run = vSpeed * uTime;
  // The same drawing twice, at two sizes, the nearer layer running faster than the deeper one.
  float near = texture2D(uRipples, vec2(vAlong.x - run * 0.9, vAlong.y) * 0.17).r;
  float far = texture2D(uRipples, vec2(vAlong.x - run * 0.55, vAlong.y) * 0.11 + vec2(0.37, 0.61)).r;
  // Broken vertical bands suggest the dark timber and warm windows on the bank.
  float wobble = sin(vAlong.y*9. + uTime*1.6)*.08 + (far-.4)*.32;
  float frontage = fract((vAlong.x + wobble)/6.3);
  float beam = smoothstep(.39,.48,abs(frontage-.5));
  float windows = smoothstep(.26,.41,cos((frontage-.5)*12.566));
  float broken = .5+.5*sin(vAlong.y*17.+near*4.+uTime*2.);
  vec3 color = mix(uShallow, uDeep, smoothstep(.06,.87,vShore + (far-.2)*.26));
  color *= .79 + .21*broken - .28*beam;
  color += vec3(.085,.037,.009) * windows * broken * (1.-.78*vShore);
  color = mix(color, uRipple, step(0.5, near) * 0.7 + step(0.5, far) * 0.3 * (1.0 - step(0.5, near)));
  // Break the warm reflection on the same crests as the running water.
  color = mix(color, vec3(1.0, 0.47, 0.12), vLamp * (.07+.23*broken+.49*smoothstep(.26,.78,near+far*.28)));
  // Foam along the bank, its edge broken by the ripples running past.
  color = mix(color, uFoam, (.53+.38*broken)*(1.-smoothstep(.04,.24,vShore+.14*(near-.3))));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Water {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly time = { value: 0 };

  constructor(spec: WaterSpec) {
    const nx = Math.ceil((spec.x1 - spec.x0) / CELL);
    const nz = Math.ceil((spec.z1 - spec.z0) / CELL);
    const at = (i: number, j: number) => ({ x: spec.x0 + i * CELL, z: spec.z0 + j * CELL });
    // Every cell that touches water is drawn; a cell that straddles a bank runs on under the quay, out of sight.
    const wetCorner: boolean[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) wetCorner.push(spec.wet(at(i, j).x, at(i, j).z));
    const corner = (i: number, j: number) => j * (nx + 1) + i;
    const index = new Map<number, number>();
    const position: number[] = [];
    const flow: number[] = [];
    const shore: number[] = [];
    const lamp: number[] = [];
    const indices: number[] = [];
    const vertexOf = (i: number, j: number): number => {
      const key = corner(i, j);
      let v = index.get(key);
      if (v !== undefined) return v;
      v = position.length / 3;
      index.set(key, v);
      const p = at(i, j);
      position.push(p.x, spec.level, p.z);
      // Under a bank the water still "runs" as it does beside it, so the ripples do not smear at the edge.
      let f = spec.flow(p.x, p.z);
      for (let k = 0; k < SHORE_RAYS && f.x === 0 && f.z === 0; k++) {
        const a = (k / SHORE_RAYS) * Math.PI * 2;
        f = spec.flow(p.x + Math.cos(a) * CELL * 1.5, p.z + Math.sin(a) * CELL * 1.5);
      }
      flow.push(f.x, f.z);
      let light = 0;
      for (const l of spec.lamps) {
        const dx = (p.x - l.x) / 1.7;
        const dz = (p.z - l.z) / 5;
        light = Math.max(light, 1 - dx * dx - dz * dz);
      }
      lamp.push(light * light);
      shore.push(wetCorner[key] ? this.shore(spec, p.x, p.z) : 0);
      return v;
    };
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        if (!(wetCorner[corner(i, j)] || wetCorner[corner(i + 1, j)] || wetCorner[corner(i, j + 1)] || wetCorner[corner(i + 1, j + 1)])) continue;
        const a = vertexOf(i, j);
        const b = vertexOf(i + 1, j);
        const c = vertexOf(i + 1, j + 1);
        const d = vertexOf(i, j + 1);
        indices.push(a, d, c, a, c, b);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aFlow", new THREE.Float32BufferAttribute(flow, 2));
    geometry.setAttribute("aShore", new THREE.Float32BufferAttribute(shore, 1));
    geometry.setAttribute("aLamp", new THREE.Float32BufferAttribute(lamp, 1));
    geometry.setIndex(indices);
    const ripples = arenaTexture("ripples", THREE.MirroredRepeatWrapping);
    // A mask, not a colour: read as drawn.
    ripples.colorSpace = THREE.NoColorSpace;
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uRipples: { value: ripples },
        uTime: this.time,
        uDeep: { value: new THREE.Color(spec.colors.deep) },
        uShallow: { value: new THREE.Color(spec.colors.shallow) },
        uRipple: { value: new THREE.Color(spec.colors.ripple) },
        uFoam: { value: new THREE.Color(spec.colors.foam) },
      },
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.matrixAutoUpdate = false;
  }

  /** How far it is from a point of the water to the nearest bank, as a share of SHORE (1 = further than that). */
  private shore(spec: WaterSpec, x: number, z: number): number {
    for (let d = SHORE_STEP; d < SHORE; d += SHORE_STEP) {
      for (let k = 0; k < SHORE_RAYS; k++) {
        const a = (k / SHORE_RAYS) * Math.PI * 2;
        if (!spec.wet(x + Math.cos(a) * d, z + Math.sin(a) * d)) return d / SHORE;
      }
    }
    return 1;
  }

  update(time: number): void {
    this.time.value = time;
  }
}
