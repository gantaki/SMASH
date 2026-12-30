// What a champion shows of its statuses round its model (statusLooks.ts says what, this draws it). Nothing here is
// drawn on the model itself:
//
// - On the floor: the mark of the status at the feet (one ShaderMaterial, the kind a uniform).
// - Round the head: signs (sprites cut from one drawn sheet): stars circling a stun, Zs rising off a sleep.
// - Round the body: a shell for a protection (one ShaderMaterial), four shields circling it for a guard
//   (guardOrbit.ts); embers off a burning body and drops off a bleeding one (Units.ts emits them).
// - A stun or a sleep all but stops the model's animation (`animRate`).
//
// Light, not ink: no outlines, nothing flickers (docs/VFX_GUIDE.md §0). Everything here is made when the view is,
// hidden, and the scene's warm-up compiles it (warmHidden): nothing compiles in the fight.

import * as THREE from "three";
import { STATUSES, STATUS_IDS, type StatusId } from "@smash/content";
import { hasStatus, type Unit } from "@smash/sim";
import { GuardOrbit } from "./guardOrbit.ts";
import { LOOKS, MAX_GLYPHS, PLACES, freezes, glyphCount, markStrength, shownOn, type FloorKind, type Glyph, type Place, type Shown } from "./statusLooks.ts";

const FLOOR_KIND: Record<FloorKind, number> = { frost: 1, vines: 2, swirl: 3, cracks: 4, streaks: 5, ring: 6, flight: 7, mute: 8, cross: 9 };
const GLYPHS: readonly Glyph[] = ["star", "z"];
/** The sheet of signs: cells across and down. */
const SHEET_COLS = GLYPHS.length;
const SHEET_ROWS = 1;

/** Base speed of status transitions. A higher priority effect takes its place immediately. */
const FADE_RATE = 7;
/** How much a frozen model still moves (stun, sleep): a share of its clips' speed. */
const FROZEN_RATE = 0.08;
/** The floor mark's size (m), the shell's size round the body and its middle's height (m). */
const FLOOR_SIZE = 2.6;
const SHELL_SCALE = new THREE.Vector3(0.95, 1.35, 0.95);
const SHELL_Y = 1.2;
/**
 * Signs round the head: how far above it, how far out they circle (m), their size (m) and their speeds. Low and wide,
 * round the head rather than over it: from the game's camera what is over the head is under the health bar.
 */
const GLYPH_ABOVE = 0.12;
const GLYPH_RING = 0.62;
const GLYPH_SIZE: Record<Glyph, number> = { star: 0.6, z: 0.95 };
/** Signs drawn in their own colours on the sheet (the sprite does not tint them). */
const GLYPH_BAKED: Record<Glyph, boolean> = { star: false, z: true };
/** Stars circle (radians a second); Zs rise (rises a second). */
const GLYPH_SPIN = 3.6;
const GLYPH_RISE = 0.55;
const WHITE = new THREE.Color(1, 1, 1);
/** Embers off a burning body: a second, their colours. */
const EMBER_RATE = 34;
/** Drops off a bleeding body: a second. */
const DROP_RATE = 18;
export const EMBER_A = "#ffb24d";
export const EMBER_B = "#8a1e00";

// ---------- the floor ----------

const NOISE = /* glsl */ `
float sHash(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float sNoise(vec3 x){vec3 i=floor(x);vec3 f=fract(x);f=f*f*(3.0-2.0*f);
return mix(mix(mix(sHash(i),sHash(i+vec3(1,0,0)),f.x),mix(sHash(i+vec3(0,1,0)),sHash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(sHash(i+vec3(0,0,1)),sHash(i+vec3(1,0,1)),f.x),mix(sHash(i+vec3(0,1,1)),sHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float sFbm(vec3 p){float a=0.5,s=0.0;for(int i=0;i<4;i++){s+=a*sNoise(p);p*=2.03;a*=0.5;}return s;}`;

