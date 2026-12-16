import { ABILITY_SLOTS, playableChampions } from "@smash/content";
import { expect, it } from "vitest";
import { emptyInput } from "@smash/sim";
import { MatchInput } from "./MatchInput.ts";

const aim = { x: 1, z: 4 };

it("clears queued and held actions on pause and requires a fresh pointer press after resume", () => {
  const input = new MatchInput();
  input.keyDown("KeyW", false);
  input.keyDown("KeyE", false, true);
  input.keyDown("KeyC", false);
  input.pointer(1, true, 0);
  input.setMenuOpen(true);
  input.keyDown("KeyQ", false);
  input.pointer(3, true, 2);
  input.setMenuOpen(false);
  input.pointer(3, true);
  expect(input.read(aim)).toEqual({ ...emptyInput(), aim });
  input.pointer(0, true);
  input.keyDown("KeyQ", false, true);
  input.keyDown("KeyQ", true);
  input.pointer(1, true, 0);
  expect(input.read(aim)).toMatchObject({ press: ["q", "primary"], ex: ["q"], held: ["q", "primary"], holdPrimary: true });
  expect(input.read(aim).press).toEqual([]);
});

it("releases a charge on blur or on a chorded release, without a second cast", () => {
  const input = new MatchInput();
  input.pointer(2, true, 2, true);
  expect(input.read(aim)).toMatchObject({ press: ["secondary"], ex: ["secondary"], held: ["secondary"] });
  input.pointer(3, true);
  input.pointer(1, false);
  expect(input.read(aim)).toMatchObject({ press: ["primary"], held: ["primary"] });
  input.clear();
  expect(input.read(aim)).toEqual({ ...emptyInput(), aim });
});

it("walks the way the screen shows when the view is turned for team 1: W toward the top, which is +z", () => {
  const input = new MatchInput();
  input.keyDown("KeyW", false);
  input.keyDown("KeyD", false);
  const plain = input.read(aim).move;
  const turned = input.read(aim, true).move;
  expect(plain.x).toBeGreaterThan(0);
  expect(plain.z).toBeLessThan(0);
  expect(turned).toEqual({ x: -plain.x, z: -plain.z });
  input.keyUp("KeyD");
  expect(Object.is(input.read(aim, true).move.x, 0)).toBe(true);
});

it("drops the presses made during a pause for a lost connection, and keeps walking with what is held", () => {
  const input = new MatchInput();
  input.keyDown("KeyD", false);
  input.keyDown("KeyQ", false);
  input.keyDown("KeyE", false);
  input.keyDown("KeyC", false);
  input.pointer(2, true, 2);
  input.dropEdges();
  const after = input.read(aim);
  expect(after).toMatchObject({ press: [], ex: [], cancel: false, move: { x: 1, z: 0 } });
  // What is still held stays held (a charge, the primary's hold).
  expect(after.held).toEqual(expect.arrayContaining(["q", "e", "secondary"]));
});

it("F presses the champion's EX once, holds a charge, and respects pause and release", () => {
  for (const c of playableChampions) {
    const slots = ABILITY_SLOTS.filter(slot => c.abilities[slot]?.ex && !c.abilities[slot]?.ex?.shiftOnly);
    expect(slots, c.id).toHaveLength(1);
    const input = new MatchInput(c.id);
    input.keyDown("KeyF", false);
    expect(input.read(aim)).toMatchObject({ press: slots, ex: slots, held: slots, holdPrimary: false });
    input.keyDown("KeyF", true);
    expect(input.read(aim)).toMatchObject({ press: [], ex: [], held: slots });
    input.keyUp("KeyF");
    expect(input.read(aim)).toEqual({ ...emptyInput(), aim });
    input.setMenuOpen(true);
    input.keyDown("KeyF", false);
    input.setMenuOpen(false);
    expect(input.read(aim)).toEqual({ ...emptyInput(), aim });
  }
});

it("releasing F does not drop Krom's charge if Space is also held", () => {
  const input = new MatchInput("cairn");
  input.keyDown("KeyF", false);
  input.keyDown("Space", false);
  expect(input.read(aim).held).toEqual(["mobility"]);
  input.keyUp("KeyF");
  expect(input.read(aim).held).toEqual(["mobility"]);
  input.clear();
  expect(input.read(aim).held).toEqual([]);
});

it("Ferro casts Crosscut on F or Shift + RMB and Remanence on Shift + Space", () => {
  const input = new MatchInput("ferro");
  input.keyDown("KeyF", false);
  expect(input.read(aim).ex).toEqual(["secondary"]);
  input.clear();
  input.pointer(2, true, 2, true);
  expect(input.read(aim).ex).toEqual(["secondary"]);
  input.clear();
  input.keyDown("Space", false, true);
  expect(input.read(aim).ex).toEqual(["mobility"]);
});
