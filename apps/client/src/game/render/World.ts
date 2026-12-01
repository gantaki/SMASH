// The arena: a slab floor on a column of rock (Floor.ts draws the paving and the wall), the stands across the chasm,
// pillars with braziers, plus the obstacles and the orb that the sim moves.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { arena, rules } from "@smash/content";
import { arenaShape, caromOn, feedersOf, pocketRadius, pocketsOf, slides, wallDistance, wallReach, type MatchState, type Obstacle } from "@smash/sim";
import { FLOOR_DEPTH, Floor } from "./Floor.ts";
import { LabView } from "./Lab.ts";
import { OrbClock } from "./OrbClock.ts";
import { G, TAU, basic, canvasTexture, discard, keep, rand, rgb } from "./gfx.ts";
import type { Particles } from "./Particles.ts";
import { ENV_INK, addInk, inkMaterial, toon, toonFrom } from "./toon.ts";

interface Fire {
  x: number;
  y: number;
  z: number;
  rate: number;
  size: number;
  /** Burns only while this obstacle stands (a pillar's brazier). */
  obstacle?: number;
}

interface ObstacleView {
  group: THREE.Group;
  /** Tinted as the obstacle loses health (what can lose it: crates and raised walls). */
  mat?: THREE.MeshToonMaterial;
  rise: number;
  hit: number;
  /** A ball: the sphere that turns as it rolls, and where it was drawn last frame (it turns by the distance since). */
  ball?: { mesh: THREE.Mesh; x: number; z: number };
}

/** A pocket of the Carom table as drawn: a hole in the felt with a rail round its mouth, scaled as it widens. */
interface PocketView {
  group: THREE.Group;
  radius: number;
}

const FIRE_A = rgb("#ffb84d");
const FIRE_B = rgb("#bf1f05");
// The arena's palette (docs/ART_STYLE.md §8): quiet, greyed stone and wood, so the champions' colours carry the scene.
const WOOD_FRESH = new THREE.Color(0xffffff);
const WOOD_WORN = new THREE.Color(0x5a4232);
const STONE_FRESH = new THREE.Color(0xa08872);
/** Cairn's raised walls keep a hint of his moss green: they are his. */
const WALL_FRESH = new THREE.Color(0x96a088);
const WALL_WORN = new THREE.Color(0x4a4a3c);
const WALL_HEIGHT = 1.7;
const SPIKES_FRESH = new THREE.Color(0x6a6d72);
const CONCRETE_FRESH = new THREE.Color(0x8c8780);
const CONCRETE_TRIM = 0x5a5650;
const CONCRETE_CAP = 0x9b968d;
/** Posts, beams, plinths and the braziers' pedestals; the braziers' bowls. */
const DARK_WOOD = 0x5c4636;
const IRON = 0x3a302a;
const PEDESTAL = 0x9c8a72;
/** The stands' tiers across the chasm, nearest first: darker and greyer with distance. */
const STANDS = [0x5a4a3e, 0x4e4036, 0x43372e, 0x392f28];
/** Taller than a champion: what stands behind it cannot be seen (fog of war). */
const CONCRETE_HEIGHT = 3;
/** Seconds a raised wall takes to come up out of the floor. */
const WALL_RISE = 0.2;
/** The orb's model (assets/props/orb.glb, built by tools/blender/prop_import.py one meter tall): a blue crystal in
 * rune rings. Scaled to about its hitbox's diameter, it hovers with its middle at ORB_HOVER. */
