// Blows from one attacker on one target that land together (two quills of one volley, a bite with its master's shot)
// are shown as one number, their sum, not as a stack of small ones.

/** How long after a number appears another blow from the same attacker on the same target still adds to it, s. */
export const MERGE_WINDOW = 0.12;

export interface Tally {
  /** Who hit whom; a number without a key never merges. */
  key?: string;
  /** The damage summed so far, unrounded. */
  amount: number;
  /** Seconds since the number appeared. */
  t: number;
}

/** The number a blow under `key` adds to, if one appeared under that key less than MERGE_WINDOW ago. */
export function mergeTarget<T extends Tally>(floats: readonly T[], key: string): T | undefined {
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]!;
    if (f.key === key && f.t < MERGE_WINDOW) return f;
  }
  return undefined;
}

/** What a damage number reads: a blow that took anything at all shows at least 1; one that took nothing, 0. */
export function damageText(amount: number): string {
  return String(amount > 0 ? Math.max(1, Math.round(amount)) : 0);
}

/** The amount a damage or heal number is drawn at its plain size (the `.ft` font), and how much each point adds to it. */
export const SIZE_AT = 10;
export const SIZE_PER_POINT = 0.025;
/** The bounds of that scale: a burn's tick still reads, a summed volley does not cover the screen. */
export const SIZE_MIN = 0.75;
export const SIZE_MAX = 2;

/**
 * How big a damage or heal number is drawn, against the plain `.ft` size: it grows in proportion to the amount
 * (10 reads at 1, 20 at 1.25, 30 at 1.5), held between SIZE_MIN and SIZE_MAX.
 */
export function amountScale(amount: number): number {
  const k = 1 + (Math.max(0, amount) - SIZE_AT) * SIZE_PER_POINT;
  return Math.min(SIZE_MAX, Math.max(SIZE_MIN, k));
}
