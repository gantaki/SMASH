// The Mill Quay (docs/ARENAS.md "Arenas"): a street in the old quarter of a town, between two canals. Half-timbered houses
// stand out of the far canal; a town gate closes each end, with a dead-end court behind it where a team starts; on
// the near side the town lies lower, and the camera looks down on its roofs over a low wall, so nothing stands
// between it and the fight. Everything is read off the layout (the wall, the canals, the yard, the walls, the statues, the
// gates, the courts), so the picture cannot drift from the rules.
//
// It is built to be cheap. All of it but the gates' doors is static and welded by material (kit/StaticSet.ts): the
// whole quarter is about a dozen draw calls, however many houses stand in it. A house is a few simple volumes under
// a drawing (sets/houses.ts). The water is one more draw call (Water.ts).

import * as THREE from "three";
import { surfaces } from "@smash/content";
import { arenaOf, arenaOutline, flowAt, surfaceAt, type MatchState } from "@smash/sim";
import { arenaTexture, hash } from "../arenaLook.ts";
import { glowTexture, paintDais, type Ground } from "../Floor.ts";
import { ivyClump, ivyDrape } from "../Ivy.ts";
import { buildIvyWall } from "../IvyWall.ts";
import { clockRadius } from "../OrbClock.ts";
import { canvasTexture } from "../gfx.ts";
import { StaticSet, weld } from "../kit/StaticSet.ts";
import { atlasRect, box, floorQuad, mirrored, pyramid, roofSlopes, type UvRect } from "../kit/lowpoly.ts";
import { ENV_INK, addInk, inkMaterial, paintToon, toon } from "../toon.ts";
import { Water, waterLevel } from "../Water.ts";
import { addHouse, addRoofHouse, addTree, type FrontRelief, type HouseMaterials } from "./houses.ts";
import { addGuardian } from "./statues.ts";

/** How far the town goes on past each end of the arena and past its sides: further than the camera ever sees. */
const BEYOND = 24;
/** A pattern drawn in meters: one repeat of the cobbles, the masonry. */
const COBBLE_TILE = 4;
const MASONRY_TILE = 2.4;

const STONE_PALE = 0xb5aa98;
const SLATE = 0x6a5a50;
const IRON = 0x3a302a;
const ARCH_DARK = 0x1a2022;
const GROUND_DARK = 0x2a211c;
const LANE = 0x4a4038;
/** The town behind the houses and past the gates: darker with distance, unlined, so it stays behind (ART_STYLE §8). */
const TOWN_BEHIND = [0x4a3a32, 0x40322c, 0x372b26] as const;
const LANTERN_GLASS = 0xffc66e;
const LANTERN_GLOW = 0xff9a3c;
/** Greyed teal, darker than the paving: the water is a hazard to read, not the brightest thing on the screen. */
const WATER = { deep: 0x243f45, shallow: 0x30585a, ripple: 0x7fa6a0, foam: 0xcfe0d8 } as const;

/** The house atlas (2048 × 1024): four fronts across the top, the gate and a timbered gable under them. */
const A = (x: number, y: number, w: number, h: number): UvRect => atlasRect(2048, 1024, x, y, w, h);
const FRONTS = [A(0, 0, 512, 512), A(512, 0, 512, 512), A(1024, 0, 512, 512), A(1536, 0, 512, 512)] as const;
const GABLE = A(512, 512, 512, 370);
/** Plain timbered plaster out of the gable, for the sides nobody studies; one leaf of the gate's planks out of its drawing. */
const PLASTER = A(520, 700, 150, 170);
const DOOR_LEAF = A(104, 512 + 250, 150, 250);
/** A plank of it, for a door's edges and its top: what the camera sees of a door from above. */
const DOOR_EDGE = A(150, 512 + 300, 40, 150);

