// What an arena is drawn as: the same rules in every arena, a look of its own in each (docs/ART_STYLE.md §8). The
// layout in packages/content says what stands where and what it does; this says how the renderer dresses it. Nothing
// here changes a fight.

import * as THREE from "three";
import type { ArenaId } from "@smash/content";
import type { MatchState } from "@smash/sim";
import { shareTexture } from "./gfx.ts";
import { asset } from "../../asset.ts";

/** The drawings in assets/art/arena/ (recipe: assets/art/README.md, "Arena"); arenaLook.test.ts checks each is there. */
export const ARENA_ART = ["floor-garden", "floor-forge", "floor-frost", "ivy-curtain", "ivy-drape", "ivy-clump", "fence-iron", "masonry", "basalt", "ice-wall", "quay-atlas", "roof-tiles", "cobbles", "ripples", "tree", "hedge", "planks", "timber", "crate", "stone-block", "iron-plate", "snow", "steel", "stone-grain", "awning", "floor-press"] as const;
export type ArenaArtId = (typeof ARENA_ART)[number];

/** The light an arena stands in, and what lies round it: the sky, the stands across the chasm and the chasm itself. */
export interface Ambience {
  /** What is behind everything, and what the distance fades into. */
  background: number;
  sun: number;
  sunIntensity: number;
  /** The hemisphere light: from above, from below, and how strong. */
  sky: number;
  ground: number;
  skyIntensity: number;
  /** The stands' tiers across the chasm, nearest first: darker and greyer with distance. */
  stands: readonly [number, number, number, number];
  /** The chasm's rock from its lip down to the glow at the bottom, and the bottom itself from its middle out. */
  abyssWall: readonly [string, string, string, string];
  abyssFloor: readonly [string, string, string];
  /** Fire in the braziers, hot to cool, the coals under it and the light it throws. */
  fire: readonly [string, string];
  coals: number;
  fireLight: number;
}

/** What drifts in the air over the arena: sparks rising from below, or snow coming down. */
export type Motes = "embers" | "snow";

export interface ArenaLook {
  /**
   * The arena is a scene of its own (render/sets/): its ground, its wall and what stands round it are built by that
   * set, and none of the paving, the rim, the stands or the chasm below apply.
   */
  scene?: "quay";
  /**
   * The camera keeps to the arena: the point it looks at stays this far inside the wall at the two ends (`side`),
   * at the far side and at the near one, so the view never slides off into what lies round the arena. For an arena
   * longer than the screen is wide; the round ones fit the view and leave it out.
   */
  cameraKeep?: { side: number; far: number; near: number };
  /** A wooden barrier is a market stall: a counter under a striped awning. */
  stalls?: boolean;
  /** A painting of the whole floor seen from above, laid under the layout's surfaces; without one, the plain slabs. */
  paving?: ArenaArtId;
  /**
   * How a painted paving is laid: how much of its colour is taken out, a wash laid over it (to lift a dark drawing
   * toward the value champions read on), and the tone it darkens to at the wall.
   */
  pavingMute: number;
  pavingWash?: string;
  pavingEdge: string;
  /**
   * Where the middle of the paving's rings lies in its drawing, off the drawing's centre, in fractions of its size
   * (x right, y down, as the image runs). The drawing is shifted by as much, so its rings sit round the arena's middle
   * and the dais, laid over them, is concentric with them. Measured off the drawing (a circle fitted to its rings).
   */
  pavingCentre?: readonly [number, number];
  /** The dais's dressed stone, from its middle to its edge, where it is not the sandstone. */
  dais?: readonly [string, string, string];
  /**
   * What stands on the arena wall. `blocks`: a ring of stone blocks. `fence`: an iron fence between stone piers on a
   * low plinth (round arenas). `forged`: dark blocks with iron teeth, a brazier on each corner. `frozen`: blocks under
   * snow, an ice crystal on each corner.
   */
  rim: "blocks" | "fence" | "forged" | "frozen";
  /**
   * What a wall that cuts sight is built of. `slab`: cast concrete. `ivy`: old masonry grown over with ivy (it hangs
   * on a fence too; a column is the same masonry with an urn of ivy on top, GardenColumn.ts). `anvil`: basalt bound in iron, toothed, lit from under. `ice`: sawn ice under snow. `scene`: the look's own scene
   * draws them, and the layout's stone with them (the buildings round a court, a wall across the
   * street, a statue): the world builds nothing for them.
   */
  walls: "slab" | "ivy" | "anvil" | "ice" | "scene";
  /** A pillar's stone and the trim of its plinth and beam, where they are not the sandstone and dark wood. */
  pillar?: { stone: number; trim: number };
  /** Rifts run in iron-bound troughs painted into the floor. */
  troughs?: boolean;
  motes?: Motes;
  /**
   * How the stage is toned down under the champions, laid over everything the arena is built of (its floor, walls,
   * scenery; not a champion, an effect, the orb or a powder barrel): the share of its colour it keeps and the share
   * of its light. The drawings stay as they are drawn; this keeps the champions the loudest thing on screen.
   */
  tone: { saturation: number; value: number };
  ambience: Ambience;
}

/** Warm dusk over sun-baked stone, a glow far below: the Stone Arena's light, and what the others start from. */
const DUSK: Ambience = {
  background: 0x160e0a,
  sun: 0xffedc6,
  sunIntensity: 2.8,
  sky: 0xaecaff,
  ground: 0x3a2416,
  skyIntensity: 1.64,
  stands: [0x5a4a3e, 0x4e4036, 0x43372e, 0x392f28],
  abyssWall: ["#1b110b", "#150906", "#34100a", "#6e260c"],
  abyssFloor: ["#8a3410", "#551a08", "#260a04"],
  fire: ["#ffb84d", "#bf1f05"],
  coals: 0xff6a1c,
  fireLight: 0xff8a3a,
};

