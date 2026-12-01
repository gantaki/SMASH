import { dummy } from "./champions/dummy.ts";
import { pyra } from "./champions/pyra.ts";
import { grakk } from "./champions/grakk.ts";
import { cairn } from "./champions/cairn.ts";
import { lune } from "./champions/lune.ts";
import { gochu } from "./champions/gochu.ts";
import { quill } from "./champions/quill.ts";
import { tally } from "./champions/tally.ts";
import { hush } from "./champions/hush.ts";
import { cue } from "./champions/cue.ts";
import { rail } from "./champions/rail.ts";
import { arenas, type ArenaId } from "./arenas.ts";
import type { Ability, Champion } from "./types.ts";

export * from "./types.ts";
export * from "./statuses.ts";
export * from "./rich.ts";
export { HEALTH_BLOCK, arena, healthBlocks, rules, defaultTuning } from "./arena.ts";
export { botDifficulty, BOT_DIFFICULTIES, training } from "./bots.ts";
export { lab, surfaces } from "./lab.ts";
export { arenas, ARENA_IDS, isArenaId, type ArenaId } from "./arenas.ts";
export { wisp, hound, boulder, moon, kimchiJar, owl, hoglet, ticker, lanternMoth } from "./companions.ts";
export { pyra, grakk, cairn, lune, gochu, quill, tally, hush, dummy, cue, rail };

/** Register a new champion here; everything else (sim, bots, UI) picks it up from this map. */
export const champions = { pyra, grakk, cairn, lune, gochu, quill, tally, hush, dummy, cue, rail } satisfies Record<string, Champion>;

export type ChampionId = keyof typeof champions;

export const championList: readonly Champion[] = Object.values(champions);

/** The ordinary roster: champions a player can pick on the arenas fought by the ordinary rules. */
export const playableChampions: readonly Champion[] = championList.filter((c) => c.playable && !c.ruleset);

/**
 * Champions a player (or a bot) can pick on an arena: those made for its rules (Champion.ruleset) on an arena with a
 * ruleset (the Carom table: Cue and Rail), the ordinary roster everywhere else.
 */
export const rosterFor = (arena: ArenaId): readonly Champion[] => {
  const ruleset = arenas[arena].ruleset;
  return championList.filter((c) => c.playable && c.ruleset === ruleset);
};

/** `id` if it can be picked on the arena, otherwise the arena roster's `nth` champion (round the roster). */
export const fitChampion = (id: string, arena: ArenaId, nth = 0): ChampionId => {
  const roster = rosterFor(arena);
  if (roster.some((c) => c.id === id)) return id as ChampionId;
  return roster[nth % roster.length]!.id as ChampionId;
};

export const isChampionId = (id: string): id is ChampionId => Object.hasOwn(champions, id);

export const getChampion = (id: string): Champion => {
  const c = (champions as Record<string, Champion>)[id];
  if (!c) throw new Error(`Unknown champion: ${id}`);
  return c;
};

const abilityIndex = new Map<string, Ability>();
/** EX ability id → the ability it is the EX version of. */
const exIndex = new Map<string, Ability>();
for (const c of championList) {
  for (const a of Object.values(c.abilities)) {
    if (!a) continue;
    abilityIndex.set(a.id, a);
    if (a.ex) {
      abilityIndex.set(a.ex.id, a.ex);
      exIndex.set(a.ex.id, a);
    }
  }
}

/** Looks an ability up by its id ("pyra.fireBolt"; an EX version has its own: "pyra.blink.ex"). Presentation uses it to resolve events to data. */
export const abilityById = (id: string): Ability | undefined => abilityIndex.get(id);

/** The ability an EX version belongs to (AbilityCommon.ex), or undefined when `id` is not an EX ability. */
export const exBaseOf = (id: string): Ability | undefined => exIndex.get(id);