/** The far row: each house's width, the height of its eaves, how far back from the wall it stands, and whether its gable or its eaves face the street. */
const HOUSES = [
  { width: 6.4, eaves: 6.0, back: 0.5, gable: false },
  { width: 5.6, eaves: 6.8, back: 0.5, gable: true },
  { width: 7.0, eaves: 5.6, back: 0.9, gable: false },
  { width: 6.0, eaves: 6.4, back: 0.5, gable: true },
  { width: 6.6, eaves: 6.9, back: 1.1, gable: false },
  { width: 5.4, eaves: 5.9, back: 0.6, gable: true },
] as const;
/** What stands out of each drawn front (houses.ts): its windows as the drawing has them, and what hangs by its door. */
const RELIEF: readonly FrontRelief[] = [
  { windows: [[0.235, 0.215, 0.13, 0.17], [0.74, 0.215, 0.13, 0.17]], shutters: 0x6f7a4c, awning: [0.05, 0.53, 0.5], sign: [0.9, 0.52] },
  { windows: [[0.215, 0.275, 0.1, 0.13], [0.5, 0.275, 0.1, 0.13], [0.79, 0.275, 0.1, 0.13]], shutters: 0x6b4a36, lantern: [0.72, 0.56] },
  { windows: [[0.25, 0.19, 0.17, 0.17], [0.72, 0.19, 0.17, 0.17]], shutters: 0x7a3a34, flowerBoxes: true, sign: [0.1, 0.53] },
  { windows: [[0.2, 0.2, 0.1, 0.13], [0.5, 0.2, 0.1, 0.13], [0.8, 0.2, 0.1, 0.13]], lantern: [0.93, 0.55] },
];
const HOUSE_DEPTH = 7;
/** Faded clay: the roofs are the biggest patches of colour round the street and must not outshout a champion. */
const ROOF_TINTS = [0xc4bdb8, 0xb3aca6, 0xbdb4ad, 0xa8a19c] as const;
/** The lower town on the near side: its rows of roofs, nearest the arena first. Each is lower and darker than the last. */
const LOWER_ROWS = [
  { gap: 1.7, depth: 7, ground: -2.6, eaves: 0.9, rise: 2.1, roof: 0xffffff, wall: 0xcfc4b8, detail: true },
  { gap: 1.6, depth: 7.5, ground: -4, eaves: -0.3, rise: 2.2, roof: 0xb9aea8, wall: 0x8f857c, detail: false },
  { gap: 1.6, depth: 8, ground: -5, eaves: -1.4, rise: 2.2, roof: 0x8f8580, wall: 0x6f665f, detail: false },
] as const;
/** A gate's doors: how tall, how thick, and how long they take to swing open when the fight starts (seconds). */
const DOOR = { height: 2.9, thickness: 0.3, swing: 0.9 } as const;
/** A wall that cuts sight stands this tall, here as on every arena: taller than a champion. */
const WALL_HEIGHT = 3;
/** A gate tower's height on the far side of the gateway and on the near one (lower: it stands toward the camera). */
const TOWER = { far: 4.7, near: 3.1, size: 1.9 } as const;

interface Door {
  pivot: THREE.Group;
  closed: number;
  open: number;
}

export class QuayScene implements Ground {
  readonly group = new THREE.Group();
  readonly braziers: { x: number; y: number; z: number }[] = [];
  private readonly water: Water;
  private readonly doors: Door[] = [];
  /** How far open the gates are, 0 to 1, and when that was last moved on. */
  private opened = 1;
  private lastTime = 0;

