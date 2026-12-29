// One batched, tapered light under the authored moving heads. The bright part stays within the
// projectile's width. A soft, darker shoulder gives pale shots some contrast against snow and sand.
// Use the originating slot even after a reflection, irrespective of visual.heavy (a separate art flag).
import * as THREE from "three";
import { championList } from "@smash/content";
import type { CompanionUnit, Projectile } from "@smash/sim";

// Keep these in sync with the shader's style branches.
const NORMAL = 0, BARB = 1, FORK = 2, WAKE = 3;
type Attack = "primary" | "secondary" | "e";
const slots = new Map<string, { slot: Attack; ex: boolean }>();
for (const c of championList) {
  for (const slot of ["primary", "secondary", "e"] as const) {
    const a = c.abilities[slot];
    if (a?.kind === "projectile") slots.set(a.id, { slot, ex: false });
    if (a?.ex?.kind === "projectile") slots.set(a.ex.id, { slot, ex: true });
  }
}

export function shotLight(p: Pick<Projectile, "abilityId" | "radius" | "visual">) {
  const attack = p.abilityId && slots.get(p.abilityId);
  if (!attack) return;
  const { slot, ex } = attack;
  const control = slot === "e";
  const heavy = slot === "secondary";
  const slim = p.visual.shape === "quill";
  const prop = p.visual.shape === "prop";
  const width = Math.min(p.radius, heavy ? 0.51 : control ? 0.4 : 0.32) * (slim ? 0.92 : 1);
  const tint = new THREE.Color(p.visual.glow);
  const gain = (heavy ? 1.25 : control ? 1.12 : 1) * (prop ? 0.68 : 1) * (ex ? 1.08 : 1);
  return { width, tint, gain, style: ex ? FORK : control ? BARB : NORMAL, length: heavy ? 2.8 : control ? 2.18 : slim ? 1.31 : 1.78 };
}

const vertexShader = /* glsl */ `
  attribute vec4 flight, colour;
  attribute vec3 size;
  varying vec3 v;
  varying float style;
  varying vec4 glow;
  void main() {
    vec2 dir = flight.zw;
    float along = mix(-size.y, size.x*2.15, uv.x);
    float across = (uv.y-.5)*4.6*size.x;
    vec2 pt = flight.xy + dir*along + vec2(dir.y,-dir.x)*across;
    v = vec3(along/size.x, across/size.x, along/size.y);
    glow = colour;
    style = size.z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pt.x,size.z == 3. ? .105 : 1.15,pt.y,1.);
  }
`;
const fragmentShader = /* glsl */ `
  varying vec3 v;
  varying float style;
  varying vec4 glow;
  void main(){
    float head = length(vec2(v.x*.87,v.y));
    float tail = smoothstep(-1.,-.13,v.z)*(1.-smoothstep(-.7,.28,v.x));
    float w = abs(v.y)/(.96+.75*min(v.z,0.));
    float body = max(1.-smoothstep(.26,.98,head),tail*(1.-smoothstep(.1,.78,w)));
    float halo = max(1.-smoothstep(.62,1.86,head),tail*(1.-smoothstep(.48,1.87,w)));
    // A barbed point for E, a split tail for EX. Keep both inside one projectile width.
    float fork = 0.;
    if (style == 1.) {
      float wing = abs(v.x + abs(v.y)*1.8);
      float cut = 1.-smoothstep(.48,.99,abs(v.y));
      body = max(body,cut*(1.-smoothstep(.14,.49,wing)));
      halo = max(halo,cut*(1.-smoothstep(.35,.95,wing)));
    } else if (style == 2.) {
      float line = abs(abs(v.y)-(.36-.54*v.z));
      fork = smoothstep(-1.,-.32,v.z)*(1.-smoothstep(-.31,.0,v.z));
      body = mix(body,1.-smoothstep(.08,.35,line),fork);
      halo = max(halo,fork*(1.-smoothstep(.3,.73,line)));
    } else if (style == 3.) {
      // Moving companion: two strokes at its feet, with no bright head or aim line.
      float line = abs(abs(v.y)-(.64-.58*v.z));
      float trail = smoothstep(-1.,-.3,v.z)*(1.-smoothstep(-.22,.0,v.z));
      body = trail*(1.-smoothstep(.05,.31,line));
      halo = trail*(1.-smoothstep(.17,.62,line));
    }
    float soft = halo*(1.-body);
    float a = min(1.,(body+.69*soft)*glow.a);
    vec3 base = mix(glow.rgb*.047,glow.rgb,smoothstep(.12,.68,body));
    vec3 hot = mix(base,vec3(1.,.96,.82),.86*(1.-smoothstep(.04,.61,head)));
    hot = mix(hot,vec3(1.,.62,.13),fork*body);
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
  private readonly size = attr(3);
  private readonly wakeTint = new THREE.Color();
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

  add(light: NonNullable<ReturnType<typeof shotLight>>, p: Projectile, x: number, z: number, dx: number, dz: number, distance = p.dist): void {
    if (p.disc?.phase === "pause" || p.disc?.phase === "locked" || (!dx && !dz)) return;
    const { tint, gain, length, width, style } = light;
    this.put(x, z, dx, dz, tint, gain, width, Math.min(length, Math.max(width, distance)), style);
  }

  // Use actual motion, including deflections. No streak while the pet waits for release or is rooted.
  wake(c: CompanionUnit, x: number, z: number, color: string): void {
    if (c.mode !== "go" && c.mode !== "roll") return;
    if (c.mode === "roll" && (c.modeTime > 0 || c.chargeHold)) return;
    const speed = Math.hypot(c.vx, c.vz);
    if (speed < 2) return;
    this.put(x, z, c.vx / speed, c.vz / speed, this.wakeTint.set(color), 1, Math.max(0.48, c.radius), Math.min(2.8, speed * 0.16), WAKE);
  }

  private put(x: number, z: number, dx: number, dz: number, tint: THREE.Color, gain: number, width: number, length: number, style: number): void {
    const g = this.mesh.geometry;
    if (g.instanceCount >= LIMIT) return;
    const i = g.instanceCount++;
    this.flight.setXYZW(i, x, z, dx, dz);
    this.colour.setXYZW(i, tint.r, tint.g, tint.b, gain);
    this.size.setXYZ(i, width, length, style);
    if (!i) {
      this.mesh.visible = true;
      this.flight.needsUpdate = this.colour.needsUpdate = this.size.needsUpdate = true;
    }
  }
}
