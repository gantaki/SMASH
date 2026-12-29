// One batched, tapered light under the authored moving heads. The bright part stays within the
// projectile's width. A soft, darker shoulder gives pale shots some contrast against snow and sand.
// Use the originating slot even after a reflection, irrespective of visual.heavy (a separate art flag).
import * as THREE from "three";
import { championList } from "@smash/content";
import type { Projectile } from "@smash/sim";

type Attack = "primary" | "secondary";
const slots = new Map<string, Attack>();
for (const c of championList) {
  for (const slot of ["primary", "secondary"] as const) {
    // (A shot can be the EX of a button that fires none: Solara's Comet.)
    const a = c.abilities[slot];
    for (const shot of [a, a?.ex]) if (shot?.kind === "projectile") slots.set(shot.id, slot);
  }
}

export function shotLight(p: Pick<Projectile, "abilityId" | "radius" | "visual">) {
  const slot = p.abilityId && slots.get(p.abilityId);
  if (!slot) return;
  const heavy = slot === "secondary";
  const slim = p.visual.shape === "quill";
  const prop = p.visual.shape === "prop";
  const width = Math.min(p.radius, heavy ? 0.51 : 0.32) * (slim ? 0.92 : 1);
  const tint = new THREE.Color(p.visual.glow);
  const gain = (heavy ? 1.25 : 1) * (prop ? 0.68 : 1);
  return { width, tint, gain, length: heavy ? 2.8 : slim ? 1.31 : 1.78 };
}

const vertexShader = /* glsl */ `
  attribute vec4 flight, colour;
  attribute vec2 size;
  varying vec3 v;
  varying vec4 glow;
  void main() {
    vec2 dir = flight.zw;
    float along = mix(-size.y, size.x*2.15, uv.x);
    float across = (uv.y-.5)*4.6*size.x;
    vec2 pt = flight.xy + dir*along + vec2(dir.y,-dir.x)*across;
    v = vec3(along/size.x, across/size.x, along/size.y);
    glow = colour;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pt.x,1.15,pt.y,1.);
  }
`;
const fragmentShader = /* glsl */ `
  varying vec3 v;
  varying vec4 glow;
  void main(){
    float head = length(vec2(v.x*.87,v.y));
    float tail = smoothstep(-1.,-.13,v.z)*(1.-smoothstep(-.7,.28,v.x));
    float w = abs(v.y)/(.96+.75*min(v.z,0.));
    float body = max(1.-smoothstep(.26,.98,head),tail*(1.-smoothstep(.1,.78,w)));
    float halo = max(1.-smoothstep(.62,1.86,head),tail*(1.-smoothstep(.48,1.87,w)));
    float soft = halo*(1.-body);
    float a = min(1.,(body+.69*soft)*glow.a);
    vec3 base = mix(glow.rgb*.047,glow.rgb,smoothstep(.12,.68,body));
    vec3 hot = mix(base,vec3(1.,.96,.82),.86*(1.-smoothstep(.04,.61,head)));
    gl_FragColor = vec4(hot,a);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= a + glow.a*(.41*body + .09*soft);
  }
`;

// Only accents are capped. The actual projectile heads always draw, even in a crowded training arena.
const LIMIT = 128;
const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * LIMIT), n).setUsage(THREE.DynamicDrawUsage);

export class ShotLights {
  private readonly flight = attr(4);
  private readonly colour = attr(4);
  private readonly size = attr(2);
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const geo = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    geo.setIndex(plane.index);
    geo.setAttribute("position", plane.getAttribute("position"));
    geo.setAttribute("uv", plane.getAttribute("uv"));
    geo.setAttribute("flight", this.flight);
    geo.setAttribute("colour", this.colour);
    geo.setAttribute("size", this.size);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false,
    }));
    this.mesh.renderOrder = -0.1;
    this.mesh.frustumCulled = false;
    this.reset();
  }

  reset(): void {
    this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
  }

  add(light: NonNullable<ReturnType<typeof shotLight>>, p: Projectile, x: number, z: number, dx: number, dz: number): void {
    const g = this.mesh.geometry;
    if (g.instanceCount >= LIMIT || p.disc?.phase === "pause" || p.disc?.phase === "locked" || (!dx && !dz)) return;
    const i = g.instanceCount++;
    this.flight.setXYZW(i, x, z, dx, dz);
    const { tint, gain, length, width } = light;
    this.colour.setXYZW(i, tint.r, tint.g, tint.b, gain);
    this.size.setXY(i, width, Math.min(length, Math.max(width, p.dist)));
    if (!i) {
      this.mesh.visible = true;
      this.flight.needsUpdate = this.colour.needsUpdate = this.size.needsUpdate = true;
    }
  }
}