  constructor(state: MatchState) {
    const layout = arenaOf(state);
    const shape = arenaOutline(state);
    if (shape.kind !== "rect") throw new Error("The quay is built for a rectangular arena");
    // The quarter's measures, read off the layout.
    const L = shape.halfWidth;
    const W = shape.halfDepth;
    const canals = layout.surfaces.filter((p) => p.surface === "canal" && p.shape === "rect");
    const S = Math.min(...canals.map((p) => (p.shape === "rect" ? Math.abs(p.z) - p.halfDepth : W)));
    /** The canals' far edge: where the water ends, at the arena's side or at a far bank short of it. */
    const B = Math.min(W, Math.max(...canals.map((p) => (p.shape === "rect" ? Math.abs(p.z) + p.halfDepth : 0)), 0) || W);
    /** A far bank: a strip of quay between a canal and the houses (or the low wall), walked on like the street. */
    const banked = W - B > 0.5;
    const yard = layout.surfaces.find((p) => p.surface === "stone" && p.shape === "circle");
    const Y = yard?.shape === "circle" ? yard.radius : 0;
    const landings = layout.surfaces.filter((p) => p.surface === "stone" && p.shape === "rect");
    // The gates: the walls across the street (their long side lies along z).
    const across = layout.obstacles.filter((o) => o.kind === "concrete" && Math.abs(o.rotDeg) === 90);
    const G = Math.max(...across.map((o) => Math.abs(o.x)), 0) || L;
    const gateWalls = across.filter((o) => Math.abs(o.x) === G);
    /** The walls that stand out on the street, and the statues: the scene draws whatever of its layout never breaks. */
    const streetWalls = layout.obstacles.filter((o) => o.kind === "concrete" && Math.abs(o.x) < G - 2);
    const statues = layout.obstacles.filter((o) => o.kind === "stone");
    const T = gateWalls[0]?.kind === "concrete" ? gateWalls[0].halfDepth : 0.7;
    const O = gateWalls[0]?.kind === "concrete" ? Math.abs(gateWalls[0].z) - gateWalls[0].halfWidth : 3;
    /** The street side of a gate's wall: where the canals end. */
    const GI = G - T;
    const bed = surfaces.canal.depth ?? 0.8;
    // Whoever wades stands on the bed with the water up to the knee: its surface lies well under the paving (Water.ts).
    const level = waterLevel(bed);
    const bank = bed + 0.2;
    const far = L + BEYOND;

    // The ground: sudden death's void does not cut it, its floor lies over it (ZoneFloor.ts).
    const cobbles = toon(0xffffff, arenaTexture("cobbles", THREE.RepeatWrapping), "ground");
    const masonry = toon(0xf2ece2, arenaTexture("masonry", THREE.RepeatWrapping));
    const atlas = toon(0xffffff, arenaTexture("quay-atlas"));
    const roof = toon(0xffffff, arenaTexture("roof-tiles", THREE.RepeatWrapping));
    const flat = paintToon();
    // The pale stone laid into the paving (the kerbs, the gates' sills) lies in the paving's own plane, over it: it wins
    // it by a hair of depth, as the dais does. At one height and no offset the two would flicker through each other.
    // A constant offset only: one scaled by the slope would come to a centimeter and cover the telegraphs.
    const kerb = toon(STONE_PALE, null, "ground");
    kerb.polygonOffset = true;
    kerb.polygonOffsetUnits = -2;
    const glass = toon(LANTERN_GLASS);
    glass.emissive.set(LANTERN_GLOW);
    glass.emissiveIntensity = 0.8;
    const awning = toon(0xffffff, awningStripes());
    awning.side = THREE.DoubleSide;
    for (const m of [atlas, roof]) m.vertexColors = true;
    const mats: HouseMaterials = { atlas, roof, masonry, paint: flat, glass, awning };
    const set = new StaticSet();

    // --- The street: cobbles from court to court. The yard is wider than the street, so it cuts the street in two:
    // each half ends in an arc of the yard's circle. Everything walked on lies exactly on y = 0: telegraphs are drawn
    // half a centimeter over the floor, and anything raised would cover them.
    const corner = Y > S ? Math.sqrt(Y * Y - S * S) : 0;
    for (const end of [-1, 1]) {
      const half = new THREE.Shape();
      half.moveTo(end * L, -S);
      half.lineTo(end * L, S);
      if (Y > S) {
        const from = Math.atan2(S, end * corner);
        const to = Math.atan2(-S, end * corner);
        half.absarc(0, 0, Y, from, end > 0 ? to : to + Math.PI * 2, end > 0);
      } else half.lineTo(0, S), half.lineTo(0, -S);
      half.closePath();
      const paving = new THREE.ShapeGeometry(half, 24).rotateX(-Math.PI / 2);
      scaleUv(paving, 1 / COBBLE_TILE, 1 / COBBLE_TILE);
      set.add(cobbles, paving, undefined, { cast: false });
    }
    const R = clockRadius(state);
    if (Y > 0) {
      // The yard is paved in rings, from the dais out to a pale kerb.
      const inner = Math.max(0.5, (R ?? 1) - 0.05);
      const edge = Y - 0.34;
      const rings = new THREE.RingGeometry(inner, edge, 72, 4);
      const uv = rings.getAttribute("uv");
      const pos = rings.getAttribute("position");
      const around = Math.round((Math.PI * (inner + edge)) / COBBLE_TILE);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, ((i % 73) / 72) * around, Math.hypot(pos.getX(i), pos.getY(i)) / COBBLE_TILE);
      set.add(cobbles, rings.rotateX(-Math.PI / 2), undefined, { cast: false });
      set.place(kerb, new THREE.RingGeometry(edge, Y, 72).rotateX(-Math.PI / 2), {}, { cast: false });
    }

