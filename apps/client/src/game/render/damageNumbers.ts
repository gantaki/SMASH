// Which blows the viewer sees a floating number for. Presentation only.

/**
 * Whether a blow shows a floating number (and a "shield" word) to the viewer: one it deals (its companion's count, the
 * credit is its own) or one it takes, and one on its own companion, as Battlerite does. A blow between two others is
 * left to their health bars: in a 3v3 every number for everyone was four times what a 1v1 shows, and most of it said
 * nothing to the one reading it. With no viewer (the menu's backdrop) every blow shows.
 */
export function showsDamageNumber(blow: { source: number; target: number }, viewer: number | null, targetOwner?: number): boolean {
  if (viewer === null) return true;
  return blow.source === viewer || blow.target === viewer || targetOwner === viewer;
}
