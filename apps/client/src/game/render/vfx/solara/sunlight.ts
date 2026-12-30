// Transparent sunlight. Each fragment contributes colour AND coverage in one pass.
// A dense amber or blue edge keeps its hue even on the lightest arena floor.
import * as THREE from "three";
import { G, share } from "../../gfx.ts";
import { shader, type Kit } from "../kit.ts";

const plane = share(new THREE.PlaneGeometry(2, 2));
const prelude = /* glsl */ `
varying vec2 vUv;
varying vec3 vN, vV;
uniform float time, phase, opacity, cool, span;
const float TAU = 6.28318531;
float sat(float f){return clamp(f,0.,1.);}
float sq(float x){return x*x;}
float band(float d,float w){
  float aa=max(.001,fwidth(d)*.65);
  return 1.-smoothstep(max(0.,w-aa),w+aa,abs(d));
}
float haze(float d,float w){return exp2(-abs(d)/w);}
mat2 rotate(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float gem(vec2 p,vec2 wh){vec2 q=abs(p)/wh;return 1.-smoothstep(.8,1.,q.x+q.y);}
float star(vec2 p,float size){
  p=abs(p)/size;
  return sat((1.-smoothstep(.0,1.,max(p.x,p.y)))*haze(min(p.x,p.y),.018)+haze(length(p),.085));
}
// premultiplied alpha, with a small additive corona outside the coloured shape
void light(float fill,float bright,float shine,float coverage){
  vec3 deep=mix(vec3(.96,.19,.014), vec3(.022,.20,.89),cool);
  vec3 mainColor=mix(vec3(1.,.66,.045),vec3(.04,.83,1.),cool);
  vec3 white=mix(vec3(1.,.985,.76),vec3(.82,1.,1.),cool);
  vec3 pigment=mix(deep,mainColor,sat(fill));
  pigment=mix(pigment,white,sat(bright));
  float a=sat(coverage);
  gl_FragColor=vec4((pigment*a+shine*mainColor+white*.27*bright)*opacity,a*opacity);
}
void main(){
  vec2 p=vUv*2.-1.;
  float r=length(p);
  float a=atan(p.y,p.x+.00001);
`;

// The sweep travels along the cone rather than flying out from its centre.
// Three swept edges share a tip and separate into filaments as the tail cools.
const sweep = /* glsl */ `
  float u=.5+.5*atan(p.x,-p.y+.00001)/span;
  float front=smoothstep(0.,.44,phase)*1.17;
  float gap=front-u;
  float window=smoothstep(-.06,.04,u)*(1.-smoothstep(.94,1.06,u));
  float sweepMask=window*smoothstep(-.045,.04,gap)*(1.-smoothstep(.57,1.18,gap));
  float width=.05+.17*sin(3.14159*sat(u));
  float edge=r-.835+.12*sq(2.*u-1.);
  float turbulence=.007*sin(36.*u-8.*phase)+.005*sin(u*62.+phase*11.);
  float d=edge+width*.38*sat(gap)+turbulence;
  float core=band(d,.023)+.8*band(d-.058,.006)+.55*band(d+width*1.43,.006);
  float body=haze(d,.105)*smoothstep(-width*1.6,-.01,d);
  float filament=haze(d+width*.72+.037*sin(u*9.+phase*5.),.013);
  float glow=haze(d,.067)+.24*haze(d,.22);
  float tip=star(vec2(gap*1.5,d),.28)*window;
  light(.4+body,core*sweepMask+tip,.45*glow*sweepMask+tip*.35,
    sweepMask*(core+body*1.26+filament*.78)+tip);
`;

// A gold or blue eight-pointed sun with a faceted white centre and diffraction spikes.
const sun = /* glsl */ `
  vec2 q=rotate(.6*time)*p;
  float ray=star(q,.97)+star(rotate(.7854)*q,.61)*.8;
  float bead=1.-smoothstep(.10,.17,r);
  float corona=band(r-.25,.012)+.65*band(r-.32,.006)*smoothstep(.1,.6,cos(8.*a-2.*time));
  float flare=star(p*vec2(.8,2.),.76);
  light(.83,bead+ray+.55*flare,.85*haze(r,.21)+.35*ray,
        bead+ray+corona*.84+.38*flare);
`;