    // --- The banks: masonry from the quay's edge down under the water, straight along the street and round the yard.
    for (const side of [1, -1]) {
      for (const [x0, x1] of [[-GI, -corner], [corner, GI]] as const) {
        const length = x1 - x0;
        const face = wallQuadUv(length, bank, [0, 0, length / MASONRY_TILE, bank / MASONRY_TILE]);
        set.place(masonry, face, { x: (x0 + x1) / 2, y: -bank, z: side * S, ry: side > 0 ? 0 : Math.PI }, { cast: false });
        // A kerb along the edge, flush with the paving.
        set.place(kerb, floorQuad(length, 0.4), { x: (x0 + x1) / 2, z: side * (S - 0.2) }, { cast: false });
      }
      if (Y > S) {
        const half = Math.acos(S / Y);
        const arc = new THREE.CylinderGeometry(Y, Y, bank, 24, 1, true, (side > 0 ? 0 : Math.PI) - half, half * 2);
        scaleUv(arc, (2 * half * Y) / MASONRY_TILE, bank / MASONRY_TILE);
        set.place(masonry, arc, { y: -bank / 2 }, { cast: false });
      }
    }
    // --- The far banks: a strip of the same cobbles past each canal, from gate to gate, its masonry facing the water.
    if (banked) {
      const length = GI * 2;
      const depth = W - B;
      for (const side of [1, -1]) {
        set.place(cobbles, floorQuad(length, depth, [0, 0, length / COBBLE_TILE, depth / COBBLE_TILE]), { z: (side * (B + W)) / 2 }, { cast: false });
        set.place(masonry, wallQuadUv(length, bank, [0, 0, length / MASONRY_TILE, bank / MASONRY_TILE]), { y: -bank, z: side * B, ry: side > 0 ? Math.PI : 0 }, { cast: false });
        set.place(kerb, floorQuad(length, 0.4), { z: side * (B + 0.2) }, { cast: false });
      }
    }
    // --- The landings: blocks of masonry standing in the water, paved on top.
    for (const p of landings) {
      if (p.shape !== "rect") continue;
      set.place(masonry, box(p.halfWidth * 2, bank, p.halfDepth * 2, { tile: MASONRY_TILE, skip: ["bottom", "top"] }), { x: p.x, y: -bank, z: p.z }, { ink: true });
      set.place(cobbles, floorQuad(p.halfWidth * 2, p.halfDepth * 2, [0, 0, (p.halfWidth * 2) / COBBLE_TILE, (p.halfDepth * 2) / COBBLE_TILE]), { x: p.x, z: p.z }, { cast: false });
      set.place(flat, box(p.halfWidth * 2 + 0.16, 0.06, p.halfDepth * 2 + 0.16, { skip: ["bottom", "top"] }), { x: p.x, y: -0.06, z: p.z }, { cast: false, color: STONE_PALE });
    }

