// The arena: a slab floor on a column of rock (Floor.ts draws the paving and the wall), the stands across the chasm,
// pillars with braziers, plus the obstacles and the orb that the sim moves.

import * as THREE from "three";
import { gltfLoader } from "./gltf.ts";
import { abilityById, arena, rules, type ArenaShape } from "@smash/content";
import { arenaOutline, surfaceAt, wallReach, type MatchState, type Obstacle } from "@smash/sim";
import { arenaTexture, hash, lookOf, type Ambience, type ArenaLook } from "./arenaLook.ts";
import { FLOOR_DEPTH, Floor, type Ground } from "./Floor.ts";
import { roofSlopes } from "./kit/lowpoly.ts";
import { weld } from "./kit/StaticSet.ts";
import { QuayScene, awningStripes } from "./sets/Quay.ts";
import { MASONRY_TILE, buildAnvilWall, buildIceWall, masonryBox } from "./ArenaWalls.ts";
import { IRON_PLATE_MEAN, MASONRY_MEAN, crateFaces, laidInMetres, cylinderInMetres, planks, planksBox, timber, timberBox, underDrawing } from "./kit/drawn.ts";
import { buildGardenColumn } from "./GardenColumn.ts";
import { buildIvyWall } from "./IvyWall.ts";
import { buildHedge } from "./Hedge.ts";
import { buildStake } from "./StakeModel.ts";
import { barrelCopy, loadBarrel } from "./BarrelModel.ts";
import { LabView } from "./Lab.ts";
import { OrbClock } from "./OrbClock.ts";
import { PressWalls } from "./PressWalls.ts";
import { waterLevel } from "./Water.ts";
import { FLOOR_MARK_ORDER, G, ORB_DAIS, TAU, basic, canvasTexture, discard, keep, rand, rgb, type RGB } from "./gfx.ts";
import { edgeRing, soften } from "./telegraph.ts";
import type { Particles } from "./Particles.ts";
import { ENV_INK, addInk, inkMaterial, toon, toonFrom } from "./toon.ts";
import { isZoned } from "./zone.ts";
import { codeOn } from "./vfx/codeEffects.ts";
import { stoneBox, stoneMaterial } from "./vfx/earth.ts";
import { asset } from "../../asset.ts";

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
  /** Seconds since it appeared (a raised wall's cracks flare as it comes up). */
  age: number;
  /** Coming back up out of the floor at the start of a round (World.rebuild): seconds left, its wait included. */
  regrow: number;
  /** Its dust has been thrown up (when the rise begins, after its wait). */
  dusted: boolean;
  /** A powder barrel's blast on the floor while it burns: its reach, and a fill that grows as it burns down. */
  blast?: { group: THREE.Group; fill: THREE.Object3D };
  /** Where a powder barrel's fuse burns, from its foot, as it stands unturned (its model's fuse bends off its axis). */
  fuse?: THREE.Vector3;
}

// The arena's palette (docs/ART_STYLE.md §8): quiet, greyed stone and wood, so the champions' colours carry the scene.
const WOOD_FRESH = new THREE.Color(0xffffff);
const WOOD_WORN = new THREE.Color(0x5a4232);
/** A pillar's stone and trim where the look names none: the walls' masonry warmed to sandstone, dark timber. */
const PILLAR_MASONRY = 0xf6e2cc;
/**
 * Krom's raised walls: his stone texture (strata, a few cracks, moss at the foot) on plain blocks, a hint of his green
 * in the tint, the cracks glowing in the ability's colour. The tint darkens as the wall loses health.
 */
const WALL_FRESH = new THREE.Color(0xeef2e4);
const WALL_WORN = new THREE.Color(0x6a6a58);
/** The glow in a raised wall's cracks while it stands, the flare as it comes up, and how fast that flare dies (1/s). */
const WALL_GLOW = { rest: 0.22, flare: 1.5, decay: 5 };
const WALL_HEIGHT = 1.7;
/** The spiked beam: riveted iron (iron-plate), lifted toward the grey it was drawn flat in, so it reads on a dark floor. */
const SPIKES_FRESH = underDrawing(0x6a6d72, IRON_PLATE_MEAN);
const CONCRETE_FRESH = new THREE.Color(0x8c8780);
const CONCRETE_TRIM = 0x5a5650;
const CONCRETE_CAP = 0x9b968d;
/** The braziers' bowls. */
const IRON = 0x3a302a;
/** The iron plate's drawing covers this many meters each way. */
const IRON_TILE = 1.2;
const PEDESTAL = 0x9c8a72;
const PEDESTAL_RIM = 0x6e5c4a;
/** A market stall's awning: how high its eaves hang, how far its ridge rises above them, how deep it is. */
const STALL_EAVES = 1.7;
const STALL_RISE = 0.34;
const STALL_DEPTH = 1.7;
/** How deep a crate floating in a canal sits in its water (m): low, its top well out. */
const CRATE_DRAFT = 0.3;
/** A powder barrel's red. It has no health bar (rules.barrel): what shows is whether its fuse burns. */
const BARREL_RED = 0xc0392b;
/** What a burning barrel flashes, faster as it burns down. */
const BARREL_FLASH = 0xff5a1f;
/**
 * The model (BarrelModel.ts): its height, the fuse's tip included, about a champion's shoulder; its waist, a little
 * inside the obstacle's radius, as a crate is drawn; and how much of BARREL_FLASH its texture takes when lit (the
 * plain drum takes it whole), so the flashing barrel still shows its staves.
 */
