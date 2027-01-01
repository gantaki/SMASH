// Mastery of a champion (ADR 0070): how much somebody has played it online, as a level of 20. It only grows and only
// shows: no level makes a champion stronger. Counted from the kept matches, so a number changed here counts for the
// matches already played too.

export const mastery = {
  /** The last level; reaching it gives the champion's title. */
  levels: 20,
  /** Experience for a round played and for a match won, against players. What one did in them does not count. */
  perRound: 10,
  perWin: 20,
  /** The share of it a match against bots gives. */
  botShare: 0.5,
  /** Experience from level 1 to 2, and how much more each next level takes than the last: about 64 matches to level 20. */
  firstLevel: 50,
  levelStep: 15,
};

/** What was played of a champion against one kind of opponent. Matches left are not in it: they give nothing. */
export interface Played {
  vs: "players" | "bots";
  rounds: number;
  wins: number;
}

export const masteryXp = ({ vs, rounds, wins }: Played): number =>
  (rounds * mastery.perRound + wins * mastery.perWin) * (vs === "bots" ? mastery.botShare : 1);

/** All the experience one has, of every champion together. */
export const totalXp = (xp: Readonly<Partial<Record<string, number>>>): number => Object.values(xp).reduce<number>((sum, n) => sum + (n ?? 0), 0);

export interface MasteryLevel {
  level: number;
  /** Experience since this level began, and what the whole level takes; `need` is 0 at the last. */
  have: number;
  need: number;
}

export function masteryLevel(xp: number): MasteryLevel {
  let have = Math.max(0, xp);
  for (let level = 1; level < mastery.levels; level++) {
    const need = mastery.firstLevel + (level - 1) * mastery.levelStep;
    if (have < need) return { level, have, need };
    have -= need;
  }
  return { level: mastery.levels, have, need: 0 };
}

/** A level that carries the champion's title. */
export const hasTitle = (level: number | null | undefined): boolean => (level ?? 0) >= mastery.levels;
