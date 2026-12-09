import { expect, it } from "vitest";
import { emptyInput, type PlayerInput } from "@smash/sim";
import { INPUT_GRACE_TICKS, ONLINE_CATCH_UP_TICKS, RemoteInputBuffer, toNetInput } from "./remoteInput.ts";

it("bridges jitter without repeating presses, then releases movement and fire until fresh input arrives", () => {
  const buffer = new RemoteInputBuffer(2, { x: 0, z: 0 });
  const command = toNetInput(2, 1, {
    ...emptyInput(), move: { x: 1, z: 0 }, aim: { x: 4, z: 2 }, press: ["q"], holdPrimary: true, cancel: true,
  });
  buffer.push(command);
  expect(buffer.next()).toMatchObject({ press: ["q"], cancel: true, holdPrimary: true });
  for (let t = 0; t < INPUT_GRACE_TICKS; t++) {
    buffer.push(command); // Redundant copies cannot renew the hold.
    expect(buffer.next()).toMatchObject({ move: { x: 1, z: 0 }, press: [], cancel: false, holdPrimary: true });
  }
  for (let t = 0; t < 120; t++) {
    expect(buffer.next()).toEqual({ ...emptyInput(), aim: { x: 4, z: 2 } });
  }
  // The ticks played without a command stand for half a second of the player's at most: the next one after is played.
  const next = 2 + ONLINE_CATCH_UP_TICKS;
  expect(buffer.acknowledgement).toEqual({ seq: next - 1, queueDepth: 0 });
  buffer.push({ ...command, seq: next, moveX: -1 });
  expect(buffer.next()).toMatchObject({ move: { x: -1, z: 0 }, holdPrimary: true });
  expect(buffer.acknowledgement).toEqual({ seq: next, queueDepth: 0 });
});

it("drops commands that come in for ticks already played on the held one, and carries their presses on", () => {
  const buffer = new RemoteInputBuffer(3, { x: 0, z: 0 });
  // Ticks before the player's first command stand for none of its commands.
  for (let t = 0; t < 5; t++) buffer.next();
  expect(buffer.acknowledgement).toEqual({ seq: 0, queueDepth: 0 });
  const walk = (seq: number, x: number, press: PlayerInput["press"] = [], ex: PlayerInput["ex"] = []) =>
    toNetInput(3, seq, { ...emptyInput(), move: { x, z: 0 }, press, ex });
  buffer.push(walk(1, 1));
  expect(buffer.next()).toMatchObject({ move: { x: 1, z: 0 } });
  // The player's page stalls: three ticks are played on its command held…
  for (let t = 0; t < 3; t++) expect(buffer.next()).toMatchObject({ move: { x: 1, z: 0 } });
  expect(buffer.acknowledgement).toEqual({ seq: 4, queueDepth: 0 });
  // …then the stall's commands come at once: those three are late, the next one is played, with their presses.
  buffer.push(walk(2, 1, ["q"], ["q"]));
  buffer.push(walk(3, 1, ["e"]));
  buffer.push(walk(4, 1));
  buffer.push(walk(5, -1));
  expect(buffer.acknowledgement).toEqual({ seq: 4, queueDepth: 1 });
  expect(buffer.next()).toMatchObject({ move: { x: -1, z: 0 }, press: ["q", "e"], ex: ["q"] });
  expect(buffer.acknowledgement).toEqual({ seq: 5, queueDepth: 0 });
});

it("bounds memory between host ticks and preserves each buffered ability in press order", () => {
  const buffer = new RemoteInputBuffer(1, { x: 0, z: 0 });
  for (let seq = 1; seq <= 600; seq++) {
    const input = emptyInput();
    input.press = seq % 2 ? ["q"] : ["e"];
    input.cancel = seq === 2;
    buffer.push(toNetInput(1, seq, input));
  }
  expect(buffer.acknowledgement.queueDepth).toBeLessThanOrEqual(6);
  expect(buffer.next()).toMatchObject({ press: ["q", "e"], cancel: true });
});

it("plays the newest late command when none waits, so a link that got slower for good keeps the player's moves", () => {
  const buffer = new RemoteInputBuffer(4, { x: 0, z: 0 });
  const walk = (seq: number, x: number, press: PlayerInput["press"] = []) =>
    toNetInput(4, seq, { ...emptyInput(), move: { x, z: 0 }, press });
  buffer.push(walk(1, 1));
  expect(buffer.next()).toMatchObject({ move: { x: 1, z: 0 } });
  // The link gets slower: a tick finds nothing and stands for command 2, which comes in after it…
  buffer.next();
  buffer.push(walk(2, -1, ["q"]));
  expect(buffer.acknowledgement).toEqual({ seq: 2, queueDepth: 0 });
  // …and is played on the next tick, nothing else waiting: the next command, as late, is not late any more.
  expect(buffer.next()).toMatchObject({ move: { x: -1, z: 0 }, press: ["q"] });
  expect(buffer.acknowledgement).toEqual({ seq: 2, queueDepth: 0 });
  buffer.push(walk(3, -1));
  expect(buffer.next()).toMatchObject({ move: { x: -1, z: 0 }, press: [] });
  expect(buffer.acknowledgement).toEqual({ seq: 3, queueDepth: 0 });
  expect(buffer.starved).toBe(1);
});
