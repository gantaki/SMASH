// What an arena is drawn as: the same rules in every arena, a look of its own in each (docs/ART_STYLE.md §8). The
// layout in packages/content says what stands where and what it does; this says how the renderer dresses it. Nothing
// here changes a fight.

import * as THREE from "three";
import type { ArenaId } from "@smash/content";
import type { MatchState } from "@smash/sim";
import { shareTexture } from "./gfx.ts";
import { asset } from "../../asset.ts";

/** The drawings in assets/art/arena/ (recipe: assets/art/README.md, "Arena"); arenaLook.test.ts checks each is there. */
export const ARENA_ART = ["companions", "lab", "dais", "fixtures", "floor-garden", "floor-forge", "floor-frost", "ivy-curtain", "ivy-drape", "ivy-clump", "fence-iron", "masonry", "basalt", "ice-wall", "quay-atlas", "roof-tiles", "cobbles", "ripples", "tree", "hedge", "planks", "timber", "crate", "stone-block", "iron-plate", "snow", "steel", "stone-grain", "awning", "floor-press", "floor-thunder", "roses", "glacial-ice", "oak", "bronze", "thunder-sky", "classic-sky", "forge-sky", "frost-sky", "quay-sky", "press-sky"] as const;
export type ArenaArtId = (typeof ARENA_ART)[number];

/** The light on the arena and the colours of its braziers. */
export interface Ambience {
  /** What is behind everything, and what the distance fades into. */
  background: number;
  sun: number;
  sunIntensity: number;
  /** The hemisphere light: from above, from below, and how strong. */
  sky: number;
  ground: number;
  skyIntensity: number;
  /** Fire in the braziers, hot to cool, the coals under it and the light it throws. */
  fire: readonly [string, string];
  coals: number;
}

/** What drifts in the air over the arena: sparks rising from below, or snow coming down. */
export type Motes = "embers" | "snow";

/** Source pixels, x right and y down. Fit the course just outside the rune band. Without
 * the dais the lab exposes the innermost joint, which may have a slightly different centre.
 * A non-square span corrects an oval course when the crop is laid over the square canvas. */
interface Paving {
  art: Extract<ArenaArtId, `floor-${string}`>;
  centre: readonly [number, number];
  labCentre?: readonly [number, number];
  span: readonly [number, number];
}

/** Crop the painting around the world origin without shifting any layout marks or exposing a seam at the wall. */
export function pavingCrop(paving: Paving, lab: boolean): [number, number, number, number] {
  const [x, y] = lab && paving.labCentre ? paving.labCentre : paving.centre;
  const [w, h] = paving.span;
  return [x - w / 2, y - h / 2, w, h];
}

