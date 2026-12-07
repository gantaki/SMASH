// Drawn art served from assets/art/ (style: docs/ART_STYLE.md, recipe: assets/art/README.md). Keyed by the ids used in content.
// An id without an entry falls back to the line icons in icons.ts, so new content works before its art exists.

const ABILITY_ICON_IDS = [
  ...["bolt", "orb", "blink", "shield", "wisp", "meteor"],
  ...["cleave", "axethrow", "leap", "counter", "paw", "whirl"],
  ...["maul", "wall", "ram", "stoneskin", "boulder", "colosseum"],
  ...["shard", "ebb", "float", "well", "moon", "maelstrom"],
  ...["claw", "tteok", "scuttle", "steam", "kimchi", "ramen"],
  // Hystrix: the fan of quills (spray), the single quill (needle) and the curled-up porcupine (tumble) were drawn for his
  // first kit and kept where they still say what the button does. The great spike (impaler) is drawn and unused.
  ...["spray", "needle", "tumble", "bristle", "hoglet", "quillburst"],
  // Tala: `longshot` is hers; the icon of that id drawn for Hystrix's first kit was replaced.
  ...["bullet", "longshot", "kickback", "overwind", "ticker", "drumfire"],
  ...["mothdust", "lullaby", "flit", "wingbeat", "lanternMoth", "vigil"],
  // Drawn for the old seventh buttons and used again by the E skills (ADR 0021): the shield (Shield
  // Bash), the cracked slab (Fault Line), the claw (Pinch Toss), the ring of fire (Firewall), the lifting hand (Adrift),
  // the wave (Repulse).
  ...["bash", "shatter", "spicycrab", "ring", "lift", "surge"],
  // Chanchu to Rosmar, a kit a row: LMB, RMB, Space, Q, E, the companion, the ultimate. Chanchu has an
  // eighth: Spit Out, what his LMB is while his mouth is full.
  ...["spitball", "tongue", "bellyflop", "openwide", "bog", "tadpole", "biggulp", "spitout"],
  ...["note", "encore", "flutter", "allegro", "fermata", "tuningFork", "daCapo"],
  // Tenebra's Votives have their line icon until theirs is drawn (the Snuffer's, drawn for the R they replaced, is
  // kept in assets/art/abilities/ and unused).
  ...["drip", "hexCandle", "smoke", "melt", "jinx", "effigy"],
  ...["quickFeather", "pincer", "switch", "fakeOut", "lure", "double", "mirrors"],
  ...["paperDart", "crease", "slip", "pleat", "paperFrog", "crane", "foldOver"],
  ...["fang", "dragline", "pounce", "backflip", "silkspray", "stake", "frenzy"],
  ...["gaff", "harpoon", "bellyslide", "blubber", "tangle", "anchor", "heave"],
] as const;
// Every champion has a portrait and a tile (for Chanchu to Rosmar, the owner's pick of two concepts each,
// art-source/characters/<id>/) and drawn ability icons (above).
const PORTRAIT_IDS = ["pyra", "grakk", "cairn", "lune", "gochu", "quill", "tally", "hush", "gulp", "trill", "wick", "feint", "fold", "latch", "haul"] as const;

const index = (dir: string, ids: readonly string[]): Record<string, string> => Object.fromEntries(ids.map((id) => [id, `/art/${dir}/${id}.webp`]));

/** Ability icon id → square drawn icon. */
export const ABILITY_ART: Record<string, string> = index("abilities", ABILITY_ICON_IDS);

/** Champion id → waist-up cutout on a transparent background. */
export const PORTRAITS: Record<string, string> = index("portraits", PORTRAIT_IDS);

/** Champion id → square close-up for the champion-select tile. */
export const TILES: Record<string, string> = index("tiles", PORTRAIT_IDS);

/** The game's brushed wordmark (ART_STYLE §7). */
export const LOGO = "/art/ui/logo.webp";

/**
 * The loading screen's pictures (also linked from index.html, which draws the screen before the script arrives): the
 * logo without its swoosh, the swoosh alone on the same canvas (the bar), and the dark arena floor behind them.
 */
export const LOADING_ART = {
  word: "/art/ui/logo-plain.webp",
  swoosh: "/art/ui/logo-swoosh.webp",
  background: "/art/ui/loading-bg.webp",
} as const;

/** Play mode → drawn icon for the menu's mode buttons. */
export const MODE_ART: Record<"duel" | "duel2" | "online" | "training", string> = {
  // A clockwork gladiator, the bot you fight; 2v2 has the crossed swords.
  duel: "/art/ui/mode-bot.webp",
  duel2: "/art/ui/mode-duel.webp",
  online: "/art/ui/mode-online.webp",
  training: "/art/ui/mode-training.webp",
};
