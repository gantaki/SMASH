// Drawn art served from assets/art/ (style: docs/ART_STYLE.md, recipe: assets/art/README.md). Keyed by the ids used in content.
// An id without an entry falls back to the line icons in icons.ts, so new content works before its art exists.

const ABILITY_ICON_IDS = [
  ...["bolt", "orb", "blink", "shield", "wisp", "meteor"],
  ...["cleave", "axethrow", "leap", "counter", "paw", "whirl"],
  ...["maul", "wall", "ram", "stoneskin", "boulder", "colosseum"],
  ...["shard", "ebb", "float", "well", "moon", "maelstrom"],
  ...["claw", "tteok", "scuttle", "steam", "kimchi", "ramen"],
  // Quill: the fan of quills (spray), the single quill (needle) and the curled-up porcupine (tumble) were drawn for his
  // first kit and kept where they still say what the button does. The great spike (impaler) is drawn and unused.
  ...["spray", "needle", "tumble", "bristle", "hoglet", "quillburst"],
  // Tally: `longshot` is hers; the icon of that id drawn for Quill's first kit was replaced.
  ...["bullet", "longshot", "kickback", "overwind", "ticker", "drumfire"],
  ...["mothdust", "lullaby", "flit", "wingbeat", "lanternMoth", "vigil"],
  // Drawn for the seventh buttons cut in November 2026 and used again by the E skills (ADR 0020): the shield (Shield
  // Bash), the cracked slab (Fault Line), the claw (Pinch Toss), the ring of fire (Firewall), the lifting hand (Adrift),
  // the wave (Repulse).
  ...["bash", "shatter", "spicycrab", "ring", "lift", "surge"],
] as const;
const PORTRAIT_IDS = ["pyra", "grakk", "cairn", "lune", "gochu", "quill", "tally", "hush"] as const;

const index = (dir: string, ids: readonly string[]): Record<string, string> => Object.fromEntries(ids.map((id) => [id, `/art/${dir}/${id}.webp`]));

/** Ability icon id → square drawn icon. */
export const ABILITY_ART: Record<string, string> = index("abilities", ABILITY_ICON_IDS);

/** Champion id → waist-up cutout on a transparent background. */
export const PORTRAITS: Record<string, string> = index("portraits", PORTRAIT_IDS);

/** Champion id → square close-up for the champion-select tile. */
export const TILES: Record<string, string> = index("tiles", PORTRAIT_IDS);

/** Play mode → drawn icon for the menu's mode buttons. */
export const MODE_ART: Record<"duel" | "duel2" | "online" | "training" | "carom", string> = {
  duel: "/art/ui/mode-duel.webp",
  // 2v2 shares the crossed swords until it has an icon of its own.
  duel2: "/art/ui/mode-duel.webp",
  online: "/art/ui/mode-online.webp",
  training: "/art/ui/mode-training.webp",
  // The Carom table shares the crossed swords until it has an icon of its own.
  carom: "/art/ui/mode-duel.webp",
};
