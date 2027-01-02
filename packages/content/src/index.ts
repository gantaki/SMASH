import { solara } from "./champions/solara.ts";
import { dummy } from "./champions/dummy.ts";
import { pyra } from "./champions/pyra.ts";
import { grakk } from "./champions/grakk.ts";
import { cairn } from "./champions/cairn.ts";
import { lune } from "./champions/lune.ts";
import { gochu } from "./champions/gochu.ts";
import { quill } from "./champions/quill.ts";
import { tally } from "./champions/tally.ts";
import { hush } from "./champions/hush.ts";
import { feint } from "./champions/feint.ts";
import { gulp } from "./champions/gulp.ts";
import { wick } from "./champions/wick.ts";
import { latch } from "./champions/latch.ts";
import { fold } from "./champions/fold.ts";
import { trill } from "./champions/trill.ts";
import { haul } from "./champions/haul.ts";
import { nagi } from "./champions/nagi.ts";
import { ferro } from "./champions/ferro.ts";
import { borza } from "./champions/borza.ts";
import { efua } from "./champions/efua.ts";
import { varga } from "./champions/varga.ts";
import type { Ability, Champion } from "./types.ts";

export * from "./types.ts";
export * from "./statuses.ts";
export * from "./rich.ts";
export * from "./links.ts";
export * from "./immaterial.ts";
export { score } from "./score.ts";
export { hasTitle, mastery, masteryLevel, masteryXp, totalXp, type MasteryLevel, type Played } from "./mastery.ts";
export { withEx } from "./champions/ex.ts";
export { ARENA_WALL, BODY_IMPACT, HEALTH_BLOCK, OBSTACLES, arena, healthBlocks, orbHp, rules, defaultTuning } from "./arena.ts";
export { botDifficulty, botWalkLead, BOT_DIFFICULTIES, training } from "./bots.ts";
export { lab, surfaces } from "./lab.ts";
export { arenas, ARENA_IDS, isArenaId, type ArenaId } from "./arenas.ts";
export { testGround } from "./testGround.ts";
export { wisp, hound, standard, boulder, moon, kimchiJar, owl, hoglet, ticker, lanternMoth, double, tadpole, stake, crane, tuningFork, anchor } from "./companions.ts";
export { votive, spirit, bat } from "./companions.ts";
export { pyra, grakk, cairn, lune, gochu, quill, tally, hush, feint, gulp, latch, fold, trill, haul, borza, ferro, solara, nagi, dummy };
export { wick, efua, varga };

/** Register a new champion here; everything else (sim, bots, UI) picks it up from this map. */
export const champions = { pyra, grakk, cairn, lune, gochu, quill, tally, hush, feint, gulp, wick, latch, fold, trill, haul, borza, ferro, solara, nagi, efua, varga, dummy } satisfies Record<string, Champion>;

export type ChampionId = keyof typeof champions;

export const championList: readonly Champion[] = Object.values(champions);

/** Champions a player can pick. */
export const playableChampions: readonly Champion[] = championList.filter((c) => c.playable);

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
  // What the basic attack's button is while a mouth is full (MouthSpec.spit) is an ability with an id of its own.
  if (c.mouth) abilityIndex.set(c.mouth.spit.id, c.mouth.spit);
}

/** Looks an ability up by its id ("pyra.fireBolt"; an EX version has its own: "pyra.blink.ex"). Presentation uses it to resolve events to data. */
export const abilityById = (id: string): Ability | undefined => abilityIndex.get(id);

/** The ability an EX version belongs to (AbilityCommon.ex), or undefined when `id` is not an EX ability. */
export const exBaseOf = (id: string): Ability | undefined => exIndex.get(id);
