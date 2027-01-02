// Every champion's module of code effects (kits.ts). A new champion's module is added here.

import type { ChampionFxFactory } from "./kits.ts";
import { charmFx } from "./Charms.ts";
import { borzaFx } from "./borza/index.ts";
import { efuaFx } from "./efua/index.ts";
import { ferroFx } from "./ferro/index.ts";
import { feintFx } from "./feint/index.ts";
import { foldFx } from "./fold/index.ts";
import { gochuFx } from "./gochu/index.ts";
import { haulFx } from "./haul/index.ts";
import { grakkFx } from "./grakk/index.ts";
import { gulpFx } from "./gulp/index.ts";
import { hushFx } from "./hush/index.ts";
import { latchFx } from "./latch/index.ts";
import { luneFx } from "./lune/index.ts";
import { nagiFx } from "./nagi/index.ts";
import { quillFx } from "./quill/index.ts";
import { tallyFx } from "./tally/index.ts";
import { solaraFx } from "./Solara.ts";
import { trillFx } from "./trill/index.ts";
import { wickFx } from "./wick/index.ts";

import { vargaFx } from "./varga/index.ts";

export const CHAMPION_FX: readonly ChampionFxFactory[] = [charmFx, ferroFx, grakkFx, luneFx, gochuFx, quillFx, tallyFx, hushFx, feintFx, haulFx, latchFx, trillFx, nagiFx, solaraFx, wickFx, foldFx, gulpFx, borzaFx, efuaFx, vargaFx];
