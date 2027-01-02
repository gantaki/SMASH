// Drawn art served from assets/art/ (style: docs/ART_STYLE.md, recipe: assets/art/README.md). Keyed by the ids used in content.
// An id without an entry falls back to the line icons in icons.ts, so new content works before its art exists.

import { ARENA_IDS, type ArenaId } from "@smash/content";
import { asset } from "../asset.ts";

const ABILITY_ICON_IDS = [
  ...["bloodOrb", "vein", "possession", "bloodPact", "openWound", "bat", "bloodRite"],
  ...["cowrie", "spiritRush", "shroud", "dread", "maskCircle", "spirit", "masquerade"],
  ...["crossbolt", "windlass", "netbolt", "bound", "chase", "snare", "paw", "pack"],
  ...["nagiNeedle", "nagiBaste", "nagiBackstitch", "nagiSnare", "nagiSeam", "nagiSpool", "nagiCut"],
  ...["ferroDisc", "polarity", "disassemble", "plating", "ferroFlux", "lodestone", "singularity", "remanence"],
  ...["bolt", "orb", "blink", "shield", "wisp", "meteor"],
  ...["cleave", "axethrow", "leap", "counter", "standard", "whirl"],
  ...["maul", "wall", "ram", "stoneskin", "boulder", "colosseum"],
  ...["shard", "ebb", "float", "well", "moon", "maelstrom"],
  ...["claw", "tteok", "scuttle", "steam", "kimchi", "ramen"],
  // Hystrix: the fan of quills (spray), the single quill (needle) and the curled-up porcupine (tumble) were drawn for his
  // first kit and kept where they still say what the button does. The great spike (impaler) is drawn and unused.
  ...["spray", "needle", "tumble", "bristle", "quillrain", "hoglet", "quillburst"],
  // Tala: `longshot` is hers; the icon of that id drawn for Hystrix's first kit was replaced.
  ...["bullet", "longshot", "kickback", "overwind", "net", "ticker", "drumfire"],
  ...["mothdust", "lullaby", "flit", "wingbeat", "lanternMoth", "vigil"],
  // Drawn for the old seventh buttons and used again by the E skills (ADR 0021): the shield (Shield
  // Bash), the cracked slab (Fault Line), the claw (Pinch Toss), the ring of fire (Firewall), the lifting hand (Adrift),
  // the wave (Repulse).
  ...["bash", "shatter", "spicycrab", "ring", "lift", "surge"],
  // Chanchu to Rosmar, a kit a row: LMB, RMB, Space, Q, E, the companion, the ultimate. Chanchu has an
  // eighth: Spit Out, what his LMB is while his mouth is full.
  ...["spitball", "tongue", "bellyflop", "openwide", "bog", "tadpole", "biggulp", "spitout"],
  ...["note", "encore", "flutter", "allegro", "fermata", "tuningFork", "daCapo"],
  ...["solarSpark", "giftOfLife", "sunrise", "solarCover", "solarFlare", "secondSun", "secondDawn", "solarWind"],
  ...["drip", "hexCandle", "smoke", "melt", "waxSeal", "jinx", "votives", "effigy"],
  ...["quickFeather", "pincer", "switch", "fakeOut", "lure", "double", "mirrors"],
  ...["paperDart", "crease", "slip", "pleat", "paperFrog", "crane", "foldOver"],
  ...["fang", "dragline", "pounce", "backflip", "silkspray", "stake", "frenzy"],
  ...["gaff", "harpoon", "bellyslide", "blubber", "tangle", "anchor", "heave"],
] as const;
// Every champion has a portrait and a tile (for Chanchu to Rosmar, the owner's pick of two concepts each,
// art-source/characters/<id>/) and drawn ability icons (above).
const PORTRAIT_IDS = ["pyra", "grakk", "cairn", "lune", "gochu", "quill", "tally", "hush", "gulp", "trill", "wick", "feint", "fold", "latch", "haul", "borza", "ferro", "solara", "nagi", "efua", "varga"] as const;

const index = (dir: string, ids: readonly string[]): Record<string, string> => Object.fromEntries(ids.map((id) => [id, asset(`/art/${dir}/${id}.webp`)]));

/** Ability icon id → square drawn icon. */
export const ABILITY_ART: Record<string, string> = index("abilities", ABILITY_ICON_IDS);

/** Champion id → waist-up cutout on a transparent background. */
export const PORTRAITS: Record<string, string> = index("portraits", PORTRAIT_IDS);

/**
 * Champion id → the same cutout at 400 × 600, a fifth of its bytes: what the loading screen before a fight shows (its
 * frames are small), fetched with the title screen so that a line-up never waits for its faces. Made from the
 * portraits by `pnpm portraits:small` (assets/art/README.md).
 */
export const PORTRAITS_SMALL: Record<string, string> = index("portraits-small", PORTRAIT_IDS);

/** Champion id → square close-up for the champion-select tile. */
export const TILES: Record<string, string> = index("tiles", PORTRAIT_IDS);

/** The game's brushed wordmark (ART_STYLE §7). */
export const LOGO = asset("/art/ui/logo.webp");

/**
 * The loading screen's pictures (also linked from index.html, which draws the screen before the script arrives): the
 * logo without its swoosh, the swoosh alone on the same canvas (the bar), and the dark arena floor behind them.
 */
export const LOADING_ART = {
  word: asset("/art/ui/logo-plain.webp"),
  swoosh: asset("/art/ui/logo-swoosh.webp"),
  background: asset("/art/ui/loading-bg.webp"),
} as const;

/** The menu's doors and Practice's tabs → drawn icon. */
export const MODE_ART: Record<"quick" | "rooms" | "practice" | "bots" | "training", string> = {
  // The crossed swords: a fight against people.
  quick: asset("/art/ui/mode-duel.webp"),
  rooms: asset("/art/ui/mode-online.webp"),
  // A clockwork gladiator, the bot you fight.
  practice: asset("/art/ui/mode-bot.webp"),
  bots: asset("/art/ui/mode-bot.webp"),
  training: asset("/art/ui/mode-training.webp"),
};

/** Arena id → a still of the arena from above, as its demo fight shows it, for the arena pickers (assets/art/README.md). */
export const ARENA_THUMBS: Record<ArenaId, string> = Object.fromEntries(ARENA_IDS.map((id) => [id, asset(`/art/arena-thumbs/${id}.webp`)])) as Record<ArenaId, string>;
