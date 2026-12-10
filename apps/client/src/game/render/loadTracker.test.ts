import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { loadsSettled, trackLoad } from "./loadTracker.ts";

/** Whether the promise has resolved by now (after the microtasks already queued). */
async function settled(p: Promise<void>): Promise<boolean> {
  let done = false;
  void p.then(() => (done = true));
  await Promise.resolve();
  await Promise.resolve();
  return done;
}

describe("what the loading screen before a fight waits for", () => {
  it("is settled when nothing is in flight", async () => {
    expect(await settled(loadsSettled())).toBe(true);
  });

  it("waits for what three.js's loaders fetch", async () => {
    THREE.DefaultLoadingManager.itemStart("/a.glb");
    const wait = loadsSettled();
    expect(await settled(wait)).toBe(false);
    THREE.DefaultLoadingManager.itemEnd("/a.glb");
    expect(await settled(wait)).toBe(true);
  });

  it("waits for a load reported by hand (the floor's painting), until the last one is over", async () => {
    const painting = trackLoad("/art/arena/floor.webp");
    const other = trackLoad("/art/arena/other.webp");
    const wait = loadsSettled();
    painting();
    expect(await settled(wait)).toBe(false);
    other();
    expect(await settled(wait)).toBe(true);
  });

  it("counts the end of a load once, however often it is said", async () => {
    const first = trackLoad("/a.webp");
    const second = trackLoad("/b.webp");
    // A load that failed and then says so again must not end the other's wait.
    first();
    first();
    expect(await settled(loadsSettled())).toBe(false);
    second();
    expect(await settled(loadsSettled())).toBe(true);
  });
});
