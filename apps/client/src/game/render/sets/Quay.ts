// The Mill Quay (GAME_DESIGN §2.7): a street in the old quarter of a town, between two canals. Half-timbered houses
// stand out of the far canal; the near side is a low wall with a garden behind it, so nothing stands between the
// camera and the fight; a town gate closes each end. Everything is read off the layout (the wall, the canals, the
// yard, the landings), so the picture cannot drift from the rules.
//
// It is built to be cheap. All of it is static and welded by material (kit/StaticSet.ts): the whole street is about
// ten draw calls, however many houses stand on it. A house is a box with a drawing on its front and a tiled slope
// for a roof; the windows, beams, doors and signs are in the drawing (assets/art/arena/quay-atlas.webp), not modelled.
// The water is one more draw call (Water.ts).

import * as THREE from "three";
import { surfaces } from "@smash/content";
import { arenaOf, arenaShape, flowAt, surfaceAt, type MatchState } from "@smash/sim";
import { arenaTexture, hash } from "../arenaLook.ts";
import { glowTexture, paintDais, type Ground } from "../Floor.ts";
import { ivyClump, ivyDrape } from "../Ivy.ts";
import { clockRadius } from "../OrbClock.ts";
import { canvasTexture } from "../gfx.ts";
import { StaticSet } from "../kit/StaticSet.ts";
import { atlasRect, box, floorQuad, mirrored, pyramid, roofSlopes, wallQuad, type UvRect } from "../kit/lowpoly.ts";
import { addHouse, type FrontRelief } from "./houses.ts";
import { ENV_INK, inkMaterial, toon } from "../toon.ts";
import { Water } from "../Water.ts";

/** How far the street, the canals and the rows of houses run on past each gate: further than the camera ever sees. */
const BEYOND = 20;
/** The canals' bed lies this far under the quay; whoever wades stands on it (the canal's `depth`) knee-deep. */
const KNEE = 0.45;
/** A pattern drawn in meters: one repeat of the cobbles, the masonry, the roof tiles. */
const COBBLE_TILE = 4;
const MASONRY_TILE = 2.4;
const ROOF_TILE = 3.2;

const STONE_PALE = 0xb5aa98;
const GARDEN = 0x566043;
const SLATE = 0x6a5a50;
const IRON = 0x3a302a;
const ARCH_DARK = 0x1a2022;
const TOWN_BEHIND = [0x4a3a32, 0x40322c, 0x372b26] as const;
const LANTERN_GLASS = 0xffc66e;
const LANTERN_GLOW = 0xff9a3c;
/** Greyed teal, darker than the paving: the water is a hazard to read, not the brightest thing on the screen. */
const WATER = { deep: 0x243f45, shallow: 0x30585a, ripple: 0x7fa6a0, foam: 0xcfe0d8 } as const;

/** The house atlas (2048 × 1024): four fronts across the top, the gate and a timbered gable under them. */
const A = (x: number, y: number, w: number, h: number): UvRect => atlasRect(2048, 1024, x, y, w, h);
const FRONTS = [A(0, 0, 512, 512), A(512, 0, 512, 512), A(1024, 0, 512, 512), A(1536, 0, 512, 512)] as const;
const GATE = A(0, 512, 512, 512);
const GABLE = A(512, 512, 512, 370);
/** A piece of plain timbered plaster out of the gable, and of plain stone out of the gate: for the sides nobody studies. */
const PLASTER = A(520, 700, 150, 170);
const GATE_STONE = A(4, 516, 120, 90);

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
/** Faded clay: the roofs are the biggest patches of colour on the far side and must not outshout a champion. */
const ROOF_TINTS = [0x8f8580, 0x80766f, 0x8a7d75, 0x786f69] as const;

export class QuayScene implements Ground {
  readonly group = new THREE.Group();
  readonly braziers: { x: number; y: number; z: number }[] = [];
  private readonly water: Water;

