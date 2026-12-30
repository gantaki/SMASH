import { describe, expect, it } from "vitest";
import { crowded, separateBars, type BarAnchor } from "./barLayout.ts";

const bar = (x: number, y: number, width = 108, height = 48): BarAnchor => ({ x, y, width, height, dx: 0, dy: 0 });

function checkPositions(bars: BarAnchor[], width: number, height: number): void {
  for (const [i, a] of bars.entries()) {
    const x = a.x + a.dx, y = a.y + a.dy;
    expect(x - a.width / 2).toBeGreaterThanOrEqual(0);
    expect(x + a.width / 2).toBeLessThanOrEqual(width);
    expect(y - a.height).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(height);
    for (const b of bars.slice(i + 1)) {
      if (Math.abs(x - b.x - b.dx) >= (a.width + b.width) / 2) continue;
      const bottom = b.y + b.dy;
      expect(y <= bottom - b.height || bottom <= y - a.height).toBe(true);
    }
  }
}

describe("overhead bars", () => {
  it("leaves a lone bar alone and holds the viewer still while the pack crosses it", () => {
    const viewer = bar(635, 342);
    const enemy = bar(445, 343, 108, 96);
    const pack = [viewer, enemy, bar(704, 330), bar(647, 310), bar(556, 301), bar(700, 344), bar(640, 334, 70, 28), bar(670, 310, 44, 5)];
    for (let i = 0; i <= 40; i++) {
      enemy.x = 445.1 + 9.5 * i;
      separateBars(pack, 1280, 720);
      expect([viewer.dx, viewer.dy]).toEqual([0, 0]);
      checkPositions(pack, 1280, 720);
    }
    separateBars([enemy], 1280, 720);
    expect([enemy.dx, enemy.dy]).toEqual([0, 0]);
  });

  it("keeps labels below the clock and on the screen when the top row fills", () => {
    const pack = Array.from({ length: 7 }, () => bar(320, 53));
    separateBars(pack, 640, 480);
    checkPositions(pack, 640, 480);
    for (const a of pack) expect(a.y + a.dy - a.height).toBeGreaterThan(94);
  });

  it("hides secondary names only with two neighbours and brings them back after they separate", () => {
    const owner = bar(300, 240);
    const pair = [owner, bar(350, 241)];
    expect(crowded(owner, pair, false)).toBe(false);
    const other = bar(412, 247);
    const pack = [...pair, other];
    expect(crowded(owner, pack, false)).toBe(true);
    other.x += 5;
    expect(crowded(owner, pack, true)).toBe(true);
    other.x += 20;
    expect(crowded(owner, pack, true)).toBe(false);
  });
});
