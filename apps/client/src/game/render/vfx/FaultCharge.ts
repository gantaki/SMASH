// Fault Line's lift and light follow the cast clock, including changes to training speed.
import * as THREE from "three";
import { share, type RGB } from "../gfx.ts";
import { earthPalette } from "./earth.ts";

export function faultHeight(flight: number): number {
  if (flight <= 0 || flight >= 1) return 0;
  // Push off fast, hang for 0.11 s of the normal cast, then accelerate into the strike.
  const ascent = Math.max(0, 1 - flight / 0.45);
  const fall = Math.max(0, (flight - 0.625) / 0.375);
  return 5.6 * (1 - ascent * ascent - fall * fall);
}

const QUAD = share(new THREE.PlaneGeometry(1, 1));

/** A single camera-facing pass at the centre of the hammer head. Its packed vertices ride RightHand rigidly. */
export function faultCharge(model: THREE.Object3D, palette: [RGB, RGB], color: string, reducedMotion: boolean) {
  const hand = model.getObjectByName("RightHand");
  if (!hand) return null;
  const gather = { value: 0 };
  const power = { value: 0 };
  const progress = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...earthPalette(palette, color), progress, power, gather, motion: { value: reducedMotion ? 0 : 1 } },
    transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 p;
      void main() {
        p = uv * 2.0 - 1.0;
        vec4 centre = modelViewMatrix[3];
        // The front face of the head, in view metres, independent of rig scale.
        centre.xyz += vec3(p * 2.25, 0.42);
        gl_Position = projectionMatrix * centre;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 p;
      uniform float progress, motion, power, gather;
      uniform vec3 uMid, uCore, uYel, uEdge;
      void main() {
        float r = length(p);
        float a = atan(p.y,p.x);
        float k = smoothstep(0.04,0.99,progress);
        float t = progress * motion;
        float sector = (a/6.2831853+0.5)*16.0;
        float seed = fract(17.31*sin(floor(sector)*61.73));
        float path = fract(1.85*t+seed);
        float along = abs(r-(0.93-0.75*path));
        float across = abs(fract(sector)-0.5)*r;
        float shards = 1.0-smoothstep(0.6,1.3,along/0.09+across/0.035);
        shards *= sin(3.14159*path)*motion;
        float core = exp(-r*r*36.0);
        vec3 tint;
        float alpha;
        // Ram draws successive streaks into the planted head, even on a short tap.
        if (gather > 0.0) {
          float lane = (a/6.2831853+0.5)*28.0;
          float phase = fract(2.6*t + fract(sin(floor(lane)*34.81)*371.3));
          float dist = abs(r - mix(0.97,0.065,phase*phase));
          float side = abs(fract(lane)-0.5)*r;
          float streak = 1.0-smoothstep(0.15,1.0,dist/(0.055+0.11*phase)+side/0.055);
          streak *= sin(3.14159*phase)*motion;
          float energy = exp(-r*r*10.0)*(0.28+0.65*k);
          tint = mix(vec3(0.1,0.92,0.42),vec3(0.85,1.0,0.73),streak+core*k);
          alpha = smoothstep(0.0,0.22,progress)*min(1.0,energy+streak+0.6*shards);
        } else {
          float aa = max(fwidth(r),0.006);
          // A broken ring contracts as energy gathers. Angular sectors feed shards in toward the steel.
          float angle = a + 1.6*t;
          float ridge = 0.44 - 0.23*k + 0.022*abs(sin(3.0*angle));
          float seam = 1.0-smoothstep(0.006,0.008+aa,abs(r-ridge));
          seam *= smoothstep(-0.6,0.2,cos(6.0*angle));
          float glow = exp(-r*r*6.8);
          float finish = smoothstep(0.78,1.0,progress);
          float flare = exp(-abs(p.y)*52.0-r*3.0)*finish;
          float light = (0.35+0.7*k)*glow + 0.7*core + seam + shards + flare;
          vec3 moss = mix(uEdge,uMid,0.75)*vec3(1.2,1.9,0.65);
          tint = mix(moss,uYel,smoothstep(0.65,1.45,light));
          tint = mix(tint,uCore,clamp(core*k+flare+0.5*shards,0.0,1.0));
          // Leave the steel visible through the centre until the flash on the downswing.
          alpha = smoothstep(0.01,0.28,progress)*min(1.0,light*(0.45+0.44*k));
          alpha *= 1.0 - 0.54*(1.0-finish)*(1.0-smoothstep(0.1,0.23,r));
          if (power > 0.0) {
            float heat = smoothstep(0.0,0.85,progress);
            tint = mix(tint,vec3(0.26,1.0,0.43),0.48);
            tint += vec3(0.65,1.0,0.56)*(0.44+0.68*heat)*core;
            alpha = min(1.0,alpha*1.22 + glow*heat*0.32);
          }
        }
        gl_FragColor = vec4(tint,alpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(QUAD, material);
  mesh.name = "fault-charge";
  mesh.position.set(-39.1, 67.36, 43.35);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  hand.add(mesh);
  return (share: number, empowered = false, gathering = false) => {
    gather.value = gathering ? 1 : 0;
    power.value = empowered ? 1 : 0;
    progress.value = share;
    mesh.visible = share > 0;
  };
}
