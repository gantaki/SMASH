import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CURSORS, CURSOR_SIZE, DEFAULT_CURSOR, cursorCss, cursorImage, cursorOf } from "./cursor.ts";

const root = (path: string) => fileURLToPath(new URL(`../../../../${path}`, import.meta.url));

/** A PNG's width and height, read off its header. */
function pngSize(path: string): [number, number] {
  const head = readFileSync(path);
  return [head.readUInt32BE(16), head.readUInt32BE(20)];
}

describe("the arena's cursor", () => {
  it("has its picture at both densities, of the size its hot spot is set for", () => {
    for (const id of CURSORS) {
      for (const scale of [1, 2] as const) {
        const path = root(`assets${cursorImage(id, scale)}`);
        expect(existsSync(path), path).toBe(true);
        expect(pngSize(path), path).toEqual([CURSOR_SIZE * scale, CURSOR_SIZE * scale]);
      }
    }
  });

  it("is drawn by the tool that knows the same drawings", () => {
    const tool = readFileSync(root("tools/art/cursors.ts"), "utf8");
    expect(tool).toContain(`const SIZE = ${CURSOR_SIZE};`);
    const drawn = [...tool.slice(tool.indexOf("export const DRAWINGS")).matchAll(/^  (\w+): svg\(/gm)].map((m) => m[1]);
    expect(drawn).toEqual([...CURSORS]);
    for (const id of CURSORS) expect(existsSync(root(`art-source/ui/cursors/${id}.svg`)), id).toBe(true);
  });

  it("plays the default unless the address names another drawing", () => {
    expect(cursorOf("")).toBe(DEFAULT_CURSOR);
    expect(cursorOf("?cursor=ring")).toBe("ring");
    expect(cursorOf("?cursor=nothing")).toBe(DEFAULT_CURSOR);
  });

  it("aims with its middle and falls back to the plain crosshair", () => {
    const spot = CURSOR_SIZE / 2;
    expect(cursorCss("blades", false)).toBe(`url("/art/ui/cursors/blades.png") ${spot} ${spot}, crosshair`);
    expect(cursorCss("blades", true)).toContain(`url("/art/ui/cursors/blades@2x.png") 2x) ${spot} ${spot}, crosshair`);
  });
});
