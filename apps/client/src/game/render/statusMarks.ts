// What a champion shows of its statuses round its model (statusLooks.ts says what, this draws it). Nothing here is
// drawn on the model itself:
//
// - On the floor: the mark of the status at the feet (one ShaderMaterial, the kind a uniform).
// - Round the head: signs (sprites cut from one drawn sheet), circling, rising or floating before the face.
// - Round the body: a shell for a protection (one ShaderMaterial); embers off a burning body (Units.ts emits them).
// - A stun or a sleep all but stops the model's animation (`animRate`).
//
// Light, not ink: no outlines, nothing flickers (docs/VFX_GUIDE.md §0). Everything here is made when the view is,
// hidden, and the scene's warm-up compiles it (warmHidden): nothing compiles in the fight.

import * as THREE from "three";
import { STATUSES, STATUS_IDS, type StatusId } from "@smash/content";
import { hasStatus, type Unit } from "@smash/sim";
import { LOOKS, MAX_GLYPHS, PLACES, freezes, glyphCount, markStrength, shownOn, type FloorKind, type Glyph, type Place, type Shown } from "./statusLooks.ts";

const FLOOR_KIND: Record<FloorKind, number> = { frost: 1, vines: 2, swirl: 3, cracks: 4, streaks: 5, ring: 6 };
const GLYPHS: readonly Glyph[] = ["star", "z", "drop", "heart", "eye", "moon", "spark", "ban", "blind", "spiral", "claw", "down", "cross", "plus", "hourglass"];
/** The sheet of signs: cells across and down. */
const SHEET_COLS = 8;
const SHEET_ROWS = Math.ceil(GLYPHS.length / SHEET_COLS);