    // --- Lanterns: glass under a glass roof on an iron foot, a soft glow round each.
    const glow = new THREE.SpriteMaterial({ map: glowTexture(), color: LANTERN_GLOW, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const lantern = (x: number, y: number, z: number) => {
      set.place(flat, box(0.44, 0.1, 0.44), { x, y, z }, { ink: true, color: IRON });
      set.place(glass, box(0.34, 0.4, 0.34, { skip: ["bottom", "top"] }), { x, y: y + 0.1, z }, { ink: true, cast: false });
      set.place(glass, pyramid(0.5, 0.26), { x, y: y + 0.5, z }, { ink: true, cast: false });
      const halo = new THREE.Sprite(glow);
      halo.position.set(x, y + 0.3, z);
      halo.scale.setScalar(2.8);
      this.group.add(halo);
    };

    // --- The near side of the street: a low wall with piers and lanterns over the lower town, ivy hanging on it.
    const wallHeight = 0.9;
    set.place(masonry, box(GI * 2, bank + wallHeight, 0.7, { tile: MASONRY_TILE }), { y: -bank, z: W + 0.35 }, { ink: true });
    set.place(flat, box(GI * 2, 0.1, 0.9), { y: wallHeight, z: W + 0.35 }, { ink: true, color: STONE_PALE });
    const piers = Math.round((GI * 2) / 7.2);
    for (let i = 0; i <= piers; i++) {
      const x = -GI + 0.45 + (i * (GI * 2 - 0.9)) / piers;
      set.place(masonry, box(0.9, bank + 1.35, 0.9, { tile: MASONRY_TILE }), { x, y: -bank, z: W + 0.35 }, { ink: true });
      set.place(flat, box(1.1, 0.12, 1.1), { x, y: 1.35, z: W + 0.35 }, { ink: true, color: STONE_PALE });
      if (i % 2 === 0) lantern(x, 1.47, W + 0.35);
      else set.place(flat, pyramid(0.9, 0.34), { x, y: 1.47, z: W + 0.35 }, { ink: true, color: STONE_PALE });
      if (i < piers && hash(i * 5.3) < 0.65) {
        const drape = ivyDrape(i * 2.1, 0.8);
        drape.position.set(x + 3.6 + (hash(i) - 0.5) * 2, wallHeight + 0.12, W - 0.03);
        drape.rotation.x = 0.1;
        set.addObject(drape, { cast: false });
        const clump = ivyClump(i * 3.7, 0.7);
        clump.position.set(drape.position.x, wallHeight + 0.13, W + 0.35);
        set.addObject(clump, { cast: false });
      }
    }
    // --- The lower town: rows of roofs seen from above, each lower and darker than the last, a lane between two
    // rows, a yard with a tree where a house is missing. Nothing in it stands high enough to hide the near bank.
    let rowZ = W + 0.7;
    LOWER_ROWS.forEach((row, r) => {
      rowZ += row.gap;
      set.place(flat, floorQuad((far + 8) * 2, row.gap + 0.4), { y: row.ground + 0.02, z: rowZ - row.gap / 2 }, { cast: false, color: LANE });
      for (let k = 0, x = -far - 4 + hash(r * 9.1) * 3; x < far + 4; k++) {
        const width = 5.6 + hash(r * 31 + k * 3.3) * 2.6;
        const centre = x + width / 2;
        // Every so often a yard instead of a house, with a tree standing in it (the first row only: it is seen).
        const open = row.detail && hash(r * 13 + k * 7.7) < 0.2;
        if (open) {
          set.place(flat, floorQuad(width, row.depth), { x: centre, y: row.ground + 0.03, z: rowZ + row.depth / 2 }, { cast: false, color: 0x566043 });
          set.place(masonry, box(width, 1.3, 0.4, { tile: MASONRY_TILE }), { x: centre, y: row.ground, z: rowZ + row.depth - 0.2 }, { ink: true });
          addTree(set, mats, centre + (hash(k) - 0.5) * 1.5, row.ground, rowZ + row.depth * 0.45, 1.25 + hash(k * 3.1) * 0.3, k * 5 + r);
        } else {
          const front = FRONTS[(k + r) % 4]!;
          addRoofHouse(set, mats, {
            x: centre,
            z: rowZ,
            width,
            depth: row.depth,
            ground: row.ground,
            eaves: row.eaves + (hash(r * 5 + k * 2.3) - 0.5) * 0.7,
            rise: row.rise + hash(r * 3 + k * 4.1) * 0.5,
            // The storey under the eaves of a drawn front: lit windows toward the camera.
            front: [front[0], (front[1] + front[3]) / 2, front[2], front[3]],
            plaster: PLASTER,
            roofTint: new THREE.Color(ROOF_TINTS[(k + r * 2) % ROOF_TINTS.length]!).multiply(new THREE.Color(row.roof)).getHex(),
            wallTint: row.wall,
            detail: row.detail,
            seed: r * 100 + k,
          });
        }
        x += width;
      }
      rowZ += row.depth;
    });

    // --- The far side of the street: houses standing out of the canal (houses.ts), from gate to gate.
    const row: (typeof HOUSES)[number][] = [];
    for (let i = 0, sum = 0; sum < GI * 2 - 3; i++) {
      row.push(HOUSES[i % HOUSES.length]!);
      sum += HOUSES[i % HOUSES.length]!.width;
    }
    const fit = (GI * 2) / row.reduce((sum, h) => sum + h.width, 0);
    const house = (i: number, x: number, z: number, width: number, eaves: number, gable: boolean, foot: number) => {
      const flip = i % 8 >= 4;
      const front = (i + (flip ? 1 : 0)) % 4;
      addHouse(set, mats, {
        x,
        foot,
        z,
        width,
        eaves,
        depth: HOUSE_DEPTH,
        gable,
        front: flip ? mirrored(FRONTS[front]!) : FRONTS[front]!,
        mirrored: flip,
        relief: RELIEF[front]!,
        gableArt: GABLE,
        plaster: PLASTER,
        roofTint: ROOF_TINTS[i % ROOF_TINTS.length]!,
        seed: i,
      });
    };
    let hx = -GI;
    row.forEach((h, i) => {
      // The fronts do not stand in one line: each house a little further back than the wall.
      // They stand out of the canal, or on the far bank where there is one.
      house(i, hx + (h.width * fit) / 2, -W - h.back, h.width * fit, h.eaves, h.gable, banked ? 0 : level - 0.3);
      hx += h.width * fit;
    });

    // --- The courts behind the gates: the street goes on between buildings and ends at a house. A dead end.
    for (const end of [1, -1]) {
      const from = G + T;
      const length = L - from;
      const mid = end * (from + length / 2);
      // Far side: a tall house with its front to the court. Near side: a low one, its roof toward the camera.
      house(end > 0 ? 2 : 5, mid, -S, length, 6.3, end > 0, 0);
      addRoofHouse(set, mats, { x: mid, z: S, width: length, depth: W - S + 2.2, ground: 0, eaves: 2.0, rise: 1.5, front: PLASTER, plaster: PLASTER, roofTint: ROOF_TINTS[1], wallTint: 0xd8cdbf, detail: true, seed: end * 7 });
      // The end of the street: two houses with their fronts to it, turned to face the gate.
      set.base = new THREE.Matrix4().makeRotationY((-end * Math.PI) / 2).setPosition(end * L, 0, 0);
      house(end > 0 ? 0 : 3, -S / 2, 0, S, 6.6, false, 0);
      house(end > 0 ? 1 : 2, S / 2, 0, S, 5.8, true, 0);
      set.base = null;
      // The town beyond the dead end, and past the corners of the court.
      for (let col = 0; col < 3; col++) {
        const x = end * (L + HOUSE_DEPTH + 3.6 + col * 7.4);
        for (let k = 0, z = -W - 9; z < W + 2; k++) {
          const depth = 6 + hash(col * 31 + k * 3.7 + end) * 3;
          const eaves = 6.4 + col * 1.2 + hash(col * 17 + k * 5.1) * 2;
          set.place(flat, box(7, eaves + 3, depth, { skip: ["bottom", "top"] }), { x, y: -3, z: z + depth / 2 }, { cast: false, color: TOWN_BEHIND[col] });
          set.place(flat, roofSlopes(7.3, depth + 0.3, 2.6, "z", 1), { x, y: eaves - 0.1, z: z + depth / 2 }, { cast: false, color: new THREE.Color(TOWN_BEHIND[col]).multiplyScalar(0.8) });
          z += depth;
        }
      }
    }
    // The town goes on behind the far row: darker, plainer and unlined.
    for (let r = 0; r < TOWN_BEHIND.length; r++) {
      const z = -W - HOUSE_DEPTH - 4.5 - r * 7;
      for (let k = 0, bx = -far - 6; bx < far + 6; k++) {
        const width = 6 + hash(r * 31 + k * 3.3) * 3;
        const eaves = 8 + r * 2.4 + hash(r * 17 + k * 5.1) * 2.2;
        set.place(flat, box(width, eaves, 6, { skip: ["back", "bottom", "top"] }), { x: bx + width / 2, z }, { cast: false, color: TOWN_BEHIND[r] });
        set.place(flat, roofSlopes(width + 0.3, 7, 2.6, "x", 1, "front"), { x: bx + width / 2, y: eaves - 0.1, z }, { cast: false, color: new THREE.Color(TOWN_BEHIND[r]).multiplyScalar(0.8) });
        bx += width;
      }
    }
    // The ground it all stands on, so that no gap between two houses shows the sky.
    set.place(flat, floorQuad((far + 10) * 2, (W + BEYOND + 20) * 2), { y: -5.2 }, { cast: false, color: GROUND_DARK });

    // --- The gates: a wall across street and canals, a tower each side of the gateway, and two doors that open as
    // the fight starts. The gateway has no arch over it: whoever walks through is seen from above.
    const leaf = box(O, DOOR.height, DOOR.thickness, { front: DOOR_LEAF, back: mirrored(DOOR_LEAF), left: DOOR_EDGE, right: DOOR_EDGE, top: DOOR_EDGE, skip: ["bottom"] }).translate(O / 2, 0, 0);
    // The atlas's material reads a colour from the vertices (the welded houses are tinted by it): white here.
    leaf.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(leaf.getAttribute("position").count * 3).fill(1), 3));
    const doorInk = inkMaterial(ENV_INK);
    for (const end of [1, -1]) {
      const gx = end * G;
      const street = gx - end * T;
      for (const side of [1, -1]) {
        const tall = side < 0;
        const height = tall ? 3.5 : 2.5;
        const span = W - O + 1.2;
        const mid = side * (O + span / 2);
        set.place(masonry, box(T * 2, bank + height, span, { tile: MASONRY_TILE }), { x: gx, y: -bank, z: mid }, { ink: true });
        set.place(flat, box(T * 2 + 0.3, 0.14, span + 0.1), { x: gx, y: height, z: mid }, { ink: true, color: STONE_PALE });
        if (tall) for (let k = 0; k < 6; k++) set.place(masonry, box(T * 2 - 0.1, 0.5, 0.75, { tile: MASONRY_TILE }), { x: gx, y: height + 0.14, z: side * (O + TOWER.size + 0.9 + k * 1.35) }, { ink: true });
        // The tower at the gateway's edge, a slate cap on it.
        const top = tall ? TOWER.far : TOWER.near;
        const tz = side * (O + TOWER.size / 2);
        set.place(masonry, box(TOWER.size, bank + top, TOWER.size, { tile: MASONRY_TILE }), { x: gx, y: -bank, z: tz }, { ink: true });
        set.place(flat, box(TOWER.size + 0.3, 0.16, TOWER.size + 0.3), { x: gx, y: top, z: tz }, { ink: true, color: STONE_PALE });
        set.place(flat, pyramid(TOWER.size + 0.5, 1.3), { x: gx, y: top + 0.16, z: tz }, { ink: true, color: SLATE });
        // A lantern on an iron arm out of the tower's face, on the street side and on the court's, clear of the door.
        for (const face of [-1, 1]) {
          const lx = gx + face * (TOWER.size / 2 + 0.5);
          const ly = Math.min(top - 0.5, DOOR.height + 0.45);
          set.place(flat, box(0.62, 0.07, 0.07), { x: gx + face * (TOWER.size / 2 + 0.3), y: ly + 0.78, z: tz }, { color: IRON });
          set.place(flat, box(0.05, 0.16, 0.05), { x: lx, y: ly + 0.62, z: tz }, { color: IRON });
          lantern(lx, ly, tz);
        }
        // Where the canal runs out under the wall: a dark mouth at the water, framed in stone that stands proud.
        const mouth = side * (S + B) * 0.5;
        const inward = (-end * Math.PI) / 2;
        set.place(flat, floorQuad(B - S - 0.9, 1.25).rotateX(Math.PI / 2), { x: street - end * 0.012, y: level + 0.57, z: mouth, ry: inward }, { cast: false, color: ARCH_DARK });
        set.place(flat, box(0.3, 0.3, B - S - 0.3), { x: street - end * 0.1, y: level + 1.2, z: mouth }, { ink: true, color: STONE_PALE });
        for (const jamb of [-1, 1]) set.place(masonry, box(0.3, bank + 1.3, 0.36, { tile: MASONRY_TILE }), { x: street - end * 0.1, y: -bank, z: mouth + jamb * ((B - S) / 2 - 0.28) }, { ink: true });

        // The door: hinged on the tower's street corner. Closed, it reaches the middle of the gateway; open, it has
        // swung out through the street and lies back against the tower.
        const pivot = new THREE.Group();
        pivot.position.set(gx - end * (TOWER.size / 2 + DOOR.thickness / 2 + 0.02), 0, side * O);
        const mesh = new THREE.Mesh(leaf, atlas);
        mesh.castShadow = mesh.receiveShadow = true;
        pivot.add(mesh);
        const closed = (side * Math.PI) / 2;
        this.doors.push({ pivot, closed, open: closed + end * side * Math.PI * 0.985 });
        this.group.add(pivot);
      }
      // A stone sill across the gateway, flush with the street.
      set.place(kerb, floorQuad(T * 2 + 0.6, O * 2), { x: gx }, { cast: false });
    }
    for (const d of this.doors) addInk(d.pivot, doorInk, true);