const BARREL_MODEL = { height: 1.7, waist: 0.8, flash: 0.3 };
/** Its blast on the floor while it burns: no side's colour (the barrel takes none), the fire's. */
const BARREL_BLAST = { color: 0xff7a2b, base: 0.12, fill: 0.35, edge: 0.9 };
/** A lit powder barrel's fuse: fire-coloured in every arena, whatever its braziers burn. */
const FUSE_A = rgb("#ffb84d");
const FUSE_B = rgb("#bf1f05");
/** The white-hot heart of its flame, and the dim orange of the halo round it (additive: dim reads as a soft glow). */
const FUSE_CORE = rgb("#fff4c8");
const FUSE_HALO = rgb("#8a3a0c");
/**
 * The fuse's flame, seen across the arena: where it burns on the placeholder drum (m above its foot; the model's fuse
 * says its own, BarrelModel.ts), a white core, tongues of fire that
 * rise off it, a halo, sparks. Its rates (a second) and sizes grow from `calm` as it catches to `calm + grow` as it
 * goes; one steady flame, it does not flicker.
 */
const FUSE_FLAME = {
  y: 1.5,
  core: { rate: 40, size: 0.55, grow: 0.25, life: 0.2 },
  tongue: { rate: 60, grow: 40, size: 0.9, growSize: 0.5, life: 0.5, rise: 2.4 },
  halo: { rate: 18, size: 2.4, grow: 1, life: 0.3 },
  sparks: { rate: 14, grow: 24 },
};
/** What drifts over the arena (a look's `motes`): how many a second, and the box of air they are born in. */
const MOTE_RATE = { embers: 14, snow: 46 } as const;
const EMBER_A = rgb("#ffcf7a");
const EMBER_B = rgb("#c8320a");
const SNOW_A = rgb("#ffffff");
const SNOW_B = rgb("#cfe6f7");
const FROST_MIST = rgb("#16233c");
const CLEAR = rgb("#000000");
/** Taller than a champion: what stands behind it cannot be seen (fog of war). */
const CONCRETE_HEIGHT = 3;
/** Seconds a raised wall takes to come up out of the floor. */
const WALL_RISE = 0.2;
/** A stake is driven the last of this far into the floor over STAKE_DRIVE seconds as it lands; battered, its iron darkens to this. */
const STAKE_SINK = 0.35;
const STAKE_DRIVE = 0.08;
const STAKE_FRESH = new THREE.Color(0x34343a);
const STAKE_WORN = new THREE.Color(0x141416);
/**
 * A new round (World.rebuild): what was broken or moved in the last one comes back up out of the floor, the middle
 * first: `time` seconds to rise, each waiting up to `stagger` more by how far out it stands; `moved` meters off its
 * home count as moved; `sink` how far down it starts, by kind.
 */
const REBUILD = { time: 0.55, stagger: 0.45, moved: 0.3, sink: { crate: 1.25, wood: 1.35 } } as const;
const REBUILD_DUST: [RGB, RGB] = [rgb("#f2d18c"), rgb("#66482a")];
/** The orb's model (assets/props/orb.glb, built by tools/blender/prop_import.py one meter tall): a blue crystal in
 * rune rings. Scaled to about its hitbox's diameter, it hovers with its middle at ORB_HOVER. */
const ORB_MODEL = asset("/props/orb.glb");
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

/** A toon material that can glow (a bumper's band, a lit powder barrel). */
function glowing(color: THREE.ColorRepresentation, emissive: THREE.ColorRepresentation, intensity: number): THREE.MeshToonMaterial {
  // Read against the arena, not part of it: it keeps its colour when the stage is toned down.
  const m = toon(color, null, "thing", false);
  m.emissive.set(emissive);
  m.emissiveIntensity = intensity;
  return m;
}

/** Rock wall of the abyss: dark at the top, lit from far below. */
function abyssWallTexture(tones: Ambience["abyssWall"]): THREE.CanvasTexture {
  return canvasTexture(128, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, tones[0]);
    grd.addColorStop(0.6, tones[1]);
    grd.addColorStop(0.88, tones[2]);
    grd.addColorStop(1, tones[3]);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,.18)" : "rgba(255,170,110,.05)";
      g.fillRect(Math.random() * w, Math.random() * h, rand(2, 7), rand(10, 60));
    }
  });
}