// Sun-dial: the eight long enamel rays of the disc, broken concentric arcs,
// moving in opposite directions, and a feathered glow inside the real radius.
const seal = /* glsl */ `
  float d=r-.84;
  float theta=a+time*.31;
  float k=fract(theta*8./TAU+.5)-.5;
  float j=fract((a-time*.18)*32./TAU+.5)-.5;
  float rim=band(d,.008)+.58*band(d+.048,.003);
  float ticks=gem(vec2(j,d+.028),vec2(.095,.023));
  float rays=gem(vec2(k,d+.04),vec2(.086,.15));
  float inner=band(d+.115,.006)*smoothstep(.15,.24,abs(k));
  float lattice=band(d+.20+.074*cos(theta*8.),.003)*smoothstep(.02,.16,abs(k));
  float petals=pow(max(0.,cos(theta*8.)),6.)*haze(d+.10,.12);
  float hot=gem(vec2(k,d),vec2(.043,.074));
  float halo=haze(d,.031);
  float f=1.-smoothstep(.82,.845,r);
  light(.65+.35*halo,hot+.58*rim,.23*halo+.09*petals,
       .09*f+.32*haze(d+.045,.102)+rim+ticks*.88+rays+inner+.5*lattice);
`;

// The moving edge of an impact. The end points of the radial streaks fall behind it.
const wave = /* glsl */ `
  float d=r-.845;
  float spoke=fract(a*24./TAU+.5)-.5;
  float rays=gem(vec2(spoke,d+.128),vec2(.105,.186));
  float swell=pow(.5+.5*cos(12.*a),5.);
  float curve=d+.075+.035*sin(12.*a-phase*3.);
  float rim=band(d,.012)+.6*band(curve,.004);
  float inside=smoothstep(-.48,0.,d)*(1.-smoothstep(-.02,.004,d));
  float tail=inside*(.3+.46*swell)*haze(d,.19);
  float hot=band(d,.006)+.5*haze(curve,.012);
  light(.48+inside,hot+.6*rays,.34*haze(d,.047)+.09*inside,rim+tail+rays*.85);
`;

// Second Dawn: a continuous gold front with a scalloped corona trailing inside.
// Keep the crest at the gameplay radius even as the rays lengthen.
const dawnFront = /* glsl */ `
  float d=.845-r;
  float spoke=fract(a*32./TAU+.5)-.5;
  float pulse=.5+.5*cos(16.*a);
  float depth=.12+.16*pulse+.04*sin(8.*a+phase*5.);
  float rays=gem(vec2(spoke,d/depth),vec2(.28,1.))*smoothstep(-.018,.014,d);
  float corona=d-.065-.048*pulse;
  float edge=band(d,.023);
  float hot=band(d,.009)+.17*haze(corona,.012)+.28*rays;
  float wake=smoothstep(0.,.03,d)*haze(d,.104);
  float glow=haze(d,.04);
  light(.26+.65*glow,hot,.42*glow+.07*rays,
        edge+.62*rays+.56*wake+.32*band(corona,.008));
`;

// Arched blades of light: a pair of wings drawn with eight curved quills per side.
const wings = /* glsl */ `
  vec2 q=vec2(abs(p.x),p.y);
  float bend=q.x*q.x;
  float u=(q.y-.48*bend+.27)/(.56+.2*q.x);
  float feather=fract(u*6.);
  float dist=abs(feather-.5);
  float len=.24+.74*sat(u)+.035*sin(u*19.);
  float shape=smoothstep(.04,.22,q.x)*(1.-smoothstep(.95,1.,u))*smoothstep(-.06,.04,u);
  float wing=shape*(1.-smoothstep(len-.06,len,q.x+dist*.23));
  float fire=haze(dist,.09)*wing;
  float shaft=wing*band(dist,.035);
  float rim=haze(q.y-.48*bend-.43,.065)*smoothstep(.1,.6,q.x);
  light(.35+.61*u,shaft+.58*fire,.26*fire+.19*rim,wing*(.32+.72*fire+.32*u));
`;