  constructor(state: MatchState) {
    const layout = arenaOf(state);
    const shape = arenaShape(state);
    if (shape.kind !== "rect") throw new Error("The quay is built for a rectangular arena");
    // The street's measures, read off the layout.
    const L = shape.halfWidth;
    const W = shape.halfDepth;
    const canals = layout.surfaces.filter((p) => p.surface === "canal" && p.shape === "rect");
    const S = Math.min(...canals.map((p) => (p.shape === "rect" ? Math.abs(p.z) - p.halfDepth : W)));
    const yard = layout.surfaces.find((p) => p.surface === "stone" && p.shape === "circle");
    const Y = yard?.shape === "circle" ? yard.radius : 0;
    const landings = layout.surfaces.filter((p) => p.surface === "stone" && p.shape === "rect");
    const bed = surfaces.canal.depth ?? 0.8;
    const waterLevel = -(bed - KNEE);
    const bank = bed + 0.2;
    const far = L + BEYOND;

    const cobbles = toon(0xffffff, arenaTexture("cobbles", THREE.RepeatWrapping));
    const masonry = toon(0xf2ece2, arenaTexture("masonry", THREE.RepeatWrapping));
    const atlas = toon(0xffffff, arenaTexture("quay-atlas"));
    const roof = toon(0xffffff, arenaTexture("roof-tiles", THREE.RepeatWrapping));
    const flat = toon(0xffffff);
    const tree = toon(0xe6e0d0, arenaTexture("tree"));
    tree.alphaTest = 0.5;
    tree.side = THREE.DoubleSide;
    const glass = toon(LANTERN_GLASS);
    glass.emissive.set(LANTERN_GLOW);
    glass.emissiveIntensity = 1.1;
    for (const m of [atlas, roof, flat]) m.vertexColors = true;
    const set = new StaticSet();

    // --- The street: cobbles from bank to bank, a hole cut for the round yard, which is paved in rings.
    // The yard is wider than the street, so it cuts the street in two: each half ends in an arc of the yard's circle.
    const corner = Y > S ? Math.sqrt(Y * Y - S * S) : 0;
    for (const end of [-1, 1]) {
      const half = new THREE.Shape();
      half.moveTo(end * far, -S);
      half.lineTo(end * far, S);
      if (Y > S) {
        const from = Math.atan2(S, end * corner);
        const to = Math.atan2(-S, end * corner);
        // Round the yard on the street's side of it, from one bank to the other.
        half.absarc(0, 0, Y, from, end > 0 ? to : to + Math.PI * 2, end > 0);
      } else half.lineTo(0, S), half.lineTo(0, -S);
      half.closePath();
      const paving = new THREE.ShapeGeometry(half, 24).rotateX(-Math.PI / 2);
      scaleUv(paving, 1 / COBBLE_TILE, 1 / COBBLE_TILE);
      set.add(cobbles, paving, undefined, { cast: false });
    }
    if (Y > 0) {
      const inner = Math.max(0.5, (clockRadius(state) ?? 1) - 0.3);
      const rings = new THREE.RingGeometry(inner, Y, 72, 4);
      const uv = rings.getAttribute("uv");
      const pos = rings.getAttribute("position");
      const around = Math.round((Math.PI * (inner + Y)) / COBBLE_TILE);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, ((i % 73) / 72) * around, Math.hypot(pos.getX(i), pos.getY(i)) / COBBLE_TILE);
      set.add(cobbles, rings.rotateX(-Math.PI / 2), undefined, { cast: false });
      // A pale kerb marks the yard's edge, on the street and round the water.
      set.place(flat, new THREE.RingGeometry(Y - 0.34, Y, 72).rotateX(-Math.PI / 2), { y: 0.012 }, { cast: false, color: STONE_PALE });
    }

