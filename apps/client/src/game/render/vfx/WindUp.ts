// A single camera-facing glint centred on the rig's casting socket. Use metres in view space:
// a helper bone can be scaled by the authored clip. The scene warms this hidden mesh with the model.
import * as THREE from "three";
import type { Ability, AbilitySlot } from "@smash/content";
import { chargeShareOf, type ChampionUnit } from "@smash/sim";
import { castLight } from "./castLight.ts";
import { share } from "../gfx.ts";

const quad = share(new THREE.PlaneGeometry(2, 2));

type Cast = NonNullable<ChampionUnit["cast"]>;

function holdOf(a: Ability | undefined) {
  return a?.kind === "projectile" || a?.kind === "dash" ? a.charge : a?.kind === "groundAoe" ? a.allies?.bloom : undefined;
}

// Even a tap must raise the weapon through its minimum draw. Only the light indicates stored power.
export function poseShare(cast: Cast, a: Ability | undefined): number {
  const hold = cast.charge?.released && holdOf(a);
  if (hold && hold.time > 0) return Math.max(windUpShare(cast, a), Math.min(1, (cast.total - Math.max(0, cast.time)) / hold.time));
  return windUpShare(cast, a);
}

export function windUpShare(cast: Cast, a: Ability | undefined): number {
  const hold = holdOf(a);
  if (cast.charge && hold) return chargeShareOf(cast.charge, hold.time);
  return cast.total > 0 ? Math.max(0, Math.min(1, 1 - cast.time / cast.total)) : 1;
}

export function windUpRadius(slot: AbilitySlot, k: number): number {
  if (slot === "primary") return 0.32 + 0.35 * k;
  if (slot === "secondary") return 0.62 + 0.6 * k;
  if (slot === "q") return 0.55 + 0.55 * k;
  if (slot === "e") return 0.57 + 0.65 * k;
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
  uniform float k, heavy, fade, focus, ex, shape, gather;
  ${castLight}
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
    // Q cups the hand. E has four barbs that converge on the point of release.
    vec2 p = abs(v);
    float reach = mix(.82,.46,k);
    float cup = (1.-smoothstep(.02,.095,abs(r-reach)))*smoothstep(.48,.78,p.x/reach);
    float spike = max(p.x,p.y);
    float barb = (1.-smoothstep(.012,.085,abs(spike-reach+.72*min(p.x,p.y))))*(1.-smoothstep(.09,.24,min(p.x,p.y)));
    mark += (focus == 1. ? cup : focus == 2. ? barb : 0.)*(.66+.34*k) + rays*.31*step(.5,focus);
    // The paired corners are repeated at the hero's sides on release, including instant EXs.
    float edge = p.x+.66*p.y;
    float pair = min(abs(edge-.69),abs(edge-.91));
    float gold = ex*(1.-smoothstep(.018,.072,pair))*(1.-smoothstep(.21,.47,p.y));
    float accent = 0.;
    if(shape>0.){
      vec2 q = v/(.82+.21*gather+.12*k);
      accent = clamp(motif(q,shape,k),0.,1.)*(1.-smoothstep(.71,.94,r));
      mark = max(core,mark*.57) + accent*(.64+.26*gather+.1*k);
    }
    float a = clamp(gold + mark + glow*.35,0.,1.) * fade;
    vec3 colour = mix(tint,vec3(1.,.98,.87),clamp(.78*core+.09*peak,0.,1.));
    colour = mix(colour,vec3(1.,.96,.79),accent*(.13+.28*peak));
    colour = mix(colour,vec3(1.,.69,.13),gold);
    gl_FragColor = vec4(colour, a);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= a + (glow*(.23+.33*k+.15*heavy)+.13*arcs)*fade;
  }
`;

export class WindUp extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  constructor() {
    super(quad, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false,
      uniforms: { tint: { value: new THREE.Color() }, radius: { value: 0 }, k: { value: 0 }, heavy: { value: 0 }, shape: { value: 0 }, gather: { value: 0 }, focus: { value: 0 }, ex: { value: 0 }, fade: { value: 1 } },
    }));
    this.visible = false;
    this.frustumCulled = false;
    this.renderOrder = 12;
  }

  show(slot: AbilitySlot, colour: string, k: number, accent: number, ex = false, shape = 0, gather = 0): void {
    const u = this.material.uniforms;
    u.tint!.value.set(colour);
    u.k!.value = k;
    u.shape!.value = shape;
    u.gather!.value = gather;
    u.radius!.value = windUpRadius(slot, k) + accent + (ex ? 0.32 : 0) + gather * (slot === "primary" ? 0.1 : 0.23);
    u.focus!.value = slot === "q" ? 1 : slot === "e" ? 2 : 0;
    u.ex!.value = +ex;
    u.heavy!.value = slot === "secondary" || slot === "ultimate" ? 1 : 0;
    u.fade!.value = this.material.opacity * (0.65 + 0.35 * Math.min(1, k * 5));
  }
}

// Driven by abilityFire, so a cancelled wind-up never marks a release. Keep a clear centre for
// the pose and the hero's own effect. Only the light at the tips changes under reduced motion.
export class ReleaseMark extends THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  private age = 0;

  constructor(shape = 0) {
    super(quad, new THREE.ShaderMaterial({
      vertexShader, transparent: true, depthWrite: false,
      uniforms: { tint: { value: new THREE.Color() }, radius: { value: 1.86 }, shape: { value: shape }, k: { value: 0 }, ex: { value: 0 }, fade: { value: 1 } },
      fragmentShader: /* glsl */ `
        varying vec2 v;
        uniform vec3 tint;
        uniform float k, ex, fade, shape;
        ${castLight}
        void main(){
          vec2 p = abs(v);
          float d = mix(length(vec2(p.x, p.y*.83)), p.x+.64*p.y, ex);
          float r = .53+.36*k;
          float line = min(abs(d-r),abs(d-(r-.165))*1.3+(1.-ex));
          float taper = 1.-smoothstep(.12,.51,p.y);
          float hot = 1.-smoothstep(.012,.065*taper+.017,line);
          float soft = 1.-smoothstep(.02,.12,line);
          // Flank accents carry the same shape through instant Q casts. Keep EX chevrons clear.
          if (shape > 0. && ex < .5) {
            vec2 q = vec2((p.x-r)*3.4,v.y*2.35);
            float tips = motif(q,shape,k)*smoothstep(.31,.45,p.x)*(1.-smoothstep(.62,.87,length(q)));
            hot = max(.68*hot, .92*min(1.,tips));
          }
          vec3 hue = mix(tint,vec3(1.,.54,.04),ex);
          vec3 col = mix(hue*.075,mix(hue,vec3(1.,.99,.81),hot*.69),hot);
          gl_FragColor = vec4(col,fade*taper*max(hot,.77*soft));
          #include <colorspace_fragment>
        }
      `,
    }));
    this.visible = false;
    this.position.y = 1.1;
    this.frustumCulled = false;
    this.renderOrder = 11;
  }

  play(colour: string, ex: boolean): void {
    this.age = 0;
    this.visible = true;
    this.material.uniforms.tint!.value.set(colour);
    this.material.uniforms.ex!.value = +ex;
  }

  update(dt: number, reduced: boolean): void {
    if (!this.visible) return;
    const u = this.material.uniforms;
    this.age += dt;
    const t = this.age / (u.ex!.value ? 0.34 : 0.24);
    if (t >= 1) {
      this.visible = false;
      return;
    }
    u.k!.value = reduced ? 0.65 : 1 - (1 - t) ** 3;
    u.fade!.value = this.material.opacity * (1 - t ** 2);
  }
}