// A travelling current. Length is measured in world metres. The tines of
// the two strands open and close continuously around a stream of diamonds.
const flow = /* glsl */ `
  float u=vUv.y, w=u*span;
  float envelope=sin(3.14159*u);
  float warp=sin(w*3.7-time*5.)*.39*envelope;
  float dist=abs(p.x);
  float strand=abs(dist-abs(warp));
  float stream=band(strand,.041)+.7*band(dist,.023);
  float bead=gem(vec2(fract(w*.64-time*1.32+.5)-.5,p.x),vec2(.119,.24));
  float fall=smoothstep(.0,.18,u)*(1.-smoothstep(.87,1.,u));
  light(.5,fall*(stream*.87+bead),fall*(.28*haze(strand,.13)+.12*haze(dist,.3)),
    fall*(.54*haze(dist,.22)+stream+bead));
`;

// Eight petals unfold inside a fixed healing boundary.
const bloom = /* glsl */ `
  float open=1.-sq(1.-sat(phase*2.5));
  float petal=.5+.5*cos(8.*a);
  float d=r-(.19+.68*open)*(.43+.57*petal);
  float rim=band(r-.92,.017);
  float edge=band(d,.014)*open;
  float fill=(1.-smoothstep(.88,.92,r))*(.16+.3*petal*open);
  light(.72,edge+.6*rim,.21*haze(d,.075)+.16*haze(r-.92,.032),rim+edge+fill);
`;

// The disc's hold on whom it shields: one thin thread with a slow swell along it, faint enough to fight over.
const link = /* glsl */ `
  float u=vUv.y, w=u*span;
  float ends=smoothstep(0.,.08,u)*(1.-smoothstep(.9,1.,u));
  float line=band(p.x,.16);
  float swell=.62+.38*sin(w*1.7-time*2.2);
  light(.55,.18*line*swell,.05*haze(p.x,.3),ends*(line*swell+.22*haze(p.x,.34)));
`;

// Fire on the charged hammer: three tongues that lean and stretch slowly, white at the root. It sways, never flickers.
const blaze = /* glsl */ `
  float y=vUv.y, body=0., hot=0.;
  for(int i=0;i<3;i++){
    float f=float(i)-1.;
    float tall=1.-.27*abs(f)+.05*sin(time*2.6+f*2.1);
    float h=y/tall;
    float lean=f*(.34-.16*h)+.13*h*sin(time*3.1+f*1.9-h*3.4);
    float w=(.30-.05*abs(f))*pow(max(0.,1.-h),.8)*smoothstep(-.12,.2,h);
    float d=abs(p.x-lean)-w;
    float tongue=(1.-smoothstep(-.12,.03,d))*step(h,1.);
    body=max(body,tongue);
    hot=max(hot,tongue*(1.-smoothstep(-.24,-.05,d))*(1.-smoothstep(.1,.62,h)));
  }
  float glow=haze(p.x,.3)*smoothstep(0.,.15,y)*(1.-smoothstep(.35,1.,y));
  light(.2+.75*(1.-y),hot,.3*body+.22*glow,body*.94+.24*glow);
`;

// A pinched solar lens and vertical shafts. A different phase for each strand.
const column = /* glsl */ `
  float u=vUv.y;
  float w=abs(p.x)*(.85+.4*sin(u*3.14));
  float glass=.36+.64*pow(.5+.5*cos(39.*p.x+1.2*sin(5.*u-time*2.)),4.);
  float rays=haze(w,.32)*glass;
  float blade=haze(w,.035);
  float m=smoothstep(.0,.085,u)*(1.-smoothstep(.30,1.,u));
  light(.88,m*blade,m*(.8*rays+.15*blade),m*(rays+blade));
`;