    // --- The guardians: a stone knight and a stone miller, each on the street's line, facing the dais between them.
    statues.forEach((o, i) => {
      if (o.kind !== "stone") return;
      const facing = Math.atan2(-o.x, -o.z || 1e-9);
      set.base = new THREE.Matrix4().makeRotationY(facing).setPosition(o.x, 0, o.z);
      const lit = addGuardian(set, { paint: flat, glass }, o.x < 0 || i % 2 === 0 ? "knight" : "miller", o.radius);
      if (lit) {
        const at = new THREE.Vector3(lit.x, lit.y, lit.z).applyMatrix4(set.base);
        const halo = new THREE.Sprite(glow);
        halo.position.copy(at);
        halo.scale.setScalar(2.6);
        this.group.add(halo);
      }
      set.base = null;
      // Ivy up the plinth, on the side toward the camera.
      const drape = ivyDrape(i * 4.3 + 1, 0.6);
      drape.position.set(o.x + (i % 2 ? 0.5 : -0.5), 1.0, o.z + o.radius * 0.93);
      set.addObject(drape, { cast: false });
    });

    // --- The walls across the street: old masonry under ivy, as every wall of the old town is (IvyWall.ts).
    const wallInk = inkMaterial(ENV_INK);
    for (const o of streetWalls) {
      if (o.kind !== "concrete") continue;
      const wall = new THREE.Group();
      buildIvyWall(wall, o.halfWidth * 2, o.halfDepth * 2, WALL_HEIGHT, hash(o.x * 1.7 + o.z * 3.1) * 100);
      weld(wall);
      addInk(wall, wallInk, true);
      wall.position.set(o.x, 0, o.z);
      wall.rotation.y = (-o.rotDeg * Math.PI) / 180;
      this.group.add(wall);
    }

