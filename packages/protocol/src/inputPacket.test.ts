import { describe, expect, it } from "vitest";
import { MAX_COMMANDS_PER_PACKET, canonicalInput, packCommand, packInputs, unpackInputs } from "./inputPacket.ts";
import { sanitizeNetInput, type NetInput } from "./net.ts";

const command = (seq: number, over: Partial<NetInput> = {}): NetInput => ({
  matchId: 3,
  seq,
  moveX: 0.7071067811865476,
  moveZ: -0.7071067811865476,
  aimX: 12.345678901234567,
  aimZ: -3.2109876543210987,
  press: [],
  holdPrimary: false,
  cancel: false,
  ex: [],
  held: [],
  ...over,
});

/** What the server makes of a packet: each command read back and checked, as game.ts and RemoteInputBuffer do. */
const served = (packet: unknown) => unpackInputs(JSON.parse(JSON.stringify(packet)))!.inputs.map((i) => sanitizeNetInput(i)!);

describe("input packets (ADR 0063)", () => {
  it("carries every part of a command, its presses in the order they were made", () => {
    const sent = canonicalInput(command(9, { press: ["q", "secondary", "ultimate"], ex: ["secondary"], held: ["primary", "e"], holdPrimary: true, cancel: true }));
    const [back] = served(packInputs([sent], 41));
    expect(back).toEqual(sent);
    expect(back!.press).toEqual(["q", "secondary", "ultimate"]);
  });

  it("numbers the commands back from the last seq, and carries the newest snapshot applied", () => {
    const inputs = [5, 6, 7, 8].map((seq) => canonicalInput(command(seq, { moveX: seq / 10, moveZ: 0 })));
    const packet = packInputs(inputs, 120);
    expect(unpackInputs(packet)!.ack).toBe(120);
    expect(served(packet).map((i) => [i.seq, i.moveX])).toEqual([[5, 0.5], [6, 0.6], [7, 0.7], [8, 0.8]]);
  });

  it("is a fraction of the old packet: four commands well under 200 characters, an idle one a few", () => {
    const four = [1, 2, 3, 4].map((seq) => command(seq, { press: seq === 4 ? ["primary"] : [], holdPrimary: true }));
    const packet = JSON.stringify(packInputs(four.map(canonicalInput), 1234));
    const old = JSON.stringify({ t: "in", inputs: four });
    expect(packet.length).toBeLessThan(200);
    expect(packet.length).toBeLessThan(old.length / 3);
    expect(packCommand(command(1, { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0 }))).toEqual([]);
  });

  it("plays on the server the very command the player predicts with", () => {
    const raw = [
      command(1),
      command(2, { moveX: 0.6, moveZ: 0.8 }),
      command(3, { moveX: 0.70716, moveZ: 0.70716 }),
      command(4, { moveX: 1e-9, aimX: Number.NaN }),
      command(5, { press: ["e", "e", "q", "mobility", "primary"], held: ["companion", "q"] }),
    ];
    for (const input of raw) {
      const predicted = canonicalInput(input);
      expect(canonicalInput(predicted)).toEqual(predicted);
      expect(served(packInputs([predicted], -1))[0]).toEqual(predicted);
      expect(Math.hypot(predicted.moveX, predicted.moveZ)).toBeLessThanOrEqual(1);
    }
  });

  it("refuses what is not a packet, and keeps only the latest commands of a long one", () => {
    expect(unpackInputs(null)).toBeNull();
    expect(unpackInputs({ t: "in", s: 4 })).toBeNull();
    expect(unpackInputs({ t: "in", s: "4", c: [] })).toBeNull();
    const long = Array.from({ length: 20 }, (_, i) => command(i + 1));
    const back = served(packInputs(long, 0));
    expect(back).toHaveLength(MAX_COMMANDS_PER_PACKET);
    expect(back[back.length - 1]!.seq).toBe(20);
    // Commands numbered below 1 and arrays that are not commands are passed over; junk numbers read as nothing.
    const odd = unpackInputs({ t: "in", m: 3, s: 2, c: [[1], "x", [0.5, 0, 0, 0, 99, -4, 1e40, "q"]] })!;
    expect(odd.inputs.map((i) => i.seq)).toEqual([2]);
    expect(sanitizeNetInput(odd.inputs[0])).toMatchObject({ moveX: 0.5, press: [], ex: [], held: [] });
  });
});
