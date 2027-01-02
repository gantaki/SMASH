import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { canUnpack, unpack } from "./unpack.ts";

const buffer = (b: Uint8Array): ArrayBuffer => new Uint8Array(b).buffer;

describe("packed snapshots (ADR 0072)", () => {
  it("unpacks what the server packs (peer.ts)", async () => {
    const json = JSON.stringify({ tick: 3, state: { units: Array.from({ length: 50 }, (_, id) => ({ id, name: "Гочу" })) } });
    expect(canUnpack()).toBe(true);
    const packed = deflateRawSync(json);
    expect(packed.length).toBeLessThan(json.length / 2);
    expect(await unpack(buffer(packed))).toBe(json);
  });

  it("refuses what is not packed, or cut short", async () => {
    await expect(unpack(buffer(new TextEncoder().encode('{"tick":3}')))).rejects.toThrow();
    await expect(unpack(buffer(deflateRawSync("x".repeat(99)).subarray(0, 3)))).rejects.toThrow();
  });
});