    // --- The banks: masonry from the quay's edge down under the water, straight along the street and round the yard.
    for (const side of [1, -1]) {
      for (const [x0, x1] of [[-far, -corner], [corner, far]] as const) {
        const length = x1 - x0;
        const face = wallQuad(length, bank, [0, 0, length / MASONRY_TILE, bank / MASONRY_TILE]);
        set.place(masonry, face, { x: (x0 + x1) / 2, y: -bank, z: side * S, ry: side > 0 ? 0 : Math.PI }, { cast: false });
        set.place(flat, box(length, 0.07, 0.4), { x: (x0 + x1) / 2, z: side * (S - 0.2) }, { cast: false, color: STONE_PALE });
      }
      if (Y > S) {
        const half = Math.acos(S / Y);
        const arc = new THREE.CylinderGeometry(Y, Y, bank, 24, 1, true, (side > 0 ? 0 : Math.PI) - half, half * 2);
        scaleUv(arc, (2 * half * Y) / MASONRY_TILE, bank / MASONRY_TILE);
        set.place(masonry, arc, { y: -bank / 2 }, { cast: false });
      }
    }
    // --- The landings: blocks of masonry standing in the water, paved on top.
    for (const p of landings) {
      if (p.shape !== "rect") continue;
      set.place(masonry, box(p.halfWidth * 2, bank, p.halfDepth * 2, { tile: MASONRY_TILE, skip: ["bottom", "top"] }), { x: p.x, y: -bank, z: p.z }, { ink: true });
      set.place(cobbles, floorQuad(p.halfWidth * 2, p.halfDepth * 2, [0, 0, (p.halfWidth * 2) / COBBLE_TILE, (p.halfDepth * 2) / COBBLE_TILE]), { x: p.x, z: p.z }, { cast: false });
      set.place(flat, box(p.halfWidth * 2 + 0.16, 0.06, p.halfDepth * 2 + 0.16, { skip: ["bottom", "top"] }), { x: p.x, y: -0.05, z: p.z }, { cast: false, color: STONE_PALE });
    }

    // --- The near side: a low wall with piers and lanterns, ivy over it, a garden behind. Nothing here is taller
    // than a pier: it stands between the camera and the fight.
    const wallHeight = 0.9;
    set.place(masonry, box(far * 2, bank + wallHeight, 0.7, { tile: MASONRY_TILE }), { y: -bank, z: W + 0.35 }, { ink: true });
    set.place(flat, box(far * 2, 0.1, 0.9), { y: wallHeight, z: W + 0.35 }, { ink: true, color: STONE_PALE });
    set.place(flat, floorQuad(far * 2, 14), { y: 0.55, z: W + 0.7 + 7 }, { cast: false, color: GARDEN });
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
    const piers = Math.round((far * 2) / 7.6);
    for (let i = 0; i <= piers; i++) {
      const x = -far + (i * far * 2) / piers;
      set.place(masonry, box(0.9, bank + 1.35, 0.9, { tile: MASONRY_TILE }), { x, y: -bank, z: W + 0.35 }, { ink: true });
      set.place(flat, box(1.1, 0.12, 1.1), { x, y: 1.35, z: W + 0.35 }, { ink: true, color: STONE_PALE });
      if (i % 2 === 0) lantern(x, 1.47, W + 0.35);
      else set.place(flat, pyramid(0.9, 0.34), { x, y: 1.47, z: W + 0.35 }, { ink: true, color: STONE_PALE });
      // Ivy over the wall between some piers, and a tree in the garden behind every other one.
      if (hash(i * 5.3) < 0.6) {
        const drape = ivyDrape(i * 2.1, 0.8);
        drape.position.set(x + 3.6 + (hash(i) - 0.5) * 2, wallHeight + 0.12, W - 0.03);
        drape.rotation.x = 0.1;
        set.addObject(drape, { cast: false });
        const clump = ivyClump(i * 3.7, 0.7);
        clump.position.set(drape.position.x, wallHeight + 0.13, W + 0.35);
        set.addObject(clump, { cast: false });
      }
      if (i % 2 === 1) {
        const size = 3 + hash(i * 1.9) * 0.9;
        set.place(tree, wallQuad(size, size), { x: x + (hash(i * 7.7) - 0.5) * 3, y: 0.45, z: W + 3.2 + hash(i * 4.1) * 2.5, rx: -0.55 }, { cast: false });
      }
    }