const ORB_MODEL = "/props/orb.glb";
const ORB_SIZE = 1.9;
const ORB_HOVER = 1.5;
/** The model's own colours, lit from inside: the crystal and the runes glow, a hit makes the whole of it flare. */
const ORB_GLOW = 0.12;
const ORB_FLARE = 6;
const ORB_LIGHT = 0x6a8cff;
const ORB_SPARK_A = "#9fc4ff";
const ORB_SPARK_B = "#4a4adf";
/** How fast the drawn orb catches up with the sim's (1/s); a jump further than ORB_SNAP is a respawn: no glide. */
const ORB_FOLLOW = 25;
const ORB_SNAP = 3;
/** How deep the chasm round the arena is drawn. */
const ABYSS_DEPTH = 70;
/** Distance from the arena to the stands: the width of the chasm. */
const CHASM = 7.6;
/** The balls of the Carom table: an ivory light ball with an amber band, a charcoal heavy one with ivory spots. */
const BALL_IVORY = "#efe6d0";
const BALL_BAND = "#d39a3a";
const BALL_DARK = "#2e2c33";
/** The wild ball: hot red with a white band, lit from inside; sparks trail it faster than WILD_TRAIL m/s. */
const BALL_WILD = "#e0352b";
const WILD_GLOW = 0xff3b1f;
const WILD_TRAIL = 6;
/** A feeder: the dark mouth of its chute in the rail, and the warning drawn on the felt before it shoots. */
const CHUTE = 0x140c08;
const FEED_WARN = 0xff6a3d;
/** Rail's springy wall: the pink of a bumper's band, so it reads as "bounces". */
const SPRING_FRESH = new THREE.Color(0xff8cc0);
/** The tilted table: chevrons this far apart over the floor, drifting downhill at this many m/s. */
const TILT_STEP = 4;
const TILT_DRIFT = 2.2;
const TILT_COLOR = 0xffd27a;
/** A chevron is drawn only this far inside the cushions. */
const TILT_CLEAR = 0.8;
/** A pocket: a hole down to the abyss (dark at the mouth, the glow far below), and the worn brass round its mouth. */
const POCKET_RIM = 0x9a7a44;
const POCKET_RIM_WIDTH = 0.18;

/** A toon material that can glow (a bumper's band, a lit powder barrel). */
function glowing(color: THREE.ColorRepresentation, emissive: THREE.ColorRepresentation, intensity: number): THREE.MeshToonMaterial {
  const m = toon(color);
  m.emissive.set(emissive);
  m.emissiveIntensity = intensity;
  return m;
}

/** Rock wall of the abyss: dark at the top, lit from far below. */
function abyssWallTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, "#1b110b");
    grd.addColorStop(0.6, "#150906");
    grd.addColorStop(0.88, "#34100a");
    grd.addColorStop(1, "#6e260c");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,.18)" : "rgba(255,170,110,.05)";
      g.fillRect(Math.random() * w, Math.random() * h, rand(2, 7), rand(10, 60));
    }
  });
}

