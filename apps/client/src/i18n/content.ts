// The content's text in the language in force (ADR 0037): a champion's role and blurb, an ability's description, an
// arena's name and description, a button's key. What stays as it is in every language: champion, ability and
// companion names, status tags and the terms of a description (*Knockback*, *Wall slam*). Missing a translation, the
// English text is shown.

import { arenas, surfaces, type Ability, type ArenaId, type Champion, type ChampionId, type SurfaceKind } from "@smash/content";
import { KEY_LABELS } from "../ui/icons.ts";
import { lang } from "./locale.ts";
import { RU_ARENAS } from "./ru/arenas.ts";
import { RU_CHAMPIONS } from "./ru/champions/index.ts";
import { RU_SURFACES } from "./ru/surfaces.ts";

const ruChampion = (c: Champion) => (lang.get() === "ru" ? RU_CHAMPIONS[c.id as ChampionId] : undefined);

export const championRole = (c: Champion): string => ruChampion(c)?.role || c.role;

export const championBlurb = (c: Champion): string => ruChampion(c)?.blurb || c.blurb;

/** Ability id → the champion whose kit it is in ("pyra.fireBolt" → pyra). */
const ownerOf = (a: Ability): string => a.id.split(".")[0]!;

/** An ability's description, in the markup of packages/content/src/rich.ts. */
export function abilityDescription(a: Ability): string {
  if (lang.get() !== "ru") return a.description;
  return RU_CHAMPIONS[ownerOf(a) as ChampionId]?.abilities[a.id] || a.description;
}

export const arenaName = (id: ArenaId): string => (lang.get() === "ru" ? RU_ARENAS[id].name : arenas[id].name);

export const arenaDescription = (id: ArenaId): string => (lang.get() === "ru" ? RU_ARENAS[id].description : arenas[id].description);

export const surfaceName = (k: SurfaceKind): string => (lang.get() === "ru" ? RU_SURFACES[k].name : surfaces[k].name);

export const surfaceDescription = (k: SurfaceKind): string => (lang.get() === "ru" ? RU_SURFACES[k].description : surfaces[k].description);

const RU_KEYS: Readonly<Record<string, string>> = { primary: "ЛКМ", secondary: "ПКМ", mobility: "Пробел" };

/** The key a slot is played with, as the interface writes it (LMB, ЛКМ). */
export const keyLabel = (slot: string): string => (lang.get() === "ru" ? RU_KEYS[slot] : undefined) ?? KEY_LABELS[slot] ?? slot;
