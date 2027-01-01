// A champion's title (ADR 0070): its epithet, worn by a player who has reached the last level of mastery of it.

import { hasTitle, isChampionId } from "@smash/content";
import { t } from "../i18n/t.ts";
import { playbooks } from "./playbooks.ts";

/** The champion's title, in the language in force: what it is called, and what its master may be called. */
export const championTitle = (id: string): string => (isChampionId(id) && id !== "dummy" ? t(playbooks[id].epithet) : "");

/** The title a player of this champion has earned at this level, or nothing. */
export const earnedTitle = (champion: string, level: number | null | undefined): string => (hasTitle(level) ? championTitle(champion) : "");