const DECAL_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const DECAL_FRAG = /* glsl */ `uniform float uT,uKind,uA,uSeed; uniform vec3 uC; varying vec2 vUv; ${NOISE}
void main(){ vec2 q=(vUv-0.5)*2.6; float r=length(q); float a=atan(q.y,q.x); vec4 o=vec4(0.0); int k=int(uKind+0.5);
  if(k==1){ // frost: a patch of rime with needles
    float n=sFbm(vec3(q*3.0,uSeed)); float edge=0.72+0.22*n+0.1*pow(abs(sin(a*9.0+n*3.0)),6.0);
    float inside=1.0-smoothstep(edge-0.07,edge,r);
    float spokes=pow(abs(sin(a*13.0+sFbm(vec3(q*2.0,1.0))*4.0)),16.0)*smoothstep(0.15,0.85,r);
    float grain=sFbm(vec3(q*7.0,uSeed+3.0));
    o=vec4(mix(uC,vec3(1.0),0.3+0.45*spokes),inside*(0.16+0.6*spokes+0.18*grain)*(0.55+0.45*smoothstep(0.2,0.75,r)));
  } else if(k==2){ // vines: tendrils in a ring round the feet, a leaf here and there
    float n=sFbm(vec3(q*2.5,uSeed));
    float t1=abs(sin(a*4.0+r*7.0+n*2.5)), t2=abs(sin(-a*3.0+r*9.0+1.3+n*2.0));
    float band=smoothstep(0.35,0.55,r)*(1.0-smoothstep(0.95,1.1,r));
    float vine=max(smoothstep(0.93,0.99,t1),smoothstep(0.94,0.995,t2))*band;
    vec2 cq=q*5.0; float leaf=step(0.86,sHash(vec3(floor(cq),uSeed)))*(1.0-smoothstep(0.15,0.35,length(fract(cq)-0.5)))*band;
    o=vec4(mix(uC*0.35,uC,vine*0.6+leaf*0.4),max(vine*0.9,leaf*0.85));
  } else if(k==3){ // a slow whirl
    float arms=sin(a*3.0-log(r+0.05)*5.0+uT*1.3);
    float s=smoothstep(0.55,1.0,arms)*(1.0-smoothstep(0.4,1.05,r))*smoothstep(0.06,0.25,r);
    o=vec4(mix(uC,vec3(1.0),0.25*s),s*0.7+(1.0-smoothstep(0.2,1.0,r))*0.18);
  } else if(k==4){ // cracks in the floor
    float c1=sFbm(vec3(normalize(q)*2.6,r*0.7+uSeed));
    float crack=(1.0-smoothstep(0.0,0.03,abs(c1-0.5)))*(1.0-smoothstep(0.7,1.05,r))*smoothstep(0.1,0.3,r);
    float dust=(1.0-smoothstep(0.3,1.0,r))*0.22*sFbm(vec3(q*4.0,2.0));
    o=vec4(mix(vec3(0.18,0.12,0.08),uC,0.45*crack),max(crack*0.9,dust));
  } else if(k==5){ // streaks rushing round
    float band=smoothstep(0.55,0.7,r)*(1.0-smoothstep(0.95,1.05,r));
    float s=pow(fract(a/6.2832*5.0-uT*0.9+sNoise(vec3(r*6.0,0.0,uSeed))*0.3),5.0);
    o=vec4(mix(uC,vec3(1.0),0.3*s),s*band*0.95);
  } else if(k==6){ // a steady ring
    float ring=exp(-pow((r-0.82)/0.05,2.0)); float fill=(1.0-smoothstep(0.3,0.85,r))*0.18;
    o=vec4(mix(uC,vec3(1.0),0.35*ring),ring*0.95+fill);
  } else if (k>=7) {
    // Fear points out; silence closes both sides; disarm crosses the two blades.
    // Keep a gap in the middle for the player's own team disc.
    vec2 b=abs(q); float edge;
    if (k==7) {
      float ray=abs(fract(a*3./3.141593+.5)-.5);
      edge=abs(r-1.78+.82*ray);
    } else if (k==8) {
      edge=abs(max(b.x-1.5,b.y-1.)+.08);
      if (b.x<.88) edge=1.;
    } else {
      edge=max(abs(b.x-b.y)*.707,abs(r-1.52)-.43);
    }
    float cut=1.-smoothstep(.04,.13,edge);
    o=vec4(mix(uC*.12,mix(uC,vec3(1.),.38),cut),.94*(1.-smoothstep(.06,.22,edge)));
  }
  gl_FragColor=vec4(o.rgb,o.a*uA);
  #include <colorspace_fragment>
}`;