    // --- The far side: houses standing out of the canal, each a few simple volumes under a drawn front (houses.ts).
    const awning = toon(0xffffff, awningStripes());
    awning.side = THREE.DoubleSide;
    let x = -far;
    for (let i = 0; x < far; i++) {
      const house = HOUSES[i % HOUSES.length]!;
      const flip = i % 8 >= 4;
      const front = (i + (flip ? 1 : 0)) % 4;
      addHouse(set, { atlas, roof, masonry, paint: flat, glass, awning }, {
        x: x + house.width / 2,
        foot: waterLevel - 0.3,
        // The fronts do not stand in one line: each house a little further back than the wall, or on it.
        z: -W - house.back,
        width: house.width,
        eaves: house.eaves,
        depth: HOUSE_DEPTH,
        gable: house.gable,
        front: flip ? mirrored(FRONTS[front]!) : FRONTS[front]!,
        mirrored: flip,
        relief: RELIEF[front]!,
        gableArt: GABLE,
        plaster: PLASTER,
        roofTint: ROOF_TINTS[i % ROOF_TINTS.length]!,
        seed: i,
      });
      x += house.width;
    }
    // The town goes on behind them: darker, plainer and unlined, so it stays behind (ART_STYLE §8).
    for (let row = 0; row < TOWN_BEHIND.length; row++) {
      const z = -W - HOUSE_DEPTH - 4 - row * 7;
      for (let k = 0, bx = -far - 6; bx < far + 6; k++) {
        const width = 6 + hash(row * 31 + k * 3.3) * 3;
        const eaves = 8 + row * 2.4 + hash(row * 17 + k * 5.1) * 2.2;
        set.place(flat, box(width, eaves, 6, { skip: ["back", "bottom", "top"] }), { x: bx + width / 2, z }, { cast: false, color: TOWN_BEHIND[row] });
        set.place(flat, roofSlopes(width + 0.3, 7, 2.6, "x", 1, "front"), { x: bx + width / 2, y: eaves - 0.1, z }, { cast: false, color: new THREE.Color(TOWN_BEHIND[row]).multiplyScalar(0.8) });
        bx += width;
      }
    }

    // --- The gates: a wall across each end of the street with the canals running under it, a gatehouse over the
    // street with its gate drawn on it, a turret each side, a lantern each side of the gate.
    for (const end of [1, -1]) {
      const gx = end * (L + 0.8);
      const inward = (-end * Math.PI) / 2;
      set.place(masonry, box(1.6, bank + 3.0, W * 2 + 3, { tile: MASONRY_TILE }), { x: gx, y: -bank, z: 0 }, { ink: true });
      set.place(flat, box(1.9, 0.14, W * 2 + 3.3), { x: gx, y: 3.0, z: 0 }, { ink: true, color: STONE_PALE });
      set.place(atlas, box(8, 4.8, 2.2, { front: GATE, left: GATE_STONE, right: GATE_STONE, top: GATE_STONE, back: GATE_STONE, skip: ["bottom"] }), { x: gx, z: 0, ry: inward }, { ink: true });
      set.place(flat, box(2.5, 0.16, 8.3), { x: gx, y: 4.8, z: 0 }, { ink: true, color: STONE_PALE });
      // Battlements along the gatehouse and the wall, a buttress each side of the gate, a hood over it.
      for (let k = -3; k <= 3; k++) set.place(masonry, box(0.5, 0.6, 0.75, { tile: MASONRY_TILE }), { x: gx - end * 0.85, y: 4.96, z: k * 1.2 }, { ink: true });
      for (let k = 0; k < 6; k++) for (const side of [1, -1]) set.place(masonry, box(0.5, 0.5, 0.8, { tile: MASONRY_TILE }), { x: gx - end * 0.55, y: 3.14, z: side * (6.6 + k * 1.3) }, { ink: true });
      for (const side of [1, -1]) {
        set.place(masonry, box(0.7, 3.6, 0.8, { tile: MASONRY_TILE }), { x: end * (L - 0.05), z: side * 3.75 }, { ink: true });
        set.place(flat, box(0.9, 0.14, 1.0), { x: end * (L - 0.05), y: 3.6, z: side * 3.75 }, { ink: true, color: STONE_PALE });
      }
      set.place(flat, box(0.5, 0.22, 6.2), { x: end * (L - 0.02), y: 4.28, z: 0 }, { ink: true, color: STONE_PALE });
      for (const side of [1, -1]) {
        set.place(masonry, box(1.9, bank + 5.6, 1.9, { tile: MASONRY_TILE }), { x: gx, y: -bank, z: side * 5 }, { ink: true });
        set.place(flat, pyramid(2.4, 1.3), { x: gx, y: 5.6, z: side * 5 }, { ink: true, color: SLATE });
        lantern(end * (L - 0.25), 2.5, side * 3.4);
        // The arch the canal runs out under: a dark mouth drawn on the wall at the water.
        set.place(flat, wallQuad(W - S - 0.9, 1.25), { x: end * (L - 0.012), y: waterLevel - 0.05, z: side * (S + W) * 0.5, ry: inward }, { cast: false, color: ARCH_DARK });
        // Its frame stands proud of the wall: two jambs and a lintel.
        const mouth = side * (S + W) * 0.5;
        set.place(flat, box(0.3, 0.3, W - S - 0.3), { x: end * (L - 0.12), y: waterLevel + 1.2, z: mouth }, { ink: true, color: STONE_PALE });
        for (const jamb of [-1, 1]) set.place(masonry, box(0.3, bank + 1.3, 0.36, { tile: MASONRY_TILE }), { x: end * (L - 0.12), y: -bank, z: mouth + jamb * ((W - S) / 2 - 0.28) }, { ink: true });
      }
    }
    // The ground the far town stands on, so nothing of the sky shows between its houses.
    set.place(flat, floorQuad((far + 8) * 2, 30), { y: -bank, z: -W - HOUSE_DEPTH - 14 }, { cast: false, color: TOWN_BEHIND[2] });

