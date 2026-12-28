// A single camera-facing glint centred on the rig's casting socket. Use metres in view space:
// a helper bone can be scaled by the authored clip. The scene warms this hidden mesh with the model.
import * as THREE from "three";
import type { Ability, AbilitySlot } from "@smash/content";
import { chargeShareOf, type ChampionUnit } from "@smash/sim";
import { share } from "../gfx.ts";

const quad = share(new THREE.PlaneGeometry(2, 2));

export function windUpShare(cast: NonNullable<ChampionUnit["cast"]>, a: Ability | undefined): number {
  const hold = a?.kind === "projectile" || a?.kind === "dash" ? a.charge : a?.kind === "groundAoe" ? a.allies?.bloom : undefined;
  if (cast.charge && hold) return chargeShareOf(cast.charge, hold.time);
  return cast.total > 0 ? Math.max(0, Math.min(1, 1 - cast.time / cast.total)) : 1;
}

export function windUpRadius(slot: AbilitySlot, k: number): number {
  if (slot === "primary") return 0.32 + 0.35 * k;
  if (slot === "secondary") return 0.62 + 0.6 * k;
  return 0.38 + (slot === "ultimate" ? 0.84 : 0.49) * k;
}

const vertexShader = /* glsl */ `
  varying vec2 v;
  uniform float radius;
  void main(){
    v = position.xy;
    vec4 p = modelViewMatrix * vec4(0.,0.,0.,1.);
    p.xy += v * radius;
    p.z += .42;
    gl_Position = projectionMatrix * p;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 v;
  uniform vec3 tint;
  uniform float k, heavy, fade;
  void main(){
    float r = length(v);
    float core = 1.-smoothstep(.035,.215+.045*k,r);
    float glow = max(0.,1.-r);
    glow *= glow;
    // Two shoulders close around the casting hand, then a small glint sharpens at release.
    float rim = abs(r - (.65-.23*k));
    float arcs = (1.-smoothstep(.015,.077,rim))*smoothstep(.16,.49,abs(v.x))*heavy;
    float rays = (1.-smoothstep(.0,.062,min(abs(v.x),abs(v.y))))*(1.-smoothstep(.09,.91,r));
    float peak = smoothstep(.55,1.,k);
    float mark = core + arcs*(.44+.44*k) + rays*(.09+.53*peak)*heavy;
    float a = clamp(mark + glow*.42,0.,1.) * fade;
    vec3 colour = mix(tint,vec3(1.,.98,.87),clamp(.78*core+.09*peak,0.,1.));
    gl_FragColor = vec4(colour, a);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= a + (glow*(.23+.33*k+.15*heavy)+.13*arcs)*fade;
  }
`;

export class WindUp extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  constructor() {
    super(quad, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false,
      uniforms: { tint: { value: new THREE.Color() }, radius: { value: 0 }, k: { value: 0 }, heavy: { value: 0 }, fade: { value: 1 } },
    }));
    this.visible = false;
    this.frustumCulled = false;
    this.renderOrder = 12;
  }

  show(slot: AbilitySlot, colour: string, k: number, accent: number): void {
    const u = this.material.uniforms;
    u.tint!.value.set(colour);
    u.k!.value = k;
    u.radius!.value = windUpRadius(slot, k) + accent;
    u.heavy!.value = slot === "secondary" || slot === "ultimate" ? 1 : 0;
    u.fade!.value = this.material.opacity;
  }
}