// A shallow transparent dome. Lit meridians fade toward the centre so
// that the body, team ring and hurt animation remain visible inside it.
const shield = /* glsl */ `
  float f=1.-sat(dot(normalize(vN),normalize(vV)));
  float rim=pow(f,2.);
  float seam=band(abs(p.y)-.21,.014)*smoothstep(.3,.52,cos(25.13*p.x-time*1.5));
  float line=band(f-.62,.025);
  light(.7,line+.37*rim,.22*rim,.035+rim*.96+.22*seam+.54*line);
`;

// An expanding spray of faceted sparks, calculated on one plane per hit.
const sparks = /* glsl */ `
  float n=floor(a*16./TAU+.5);
  float seed=fract(sin(n*7.+16.)*735.3);
  float angle=n*TAU/16.;
  vec2 local=rotate(angle)*p;
  float travel=(.43+.37*seed)*(1.-sq(1.-phase));
  float thick=.011+.019*seed;
  float starlet=gem(local-vec2(travel,0.),vec2(thick*3.,thick));
  float tail=haze(local.y,.013)*haze(local.x-travel+.05,.043);
  light(.85,starlet,.43*tail,.68*tail+starlet);
`;

const passes = { sweep, sun, seal, wave, dawnFront, wings, flow, link, blaze, bloom, column, shield, sparks };
/** As many of each as one Solara shows at once at her busiest (a landing over a charged hammer, her disc with its links). */
const READY: Record<Pass, number> = { sweep: 3, sun: 14, seal: 8, wave: 5, dawnFront: 2, wings: 2, flow: 3, link: 3, blaze: 8, bloom: 1, column: 10, shield: 4, sparks: 5 };
type Pass = keyof typeof passes;
type Piece = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

function material(id: Pass) {
  const m = shader(
    prelude + passes[id] + "\n}",
    { time: { value: 0 }, phase: { value: 0 }, opacity: { value: 1 }, cool: { value: 0 }, span: { value: 1 } },
    { transparent: true },
  );
  m.name = "Solara / " + id;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  return m;
}

/** Keep one pool per program. A strike or a new target never disposes the previous material. */
export class Sunlight {
  private pools = new Map<Pass, { list: Piece[]; used: number }>();
  constructor(private readonly kit: Kit) {}
  draw(
    id: Pass,
    x: number,
    y: number,
    z: number,
    r: number,
    alpha: number,
    cool = 0,
    phase = 0,
    angle = 0,
    pitch = -Math.PI / 2,
    span = 1,
  ) {
    let pool = this.pools.get(id);
    if (!pool) {
      pool = { list: [], used: 0 };
      this.pools.set(id, pool);
    }
    let piece = pool.list[pool.used++];
    if (!piece) {
      piece = new THREE.Mesh(id === "shield" ? G.sphere : plane, material(id));
      piece.renderOrder = id === "seal" ? 2 : id === "sun" ? 7 : 5;
      this.kit.group.add(piece);
      pool.list.push(piece);
    }
    piece.visible = true;
    piece.position.set(x, y, z);
    piece.rotation.set(pitch, angle, 0, "YXZ");
    piece.scale.setScalar(r);
    const u = piece.material.uniforms;
    u.opacity!.value = alpha;
    u.cool!.value = cool;
    u.phase!.value = phase;
    u.time!.value = this.kit.time;
    u.span!.value = span;
    return piece;
  }
  /**
   * Makes the pieces of a busy moment, hidden, while the match loads: the loading screen's last pass draws whatever is in
   * the scene once. Made as they were first needed, a take-off or a landing set up a dozen materials in its own frame.
   */
  reserve() {
    for (const id of Object.keys(passes) as Pass[]) for (let i = 0; i < READY[id]; i++) this.draw(id, 0, 0, 0, 1, 0);
    this.finish(true);
  }
  warm() {
    for (const id of Object.keys(passes) as Pass[]) this.draw(id, 0, 0, 0, 1, 1);
  }
  finish(clear = false) {
    for (const pool of this.pools.values()) {
      for (let i = clear ? 0 : pool.used; i < pool.list.length; i++) pool.list[i]!.visible = false;
      pool.used = 0;
    }
  }
}