export const ARENA_LOOKS: Record<ArenaId, ArenaLook> = {
  // An overgrown garden court.
  classic: { paving: "floor-garden", pavingMute: 0.3, pavingEdge: "#829e92", dais: ["#f5dfad", "#d8b67d", "#b88966"], pavingCentre: [-19 / 2048, -1 / 2048], rim: "fence", walls: "ivy", tone: { saturation: 0.88, value: 0.92 }, ambience: DUSK },
  // A foundry under the ground (Battlerite's Blackstone Arena by day): soot-dark stone and iron, lit by its own fire.
  forge: {
    paving: "floor-forge",
    pavingMute: 0.15,
    pavingWash: "rgba(214,200,190,.2)",
    pavingEdge: "#987d84",
    dais: ["#c7b6ac", "#b1a09a", "#9c8883"],
    rim: "forged",
    walls: "anvil",
    pillar: { stone: 0x6b6464, trim: 0x3a3432 },
    troughs: true,
    motes: "embers",
    tone: { saturation: 0.86, value: 0.94 },
    ambience: {
      ...DUSK,
      background: 0x120807,
      sun: 0xffd6ac,
      sunIntensity: 2.36,
      sky: 0xa8b9f5,
      ground: 0x3a1a10,
      skyIntensity: 1.49,
      stands: [0x4a3a36, 0x40312e, 0x362927, 0x2c2120],
      abyssWall: ["#170b08", "#190806", "#4a1408", "#a8380c"],
      abyssFloor: ["#c2500f", "#7a2208", "#2e0a04"],
    },
  },
  // A frozen court on a mountain (Blackstone by night, under ice): blue-grey stone, snow, cold light from below.
  frost: {
    paving: "floor-frost",
    pavingMute: 0,
    pavingEdge: "#7082d0",
    dais: ["#e6eef4", "#ccd9f5", "#a5b4d7"],
    rim: "frozen",
    walls: "ice",
    motes: "snow",
    tone: { saturation: 0.92, value: 0.83 },
    ambience: {
      background: 0x0a1018,
      sun: 0xddeeff,
      sunIntensity: 2.1,
      sky: 0xa9b1ff,
      ground: 0x24364a,
      skyIntensity: 1.58,
      stands: [0x46525e, 0x3c4752, 0x323c46, 0x29323b],
      abyssWall: ["#0d141c", "#0a1018", "#11304e", "#2a6a9e"],
      abyssFloor: ["#3f8fc4", "#1c4a74", "#0a1a2c"],
      fire: ["#d6f0ff", "#2f7fd6"],
      coals: 0x9fd4ff,
      fireLight: 0x6ab4ff,
    },
  },
  // An iron works' press hall: the Forge's soot and iron without its fire in the floor, its side walls spiked plates
  // on rails (PressWalls.ts). Its floor: worn flagstones in straight courses, crossed by bands of riveted iron.
  press: {
    paving: "floor-press",
    pavingMute: 0.15,
    pavingEdge: "#727c92",
    dais: ["#dcd4be", "#bcb2af", "#938588"],
    rim: "forged",
    walls: "anvil",
    pillar: { stone: 0x6b6464, trim: 0x3a3432 },
    motes: "embers",
    tone: { saturation: 0.91, value: 0.9 },
    ambience: {
      ...DUSK,
      background: 0x100c0b,
      sun: 0xe5eeff,
      sunIntensity: 2.36,
      sky: 0x81a0de,
      ground: 0x32201a,
      skyIntensity: 1.73,
      stands: [0x4a3e3a, 0x403532, 0x362d2a, 0x2c2522],
      abyssWall: ["#140c0a", "#170a07", "#3a1409", "#86300d"],
      abyssFloor: ["#a2440f", "#6a2008", "#2a0a04"],
    },
  },
  // A street in the old quarter of a town, between two canals: lantern light at dusk. Built by its own set.
  quay: { scene: "quay", stalls: true, cameraKeep: { side: 15, far: 7.5, near: 6 }, pavingMute: 0, pavingEdge: "#ffffff", rim: "blocks", walls: "scene", tone: { saturation: 0.81, value: 0.89 }, ambience: { ...DUSK, background: 0x14100e, sun: 0xffe3c7, sunIntensity: 2.2, sky: 0x92acff, skyIntensity: 1.65 } },
};

/** The look of the arena a match is fought in (the training range's lab stands inside it and shares it). */
export const lookOf = (state: MatchState): ArenaLook => ARENA_LOOKS[state.config.arena ?? "classic"];

export const arenaArtUrl = (id: ArenaArtId): string => asset(`/art/arena/${id}.webp`);

const textures = new Map<ArenaArtId, THREE.Texture>();

/**
 * A drawing as a texture, shared by every match (never disposed). It is usable at once and fills in when the file has
 * loaded. `wrap` is how it repeats along u: a pattern drawn to repeat, or one mirrored at each seam.
 */
export function arenaTexture(id: ArenaArtId, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping): THREE.Texture {
  let t = textures.get(id);
  if (!t) {
    t = shareTexture(new THREE.TextureLoader().load(arenaArtUrl(id)));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = wrap;
    t.wrapT = wrap === THREE.ClampToEdgeWrapping ? wrap : THREE.RepeatWrapping;
    textures.set(id, t);
  }
  return t;
}

/** Small deterministic hash: the same wall gets the same ivy every time it is built. */
export const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
