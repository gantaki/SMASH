import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CURSOR_SIZE, cursorCss, cursorImage } from "./cursor.ts";

const root = (path: string) => fileURLToPath(new URL(`../../../../${path}`, import.meta.url));

/** A PNG's width and height, read off its header. */
function pngSize(path: string): [number, number] {
  const head = readFileSync(path);
  return [head.readUInt32BE(16), head.readUInt32BE(20)];
}

describe("the arena's cursor", () => {
  it("has its picture at both densities, of the size its hot spot is set for", () => {
    for (const scale of [1, 2] as const) {
      const path = root(`assets${cursorImage(scale)}`);
      expect(existsSync(path), path).toBe(true);
      expect(pngSize(path), path).toEqual([CURSOR_SIZE * scale, CURSOR_SIZE * scale]);
    }
  });

  it("is drawn by the tool, at the same size, with its source kept", () => {
    const tool = readFileSync(root("tools/art/cursors.ts"), "utf8");
    expect(tool).toContain(`const SIZE = ${CURSOR_SIZE};`);
    expect(existsSync(root("art-source/ui/cursors/aim.svg"))).toBe(true);
  });

  it("stays a size every browser draws", () => {
    // Chromium and Firefox refuse a cursor over 128 px a side, counted in the picture's own pixels.
    expect(CURSOR_SIZE * 2).toBeLessThanOrEqual(128);
  });

  it("aims with its middle and falls back to the plain crosshair", () => {
    const spot = CURSOR_SIZE / 2;
    expect(cursorCss(false)).toBe(`url("/art/ui/cursors/aim.png") ${spot} ${spot}, crosshair`);
    expect(cursorCss(true)).toContain(`url("/art/ui/cursors/aim@2x.png") 2x) ${spot} ${spot}, crosshair`);
  });
});
