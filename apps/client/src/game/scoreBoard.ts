// The match score while Tab is held (docs/GAME_DESIGN.md §2 "Match score"): one panel in the middle of the screen, the
// rows of ui/teamBars.ts as plain HTML for the HUD (Hud.ts). The end screen draws the same rows (ui/ScoreBars.tsx).

import { getChampion } from "@smash/content";
import type { ChampionUnit, MatchState, PlayerStats } from "@smash/sim";
import { t } from "../i18n/t.ts";
import { TILES } from "../ui/art.ts";
import { FACE_SHARE, barRow, scoreFigures, type BarRow, type BarSide } from "../ui/teamBars.ts";

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function boardRows(state: MatchState, mine: readonly ChampionUnit[], theirs: readonly ChampionUnit[]): BarRow[] {
  const stats = (team: readonly ChampionUnit[]): PlayerStats[] => team.map((u) => state.stats.players.find((p) => p.unit === u.id)!);
  const [a, b] = [stats(mine), stats(theirs)];
  return scoreFigures().map((figure) => barRow(figure, a, b));
}

const face = (u: ChampionUnit): string => {
  const tile = TILES[u.champion];
  return tile ? `<img src="${tile}" alt="" draggable="false">` : "";
};

/** One team's half of a row: its sum at the outer end, its bar against the longer of the two. */
function half(side: BarSide, me: ChampionUnit, team: readonly ChampionUnit[]): string {
  const parts = team
    .map((u, i) => {
      const p = side.parts[i]!;
      // Nothing done is no part of the bar, not a sliver of it.
      if (p.weight <= 0) return "";
      // A champion alone on its team is the whole bar, and the sum beside it is its number.
      const label = team.length > 1 ? (p.share >= FACE_SHARE ? face(u) : "") + esc(p.text) : "";
      return `<span${u.id === me.id ? ' class="own"' : ""} style="--c:${getChampion(u.champion).color};flex-grow:${p.weight}">${label}</span>`;
    })
    .join("");
  return `<b class="sb-sum${side.leads ? " lead" : ""}">${esc(side.text)}</b><div class="sb-track"><div class="sb-bar" style="width:${(100 * side.share).toFixed(1)}%">${parts}</div></div>`;
}

/** The rows as HTML, the viewer's own parts at full colour (`own`): written again only when it differs from what is shown. */
export function boardRowsHtml(state: MatchState, me: ChampionUnit, mine: readonly ChampionUnit[], theirs: readonly ChampionUnit[]): string {
  return boardRows(state, mine, theirs)
    .map((row) => `<div class="sb-row${row.total ? " total" : ""}"><div class="sb-half me">${half(row.sides[0], me, mine)}</div><small>${esc(row.name)}</small><div class="sb-half foe">${half(row.sides[1], me, theirs)}</div></div>`)
    .join("");
}

/** The head: who is who, each in the colour of its part of the bars and in the same order out from the middle. */
export function boardHeadHtml(me: ChampionUnit, mine: readonly ChampionUnit[], theirs: readonly ChampionUnit[]): string {
  const who = (team: readonly ChampionUnit[]): string =>
    team
      .map((u) => {
        const c = getChampion(u.champion);
        return `<span class="sb-who${u.id === me.id ? " me" : ""}" style="--c:${c.color}">${face(u)}<b>${esc(c.name)}</b>${u.id === me.id ? `<i>${esc(t("you"))}</i>` : ""}</span>`;
      })
      .join("");
  return `<div class="sb-head"><div class="sb-half me">${who(mine)}</div><div class="sb-half foe">${who(theirs)}</div></div>`;
}
