import { solara } from "./solara.ts";
// Every playable champion's text in Russian (ADR 0037): one file a champion, as in packages/content/src/champions.
import type { ChampionId } from "@smash/content";
import { nagi } from "./nagi.ts";
import { ferro } from "./ferro.ts";
import { borza } from "./borza.ts";
import { efua } from "./efua.ts";
import { muran } from "./muran.ts";
import { cairn } from "./cairn.ts";
import { feint } from "./feint.ts";
import { fold } from "./fold.ts";
import { gochu } from "./gochu.ts";
import { grakk } from "./grakk.ts";
import { gulp } from "./gulp.ts";
import { haul } from "./haul.ts";
import { hush } from "./hush.ts";
import { latch } from "./latch.ts";
import { lune } from "./lune.ts";
import { pyra } from "./pyra.ts";
import { quill } from "./quill.ts";
import { tally } from "./tally.ts";
import { trill } from "./trill.ts";
import { wick } from "./wick.ts";
import type { ChampionText } from "./types.ts";

export type { ChampionText } from "./types.ts";

export const RU_CHAMPIONS: Readonly<Partial<Record<ChampionId, ChampionText>>> = {
  pyra,
  grakk,
  cairn,
  lune,
  gochu,
  quill,
  tally,
  hush,
  feint,
  gulp,
  wick,
  latch,
  fold,
  trill,
  solara,
  haul,
  borza,
  ferro,
  nagi,
  efua,
  muran,
};
