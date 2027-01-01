// The content's text in the language in force (ADR 0037): a champion's role and blurb, an ability's description, an
// arena's name and description, what a status does, a button's key. What stays as it is in every language: champion, ability and
// companion names, status tags and the terms of a description (*Knockback*, *Wall slam*). Missing a translation, the
// English text is shown.

import { STATUSES, arenas, surfaces, type Ability, type ArenaId, type Champion, type ChampionId, type StatusId, type SurfaceKind } from "@smash/content";
import { KEY_LABELS } from "../ui/icons.ts";
import { translationOf } from "./languages.ts";
import { lang } from "./locale.ts";

const tr = () => translationOf(lang.get());

const championText = (c: Champion) => tr()?.champions[c.id as ChampionId];

export const championRole = (c: Champion): string => championText(c)?.role || c.role;

export const championBlurb = (c: Champion): string => championText(c)?.blurb || c.blurb;

/** Ability id → the champion whose kit it is in ("pyra.fireBolt" → pyra). */
const ownerOf = (a: Ability): string => a.id.split(".")[0]!;

/** An ability's description, in the markup of packages/content/src/rich.ts. */
export function abilityDescription(a: Ability): string {
  return tr()?.champions[ownerOf(a) as ChampionId]?.abilities[a.id] || a.description;
}

/** The details under a description (Alt in a fight, the kit sheet in the menu), a rule each; none for an ability that has nothing to add. */
export function abilityDetails(a: Ability): readonly string[] {
  return tr()?.champions[ownerOf(a) as ChampionId]?.details?.[a.id] ?? a.details ?? [];
}

export const arenaName = (id: ArenaId): string => tr()?.arenas[id].name || arenas[id].name;

export const arenaDescription = (id: ArenaId): string => tr()?.arenas[id].description || arenas[id].description;

export const surfaceName = (k: SurfaceKind): string => tr()?.surfaces[k].name || surfaces[k].name;

export const surfaceDescription = (k: SurfaceKind): string => tr()?.surfaces[k].description || surfaces[k].description;

/** What a status does, in a line: the popup over its tag in a description. */
export const statusDescription = (id: StatusId): string => tr()?.statuses[id] || STATUSES[id].description;

/** The key a slot is played with, as the interface writes it (LMB, ЛКМ). */
export const keyLabel = (slot: string): string => tr()?.keys[slot] ?? KEY_LABELS[slot] ?? slot;
