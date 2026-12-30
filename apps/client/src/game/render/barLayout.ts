// Screen pixels. A bar's anchor is the middle of its bottom edge. Keep that point over its owner
// whenever possible, and move only the overlapping bars. The caller supplies visible bars in priority order.
export interface BarAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
  dx: number;
  dy: number;
}

const GAP = 4;

/** Drop names in a pack of three. A wider exit threshold keeps them steady as heads move apart. */
export function crowded(bar: BarAnchor, bars: readonly BarAnchor[], wasCrowded: boolean): boolean {
  let neighbours = 0;
  const margin = wasCrowded ? 12 : 0;
  for (const other of bars) {
    if (other === bar || Math.abs(other.x - bar.x) > 112 + margin || Math.abs(other.y - bar.y) > 54 + margin) continue;
    if (++neighbours === 2) return true;
  }
  return false;
}

export function separateBars(bars: readonly BarAnchor[], width: number, height: number): void {
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i]!;
    const side = bar.width / 2 + GAP;
    let best = Infinity;
    let dx = 0;
    let dy = 0;

    // Try the anchor first. For each column, jump straight over the obstruction above us.
    // A small preference for the previous side avoids swapping sides as two moving heads cross.
    function column(x: number, below = false): void {
      x = Math.max(side, Math.min(width - side, x));
      const shift = x - bar.x;
      if (Math.abs(shift) >= best) return;
      // Leave the clock and its short notices clear, even when viewed from the far side of the arena.
      const top = bar.height + GAP + (Math.abs(x - width / 2) < 246 + side ? 94 : 0);
      let y = Math.min(height - GAP, Math.max(top, bar.y));
      for (let j = 0; j < i; j++) {
        const other = bars[j]!;
        if (Math.abs(x - other.x - other.dx) >= side + other.width / 2 - 0.01) continue;
        const bottom = other.y + other.dy;
        if (y <= bottom - other.height - GAP || y >= bottom + bar.height + GAP) continue;
        y = below ? bottom + bar.height + GAP : bottom - other.height - GAP;
        if (y < top || y > height - GAP) return;
        j = -1; // The new position may be occupied by a bar we already checked.
      }
      const lift = y - bar.y;
      const score = Math.hypot(shift, lift) + Math.min(16, Math.hypot(shift - bar.dx, lift - bar.dy) * 0.4);
      if (score < best) {
        best = score;
        dx = shift;
        dy = lift;
      }
    }

    // Only stack downwards as a last resort on a full row at the top edge.
    for (let pass = 0; pass < 2 && best === Infinity; pass++) {
      column(bar.x, pass === 1);
      for (let j = 0; j < i && best > 0; j++) {
        const other = bars[j]!;
        const offset = side + other.width / 2;
        column(other.x + other.dx - offset, pass === 1);
        column(other.x + other.dx + offset, pass === 1);
      }
    }
    bar.dx = dx;
    bar.dy = dy;
  }
}