    this.group.add(set.build(inkMaterial(ENV_INK)));

    // --- The dais: a plate of dressed stone on the yard, painted as on every arena. It lies in the floor's own
    // plane (and wins it by a hair of depth), not over it: what is drawn on the floor is drawn on the dais too.
    if (R !== null) {
      const size = 512;
      const reach = R + 0.06;
      const picture = canvasTexture(size, size, (g) => {
        g.clearRect(0, 0, size, size);
        paintDais(g, state, size / 2 / reach, size / 2);
      });
      const plate = toon(0xffffff, picture);
      plate.alphaTest = 0.5;
      plate.polygonOffset = true;
      plate.polygonOffsetUnits = -2;
      const dais = new THREE.Mesh(new THREE.CircleGeometry(reach, 48).rotateX(-Math.PI / 2), plate);
      dais.receiveShadow = true;
      this.group.add(dais);
    }

    // --- The water: wherever the layout says canal; where a canal reaches the arena's side, on to the houses' feet
    // on the far side and under the wall on the near one.
    const clampX = (v: number) => Math.max(-GI + 0.05, Math.min(GI - 0.05, v));
    const beyond = banked ? { far: 0, near: 0 } : { far: 1.5, near: 0.5 };
    this.water = new Water({
      x0: -GI,
      x1: GI,
      z0: -W - beyond.far,
      z1: W + beyond.near,
      level,
      wet: (wx, wz) => (wz <= -W ? wz > -W - beyond.far : wz >= W ? wz < W + beyond.near : surfaceAt(state, clampX(wx), wz) === surfaces.canal),
      flow: (wx, wz) => flowAt(state, clampX(wx), Math.max(-W + 0.05, Math.min(W - 0.05, wz))),
      colors: WATER,
    });
    this.group.add(this.water.mesh);