/** What is at the bottom: a dark crust with glowing veins. */
function abyssFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g, S) => {
    const m = S / 2;
    const grd = g.createRadialGradient(m, m, 0, m, m, m);
    grd.addColorStop(0, "#8a3410");
    grd.addColorStop(0.5, "#551a08");
    grd.addColorStop(1, "#260a04");
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(20,6,3,${rand(0.35, 0.7)})`;
      g.beginPath();
      g.ellipse(Math.random() * S, Math.random() * S, rand(14, 60), rand(10, 40), Math.random() * TAU, 0, TAU);
      g.fill();
    }
  });
}

function planks(g: CanvasRenderingContext2D, w: number, h: number, n: number, base: string): void {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const x = (i * w) / n;
    g.fillStyle = `rgba(${i % 2 ? 40 : 255},${i % 2 ? 22 : 220},${i % 2 ? 8 : 170},${rand(0.04, 0.1)})`;
    g.fillRect(x, 0, w / n, h);
    g.strokeStyle = "rgba(60,32,12,.25)";
    g.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      const gx = x + rand(3, w / n - 3);
      g.moveTo(gx, 0);
      g.bezierCurveTo(gx + rand(-4, 4), h * 0.3, gx + rand(-4, 4), h * 0.7, gx + rand(-3, 3), h);
      g.stroke();
    }
    g.fillStyle = "rgba(40,20,6,.85)";
    g.fillRect(x, 0, 2, h);
  }
}

export class World {
  readonly group = new THREE.Group();
  private readonly floor: Floor;
  private readonly lab: LabView;
  private readonly fires: Fire[] = [];
  private readonly obstacles = new Map<number, ObstacleView>();
  private readonly dark = keep(toon(DARK_WOOD));
  private readonly metal = keep(toon(IRON));
  private readonly coalMat = keep(basic(0xff6a1c));
  /** The arena's outline (ART_STYLE §8). */
  private readonly ink = keep(inkMaterial(ENV_INK));
  private woodTex!: THREE.CanvasTexture;
  private crateTex!: THREE.CanvasTexture;
  private lightBallTex!: THREE.CanvasTexture;
  private heavyBallTex!: THREE.CanvasTexture;
  private wildBallTex!: THREE.CanvasTexture;
  /** Each feeder's warning: chevrons on the felt along the way it will shoot, shown while a ball waits in it. */
  private readonly feedWarn: THREE.Group[] = [];
  /** Chevrons over the whole floor while the table is tilted (TiltAbility), turned downhill. */
  private readonly tilt = new THREE.Group();
  private tiltPhase = 0;
  /** Looking down a pocket: the shaft's dark walls closing in on the abyss's glow. */
  private readonly pocketTex = canvasTexture(128, 128, (g, w) => {
    const m = w / 2;
    const grd = g.createRadialGradient(m, m, 0, m, m, m);
    grd.addColorStop(0, "#6e260c");
    grd.addColorStop(0.22, "#34100a");
    grd.addColorStop(0.55, "#150906");
    grd.addColorStop(1, "#050302");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, w);
  });
  private readonly pockets: PocketView[] = [];
  private readonly orb = new THREE.Group();
  /** Lit by `flashOrb`: the model's materials once it has loaded, the placeholder's until then. */
  private orbMats: THREE.MeshToonMaterial[] = [];
  private readonly orbLight = new THREE.PointLight(ORB_LIGHT, 0, 14, 1.6);
  private readonly pedestal = new THREE.Group();
  private readonly clock = new OrbClock();
  private orbFlash = 0;

  constructor(state: MatchState, private readonly particles: Particles) {
    const shape = arenaShape(state);
    // Everything round the arena stands back from its furthest point: a polygon's corners.
    const R = wallReach(shape);
    const add = (m: THREE.Object3D) => this.group.add(m);
    this.floor = new Floor(state);
    this.lab = new LabView(state);

    add(this.floor.group);
    add(this.lab.group);
    add(this.clock.mesh);

    // The chasm. The arena is the top of a column of rock; across the chasm the stands rise from a cliff. Unlit and
    // unfogged, so the glow far below shows.
    const rock = (side: THREE.Side) => new THREE.MeshBasicMaterial({ map: abyssWallTexture(), side, fog: false });
    // Under a polygonal arena the column has its sides (a cylinder's segments put corners at thetaStart + k·TAU/n).
    const round = shape.kind === "circle";
    const shaftSides = round ? 72 : shape.sides;
    const shaftStart = round ? 0 : Math.PI / shape.sides;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.1, R * 0.82, ABYSS_DEPTH, shaftSides, 1, true, shaftStart), rock(THREE.DoubleSide));
    shaft.position.y = -FLOOR_DEPTH - ABYSS_DEPTH / 2;
    add(shaft);
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(R + CHASM, R + CHASM, ABYSS_DEPTH, 80, 1, true), rock(THREE.BackSide));
    cliff.position.y = -ABYSS_DEPTH / 2;
    add(cliff);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(R + CHASM, 64), new THREE.MeshBasicMaterial({ map: abyssFloorTexture(), fog: false }));
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = -ABYSS_DEPTH;
    add(bottom);

    // Background: cel-shaded like the rest, but unlined, so it sits behind the arena.
    STANDS.forEach((col, i) => {
      const r = R + CHASM + i * 3.2;
      const h = 1.4 + i * 1.5;
      const face = toon(col);
      face.side = THREE.DoubleSide;
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 80, 1, true), face);
      wall.position.y = h / 2;
      add(wall);
      const top = new THREE.Mesh(new THREE.RingGeometry(r, r + 3.2, 80), toon(col));
      top.rotation.x = -Math.PI / 2;
      top.position.y = h;
      add(top);
    });

    const { dark, metal, coalMat, ink } = this;
    this.woodTex = canvasTexture(256, 128, (g, w, h) => {
      planks(g, w, h, 6, "#86603e");
      g.fillStyle = "#3b2a1c";
      for (const y of [h * 0.22, h * 0.78]) {
        for (let i = 0; i < 6; i++) {
          g.beginPath();
          g.arc(((i + 0.5) * w) / 6, y, 2.5, 0, TAU);
          g.fill();
        }
      }
    });
    this.crateTex = canvasTexture(128, 128, (g, w, h) => {
      planks(g, w, h, 4, "#94693f");
      g.strokeStyle = "#4a3020";
      g.lineWidth = 12;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(10, h - 10);
      g.lineTo(w - 10, 10);
      g.stroke();
    });

    // Laid over a sphere's UVs: u round the equator, v from pole to pole.
    this.lightBallTex = canvasTexture(256, 128, (g, w, h) => {
      g.fillStyle = BALL_IVORY;
      g.fillRect(0, 0, w, h);
      g.fillStyle = BALL_BAND;
      g.fillRect(0, h * 0.36, w, h * 0.28);
    });
    this.wildBallTex = canvasTexture(256, 128, (g, w, h) => {
      g.fillStyle = BALL_WILD;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#fff1dc";
      g.fillRect(0, h * 0.42, w, h * 0.16);
    });
    // The feeders: a chute's mouth in the rail, and its warning on the felt.
    const warnMat = basic(FEED_WARN, 0.85);
    for (const f of feedersOf(state)) {
      const dir = (f.dirDeg * Math.PI) / 180;
      const mouth = new THREE.Mesh(G.box, toon(CHUTE));
      mouth.scale.set(1.6, 0.9, 0.5);
      mouth.position.set(f.x - Math.sin(dir) * 0.2, 0.45, f.z - Math.cos(dir) * 0.2);
      mouth.rotation.y = dir;
      add(mouth);
      const warn = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const arrow = new THREE.Mesh(G.arrow, warnMat);
        arrow.scale.setScalar(1.6);
        arrow.rotation.y = Math.PI;
        // G.arrow's head sits 1.02–1.32 m behind its origin: turned round and scaled, it lies ahead of it.
        arrow.position.set(0, 0.05, k * 1.4 - 1);
        warn.add(arrow);
      }
      warn.position.set(f.x, 0, f.z);
      warn.rotation.y = dir;
      warn.visible = false;
      add(warn);
      this.feedWarn.push(warn);
    }
    // The tilt's chevrons: a grid of them, each two strokes meeting at a point downhill (+z of the group).
    const chevronMat = basic(TILT_COLOR, 0.7);
    for (let i = -4; i <= 4; i++) {
      for (let j = -4; j <= 4; j++) {
        const c = new THREE.Group();
        for (const side of [-1, 1]) {
          const stroke = new THREE.Mesh(G.line, chevronMat);
          // From the back corner on its side to the point at the front.
          stroke.scale.set(0.18, 1, 1.06);
          stroke.position.set(side * 0.7, 0, -0.3);
          stroke.rotation.y = -side * 0.72;
          c.add(stroke);
        }
        c.position.set(i * TILT_STEP, 0.04, j * TILT_STEP);
        this.tilt.add(c);
      }
    }
    this.tilt.visible = false;
    add(this.tilt);
    this.heavyBallTex = canvasTexture(256, 128, (g, w, h) => {
      g.fillStyle = BALL_DARK;
      g.fillRect(0, 0, w, h);
      g.fillStyle = BALL_IVORY;
      for (const x of [w * 0.25, w * 0.75]) {
        g.beginPath();
        g.ellipse(x, h / 2, w * 0.09, h * 0.18, 0, 0, TAU);
        g.fill();
      }
    });

    for (const o of state.obstacles) this.addObstacle(o);

    // The Carom table's pockets: drawn once, at their own size; update() widens them and hides them on the lab.
    for (const p of pocketsOf(state)) {
      const g = new THREE.Group();
      const hole = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ map: this.pocketTex, fog: false }));
      hole.position.y = 0.02;
      const rim = new THREE.Mesh(new THREE.RingGeometry(1, 1 + POCKET_RIM_WIDTH / p.radius, 40).rotateX(-Math.PI / 2), toon(POCKET_RIM));
      rim.position.y = 0.03;
      g.add(hole, rim);
      g.position.set(p.x, 0, p.z);
      g.scale.setScalar(p.radius);
      add(g);
      this.pockets.push({ group: g, radius: p.radius });
    }

    for (let k = 0; k < 4; k++) {
      const a = TAU / 8 + (k * TAU) / 4;
      // On the first tier of the stands, across the chasm.
      const x = Math.cos(a) * (R + CHASM + 1.2);
      const z = Math.sin(a) * (R + CHASM + 1.2);
      const y = 1.4;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 2.4, 12), dark);
      ped.position.set(x, y + 1.2, z);
      ped.castShadow = true;
      add(ped);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.5, 0.5, 14), metal);
      bowl.position.set(x, y + 2.6, z);
      add(bowl);
      addInk(ped, ink, true);
      addInk(bowl, ink, true);
      const coal = new THREE.Mesh(G.circle, coalMat);
      coal.scale.setScalar(0.8);
      coal.position.set(x, y + 2.87, z);
      add(coal);
      const light = new THREE.PointLight(0xff8a3a, 120, 34, 1.8);
      light.position.set(x, y + 3.6, z);
      add(light);
      this.fires.push({ x, y: y + 2.9, z, rate: 46, size: 1.1 });
    }

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 0.18, 24), toon(PEDESTAL));
    pedestal.position.y = 0.09;
    pedestal.receiveShadow = true;
    // The orb's pedestal: none on the Carom table, which has no orb.
    this.pedestal.visible = !caromOn(state);
    addInk(pedestal, ink, true);
    const pr = new THREE.Mesh(G.ring, basic(ORB_LIGHT, 0.9));
    pr.scale.setScalar(0.85);
    pr.position.y = 0.19;
    this.pedestal.add(pedestal, pr);
    add(this.pedestal);

    // Until the model loads (or if it fails), a plain crystal stands in.
    const crystal = toon(0x8aa4ff);
    crystal.emissive.set(0x3a50ff);
    const placeholder = new THREE.Mesh(G.oct, crystal);
    placeholder.scale.set(0.6, 0.85, 0.6);
    placeholder.castShadow = true;
    // The objective is lined like a champion: it is something to fight over, not scenery.
    const orbInk = keep(inkMaterial());
    addInk(placeholder, orbInk, true);
    this.orbMats = [crystal];
    this.orb.add(placeholder);
    this.orb.position.set(0, ORB_HOVER, 0);
    this.orb.visible = false;
    add(this.orb);
    // Above the model, not inside it: so close, the light would bleach its own colours.
    this.orbLight.position.set(0, ORB_HOVER + ORB_SIZE * 0.8, 0);
    add(this.orbLight);
    void new GLTFLoader()
      .loadAsync(ORB_MODEL)
      .then((gltf) => {
        const model = gltf.scene;
        const mats: THREE.MeshToonMaterial[] = [];
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const m = toonFrom(mesh.material as THREE.Material);
          m.emissive.set(0xffffff);
          m.emissiveMap = m.map;
          mesh.material = m;
          mesh.castShadow = true;
          mats.push(m);
        });
        model.scale.setScalar(ORB_SIZE);
        addInk(model, orbInk, true);
        discard(this.orb, placeholder);
        this.orb.add(model);
        this.orbMats = mats;
      })
      .catch((err: unknown) => console.warn(`[world] ${ORB_MODEL} not loaded, using the placeholder`, err));
  }

  /** Builds the model of an obstacle: the arena's own at the start, a raised wall when it appears. */
  private addObstacle(o: Obstacle): ObstacleView {
    const { dark, metal, coalMat } = this;
    const g = new THREE.Group();
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.y = y;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      return m;
    };
    const view: ObstacleView = { group: g, rise: 0, hit: 0 };
    if (o.kind === "stone") {
      const k = o.radius / 1.3;
      const stone = toon(STONE_FRESH);
      view.mat = stone;
      part(new THREE.CylinderGeometry(1.65 * k, 1.75 * k, 0.45, 20), dark, 0.22);
      part(new THREE.CylinderGeometry(1.2 * k, 1.3 * k, 2.2, 20), stone, 1.55);
      part(new THREE.BoxGeometry(2.8 * k, 0.4, 2.8 * k), dark, 2.85);
      part(new THREE.CylinderGeometry(0.75 * k, 0.45 * k, 0.45, 14), metal, 3.27);
      const coal = new THREE.Mesh(G.circle, coalMat);
      coal.scale.setScalar(0.66 * k);
      coal.position.y = 3.52;
      g.add(coal);
      this.fires.push({ x: o.x, y: 3.55, z: o.z, rate: 34, size: 0.85, obstacle: o.id });
    } else if (o.kind === "wood") {
      const mat = toon(0xffffff, this.woodTex);
      const wall = part(G.box, mat, 0.65);
      wall.scale.set(o.halfWidth * 2, 1.3, o.halfDepth * 2);
      for (const sx of [-1, 1]) {
        const post = part(G.box, dark, 0.78);
        post.scale.set(0.32, 1.55, o.halfDepth * 2 + 0.16);
        post.position.x = sx * (o.halfWidth - 0.1);
      }
      const beam = part(G.box, dark, 1.0);
      beam.scale.set(o.halfWidth * 2, 0.16, o.halfDepth * 2 + 0.08);
      g.rotation.y = -o.rot;
      view.mat = mat;
    } else if (o.kind === "concrete") {
      // A cast slab on a footing, with a dark cap: reads as "solid, and you cannot see over it".
      const mat = toon(CONCRETE_FRESH);
      const trim = toon(CONCRETE_TRIM);
      const w = o.halfWidth * 2;
      const d = o.halfDepth * 2;
      const foot = part(G.box, trim, 0.2);
      foot.scale.set(w + 0.3, 0.4, d + 0.3);
      const slab = part(G.box, mat, CONCRETE_HEIGHT / 2);
      slab.scale.set(w, CONCRETE_HEIGHT, d);
      // The cap is the lit top a cel drawing shows brightest; dark trim is kept for the footing and the seams.
      const cap = part(G.box, toon(CONCRETE_CAP), CONCRETE_HEIGHT + 0.1);
      cap.scale.set(w + 0.2, 0.2, d + 0.2);
      // Pour joints: thin dark seams that break the slab into panels.
      const panels = Math.max(2, Math.round(w / 2));
      for (let i = 1; i < panels; i++) {
        const seam = part(G.box, trim, CONCRETE_HEIGHT / 2);
        seam.scale.set(0.06, CONCRETE_HEIGHT - 0.1, d + 0.04);
        seam.position.x = -w / 2 + (w / panels) * i;
        seam.userData.noInk = true;
      }
      g.rotation.y = -o.rot;
      view.mat = mat;
    } else if (o.kind === "wall") {
      // A slab of rough stone pushed up out of the floor: three blocks of uneven height.
      const mat = toon(WALL_FRESH);
      const n = 3;
      for (let i = 0; i < n; i++) {
        const h = WALL_HEIGHT * (i === 1 ? 1 : 0.86);
        const block = part(G.box, mat, h / 2);
        block.scale.set((o.halfWidth * 2) / n + 0.02, h, o.halfDepth * 2 + (i === 1 ? 0.1 : 0));
        block.position.x = (i - (n - 1) / 2) * ((o.halfWidth * 2) / n);
      }
      g.rotation.y = -o.rot;
      view.mat = mat;
      view.rise = WALL_RISE;
    } else if (o.kind === "furrow") {
      // A crack in the floor: a dark trench along its line, lips of moss-lit stone along both edges. Low: it reads as
      // something to walk round, not to hide behind.
      const trench = part(G.box, toon(0x14110d), 0.01);
      trench.scale.set(o.halfWidth * 2, 0.04, o.halfDepth * 2);
      trench.castShadow = false;
      for (const side of [-1, 1]) {
        const lip = part(G.box, glowing(0x8fc46b, 0x3f6b2a, 0.35), 0.06);
        lip.scale.set(o.halfWidth * 2, 0.12, 0.12);
        lip.position.z = side * (o.halfDepth + 0.04);
      }
      g.rotation.y = -o.rot;
    } else if (o.kind === "bumper") {
      // A squat drum with a bright rubber band: reads as "bounces", not as cover.
      const band = glowing(0xff5fa8, 0xd1407a, 0.5);
      part(new THREE.CylinderGeometry(o.radius * 1.05, o.radius * 1.15, 0.25, 24), metal, 0.12);
      part(new THREE.CylinderGeometry(o.radius, o.radius, 0.7, 24), band, 0.6);
      part(new THREE.CylinderGeometry(o.radius * 0.7, o.radius * 0.9, 0.18, 24), toon(0xfff0f7), 1.04);
      view.mat = band;
    } else if (o.kind === "spikes") {
      // A low iron-bound beam with spikes along both long faces.
      const mat = toon(SPIKES_FRESH.getHex());
      const beam = part(G.box, mat, 0.4);
      beam.scale.set(o.halfWidth * 2, 0.8, o.halfDepth * 2);
      const spike = toon(0xd6d9de);
      const cone = new THREE.ConeGeometry(0.12, 0.55, 8);
      const n = Math.max(2, Math.round(o.halfWidth * 2.4));
      for (let i = 0; i < n; i++) {
        const x = -o.halfWidth + ((i + 0.5) * o.halfWidth * 2) / n;
        for (const side of [-1, 1]) {
          for (const y of [0.25, 0.6]) {
            const m = part(cone, spike, y);
            m.position.set(x, y, side * (o.halfDepth + 0.22));
            m.rotation.x = (side * Math.PI) / 2;
          }
        }
        const top = part(cone, spike, 0.95);
        top.position.x = x;
      }
      g.rotation.y = -o.rot;
      view.mat = mat;
    } else if (o.kind === "ball") {
      const mat = toon(0xffffff, o.ball === "heavy" ? this.heavyBallTex : o.ball === "wild" ? this.wildBallTex : this.lightBallTex);
      if (o.ball === "wild") {
        mat.emissive.set(WILD_GLOW);
        mat.emissiveIntensity = 0.35;
      }
      const mesh = part(new THREE.SphereGeometry(o.radius, 24, 16), mat, o.radius);
      view.mat = mat;
      view.ball = { mesh, x: o.x, z: o.z };
    } else if (o.explosive) {
      // Powder barrel: red, banded, with a fuse on top that lights when it is broken.
      const mat = glowing(0xc0392b, 0xff5a1f, 0);
      part(new THREE.CylinderGeometry(o.radius * 0.8, o.radius * 0.8, 1.1, 18), mat, 0.55);
      for (const y of [0.2, 0.9]) part(new THREE.CylinderGeometry(o.radius * 0.83, o.radius * 0.83, 0.1, 18), metal, y);
      part(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), dark, 1.25);
      view.mat = mat;
    } else {
      const mat = toon(0xffffff, this.crateTex);
      const c = part(G.box, mat, 0.525);
      c.scale.set(o.radius * 1.6, 1.05, o.radius * 1.6);
      view.mat = mat;
    }
    addInk(g, this.ink, true);
    g.position.set(o.x, 0, o.z);
    this.group.add(g);
    this.obstacles.set(o.id, view);
    return view;
  }

  obstacleHit(id: number): void {
    const v = this.obstacles.get(id);
    if (v) v.hit = 0.15;
  }

  flashOrb(): void {
    this.orbFlash = 0.12;
  }

  /** `pos` gives the interpolated position of anything that moves (crates, and the unit that holds one). */
  update(state: MatchState, time: number, dt: number, pos: (o: { id: number; x: number; z: number }) => { x: number; z: number }): void {
    this.floor.update(state);
    this.lab.update(state, time);
    this.clock.update(state, time, dt);
    const standing = new Set(state.obstacles.filter((o) => o.alive).map((o) => o.id));
    for (const f of this.fires) {
      if (f.obstacle !== undefined && !standing.has(f.obstacle)) continue;
      const n = Math.floor(f.rate * dt + Math.random());
      if (n) this.particles.emit(f.x, f.y, f.z, { n, spd: 0.6, vy: 2.2, col: FIRE_A, col2: FIRE_B, life: 0.7, size: f.size, jit: 0.5, drag: 0.5 });
    }
    const present = new Set<number>();
    for (const o of state.obstacles) {
      present.add(o.id);
      // A wall raised since the last frame gets its model now.
      const v = this.obstacles.get(o.id) ?? this.addObstacle(o);
      // How much health is left, for what has any (crates, wooden barriers, raised walls); stone and concrete never wear.
      const k = o.maxHp > 0 ? Math.max(0, o.hp / o.maxHp) : 1;
      v.hit = Math.max(0, v.hit - dt);
      if (o.kind === "ball" && v.ball) {
        v.group.visible = o.alive;
        const p = pos(o);
        // Rolls without slipping: turned about the axis across its way by the distance over its radius.
        const dx = p.x - v.ball.x;
        const dz = p.z - v.ball.z;
        const d = Math.hypot(dx, dz);
        // A jump (a pot and a respawn, a correction online) is not rolled.
        if (d > 1e-5 && d < 2) v.ball.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dz / d, 0, -dx / d), d / o.radius));
        v.ball.x = p.x;
        v.ball.z = p.z;
        v.group.position.set(p.x, 0, p.z);
        // The wild ball burns brighter and sheds sparks the faster it goes.
        if (o.ball === "wild" && o.alive) {
          const speed = Math.hypot(o.vx, o.vz);
          if (v.mat) v.mat.emissiveIntensity = 0.35 + Math.min(1.2, speed / rules.carom.maxSpeed) + Math.sin(time * 12) * 0.08;
          if (speed > WILD_TRAIL && Math.random() < dt * speed * 3) this.particles.emit(p.x, o.radius, p.z, { spd: 0.6, vy: 0.6, col: rgb("#ffd36b"), col2: rgb("#c0392b"), life: 0.35, size: 0.3, jit: 0.2 });
        }
        continue;
      }
      if (o.kind === "crate") {
        v.group.visible = o.alive;
        if (!v.group.visible) continue;
        const p = pos(o);
        v.group.position.set(p.x, 0, p.z);
        v.group.rotation.y = o.spin;
        if (o.explosive) {
          // Lit: it flashes faster and faster until it goes.
          const lit = o.fuse >= 0;
          const urgency = lit ? 1 - o.fuse / rules.barrel.fuse : 0;
          if (v.mat) v.mat.emissiveIntensity = lit ? 0.4 + 0.8 * Math.max(0, Math.sin(time * (12 + 30 * urgency))) : 0;
          if (lit && Math.random() < dt * 30) this.particles.emit(p.x, 1.45, p.z, { spd: 1.2, vy: 1.5, col: FIRE_A, col2: FIRE_B, life: 0.3, size: 0.25 });
          continue;
        }
        v.mat?.color.copy(WOOD_FRESH).lerp(WOOD_WORN, (1 - k) * 0.8);
        continue;
      }
      v.group.visible = o.alive;
      if (!o.alive) continue;
      const wood = o.kind === "wood";
      if (o.kind === "bumper") {
        // Squashes for a moment when it kicks someone.
        v.group.scale.set(1 + v.hit, 1 - v.hit * 1.5, 1 + v.hit);
        v.group.position.set(o.x, 0, o.z);
        continue;
      }
      if (o.kind === "wall") v.mat?.color.copy(o.springy ? SPRING_FRESH : WALL_FRESH).lerp(WALL_WORN, 1 - k);
      // A wooden barrier darkens as it is chopped down (its texture is tinted by the material's colour).
      else if (wood) v.mat?.color.setScalar(1).lerp(WOOD_WORN, (1 - k) * 0.7);
      v.rise = Math.max(0, v.rise - dt);
      const shake = v.hit > 0 && dt > 0 ? (wood ? 0.06 : 0.035) : 0;
      // A raised wall comes up out of the floor.
      const sunk = o.kind === "wall" ? WALL_HEIGHT * (v.rise / WALL_RISE) : 0;
      v.group.position.set(o.x + rand(-shake, shake), -sunk, o.z + rand(-shake, shake));
    }
    // The tilted table: chevrons drifting downhill over the whole floor.
    const tilt = state.tilt;
    this.tilt.visible = !!tilt;
    if (tilt) {
      this.tiltPhase = (this.tiltPhase + dt * TILT_DRIFT) % TILT_STEP;
      const a = Math.atan2(tilt.x, tilt.z);
      this.tilt.rotation.y = a;
      this.tilt.position.set(tilt.x * this.tiltPhase, 0, tilt.z * this.tiltPhase);
      // Only over the felt: a chevron past the cushions would hang over the abyss.
      const shape = arenaShape(state);
      const co = Math.cos(a);
      const si = Math.sin(a);
      for (const c of this.tilt.children) {
        const wx = this.tilt.position.x + c.position.x * co + c.position.z * si;
        const wz = this.tilt.position.z - c.position.x * si + c.position.z * co;
        c.visible = wallDistance(shape, wx, wz).distance > TILT_CLEAR;
      }
    }
    // A feeder warns while a ball waits in it: its arrows pulse on the felt.
    this.feedWarn.forEach((w, i) => {
      w.visible = state.obstacles.some((o) => o.feeder === i && !o.alive);
      if (w.visible) w.children.forEach((c, k) => ((c as THREE.Mesh).visible = Math.floor(time * 10 - k) % 4 !== 0));
    });
    // The pockets widen once sudden death starts; the training range's lab has none.
    const defs = pocketsOf(state);
    this.pockets.forEach((pv, i) => {
      const def = defs[i];
      pv.group.visible = !!def;
      if (def) pv.group.scale.setScalar(pocketRadius(state, def));
    });
    // Walls that are gone (time up, broken, burst) take their models with them.
    for (const [id, v] of this.obstacles) {
      if (present.has(id)) continue;
      discard(this.group, v.group);
      this.obstacles.delete(id);
    }
    const orb = state.orb;
    this.orb.visible = orb.alive;
    this.orbFlash = Math.max(0, this.orbFlash - dt);
    if (orb.alive) {
      // It slides when shoved; drawn a step behind the sim so a 60 Hz position does not stutter on screen.
      const dx = orb.x - this.orb.position.x;
      const dz = orb.z - this.orb.position.z;
      const follow = Math.hypot(dx, dz) > ORB_SNAP ? 1 : Math.min(1, dt * ORB_FOLLOW);
      this.orb.position.x += dx * follow;
      this.orb.position.z += dz * follow;
      this.orbLight.position.x = this.orb.position.x;
      this.orbLight.position.z = this.orb.position.z;
      this.orb.rotation.y += dt * (1.3 + Math.hypot(orb.vx, orb.vz) * 0.8);
      this.orb.position.y = ORB_HOVER + Math.sin(time * 2) * 0.15;
      this.orbLight.intensity = 40 + Math.sin(time * 5) * 8;
      for (const m of this.orbMats) m.emissiveIntensity = ORB_GLOW + this.orbFlash * ORB_FLARE;
      if (Math.random() < dt * 10) {
        this.particles.emit(this.orb.position.x + rand(-0.6, 0.6), rand(0.8, 2.2), this.orb.position.z + rand(-0.6, 0.6), { spd: 0.3, vy: 0.8, col: rgb(ORB_SPARK_A), col2: rgb(ORB_SPARK_B), life: 0.6, size: 0.22 });
      }
    } else this.orbLight.intensity = 0;
  }
}