/** What is at the bottom: a dark crust with glowing veins. */
function abyssFloorTexture(tones: Ambience["abyssFloor"]): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g, S) => {
    const m = S / 2;
    const grd = g.createRadialGradient(m, m, 0, m, m, m);
    grd.addColorStop(0, tones[0]);
    grd.addColorStop(0.5, tones[1]);
    grd.addColorStop(1, tones[2]);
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

/** Metres inside the void's drawn edge at which what it cannot eat (not toon) is hidden, and a fire goes out. */
const VOID_HIDE = 0.45;

export class World {
  readonly group = new THREE.Group();
  /** What the arena stands on: the painted floor and its wall, or a scene of the look's own. */
  private readonly floor: Ground;
  private readonly lab: LabView;
  private readonly fires: Fire[] = [];
  private readonly obstacles = new Map<number, ObstacleView>();
  /** Posts, beams and the braziers' pedestals: dark timber (kit/drawn.ts). */
  private readonly dark = keep(timber());
  /** Brazier bowls, a bumper's base, a drum's hoops: iron plate (kit/drawn.ts). */
  private readonly metal = keep(toon(underDrawing(IRON, IRON_PLATE_MEAN), arenaTexture("iron-plate", THREE.RepeatWrapping)));
  /** A brazier's coals: lit in the constructor to the colour of this arena's fire. */
  private readonly coalMat = keep(basic(0xff6a1c));
  /** The arena's outline (ART_STYLE §8). */
  private readonly ink = keep(inkMaterial(ENV_INK));
  private awningTex: THREE.Texture | null = null;
  /** Leave room for combat effects on lower-powered devices. */
  economy = false;
  /** How this arena dresses what stands in it (arenaLook.ts). */
  private readonly look: ArenaLook;
  /** Fire in this arena's braziers, hot to cool. */
  private readonly fireA: RGB;
  private readonly fireB: RGB;
  /** How far out the arena reaches: the air its motes drift in. */
  private readonly reach: number;
  /** The Press's moving walls (null on an arena whose walls stand). */
  private readonly press: PressWalls | null;
  private readonly orb = new THREE.Group();
  /** Lit by `flashOrb`: the model's materials once it has loaded, the placeholder's until then. */
  private orbMats: THREE.MeshToonMaterial[] = [];
  private readonly orbLight = new THREE.PointLight(ORB_LIGHT, 0, 14, 1.6);
  private readonly pedestal = new THREE.Group();
  private readonly clock = new OrbClock();
  private orbFlash = 0;
  /** Sudden death's void as drawn, and what is not toon that it hides (setVoid). */
  private voidR = Infinity;
  private voidables: { o: THREE.Object3D; r: number; hid: boolean }[] | null = null;
  /** Barrels drawn as drums while their model loads (barrelsArrived). */
  private readonly plainBarrels: { view: ObstacleView; radius: number }[] = [];
  /** Settles once the barrel's model is in, or has failed to come: the match waits for it (GameView.prepare). */
  readonly ready: Promise<void>;

  /** `turned`: the view is turned for team 1 (turnedView.ts), the camera on the −z side. */
  constructor(state: MatchState, private readonly particles: Particles, turned = false) {
    const shape = arenaOutline(state);
    // Everything round the arena stands back from its furthest point: a polygon's corners.
    const R = wallReach(shape);
    const add = (m: THREE.Object3D) => this.group.add(m);
    this.look = lookOf(state);
    const air = this.look.ambience;
    this.fireA = rgb(air.fire[0]);
    this.fireB = rgb(air.fire[1]);
    this.coalMat.color.set(air.coals);
    this.reach = R;
    const scene = this.look.scene;
    this.floor = scene === "quay" ? new QuayScene(state) : new Floor(state);
    this.lab = new LabView(state, particles, turned);

    add(this.floor.group);
    add(this.lab.group);
    this.press = PressWalls.of(state);
    if (this.press) add(this.press.group);
    add(this.clock.mesh);

    // A look's own scene brings its surroundings with it; the others stand over the chasm, the stands across it.
    if (!scene) this.surround(shape, R, air);

    const { dark, metal, coalMat, ink } = this;
    for (const o of state.obstacles) this.addObstacle(o);
    this.ready = loadBarrel().then(() => this.barrelsArrived());

    // The wall's own braziers burn too (a forged wall has one on every corner).
    for (const b of this.floor.braziers) this.fires.push({ x: b.x, y: b.y, z: b.z, rate: 30, size: 0.95 });

    // The orb's plate: a disc of stone flush with the floor, a darker rim round it, a ring of the orb's light on it.
    // It lies in the floor's own plane and wins it by a hair of depth (as the Mill Quay's dais does, which it beats by
    // a hair more): anything raised here would cover the telegraphs and effects drawn over the floor (0.005 m and up).
    // Only a constant offset: one scaled by the slope (polygonOffsetFactor) comes to more than a centimeter at this
    // camera's tilt, and would cover the telegraphs as the old raised drum did.
    const flush = <M extends THREE.Material>(m: M, units: number): M => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: units });
    const plate = new THREE.Mesh(new THREE.CircleGeometry(ORB_DAIS.radius - ORB_DAIS.rim, 48).rotateX(-Math.PI / 2), flush(toon(PEDESTAL), -4));
    plate.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.RingGeometry(ORB_DAIS.radius - ORB_DAIS.rim, ORB_DAIS.radius, 48).rotateX(-Math.PI / 2), flush(toon(PEDESTAL_RIM), -4));
    rim.receiveShadow = true;
    const pr = new THREE.Mesh(G.ring, flush(basic(ORB_LIGHT, 0.9), -8));
    pr.scale.setScalar(0.85);
    // Over the fog, under the telegraphs (it writes no depth, so they are never hidden by it).
    pr.renderOrder = FLOOR_MARK_ORDER;
    this.pedestal.add(plate, rim, pr);
    this.pedestal.position.set(ORB_DAIS.x, 0, ORB_DAIS.z);
    add(this.pedestal);

    // Until the model loads (or if it fails), a plain crystal stands in.
    const crystal = toon(0x8aa4ff, null, "thing", false);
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
    void gltfLoader()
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

  /**
   * What is round an arena that has no scene of its own: the chasm (the arena is the top of a column of rock), the
   * stands across it, and a brazier on each of the stands' four corners.
   */
  private surround(shape: ArenaShape, R: number, air: Ambience): void {
    const add = (m: THREE.Object3D) => this.group.add(m);
    const { dark, metal, coalMat, ink } = this;
    // Unlit and unfogged, so the glow far below shows.
    const rock = (side: THREE.Side) => new THREE.MeshBasicMaterial({ map: abyssWallTexture(air.abyssWall), side, fog: false });
    // Under a polygonal arena the column has its sides (a cylinder's segments put corners at thetaStart + k·TAU/n).
    const shaftSides = shape.kind === "circle" ? 72 : shape.kind === "polygon" ? shape.sides : 4;
    const shaftStart = shape.kind === "circle" ? 0 : Math.PI / shaftSides;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.1, R * 0.82, ABYSS_DEPTH, shaftSides, 1, true, shaftStart), rock(THREE.DoubleSide));
    shaft.position.y = -FLOOR_DEPTH - ABYSS_DEPTH / 2;
    add(shaft);
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(R + CHASM, R + CHASM, ABYSS_DEPTH, 80, 1, true), rock(THREE.BackSide));
    cliff.position.y = -ABYSS_DEPTH / 2;
    add(cliff);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(R + CHASM, 64), new THREE.MeshBasicMaterial({ map: abyssFloorTexture(air.abyssFloor), fog: false }));
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = -ABYSS_DEPTH;
    add(bottom);

    // Background: cel-shaded like the rest, but unlined, so it sits behind the arena. Each tier is the walls'
    // masonry laid in meters, tinted to its tone.
    air.stands.forEach((col, i) => {
      const r = R + CHASM + i * 3.2;
      const h = 1.4 + i * 1.5;
      const masonry = arenaTexture("masonry", THREE.RepeatWrapping);
      const face = toon(underDrawing(col, MASONRY_MEAN), masonry);
      face.side = THREE.DoubleSide;
      const wall = new THREE.Mesh(cylinderInMetres(new THREE.CylinderGeometry(r, r, h, 80, 1, true), MASONRY_TILE), face);
      wall.position.y = h / 2;
      add(wall);
      const top = new THREE.Mesh(laidInMetres(new THREE.RingGeometry(r, r + 3.2, 80), MASONRY_TILE), toon(underDrawing(col, MASONRY_MEAN), masonry));
      top.rotation.x = -Math.PI / 2;
      top.position.y = h;
      add(top);
    });

    for (let k = 0; k < 4; k++) {
      const a = TAU / 8 + (k * TAU) / 4;
      // On the first tier of the stands, across the chasm.
      const x = Math.cos(a) * (R + CHASM + 1.2);
      const z = Math.sin(a) * (R + CHASM + 1.2);
      const y = 1.4;
      const ped = new THREE.Mesh(cylinderInMetres(new THREE.CylinderGeometry(0.5, 0.65, 2.4, 12), 1.1), dark);
      ped.position.set(x, y + 1.2, z);
      ped.castShadow = true;
      add(ped);
      const bowl = new THREE.Mesh(cylinderInMetres(new THREE.CylinderGeometry(0.9, 0.5, 0.5, 14), IRON_TILE), metal);
      bowl.position.set(x, y + 2.6, z);
      add(bowl);
      addInk(ped, ink, true);
      addInk(bowl, ink, true);
      const coal = new THREE.Mesh(G.circle, coalMat);
      coal.scale.setScalar(0.8);
      coal.position.set(x, y + 2.87, z);
      add(coal);
      const light = new THREE.PointLight(air.fireLight, 120, 34, 1.8);
      light.position.set(x, y + 3.6, z);
      add(light);
      this.fires.push({ x, y: y + 2.9, z, rate: 46, size: 1.1 });
    }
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
    const view: ObstacleView = { group: g, rise: 0, hit: 0, age: 0, regrow: 0, dusted: true };
    if ((o.kind === "concrete" || o.kind === "stone") && this.look.walls === "scene") {
      // The scene drew it (a gate's wall, a building, a statue): nothing to build here.
    } else if (o.kind === "stone" && this.look.walls === "ivy") {
      // The garden's column: the walls' own masonry, an urn of ivy on top instead of a brazier.
      view.mat = buildGardenColumn(g, o.radius, hash(o.x * 1.7 + o.z * 3.1) * 100);
    } else if (o.kind === "stone") {
      const k = o.radius / 1.3;
      // Its shaft: the look's walls' stone (basalt bound in iron where it names a pillar), laid in meters; its plinth
      // and beam riveted iron, or dark timber.
      const pillar = this.look.pillar;
      const stone = pillar ? toon(0xffffff, arenaTexture("basalt", THREE.RepeatWrapping)) : toon(PILLAR_MASONRY, arenaTexture("masonry", THREE.RepeatWrapping));
      const trim = pillar ? toon(underDrawing(pillar.trim, IRON_PLATE_MEAN), arenaTexture("iron-plate", THREE.RepeatWrapping)) : dark;
      view.mat = stone;
      part(cylinderInMetres(new THREE.CylinderGeometry(1.65 * k, 1.75 * k, 0.45, 20), MASONRY_TILE), trim, 0.22);
      part(cylinderInMetres(new THREE.CylinderGeometry(1.2 * k, 1.3 * k, 2.2, 20), MASONRY_TILE), stone, 1.55);
      part(pillar ? masonryBox(2.8 * k, 0.4, 2.8 * k) : timberBox(2.8 * k, 0.4, 2.8 * k, "x"), trim, 2.85);
      part(cylinderInMetres(new THREE.CylinderGeometry(0.75 * k, 0.45 * k, 0.45, 14), IRON_TILE), metal, 3.27);
      const coal = new THREE.Mesh(G.circle, coalMat);
      coal.scale.setScalar(0.66 * k);
      coal.position.y = 3.52;
      g.add(coal);
      this.fires.push({ x: o.x, y: 3.55, z: o.z, rate: 34, size: 0.85, obstacle: o.id });
    } else if (o.kind === "wood" && this.look.stalls) {
      // A market stall: a plank counter between four posts, a striped awning over it. The awning is what darkens as
      // the stall is chopped down: from above it is most of what shows.
      const w = o.halfWidth * 2;
      const d = o.halfDepth * 2;
      part(planksBox(w, 1.0, d), planks(), 0.5);
      const postGeometry = timberBox(0.14, STALL_EAVES, 0.14, "y");
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = part(postGeometry, dark, STALL_EAVES / 2);
          post.position.set(sx * (w / 2 - 0.07), STALL_EAVES / 2, sz * (STALL_DEPTH / 2 - 0.12));
        }
      }
      const awning = toon(0xffffff, (this.awningTex ??= awningStripes()));
      awning.side = THREE.DoubleSide;
      const canopy = part(roofSlopes(w + 0.5, STALL_DEPTH, STALL_RISE, "x", 1.1), awning, STALL_EAVES);
      canopy.userData.noInk = true;
      g.rotation.y = -o.rot;
      view.mat = awning;
    } else if (o.kind === "wood") {
      // Boards between two posts, a beam across their middle. The boards are what darkens as it is chopped down.
      const mat = planks();
      part(planksBox(o.halfWidth * 2, 1.3, o.halfDepth * 2), mat, 0.65);
      const postGeometry = timberBox(0.32, 1.55, o.halfDepth * 2 + 0.16, "y");
      for (const sx of [-1, 1]) {
        const post = part(postGeometry, dark, 0.78);
        post.position.x = sx * (o.halfWidth - 0.1);
      }
      part(timberBox(o.halfWidth * 2, 0.16, o.halfDepth * 2 + 0.08, "x"), dark, 1.0);
      g.rotation.y = -o.rot;
      view.mat = mat;
    } else if (o.kind === "concrete" && this.look.walls !== "slab") {
      // The look's own wall; each one dressed its own way, by where it stands.
      const w = o.halfWidth * 2;
      const d = o.halfDepth * 2;
      const seed = hash(o.x * 1.7 + o.z * 3.1) * 100;
      if (this.look.walls === "ivy") view.mat = buildIvyWall(g, w, d, CONCRETE_HEIGHT, seed);
      else if (this.look.walls === "anvil") view.mat = buildAnvilWall(g, w, d, CONCRETE_HEIGHT);
      else view.mat = buildIceWall(g, w, d, CONCRETE_HEIGHT, seed);
      g.rotation.y = -o.rot;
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
      // A slab of rough stone pushed up out of the floor: three blocks of uneven height. The roughness is in the
      // texture, not the geometry: plain boxes with UVs in metres (vfx/earth.ts).
      const mat = stoneMaterial(WALL_FRESH, abilityById(o.source)?.color ?? 0x8fc46b, WALL_GLOW.rest + WALL_GLOW.flare);
      const n = 3;
      for (let i = 0; i < n; i++) {
        const h = WALL_HEIGHT * (i === 1 ? 1 : 0.86);
        const block = part(stoneBox((o.halfWidth * 2) / n + 0.02, h, o.halfDepth * 2 + (i === 1 ? 0.1 : 0)), mat, 0);
        block.position.x = (i - (n - 1) / 2) * ((o.halfWidth * 2) / n);
      }
      g.rotation.y = -o.rot;
      view.mat = mat;
      view.rise = WALL_RISE;
    } else if (o.kind === "furrow" && codeOn(abilityById(o.source)?.vfx?.code, "fault")) {
      // Drawn by its fault line's code effect (vfx/FaultLine.ts): a trench with his light on its floor. No model.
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
    } else if (o.kind === "stake") {
      // An iron post driven into the floor (StakeModel.ts): its last few centimetres go in as it lands.
      const stake = buildStake();
      g.add(stake.group);
      view.mat = stake.iron;
      view.rise = STAKE_DRIVE;
    } else if (o.kind === "bumper") {
      // A squat drum with a bright rubber band: reads as "bounces", not as cover.
      const band = glowing(0xff5fa8, 0xd1407a, 0.5);
      part(cylinderInMetres(new THREE.CylinderGeometry(o.radius * 1.05, o.radius * 1.15, 0.25, 24), IRON_TILE), metal, 0.12);
      part(new THREE.CylinderGeometry(o.radius, o.radius, 0.7, 24), band, 0.6);
      part(new THREE.CylinderGeometry(o.radius * 0.7, o.radius * 0.9, 0.18, 24), toon(0xfff0f7), 1.04);
      view.mat = band;
    } else if (o.kind === "spikes") {
      // A low iron-bound beam with spikes along both long faces.
      const mat = toon(SPIKES_FRESH, arenaTexture("iron-plate", THREE.RepeatWrapping));
      part(masonryBox(o.halfWidth * 2, 0.8, o.halfDepth * 2), mat, 0.4);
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
    } else if (o.kind === "hedge") {
      view.mat = buildHedge(g, o.halfWidth * 2, o.halfDepth * 2);
      g.rotation.y = -o.rot;
    } else if (o.explosive) {
      // Powder barrel: its model (BarrelModel.ts), or until it has loaded a red banded drum with a fuse on top.
      if (!this.dressBarrel(g, view, o.radius)) {
        const mat = glowing(BARREL_RED, BARREL_FLASH, 0);
        part(new THREE.CylinderGeometry(o.radius * 0.8, o.radius * 0.8, 1.1, 18), mat, 0.55);
        for (const y of [0.2, 0.9]) part(cylinderInMetres(new THREE.CylinderGeometry(o.radius * 0.83, o.radius * 0.83, 0.1, 18), IRON_TILE), metal, y);
        part(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), dark, 1.25);
        view.mat = mat;
        view.fuse = new THREE.Vector3(0, FUSE_FLAME.y, 0);
        this.plainBarrels.push({ view, radius: o.radius });
      }
      view.blast = this.blastMark();
    } else {
      // A crate: the drawing of one face whole on each of its sides.
      const mat = crateFaces();
      const c = part(G.box, mat, 0.525);
      c.scale.set(o.radius * 1.6, 1.05, o.radius * 1.6);
      view.mat = mat;
    }
    // What never breaks or changes is welded into a few meshes: a wall of thirteen parts and forty cards of ivy
    // would otherwise be drawn part by part, three times over (colour, outline, shadow).
    if (o.kind === "stone" || o.kind === "concrete" || o.kind === "spikes" || o.kind === "hedge") {
      weld(g);
      view.mat = undefined;
    }
    addInk(g, this.ink, true);
    g.position.set(o.x, 0, o.z);
    this.group.add(g);
    this.obstacles.set(o.id, view);
    return view;
  }

  /**
   * A powder barrel's blast drawn on the floor while it burns, as a delayed area is (Fx.makeGround): its reach, faint,
   * a fill that grows out to the edge as it burns down. Built with the barrel, shown only while it burns.
   */
  private blastMark(): { group: THREE.Group; fill: THREE.Object3D } {
    const { radius } = rules.barrel;
    const c = BARREL_BLAST;
    const group = new THREE.Group();
    const base = new THREE.Mesh(G.circle, basic(c.color, c.base));
    base.scale.setScalar(radius);
    const fill = new THREE.Mesh(G.circle, basic(c.color, c.fill, true));
    fill.position.y = 0.006;
    const edge = new THREE.Mesh(edgeRing(radius), basic(c.color, c.edge));
    edge.scale.setScalar(radius);
    edge.position.y = 0.012;
    group.add(base, fill, edge);
    soften(group);
    group.visible = false;
    this.group.add(group);
    return { group, fill };
  }

  /** Puts the barrel's model in `g`, if it has loaded: false while it has not. */
  private dressBarrel(g: THREE.Group, view: ObstacleView, radius: number): boolean {
    const m = BARREL_MODEL;
    const copy = barrelCopy(m.height, radius * m.waist);
    if (!copy) return false;
    copy.mat.emissive.set(BARREL_FLASH).multiplyScalar(m.flash);
    copy.mat.emissiveIntensity = 0;
    g.add(copy.model);
    view.mat = copy.mat;
    view.fuse = copy.fuse;
    return true;
  }

  /** The model has come: the barrels built before it trade their drums for it (if it failed, they keep them). */
  private barrelsArrived(): void {
    for (const { view, radius } of this.plainBarrels.splice(0)) {
      const g = view.group;
      const drum = [...g.children];
      if (!this.dressBarrel(g, view, radius)) return;
      for (const child of drum) discard(g, child);
      addInk(g, this.ink, true);
    }
  }

  /** A burning barrel's fuse (FUSE_FLAME) at (x, y, z): bigger and busier as it burns down (`urgency` 0..1). */
  private fuseFlame(x: number, y: number, z: number, urgency: number, dt: number): void {
    if (dt <= 0) return;
    const f = FUSE_FLAME;
    const count = (rate: number) => Math.floor(rate * dt + Math.random());
    const { core, tongue, halo, sparks } = f;
    let n = count(halo.rate);
    if (n) this.particles.emit(x, y, z, { n, vy: 0.3, col: FUSE_HALO, life: halo.life, size: halo.size + halo.grow * urgency, size1: halo.size });
    n = count(tongue.rate + tongue.grow * urgency);
    if (n) this.particles.emit(x, y, z, { n, spd: 0.5, vy: tongue.rise, jit: 0.15, drag: 1, col: FUSE_A, col2: FUSE_B, life: tongue.life, size: tongue.size + tongue.growSize * urgency });
    n = count(core.rate);
    if (n) this.particles.emit(x, y - 0.05, z, { n, vy: 0.8, jit: 0.06, col: FUSE_CORE, col2: FUSE_A, life: core.life, size: core.size + core.grow * urgency, size1: core.size * 0.5 });
    n = count(sparks.rate + sparks.grow * urgency);
    if (n) this.particles.emit(x, y, z, { n, spd: 2.6, vy: 2.8, up: 0.6, grav: 6, col: FUSE_CORE, col2: FUSE_A, life: 0.45, size: 0.14 });
  }

  /** The look's motes: embers rising off a foundry's floor, snow coming down on a frozen one. */
  private drift(dt: number): void {
    const motes = this.look.motes;
    if (!motes || this.economy || this.particles.crowded) return;
    const n = Math.floor(MOTE_RATE[motes] * dt + Math.random());
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * (this.reach + 3);
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      if (r > this.voidR - VOID_HIDE) continue;
      if (motes === "embers") this.particles.emit(x, rand(0.1, 0.6), z, { spd: 0.25, vy: rand(0.7, 1.5), col: EMBER_A, col2: EMBER_B, life: rand(1.6, 2.8), size: rand(0.1, 0.18), drag: 0.15 });
      else this.particles.emit(x, rand(5, 9), z, { spd: 0.5, vy: -rand(1.6, 2.6), col: SNOW_A, col2: SNOW_B, life: rand(2.4, 3.4), size: rand(0.1, 0.2), drag: 0.05 });
    }
  }

  /**
   * The round starts again (the sim has put every obstacle back already): what was broken or moved in the last round
   * comes back up out of the floor, the middle first (REBUILD). Presentation only.
   */
  rebuild(state: MatchState): void {
    for (const o of state.obstacles) {
      if (o.kind !== "crate" && o.kind !== "wood") continue;
      const v = this.obstacles.get(o.id);
      if (!v) continue;
      const moved = Math.hypot(v.group.position.x - o.homeX, v.group.position.z - o.homeZ) > REBUILD.moved;
      if (v.group.visible && !moved) continue;
      v.regrow = REBUILD.time + REBUILD.stagger * Math.min(1, Math.hypot(o.homeX, o.homeZ) / this.reach);
      v.dusted = false;
    }
  }

  /** How far under the floor an obstacle coming back up still is (0 once it stands); throws up its dust as it starts. */
  private regrowth(v: ObstacleView, o: Obstacle, dt: number): number {
    if (v.regrow <= 0) return 0;
    v.regrow = Math.max(0, v.regrow - dt);
    const k = Math.min(1, v.regrow / REBUILD.time);
    if (!v.dusted && v.regrow < REBUILD.time) {
      v.dusted = true;
      const r = o.kind === "crate" ? o.radius : 1;
      this.particles.emit(o.homeX, 0.15, o.homeZ, { n: 14, spd: 1.8, up: 0.5, col: REBUILD_DUST[0], col2: REBUILD_DUST[1], life: 0.5, size: 0.45, drag: 3, grav: 3, jit: r });
    }
    // Fast out of the floor, settling at the top.
    return (o.kind === "crate" ? REBUILD.sink.crate : REBUILD.sink.wood) * k * k;
  }

  /** Something went through a portal of the layout on (LabView.passage); false when no pair of it stands there. */
  portalPassage(state: MatchState, from: { x: number; z: number }, to: { x: number; z: number }, ox: number, oz: number, dx: number, dz: number, small: boolean): boolean {
    return this.lab.passage(state, from, to, ox, oz, dx, dz, small);
  }

  obstacleHit(id: number): void {
    const v = this.obstacles.get(id);
    if (v) v.hit = 0.15;
  }

  flashOrb(): void {
    this.orbFlash = 0.12;
  }

  /**
   * Sudden death's void as drawn (Hazards.voidDrawn; Infinity when there is none). The toon patch eats what is toon
   * (zone.ts); what is not (a lantern's glow, a brazier's coals, a sprite) is hidden here once the void is past all of
   * it, and a fire there goes out. What to hide is found the first time the void comes, when every model is in.
   */
  setVoid(r: number): void {
    this.voidR = r;
    if (r === Infinity && !this.voidables) return;
    this.voidables ??= this.findVoidables();
    for (const v of this.voidables) {
      const out = v.r > r - VOID_HIDE;
      if (out === v.hid) continue;
      v.hid = out;
      v.o.visible = !out;
    }
  }

  private findVoidables(): { o: THREE.Object3D; r: number; hid: boolean }[] {
    const found: { o: THREE.Object3D; r: number; hid: boolean }[] = [];
    const sphere = new THREE.Sphere();
    this.group.updateMatrixWorld(true);
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!(mesh.isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints)) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.some((m) => isZoned(m))) return;
      if ((o as THREE.InstancedMesh).isInstancedMesh) {
        const inst = o as THREE.InstancedMesh;
        inst.computeBoundingSphere();
        sphere.copy(inst.boundingSphere!);
      } else if ((o as THREE.Sprite).isSprite) {
        sphere.set(new THREE.Vector3(), 0.5);
      } else {
        mesh.geometry.computeBoundingSphere();
        sphere.copy(mesh.geometry.boundingSphere!);
      }
      sphere.applyMatrix4(o.matrixWorld);
      found.push({ o, r: Math.hypot(sphere.center.x, sphere.center.z) - sphere.radius, hid: false });
    });
    return found;
  }

  /** `pos` gives the interpolated position of anything that moves (crates, and the unit that holds one). */
  update(state: MatchState, time: number, dt: number, pos: (o: { id: number; x: number; z: number }) => { x: number; z: number }): void {
    this.floor.update(state, time);
    this.lab.update(state, time, dt);
    this.press?.update(state, this.particles);
    this.clock.update(state, time, dt);
    this.drift(dt);
    const standing = new Set(state.obstacles.filter((o) => o.alive).map((o) => o.id));
    for (const f of this.fires) {
      if (f.obstacle !== undefined && !standing.has(f.obstacle)) continue;
      if (Math.hypot(f.x, f.z) > this.voidR - VOID_HIDE) continue;
      const n = Math.floor(f.rate * (this.particles.crowded ? 0.3 : 1) * dt + Math.random());
      if (n) this.particles.emit(f.x, f.y, f.z, { n, spd: 0.6, vy: 2.2, col: this.fireA, col2: this.fireB, life: 0.7, size: f.size, jit: 0.5, drag: 0.5 });
    }
    const present = new Set<number>();
    for (const o of state.obstacles) {
      present.add(o.id);
      // A few low wisps by the frozen walls. Very dim additive points leave the floor visible.
      if (!this.economy && this.look.walls === "ice" && o.kind === "concrete" && o.alive && !this.particles.crowded && dt > 0 && Math.random() < 3 * dt) {
        const along = rand(-o.halfWidth, o.halfWidth);
        const side = Math.random() < 0.5 ? -0.68 : 0.68;
        const x = o.x + along * Math.cos(o.rot) - side * Math.sin(o.rot);
        const z = o.z + along * Math.sin(o.rot) + side * Math.cos(o.rot);
        if (Math.hypot(x, z) < this.voidR - VOID_HIDE) {
          this.particles.emit(x, 0.18, z, { spd: 0.22, vy: 0.17, col: FROST_MIST, col2: CLEAR, size: 0.45, size1: 2.2, life: 1.6 });
        }
      }
      // A wall raised since the last frame gets its model now.
      const v = this.obstacles.get(o.id) ?? this.addObstacle(o);
      // How much health is left, for what has any (crates, wooden barriers, raised walls); stone and concrete never wear.
      const k = o.maxHp > 0 ? Math.max(0, o.hp / o.maxHp) : 1;
      v.hit = Math.max(0, v.hit - dt);
      if (o.kind === "crate") {
        v.group.visible = o.alive;
        if (v.blast) v.blast.group.visible = o.alive && o.lit;
        if (!v.group.visible) continue;
        const p = pos(o);
        // In a canal it floats, low in the water.
        const depth = surfaceAt(state, p.x, p.z).depth ?? 0;
        v.group.position.set(p.x, (depth > 0 ? waterLevel(depth) - CRATE_DRAFT : 0) - this.regrowth(v, o, dt), p.z);
        v.group.rotation.y = o.spin;
        if (o.explosive) {
          const cfg = rules.barrel;
          // Lit: it flashes faster and faster as its health burns away, its fuse flames, and its blast fills on the floor.
          const urgency = o.lit ? Math.min(1, Math.max(0, 1 - o.hp / cfg.lightAt)) : 0;
          if (v.mat) v.mat.emissiveIntensity = o.lit ? 0.4 + 0.8 * Math.max(0, Math.sin(time * (12 + 30 * urgency))) : 0;
          // On the fuse's tip, turned with the barrel. (Afloat in a canal, its fuse rides as low as it does.)
          if (o.lit && v.fuse) {
            const { x, y, z } = v.fuse;
            const c = Math.cos(o.spin), s = Math.sin(o.spin);
            this.fuseFlame(p.x + x * c + z * s, v.group.position.y + y, p.z - x * s + z * c, urgency, dt);
          }
          if (v.blast && o.lit) {
            v.blast.group.position.set(p.x, 0.03, p.z);
            v.blast.fill.scale.setScalar(Math.max(0.01, cfg.radius * urgency));
          }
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
      v.age += dt;
      if (o.kind === "stake") {
        v.rise = Math.max(0, v.rise - dt);
        v.mat?.color.copy(STAKE_FRESH).lerp(STAKE_WORN, 1 - k);
        // A blow rings it: a shiver at the top, not a slide along the floor.
        v.group.rotation.set(v.hit > 0 ? rand(-0.03, 0.03) : 0, 0, v.hit > 0 ? rand(-0.03, 0.03) : 0);
        v.group.position.set(o.x, STAKE_SINK * (v.rise / STAKE_DRIVE), o.z);
        continue;
      }
      if (o.kind === "wall" && v.mat) {
        v.mat.color.copy(WALL_FRESH).lerp(WALL_WORN, 1 - k);
        v.mat.emissiveIntensity = WALL_GLOW.rest + WALL_GLOW.flare * Math.exp(-v.age * WALL_GLOW.decay);
      }
      // A wooden barrier darkens as it is chopped down (its texture is tinted by the material's colour).
      else if (wood) v.mat?.color.setScalar(1).lerp(WOOD_WORN, (1 - k) * 0.7);
      v.rise = Math.max(0, v.rise - dt);
      const shake = v.hit > 0 && dt > 0 ? (wood ? 0.06 : 0.035) : 0;
      // A raised wall comes up out of the floor.
      const sunk = o.kind === "wall" ? WALL_HEIGHT * (v.rise / WALL_RISE) : wood ? this.regrowth(v, o, dt) : 0;
      v.group.position.set(o.x + rand(-shake, shake), -sunk, o.z + rand(-shake, shake));
    }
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