// ---------- the shell ----------

const SHELL_VERT = /* glsl */ `varying vec3 vN,vV,vP; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vV=-mv.xyz; vN=normalMatrix*normal; vP=position; gl_Position=projectionMatrix*mv; }`;
// uNet: the shell drawn as a net thrown over the body (a net's cords in diamonds, held still), not a glow. One program
// either way, so a net compiles nothing of its own.
const SHELL_FRAG = /* glsl */ `uniform float uA,uT,uNet; uniform vec3 uC; varying vec3 vN,vV,vP;
void main(){ float ndv=abs(dot(normalize(vN),normalize(vV))); float f=pow(1.0-ndv,2.2);
  float al=f*0.95+0.04+0.06*(0.6+0.4*f);
  vec4 glow=vec4(mix(uC,vec3(1.0),0.25*f),clamp(al,0.0,1.0)*uA*(0.92+0.08*sin(uT*2.0)));
  float a=atan(vP.z,vP.x)*1.9099; float h=vP.y*3.2;
  vec2 g=abs(fract(vec2(a+h,a-h))-0.5);
  float cord=1.0-smoothstep(0.05,0.11,min(g.x,g.y));
  float knot=1.0-smoothstep(0.08,0.16,length(g-0.5));
  vec4 net=vec4(mix(uC*0.55,uC,ndv),clamp(max(cord,knot)*0.95+f*0.15,0.0,1.0)*uA);
  gl_FragColor=mix(glow,net,uNet);
  #include <colorspace_fragment>
}`;

// ---------- the signs round the head: one sheet, drawn once, white (the sprite tints it) ----------

let sheet: Record<Glyph, THREE.Texture> | null = null;
/** The sheet's textures, one a sign (each a window on the same picture, uploaded once). Made on first use. */
function glyphSheet(): Record<Glyph, THREE.Texture> {
  if (sheet) return sheet;
  // Without a page (the tests run the views headless) there is nothing to draw on: blank signs.
  if (typeof document === "undefined") return (sheet = Object.fromEntries(GLYPHS.map((id) => [id, new THREE.Texture()])) as Record<Glyph, THREE.Texture>);
  const cell = 128;
  const canvas = document.createElement("canvas");
  canvas.width = cell * SHEET_COLS;
  canvas.height = cell * SHEET_ROWS;
  const g = canvas.getContext("2d")!;
  const glow = (r: number) => {
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, "rgba(255,255,255,0.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(-r, -r, r * 2, r * 2);
  };
  const draw: Record<Glyph, () => void> = {
    star: () => {
      glow(60);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 17 : 42;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    },
    // A sleep's Z is drawn in its own colours, not tinted: a white core in a glow of the sleep's blue, which reads on
    // the sand and on a dark model alike (a tinted Z of that deep blue was lost on both).
    z: () => {
      g.font = "900 84px Rubik, Arial Black, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = STATUSES.sleep.color;
      g.lineWidth = 10;
      g.strokeStyle = STATUSES.sleep.color;
      for (const blur of [26, 12]) {
        g.shadowBlur = blur;
        g.strokeText("Z", 0, 4);
      }
      g.shadowBlur = 0;
      g.fillStyle = "#fff";
      g.fillText("Z", 0, 4);
    },
  };
  GLYPHS.forEach((id, i) => {
    g.save();
    g.translate(cell * (i % SHEET_COLS) + cell / 2, cell * Math.floor(i / SHEET_COLS) + cell / 2);
    g.fillStyle = g.strokeStyle = "#fff";
    g.lineCap = g.lineJoin = "round";
    // Nothing a sign draws (a glow) spills into its neighbour's cell.
    g.beginPath();
    g.rect(-cell / 2 + 1, -cell / 2 + 1, cell - 2, cell - 2);
    g.clip();
    draw[id]();
    g.restore();
  });
  const base = new THREE.CanvasTexture(canvas);
  base.colorSpace = THREE.SRGBColorSpace;
  const out = {} as Record<Glyph, THREE.Texture>;
  GLYPHS.forEach((id, i) => {
    const t = base.clone();
    t.repeat.set(1 / SHEET_COLS, 1 / SHEET_ROWS);
    // Rows count up from the bottom of the texture.
    t.offset.set((i % SHEET_COLS) / SHEET_COLS, 1 - (Math.floor(i / SHEET_COLS) + 1) / SHEET_ROWS);
    t.needsUpdate = true;
    out[id] = t;
  });
  sheet = out;
  return out;
}

