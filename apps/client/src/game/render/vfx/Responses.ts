// Transient responses at the instant the sim confirms a change. No persistent aura or timer.
import * as THREE from "three";
import { G } from "../gfx.ts";
import { shader, type Kit } from "./kit.ts";

const styles = {
  break:   { form: 1, colour: 0x67caff, duration: 0.27, radius: 1.85 },
  counter: { form: 2, colour: 0xffac39, duration: 0.21, radius: 1.95 },
  cleanse: { form: 3, colour: 0x4eebff, duration: 0.32, radius: 1.73 },
  heal:    { form: 4, colour: 0x4ff5ad, duration: 0.30, radius: 1.42 },
  rescue:  { form: 5, colour: 0x49ffa3, duration: 0.43, radius: 1.85 },
  buff:    { form: 6, colour: 0xffc456, duration: 0.31, radius: 1.28 },
} as const;
export type Response = keyof typeof styles;

const FRAG = /* glsl */ `
varying vec3 vP;
uniform vec3 uTint;
uniform float uAge, uForm;
float line(float d, float w) { return 1. - smoothstep(.008,w,abs(d)); }
void main() {
  vec2 p = vP.xz;
  float t = uAge, k = 1.-(1.-t)*(1.-t);
  float r = length(p), a = atan(p.y,p.x+.0001);
  float light;
  if (uForm < 1.5) {
    // Shatter outwards, leaving a gap between each of the seven uneven facets.
    float f = a*1.1141;
    float u = fract(f)-.5;
    float y = r-.42-k*(.27+.12*sin(floor(f)*1.7));
    light = line(y-.29*u,.11-.07*t)*(1.-smoothstep(.06,.28,abs(u)));
  } else if (uForm < 2.5) {
    // A pair of leading edges going back along the incoming blow.
    float d = p.y+.72*abs(p.x)-.29-.63*k;
    light = (line(d,.11)+.65*line(d+.21,.067))*(1.-smoothstep(.1,.56,abs(p.x)));
  } else if (uForm < 3.5) {
    // Open a pair of crescents away from the feet.
    light = line(r-.31-.55*k,.095-.052*t)*smoothstep(.13,.62,abs(p.x)/max(r,.001));
  } else if (uForm < 5.5) {
    // Health flows in. A rescue has a second staggered set of leaves.
    float lobes = cos(a*4.);
    light = line(r-.78+.45*k+.089*lobes,.098)*smoothstep(.06,.82,lobes);
    if (uForm > 4.5) light += line(r-.89+.38*k,.069)*smoothstep(.05,.9,-lobes);
  } else {
    float d = abs(p.x)-.63+.25*abs(p.y);
    light = line(d,.105)*(1.-smoothstep(.17,.56,abs(p.y)));
  }
  float fade = (1.-t*t)*(1.-smoothstep(.91,1.,r));
  gl_FragColor = vec4(mix(uTint*.24,uTint,smoothstep(.05,.64,light)),light*fade);
  #include <colorspace_fragment>
  gl_FragColor.rgb *= (1.+.18*light)*light*fade;
}`;

export function response(kit: Kit, kind: Response, x: number, z: number, face = 0): void {
  const style = styles[kind];
  const mat = shader(FRAG, {
    uAge: { value: 0 }, uForm: { value: style.form }, uTint: { value: new THREE.Color(style.colour) },
  }, { transparent: true });
  mat.premultipliedAlpha = true;
  const mesh = new THREE.Mesh(G.circle, mat);
  mesh.renderOrder = 6;
  mesh.rotation.y = face;
  mesh.scale.setScalar(style.radius);
  kit.fade(mesh, [mat], style.duration, k => {
    mat.uniforms.uAge!.value = k;
    const lift = kind === "buff" ? 1.85 * k : kind === "cleanse" ? 0.68 * k : 0;
    mesh.position.set(x, (kind === "break" || kind === "counter" ? 1.24 : 0.22) + lift, z);
  });
}
