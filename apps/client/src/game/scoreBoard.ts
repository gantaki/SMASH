// The match score while Tab is held (docs/GAME_DESIGN.md §2 "Match score"): one panel in the middle of the screen, a row
// a figure, each team's bar growing out from the figure's name and cut into what each of its champions did. Plain HTML
// for the HUD (Hud.ts); what a row holds is worked out apart from how it is drawn, so it can be tested.

import { getChampion } from "@smash/content";
import { scoreOf, type ChampionUnit, type MatchState, type PlayerStats } from "@smash/sim";
import { fixed, t } from "../i18n/t.ts";
import { TILES } from "../ui/art.ts";

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A part of a bar this wide (of the longer team's bar) has room for its champion's face beside the number. */
const FACE_SHARE = 0.24;

export interface BoardRow {
  name: string;
  /** What each champion did, in the order of its team's list, and the team's sum: as rounded on the screen. */
  mine: number[];
  theirs: number[];
  sums: [mine: number, theirs: number];
  text(n: number): string;
  total?: boolean;
}

const whole = (n: number): string => String(Math.round(n));

/** The rows of the board. Kills are not one of them: they count in the score, and the end screen's table has them. */
export function boardRows(state: MatchState, mine: readonly ChampionUnit[], theirs: readonly ChampionUnit[]): BoardRow[] {
  const figures: { name: string; of(p: PlayerStats): number; text(n: number): string; total?: boolean }[] = [
    { name: t("Damage"), of: (p) => Math.round(p.damage), text: whole },
    { name: t("Protection"), of: (p) => Math.round(p.protection), text: whole },
    { name: t("Control"), of: (p) => Math.round(p.control * 10) / 10, text: (n) => t("{{n}} s", { n: fixed(n, 1) }) },
    { name: t("Score"), of: scoreOf, text: whole, total: true },
  ];
  return figures.map(({ of, ...row }) => {
    const read = (team: readonly ChampionUnit[]): number[] =>
      team.map((u) => {
        const p = state.stats.players.find((x) => x.unit === u.id);
        return p ? of(p) : 0;
      });
    const [a, b] = [read(mine), read(theirs)];
    const sum = (team: number[]): number => team.reduce((s, n) => s + n, 0);
    return { ...row, mine: a, theirs: b, sums: [sum(a), sum(b)] };
  });
}

const face = (u: ChampionUnit): string => {
  const tile = TILES[u.champion];
  return tile ? `<img src="${tile}" alt="" draggable="false">` : "";
};

/** One team's half of a row: its sum at the outer end, its bar against the longer of the two. */
function half(row: BoardRow, side: 0 | 1, team: readonly ChampionUnit[]): string {
  const values = side === 0 ? row.mine : row.theirs;
  const sum = row.sums[side];
  const longest = Math.max(...row.sums);
  const parts = team
    .map((u, i) => {
      const n = values[i]!;
      // Nothing done is no part of the bar, not a sliver of it.
      if (n <= 0) return "";
      // A champion alone on its team is the whole bar, and the sum beside it is its number.
      const label = team.length > 1 ? (n / longest >= FACE_SHARE ? face(u) : "") + esc(row.text(n)) : "";
      return `<span style="--c:${getChampion(u.champion).color};flex-grow:${n}">${label}</span>`;
    })
    .join("");
  const leads = sum > row.sums[side === 0 ? 1 : 0];
  return `<b class="sb-sum${leads ? " lead" : ""}">${esc(row.text(sum))}</b><div class="sb-track"><div class="sb-bar" style="width:${longest > 0 ? ((100 * sum) / longest).toFixed(1) : 0}%">${parts}</div></div>`;
}

/** The rows as HTML: written again only when it differs from what is shown. */
export function boardRowsHtml(state: MatchState, mine: readonly ChampionUnit[], theirs: readonly ChampionUnit[]): string {
  return boardRows(state, mine, theirs)
    .map((row) => `<div class="sb-row${row.total ? " total" : ""}"><div class="sb-half me">${half(row, 0, mine)}</div><small>${esc(row.name)}</small><div class="sb-half foe">${half(row, 1, theirs)}</div></div>`)
    .join("");
}

/** The head: who is who, each in the colour of its part of the bars and in the same order out from the middle. */
export function boardHeadHtml(me: ChampionUnit, mine: readonly ChampionUnit[], theirs: readonly ChampionUnit[]): string {
  const who = (team: readonly ChampionUnit[]): string =>
    team
      .map((u) => {
        const c = getChampion(u.champion);
        return `<span class="sb-who" style="--c:${c.color}">${face(u)}<b>${esc(c.name)}</b>${u.id === me.id ? `<i>${esc(t("you"))}</i>` : ""}</span>`;
      })
      .join("");
  return `<div class="sb-head"><div class="sb-half me">${who(mine)}</div><div class="sb-half foe">${who(theirs)}</div></div>`;
}