    this.group.add(set.build(inkMaterial(ENV_INK)));

    // --- The dais: a plate of dressed stone on the yard, painted as on every arena.
    const R = clockRadius(state);
    if (R !== null) {
      const size = 512;
      const reach = R + 0.06;
      const picture = canvasTexture(size, size, (g) => {
        g.clearRect(0, 0, size, size);
        paintDais(g, state, size / 2 / reach, size / 2);
      });
      const dais = new THREE.Mesh(new THREE.CircleGeometry(reach, 48).rotateX(-Math.PI / 2), toon(0xffffff, picture));
      dais.material.alphaTest = 0.5;
      dais.position.y = 0.016;
      dais.receiveShadow = true;
      this.group.add(dais);
    }

    // --- The water: wherever the layout says canal, and on past the gates as far as the street goes.
    const clamp = (v: number) => Math.max(-L + 0.05, Math.min(L - 0.05, v));
    this.water = new Water({
      x0: -far,
      x1: far,
      // Up to the houses' feet on the far side (they stand a little back from the wall), under the wall on the near one.
      z0: -W - 1.5,
      z1: W + 0.5,
      level: waterLevel,
      wet: (wx, wz) => (wz <= -W ? wz > -W - 1.5 : wz >= W ? wz < W + 0.5 : surfaceAt(state, clamp(wx), wz) === surfaces.canal),
      flow: (wx, wz) => flowAt(state, clamp(wx), Math.max(-W + 0.05, Math.min(W - 0.05, wz))),
      colors: WATER,
    });
    this.group.add(this.water.mesh);

    // Four lanterns' worth of warm light, where the braziers of the other arenas stand: over the street, high
    // enough that no house front or roof right beside one is bleached by it.
    for (const [lx, lz] of [[-L * 0.55, -S], [L * 0.55, -S], [-L * 0.55, S], [L * 0.55, S]] as const) {
      const light = new THREE.PointLight(LANTERN_GLOW, 80, 30, 1.8);
      light.position.set(lx, 7, lz);
      this.group.add(light);
    }
  }

  update(_state: MatchState, time: number): void {
    this.water.update(time);
  }
}

/** Multiplies a geometry's texture coordinates: a pattern laid in meters instead of once over the shape. */
function scaleUv(geometry: THREE.BufferGeometry, u: number, v: number): void {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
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
