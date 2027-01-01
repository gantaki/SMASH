// The match score as two teams' bars (docs/GAME_DESIGN.md §2 "Match score"): each row is a figure, each half of it one
// team, its bar cut by champion. What a row holds, apart from how it is drawn: the HUD's board on Tab (game/scoreBoard.ts,
// plain HTML) and the end screen (ui/ScoreBars.tsx, React) read the same rows, so the two never disagree.

import type { PlayerStats } from "@smash/sim";
import { scoreOf } from "@smash/sim";
import { fixed, t } from "../i18n/t.ts";

/** A part of a bar this wide (of the longer team's bar) has room for its champion's face beside the number. */
export const FACE_SHARE = 0.24;

interface Named {
  name: string;
  /** What it counts, for the pointer. */
  hint?: string;
  /** The row the others add up to. */
  total?: boolean;
}
/** Something a team adds up: damage, seconds, casts. As rounded on the screen, so that the parts read as their sum. */
export interface Amount extends Named {
  of(p: PlayerStats): number;
  text?(n: number): string;
}
/** Something that does not add up: how many of the tries worked. A team's is its hits over its tries. */
export interface Rate extends Named {
  rate(p: PlayerStats): [hits: number, tries: number];
}
export type Figure = Amount | Rate;

export interface BarPart {
  /** What it takes of its team's bar: what it did, or for a rate the same for everyone. */
  weight: number;
  /** How long it is against the longer team's bar; for a rate, how much of its own place is filled. */
  share: number;
  text: string;
  /** For a rate: the hits over the tries ("19/34"); "" where nothing was tried. */
  tries?: string;
}
export interface BarSide {
  text: string;
  /** The team's bar against the longer of the two, 0..1. */
  share: number;
  /** One a champion, in the order of the team's list. */
  parts: BarPart[];
  /** Ahead of the other team; neither is when they are level. */
  leads: boolean;
}
export interface BarRow extends Named {
  rate: boolean;
  sides: [mine: BarSide, theirs: BarSide];
}

export const seconds = (n: number): string => t("{{n}} s", { n: fixed(n, 1) });
/** Seconds as they are shown, to a tenth. */
export const tenths = (n: number): number => Math.round(n * 10) / 10;

/** The score and what it is made of, but for the kills: they count in it and have no row of their own. */
export function scoreFigures(): Amount[] {
  return [
    { name: t("Damage"), hint: t("Damage dealt to enemy champions"), of: (p) => Math.round(p.damage) },
    { name: t("Protection"), hint: t("Healing on yourself and allies plus damage prevented by shields, guards and stances"), of: (p) => Math.round(p.protection) },
    { name: t("Control"), hint: t("Seconds of control on enemies; a slow counts for less than a stun"), of: (p) => tenths(p.control), text: seconds },
    { name: t("Score"), of: scoreOf, total: true },
  ];
}

const sum = (team: readonly number[]): number => team.reduce((s, n) => s + n, 0);

export function barRow(figure: Figure, mine: readonly PlayerStats[], theirs: readonly PlayerStats[]): BarRow {
  const { name, hint, total } = figure;
  if ("rate" in figure) {
    const percent = (hits: number, tries: number): string => (tries ? `${Math.round((100 * hits) / tries)}%` : "—");
    const teams = [mine, theirs].map((team) => team.map((p) => figure.rate(p)));
    const rates = teams.map((team) => [sum(team.map((r) => r[0])), sum(team.map((r) => r[1]))] as const);
    const worth = rates.map(([hits, tries]) => (tries ? hits / tries : 0));
    const side = (i: 0 | 1): BarSide => ({
      text: percent(...rates[i]!),
      share: 1,
      leads: worth[i]! > worth[1 - i]!,
      parts: teams[i]!.map(([hits, tries]) => ({ weight: 1, share: tries ? hits / tries : 0, text: percent(hits, tries), tries: tries ? `${hits}/${tries}` : "" })),
    });
    return { name, hint, total, rate: true, sides: [side(0), side(1)] };
  }
  const text = figure.text ?? String;
  const values = [mine, theirs].map((team) => team.map((p) => figure.of(p)));
  const sums = values.map(sum);
  const longest = Math.max(...sums);
  const side = (i: 0 | 1): BarSide => ({
    text: text(sums[i]!),
    share: longest > 0 ? sums[i]! / longest : 0,
    leads: sums[i]! > sums[1 - i]!,
    parts: values[i]!.map((n) => ({ weight: n, share: longest > 0 ? n / longest : 0, text: text(n) })),
  });
  return { name, hint, total, rate: false, sides: [side(0), side(1)] };
}
