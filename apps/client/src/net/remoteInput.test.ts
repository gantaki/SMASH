import { expect, it } from "vitest";
import { emptyInput } from "@smash/sim";
import { INPUT_GRACE_TICKS, RemoteInputBuffer, toNetInput } from "./remoteInput.ts";

it("bridges jitter without repeating presses, then releases movement and fire until fresh input arrives", () => {
  const buffer = new RemoteInputBuffer(2, { x: 0, z: 0 });
  const command = toNetInput(2, 1, {
    ...emptyInput(), move: { x: 1, z: 0 }, aim: { x: 4, z: 2 }, press: ["q"], holdPrimary: true, cancel: true,
  });
  buffer.push(command, false);
  expect(buffer.next()).toMatchObject({ press: ["q"], cancel: true, holdPrimary: true });
  for (let t = 0; t < INPUT_GRACE_TICKS; t++) {
    buffer.push(command, false); // Redundant copies cannot renew the hold.
    expect(buffer.next()).toMatchObject({ move: { x: 1, z: 0 }, press: [], cancel: false, holdPrimary: true });
  }
  for (let t = 0; t < 120; t++) {
    expect(buffer.next()).toEqual({ ...emptyInput(), aim: { x: 4, z: 2 } });
  }
  buffer.push({ ...command, seq: 2, moveX: -1 }, false);
  expect(buffer.next()).toMatchObject({ move: { x: -1, z: 0 }, holdPrimary: true });
  expect(buffer.acknowledgement).toEqual({ seq: 2, queueDepth: 0 });
});

it("bounds memory between host ticks and preserves each buffered ability in press order", () => {
  const buffer = new RemoteInputBuffer(1, { x: 0, z: 0 });
  for (let seq = 1; seq <= 600; seq++) {
    const input = emptyInput();
    input.press = seq % 2 ? ["q"] : ["e"];
    input.cancel = seq === 2;
    buffer.push(toNetInput(1, seq, input), false);
  }
  expect(buffer.acknowledgement.queueDepth).toBeLessThanOrEqual(6);
  expect(buffer.next()).toMatchObject({ press: ["q", "e"], cancel: true });
});