export interface ArenaLook {
  /** Which set dresses the ground and frames the fight (render/sets/). */
  scene: ArenaId;
  /**
   * The camera keeps to the arena: the point it looks at stays this far inside the wall at the two ends (`side`),
   * at the far side and at the near one, so the view never slides off into what lies round the arena. For an arena
   * longer than the screen is wide; the round ones fit the view and leave it out.
   */
  cameraKeep?: { side: number; far: number; near: number };
  /** A wooden barrier is a market stall: a counter under a striped awning. */
  stalls?: boolean;
  /** A painting of the whole floor seen from above, laid under the layout's surfaces; without one, the plain slabs. */
  paving?: Paving;
  /**
   * How a painted paving is laid: how much of its colour is taken out, a wash laid over it (to lift a dark drawing
   * toward the value champions read on), and the tone it darkens to at the wall.
   */
  pavingMute: number;
  pavingWash?: string;
  pavingEdge: string;
  /** Inner paving in dais.webp. Cells read across, starting at the top left. */
  inlay: 0 | 1 | 2 | 3 | 4 | 5;
  /** The dais's dressed stone, from its middle to its edge, where it is not the sandstone. */
  dais?: readonly [string, string, string];
  /**
   * What stands on the arena wall. `blocks`: a ring of stone blocks. `fence`: an iron fence between stone piers on a
   * low plinth (round arenas). `forged`: dark blocks with iron teeth, a brazier on each corner. `frozen`: blocks under
   * snow, an ice crystal on each corner.
   */
  rim: "lanterns" | "blocks" | "fence" | "forged" | "frozen";
  /**
   * What a wall that cuts sight is built of. `slab`: cast concrete. `ivy`: old masonry grown over with ivy (it hangs
   * on a fence too; a column is the same masonry with an urn of ivy on top, GardenColumn.ts). `anvil`: basalt bound in iron, toothed, lit from under. `ice`: sawn ice under snow. `scene`: the look's own scene
   * draws them, and the layout's stone with them (the buildings round a court, a wall across the
   * street, a statue): the world builds nothing for them.
   */
  walls: "temple" | "slab" | "ivy" | "anvil" | "ice" | "scene";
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

/** Warm dusk over sun-baked stone, the Stone Arena's light, and what the others start from. */
const DUSK: Ambience = {
  background: 0x160e0a,
  sun: 0xffedc6,
  sunIntensity: 2.8,
  sky: 0xaecaff,
  ground: 0x3a2416,
  skyIntensity: 1.64,
  fire: ["#ffb84d", "#bf1f05"],
  coals: 0xff6a1c,
};

export const ARENA_LOOKS: Record<ArenaId, ArenaLook> = {
  // An overgrown garden court.
  classic: {
    scene: "classic",
    inlay: 0,
    paving: { art: "floor-garden", centre: [1005, 1032], labCentre: [1007.25, 1030.5], span: [2000, 1940] },
    pavingMute: 0.27,
    pavingWash: "rgba(161,151,121,.22)",
    pavingEdge: "#6b8b83",
    dais: ["#e4cf9e", "#c5a470", "#b88966"],
    rim: "fence",
    walls: "ivy",
    tone: { saturation: 0.88, value: 0.92 },
    ambience: { ...DUSK, sun: 0xffe6ad, sky: 0xbad9ec, ground: 0x4a5034, sunIntensity: 2.65 },
  },
  // A foundry under the ground (Battlerite's Blackstone Arena by day): soot-dark stone and iron, lit by its own fire.
  forge: {
    scene: "forge",
    inlay: 1,
    paving: { art: "floor-forge", centre: [1022, 1019], labCentre: [1022.5, 1020], span: [2032, 2032] },
    pavingMute: 0.15,
    pavingWash: "rgba(198,170,151,.26)",
    pavingEdge: "#866979",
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
      ground: 0x8c3419,
      skyIntensity: 1.49,
    },
  },
  // A frozen court on a mountain (Blackstone by night, under ice): blue-grey stone, snow, cold light from below.
  frost: {
    scene: "frost",
    inlay: 2,
    paving: { art: "floor-frost", centre: [1019, 1016.5], span: [2024, 1992] },
    pavingMute: 0,
    pavingWash: "rgba(121,148,185,.10)",
    pavingEdge: "#5577aa",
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
      ground: 0x326999,
      skyIntensity: 1.58,
      fire: ["#d6f0ff", "#2f7fd6"],
      coals: 0x9fd4ff,
    },
  },
  // An iron works' press hall: the Forge's soot and iron without its fire in the floor, its side walls spiked plates
  // on rails (PressWalls.ts). Its floor: worn flagstones in straight courses, crossed by bands of riveted iron.
  press: {
    scene: "press",
    inlay: 4,
    // Halfway between the two inner straps and between the two central rivets.
    paving: { art: "floor-press", centre: [1032, 1013.5], span: [2020, 2020] },
    pavingMute: 0.15,
    pavingWash: "rgba(125,138,147,.18)",
    pavingEdge: "#546e81",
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
      ground: 0x235050,
      skyIntensity: 1.73,
    },
  },
  thunder: {
    scene: "thunder",
    inlay: 5,
    paving: { art: "floor-thunder", centre: [511.5, 486.5], labCentre: [512, 485.5], span: [964, 970] },
    pavingMute: 0.1,
    pavingWash: "rgba(128,145,183,.18)",
    pavingEdge: "#acb4cf",
    dais: ["#ab906d", "#ac9070", "#8d7056"],
    rim: "lanterns",
    walls: "temple",
    tone: { saturation: 0.9, value: 0.96 },
    ambience: { ...DUSK, background: 0x675f8a, sky: 0xd2e2ff, ground: 0x7286be, skyIntensity: 1.65, sun: 0xffe4c4, sunIntensity: 2.35 },
  },
  // A street in the old quarter of a town, between two canals: lantern light at dusk. Built by its own set.
  quay: { scene: "quay", inlay: 3, stalls: true, cameraKeep: { side: 15, far: 7.5, near: 6 }, pavingMute: 0, pavingEdge: "#ffffff", rim: "blocks", walls: "scene", tone: { saturation: 0.81, value: 0.89 }, ambience: { ...DUSK, background: 0x14100e, sun: 0xffdab2, sunIntensity: 2.15, sky: 0x92acff, skyIntensity: 1.65 } },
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
