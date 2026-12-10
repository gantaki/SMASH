import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in for the browser's Image: it records what was asked for and decodes when the test says so. */
const asked: string[] = [];
const decoding = new Map<string, { resolve(): void; reject(e: Error): void }>();
class FakeImage {
  src = "";
  decode(): Promise<void> {
    asked.push(this.src);
    return new Promise((resolve, reject) => decoding.set(this.src, { resolve, reject }));
  }
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("Image", FakeImage);
  asked.length = 0;
  decoding.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("pictures fetched ahead", () => {
  it("fetches a picture once, and again only after it failed", async () => {
    const { loadImage } = await import("./images.ts");
    const first = loadImage("/a.webp");
    void loadImage("/a.webp");
    expect(asked).toEqual(["/a.webp"]);
    decoding.get("/a.webp")!.reject(new Error("gone"));
    // A missing file resolves all the same: it must not hold a screen.
    await first;
    void loadImage("/a.webp");
    expect(asked).toEqual(["/a.webp", "/a.webp"]);
  });

  it("loads in turn: one at a time, in order, and only while the line is free", async () => {
    const { loadImagesInTurn } = await import("./images.ts");
    let free = false;
    loadImagesInTurn(["/a.webp", "/b.webp", "/c.webp"], () => free);
    await vi.advanceTimersByTimeAsync(3000);
    expect(asked).toEqual([]);
    free = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(asked).toEqual(["/a.webp"]);
    // The second waits for the first, however long it takes.
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked).toEqual(["/a.webp"]);
    free = false;
    decoding.get("/a.webp")!.resolve();
    await vi.advanceTimersByTimeAsync(2000);
    expect(asked).toEqual(["/a.webp"]);
    free = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(asked).toEqual(["/a.webp", "/b.webp"]);
  });

  it("stops when told to", async () => {
    const { loadImagesInTurn } = await import("./images.ts");
    const stop = loadImagesInTurn(["/a.webp", "/b.webp"], () => true);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toEqual(["/a.webp"]);
    stop();
    decoding.get("/a.webp")!.resolve();
    await vi.advanceTimersByTimeAsync(2000);
    expect(asked).toEqual(["/a.webp"]);
  });
});