// ---------- one champion's statuses ----------

/** A place's look as it fades: the status shown, and how far in (0..1). */
interface Fading {
  id: StatusId | null;
  k: number;
}

export interface StatusMarksFrame {
  /** Seconds, for what moves. */
  time: number;
  dt: number;
  /** The body's height off the ground now (m): the floor mark stays on the ground under a lifted champion. */
  lift: number;
  /** The see-through share of the veil look (1 when not veiled). */
  opacity: number;
  /** Whether a status may have its shell drawn (a shield its kit draws itself has none). */
  shellOk: (id: StatusId) => boolean;
  /** A shell the status table does not know of: a brace is an immunity, a feint a parry. */
  shellExtra?: StatusId;
  /** Nothing is shown (dead). */
  off: boolean;
}

/** The statuses that all but stop a model (stun, sleep). */
const FREEZING = STATUS_IDS.filter((id) => freezes(id));

export class StatusMarks {
  /** What is shown now: the status in each place (after its fade) and the shell's. */
  readonly shown: Shown = {};
  /** How fast the model's clips play now (a stun all but stops them). */
  animRate = 1;
  /** Embers a second rising off the body now (a burn shown on it). */
  embers = 0;
  /** Drops a second falling off the body now (a bleed shown on it), and their colour (the status's). */
  drops = 0;
  dropColor = "#ffffff";

  private readonly places: Record<Place, Fading> = { feet: { id: null, k: 0 }, body: { id: null, k: 0 }, head: { id: null, k: 0 } };
  private readonly shellFade: Fading = { id: null, k: 0 };
  private frozen = 0;
  private readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly shell: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly glyphs: THREE.Sprite[] = [];
  private readonly orbit: GuardOrbit;