    // Lantern light where the braziers of the other arenas stand: over the street, high enough that no house front
    // or roof right beside one is bleached by it, and one over each court.
    for (const [lx, lz] of [[-G * 0.5, -S], [G * 0.5, -S], [-G * 0.5, S], [G * 0.5, S], [-(G + L) / 2, 0], [(G + L) / 2, 0]] as const) {
      const light = new THREE.PointLight(LANTERN_GLOW, 80, 30, 1.8);
      light.position.set(lx, 7, lz);
      this.group.add(light);
    }
  }

  update(state: MatchState, time: number): void {
    this.water.update(time);
    // The gates stand shut while the teams wait behind them and swing open when the fight starts.
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    const target = state.phase === "countdown" ? 0 : 1;
    if (this.opened !== target) {
      // Shut at once (the round is being set up); opened with a swing.
      this.opened = target === 0 ? 0 : Math.min(1, this.opened + dt / DOOR.swing);
      // Heavy doors: slow to start, a little bounce where they meet the wall.
      const t = this.opened;
      const eased = 1 - Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 1.5);
      for (const d of this.doors) d.pivot.rotation.y = d.closed + (d.open - d.closed) * eased;
    }
  }
}

/** Multiplies a geometry's texture coordinates: a pattern laid in meters instead of once over the shape. */
function scaleUv(geometry: THREE.BufferGeometry, u: number, v: number): void {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
}

/** A wall's face standing on y = 0, facing +z. */
function wallQuadUv(width: number, height: number, rect: UvRect): THREE.BufferGeometry {
  return box(width, height, 0, { front: rect, skip: ["back", "left", "right", "top", "bottom"] });
}

/** A shop awning's canvas: broad stripes of faded ochre and moss with an ink line between them. */
export function awningStripes(): THREE.CanvasTexture {
  const t = canvasTexture(128, 64, (g, w, h) => {
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? "#6f7a4c" : "#cfa95e";
      g.fillRect((i * w) / 4, 0, w / 4, h);
      g.fillStyle = "rgba(46,21,25,.55)";
      g.fillRect((i * w) / 4 - 1, 0, 2.5, h);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