/** How fast a place's look comes in and goes (per second); a new status in a place waits for the old one to go. */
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
const GLYPH_SIZE: Record<Glyph, number> = {
  star: 0.6, z: 0.5, drop: 0.4, heart: 0.48, eye: 0.6, moon: 0.32, spark: 0.44,
  ban: 0.5, blind: 0.6, spiral: 0.5, claw: 0.5, down: 0.46, cross: 0.46, plus: 0.42, hourglass: 0.46,
};
/** Circling signs: turns a second (radians); rising ones: rises a second. */
const GLYPH_SPIN: Partial<Record<Glyph, number>> = { star: 3.6, drop: 7, heart: 3.2, moon: 2.2, spark: 2.6 };
const GLYPH_RISE: Partial<Record<Glyph, number>> = { z: 0.55, plus: 0.7 };
/** Embers off a burning body: a second, their colours. */
const EMBER_RATE = 34;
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
  }
  gl_FragColor=vec4(o.rgb,o.a*uA);
  #include <colorspace_fragment>
}`;

// ---------- the shell ----------

const SHELL_VERT = /* glsl */ `varying vec3 vN,vV,vL; void main(){ vL=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vV=-mv.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*mv; }`;
const SHELL_FRAG = /* glsl */ `uniform float uA,uKind,uT; uniform vec3 uC; varying vec3 vN,vV,vL;
float hexD(vec2 p){ p=abs(p); return max(dot(p,normalize(vec2(1.0,1.732))),p.x); }
void main(){ float ndv=abs(dot(normalize(vN),normalize(vV))); float f=pow(1.0-ndv,2.2);
  vec3 col=uC*(f*0.95+0.04);
  if(uKind>1.5){ vec2 hp=vec2(atan(vL.x,vL.z)*2.6,vL.y*3.2); vec2 rr=vec2(1.0,1.732); vec2 hh=rr*0.5;
    vec2 a1=mod(hp,rr)-hh, b1=mod(hp-hh,rr)-hh; vec2 g=dot(a1,a1)<dot(b1,b1)?a1:b1;
    float e=smoothstep(0.42,0.48,hexD(g)); col=uC*(f*0.75+e*(0.18+0.55*f)+0.015); }
  else { col+=uC*0.06*(0.6+0.4*f); }
  float al=clamp(max(max(col.r,col.g),col.b)/max(max(max(uC.r,uC.g),uC.b),0.001),0.0,1.0);
  gl_FragColor=vec4(mix(uC,vec3(1.0),0.25*f),al*uA*(0.92+0.08*sin(uT*2.0)));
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
  const TAU = Math.PI * 2;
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
    z: () => {
      glow(56);
      g.font = "900 78px Rubik, Arial Black, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("Z", 0, 4);
    },
    drop: () => {
      glow(52);
      g.beginPath();
      g.moveTo(0, -40);
      g.bezierCurveTo(22, -8, 28, 10, 26, 18);
      g.arc(0, 18, 26, 0, Math.PI);
      g.bezierCurveTo(-28, 10, -22, -8, 0, -40);
      g.fill();
    },
    heart: () => {
      glow(56);
      g.beginPath();
      g.moveTo(0, 36);
      g.bezierCurveTo(-46, 6, -36, -36, 0, -14);
      g.bezierCurveTo(36, -36, 46, 6, 0, 36);
      g.fill();
    },
    eye: () => {
      glow(60);
      g.beginPath();
      g.moveTo(-50, 0);
      g.quadraticCurveTo(0, -40, 50, 0);
      g.quadraticCurveTo(0, 40, -50, 0);
      g.fill();
      g.globalCompositeOperation = "destination-out";
      g.beginPath();
      g.arc(0, 0, 15, 0, TAU);
      g.fill();
      g.globalCompositeOperation = "source-over";
      g.beginPath();
      g.arc(0, 0, 8, 0, TAU);
      g.fill();
    },
    moon: () => {
      glow(50);
      g.beginPath();
      g.arc(0, 0, 22, 0, TAU);
      g.fill();
    },
    spark: () => {
      glow(56);
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? 9 : 44;
        const a = -Math.PI / 2 + (i * Math.PI) / 4;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    },
    ban: () => {
      glow(56);
      g.lineWidth = 11;
      g.beginPath();
      g.arc(0, 0, 33, 0, TAU);
      g.moveTo(-23, -23);
      g.lineTo(23, 23);
      g.stroke();
    },
    blind: () => {
      glow(60);
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(-46, 0);
      g.quadraticCurveTo(0, -36, 46, 0);
      g.quadraticCurveTo(0, 36, -46, 0);
      g.stroke();
      g.lineWidth = 11;
      g.beginPath();
      g.moveTo(-38, -32);
      g.lineTo(38, 32);
      g.stroke();
    },
    spiral: () => {
      glow(56);
      g.lineWidth = 9;
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const a = (i / 60) * TAU * 2.2;
        const r = 4 + i * 0.62;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.stroke();
    },
    claw: () => {
      glow(58);
      g.lineWidth = 10;
      g.beginPath();
      for (const x of [-22, 0, 22]) {
        g.moveTo(x + 12, -36);
        g.quadraticCurveTo(x + 6, 0, x - 12, 36);
      }
      g.stroke();
    },
    down: () => {
      glow(56);
      g.beginPath();
      g.moveTo(-11, -40);
      g.lineTo(11, -40);
      g.lineTo(11, 2);
      g.lineTo(30, 2);
      g.lineTo(0, 40);
      g.lineTo(-30, 2);
      g.lineTo(-11, 2);
      g.closePath();
      g.fill();
    },
    cross: () => {
      glow(56);
      g.lineWidth = 14;
      g.beginPath();
      g.moveTo(-28, -28);
      g.lineTo(28, 28);
      g.moveTo(28, -28);
      g.lineTo(-28, 28);
      g.stroke();
    },
    plus: () => {
      glow(54);
      g.fillRect(-10, -34, 20, 68);
      g.fillRect(-34, -10, 68, 20);
    },
    hourglass: () => {
      glow(56);
      g.fillRect(-30, -42, 60, 9);
      g.fillRect(-30, 33, 60, 9);
      g.beginPath();
      g.moveTo(-24, -33);
      g.lineTo(24, -33);
      g.lineTo(3, 0);
      g.lineTo(24, 33);
      g.lineTo(-24, 33);
      g.lineTo(-3, 0);
      g.closePath();
      g.fill();
    },
  };
  GLYPHS.forEach((id, i) => {
    g.save();
    g.translate(cell * (i % SHEET_COLS) + cell / 2, cell * Math.floor(i / SHEET_COLS) + cell / 2);
    g.fillStyle = g.strokeStyle = "#fff";
    g.lineCap = g.lineJoin = "round";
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

  private readonly places: Record<Place, Fading> = { feet: { id: null, k: 0 }, body: { id: null, k: 0 }, head: { id: null, k: 0 } };
  private readonly shellFade: Fading = { id: null, k: 0 };
  private frozen = 0;
  private readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly shell: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly glyphs: THREE.Sprite[] = [];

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
        uniforms: { uA: { value: 0 }, uKind: { value: 1 }, uT: { value: 0 }, uC: { value: new THREE.Color() } },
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
    return [this.floor, this.shell, ...this.glyphs];
  }

  update(unit: Unit, f: StatusMarksFrame): void {
    const want: Shown = f.off ? {} : shownOn(unit, f.shellOk);
    if (!f.off && f.shellExtra && !want.shell) want.shell = f.shellExtra;
    const step = f.dt * FADE_RATE;
    const fade = (x: Fading, id: StatusId | undefined) => {
      // An empty place takes a status at once; one that shows a status lets it go first.
      if (x.id === null) {
        x.id = id ?? null;
        x.k = 0;
      } else if (x.id === (id ?? null)) x.k = Math.min(1, x.k + step);
      else {
        x.k = Math.max(0, x.k - step);
        if (x.k <= 0) x.id = id ?? null;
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
    if (sh.id) {
      const su = this.shell.material.uniforms;
      (su.uC!.value as THREE.Color).set(STATUSES[sh.id].color);
      su.uKind!.value = LOOKS[sh.id]?.shell === "hex" ? 2 : 1;
      su.uA!.value = sh.k * f.opacity;
      su.uT!.value = f.time;
    }

    // The signs round the head.
    const head = this.places.head;
    const glyph = head.id ? LOOKS[head.id]?.glyph : undefined;
    const n = glyph && head.id ? glyphCount(unit, head.id) : 0;
    const tex = glyph ? glyphSheet()[glyph] : null;
    const H = this.head + GLYPH_ABOVE;
    this.glyphs.forEach((s, i) => {
      s.visible = !!glyph && i < n && head.k > 0;
      if (!s.visible || !glyph || !head.id) return;
      const m = s.material;
      if (m.map !== tex) m.map = tex;
      m.color.set(STATUSES[head.id].color);
      m.opacity = head.k * f.opacity;
      const size = GLYPH_SIZE[glyph];
      const rise = GLYPH_RISE[glyph];
      const spin = GLYPH_SPIN[glyph];
      if (rise) {
        // Rising off the head one after another, beside it, growing and fading.
        const k = (f.time * rise + i / n) % 1;
        s.position.set(0.3 + k * 0.45, H - 0.25 + k * 0.4, 0.25);
        m.opacity *= Math.sin(k * Math.PI);
        s.scale.setScalar(size * (0.8 + k * 0.55));
      } else if (spin) {
        const a = f.time * spin + (i / n) * Math.PI * 2;
        s.position.set(Math.cos(a) * GLYPH_RING, H + Math.sin(a * 2) * 0.03, Math.sin(a) * GLYPH_RING);
        s.scale.setScalar(size);
      } else {
        // One sign, floating in front of the face on the camera's side (+z): over the head it would be under the bar.
        s.position.set(0, H + Math.sin(f.time * 2) * 0.04, GLYPH_RING * 0.8);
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
    for (const o of this.parts) o.visible = false;
  }
}