  constructor(
    root: THREE.Object3D,
    /** Where its head is (m). */
    private readonly head: number,
  ) {
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        vertexShader: DECAL_VERT,
        fragmentShader: DECAL_FRAG,
        uniforms: { uT: { value: 0 }, uKind: { value: 0 }, uA: { value: 0 }, uSeed: { value: (root.id * 7.31) % 30 }, uC: { value: new THREE.Color() } },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    this.floor.renderOrder = 2;
    this.floor.visible = false;
    this.floor.name = "status-floor";
    root.add(this.floor);

    this.shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 22),
      new THREE.ShaderMaterial({
        vertexShader: SHELL_VERT,
        fragmentShader: SHELL_FRAG,
        uniforms: { uA: { value: 0 }, uT: { value: 0 }, uNet: { value: 0 }, uC: { value: new THREE.Color() } },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.shell.scale.copy(SHELL_SCALE);
    this.shell.position.y = SHELL_Y;
    this.shell.renderOrder = 5;
    this.shell.visible = false;
    this.shell.name = "status-shell";
    root.add(this.shell);
    this.orbit = new GuardOrbit(root);

    const tex = glyphSheet();
    for (let i = 0; i < MAX_GLYPHS; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.star, transparent: true, depthWrite: false, toneMapped: false }));
      s.renderOrder = 7;
      s.visible = false;
      root.add(s);
      this.glyphs.push(s);
    }
  }

  /** Every object this adds round the model. */
  get parts(): THREE.Object3D[] {
    return [this.floor, this.shell, this.orbit.root, ...this.glyphs];
  }

  update(unit: Unit, f: StatusMarksFrame): void {
    const want: Shown = f.off ? {} : shownOn(unit, f.shellOk);
    if (!f.off && f.shellExtra && !want.shell) want.shell = f.shellExtra;
    const step = f.dt * FADE_RATE;
    const fade = (x: Fading, id: StatusId | undefined) => {
      if (id) {
        if (id !== x.id) x.k = 0.38;
        x.id = id;
        x.k = Math.min(1, x.k + 1.7 * step);
      } else if (x.id) {
        // A depleted shield must stop advertising protection on the very frame of the break.
        x.k = f.off || x.id === "shield" ? 0 : Math.max(0, x.k - 2.5 * step);
        if (!x.k) x.id = null;
      }
    };
    for (const p of PLACES) fade(this.places[p], want[p]);
    fade(this.shellFade, want.shell);
    for (const p of PLACES) this.shown[p] = this.places[p].id ?? undefined;
    this.shown.shell = this.shellFade.id ?? undefined;

    // A stun or a sleep all but stops the model, whatever shows at the head.
    const freeze = !f.off && FREEZING.some((id) => hasStatus(unit, id));
    this.frozen = freeze ? Math.min(1, this.frozen + step) : Math.max(0, this.frozen - step);
    this.animRate = 1 - (1 - FROZEN_RATE) * this.frozen;

    const body = this.places.body;
    this.embers = body.id && LOOKS[body.id]?.embers ? body.k * EMBER_RATE : 0;
    this.drops = body.id && LOOKS[body.id]?.drops ? body.k * DROP_RATE : 0;
    if (body.id) this.dropColor = STATUSES[body.id].color;

    // The floor.
    const feet = this.places.feet;
    const floorKind = feet.id ? LOOKS[feet.id]?.floor : undefined;
    this.floor.visible = !!floorKind && feet.k > 0;
    if (floorKind && feet.id) {
      const du = this.floor.material.uniforms;
      du.uT!.value = f.time;
      du.uKind!.value = FLOOR_KIND[floorKind];
      du.uA!.value = feet.k * markStrength(unit, feet.id) * f.opacity;
      (du.uC!.value as THREE.Color).set(STATUSES[feet.id].color);
      this.floor.position.y = 0.02 - f.lift;
    }

    // The shell.
    const sh = this.shellFade;
    this.shell.visible = !!sh.id && sh.k > 0;
    // A guard is shields circling the body instead (guardOrbit.ts).
    const orbiting = this.shell.visible && sh.id !== null && LOOKS[sh.id]?.shell === "shields";
    if (orbiting) this.shell.visible = false;
    this.orbit.update(orbiting && sh.id ? sh.k * f.opacity : 0, sh.id ? STATUSES[sh.id].color : "#fff", f.time);
    if (sh.id) {
      const su = this.shell.material.uniforms;
      (su.uC!.value as THREE.Color).set(STATUSES[sh.id].color);
      su.uA!.value = sh.k * f.opacity;
      su.uT!.value = f.time;
      su.uNet!.value = LOOKS[sh.id]?.shell === "net" ? 1 : 0;
    }

    // The signs round the head.
    const head = this.places.head;
    const glyph = head.id ? LOOKS[head.id]?.glyph : undefined;
    const n = glyph && head.id ? glyphCount(head.id) : 0;
    const tex = glyph ? glyphSheet()[glyph] : null;
    const H = this.head + GLYPH_ABOVE;
    this.glyphs.forEach((s, i) => {
      s.visible = !!glyph && i < n && head.k > 0;
      if (!s.visible || !glyph || !head.id) return;
      const m = s.material;
      if (m.map !== tex) m.map = tex;
      if (GLYPH_BAKED[glyph]) m.color.copy(WHITE);
      else m.color.set(STATUSES[head.id].color);
      m.opacity = head.k * f.opacity;
      const size = GLYPH_SIZE[glyph];
      if (glyph === "z") {
        // Rising off the head one after another, out to its side (off the model, over the floor), growing and fading.
        const k = (f.time * GLYPH_RISE + i / n) % 1;
        s.position.set(0.45 + k * 0.55, H - 0.1 + k * 0.5, 0);
        m.opacity *= Math.min(1, 1.8 * Math.sin(k * Math.PI));
        s.scale.setScalar(size * (0.8 + k * 0.55));
      } else {
        const a = f.time * GLYPH_SPIN + (i / n) * Math.PI * 2;
        s.position.set(Math.cos(a) * GLYPH_RING, H + Math.sin(a * 2) * 0.03, Math.sin(a) * GLYPH_RING);
        s.scale.setScalar(size);
      }
    });
  }

  /** Everything off at once (a ragdoll). */
  hide(): void {
    for (const p of PLACES) this.places[p] = { id: null, k: 0 };
    this.shellFade.id = null;
    this.shellFade.k = 0;
    this.frozen = 0;
    this.animRate = 1;
    this.embers = 0;
    this.drops = 0;
    for (const o of this.parts) o.visible = false;
  }
}
