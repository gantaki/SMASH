import { describe, expect, it } from "vitest";
import { championOfSlot, champions, createMatch, scoreOf } from "@smash/sim";
import { boardHeadHtml, boardRows, boardRowsHtml } from "./scoreBoard.ts";

function fight() {
  const state = createMatch({ mode: "duel", testGround: true, seed: 3, players: ["pyra", "ferro", "solara", "hush"].map((champion) => ({ champion, controller: "human" as const })) });
  const me = championOfSlot(state, 0)!;
  const all = champions(state);
  const mine = all.filter((u) => u.team === me.team);
  const theirs = all.filter((u) => u.team !== me.team);
  const stats = (u: { id: number }) => state.stats.players.find((p) => p.unit === u.id)!;
  return { state, me, mine, theirs, stats };
}

describe("the match score on Tab (scoreBoard.ts)", () => {
  it("has damage, protection, control and the score, and no row of kills", () => {
    const { state, mine, theirs, stats } = fight();
    Object.assign(stats(mine[0]!), { damage: 120.4, protection: 10, control: 1.26, kills: 2 });
    const rows = boardRows(state, mine, theirs);
    expect(rows.map((r) => r.name)).toEqual(["Damage", "Protection", "Control", "Score"]);
    expect(rows.map((r) => r.sides[0].parts[0]!.text)).toEqual(["120", "10", "1.3 s", String(scoreOf(stats(mine[0]!)))]);
  });

  it("sums a team as its parts read, and lights the sum of the team ahead, neither when level", () => {
    const { state, me, mine, theirs, stats } = fight();
    stats(mine[0]!).damage = 30.4;
    stats(mine[1]!).damage = 20.4;
    stats(theirs[0]!).damage = 40;
    expect(boardRows(state, mine, theirs)[0]!.sides.map((s) => s.text)).toEqual(["50", "40"]);
    const [damage, protection] = boardRowsHtml(state, me, mine, theirs).split('<div class="sb-row').slice(1);
    expect(damage).toContain('<b class="sb-sum lead">50</b>');
    expect(damage).toContain('<b class="sb-sum">40</b>');
    expect(damage).toContain("width:80.0%");
    expect(protection).not.toContain("lead");
  });

  it("gives a champion that did nothing no part of the bar, and a small part no face", () => {
    const { state, me, mine, theirs, stats } = fight();
    stats(mine[0]!).damage = 95;
    stats(mine[1]!).damage = 5;
    const damage = boardRowsHtml(state, me, mine, theirs).split('<div class="sb-row')[1]!;
    expect(damage.match(/<span /g)).toHaveLength(2);
    expect(damage.match(/<img /g)).toHaveLength(1);
  });

  it("leaves a duel's bars bare: the sum beside one is its champion's number", () => {
    const { state, me, mine, theirs, stats } = fight();
    stats(mine[0]!).damage = 95;
    const damage = boardRowsHtml(state, me, mine.slice(0, 1), theirs.slice(0, 1)).split('<div class="sb-row')[1]!;
    expect(damage).toMatch(/<span [^>]*><\/span>/);
    expect(damage.match(/95/g)).toHaveLength(2);
  });

  it("keeps the viewer's own parts at full colour, and nobody else's", () => {
    const { state, me, mine, theirs, stats } = fight();
    for (const u of [...mine, ...theirs]) stats(u).damage = 50;
    const damage = boardRowsHtml(state, me, mine, theirs).split('<div class="sb-row')[1]!;
    expect(damage.match(/<span /g)).toHaveLength(4);
    expect(damage.match(/class="own"/g)).toHaveLength(1);
    expect(damage).toMatch(/class="own" style="--c:#ff7a2b/);
  });

  it("marks the viewer in the head", () => {
    const { me, mine, theirs } = fight();
    const head = boardHeadHtml(me, mine, theirs);
    expect(head.match(/<i>/g)).toHaveLength(1);
    expect(head).toContain("<b>Pyra</b><i>you</i>");
  });
});
