// Pictures fetched ahead of the screen that shows them.

/**
 * The pictures asked for so far, by address. Each is fetched once, and held for the session: a picture nothing holds
 * may be dropped by the browser, and the screen that shows it would then ask the server about it again.
 */
const held = new Map<string, { image: HTMLImageElement; ready: Promise<void> }>();

/** Resolves when the image is in the browser's cache and decoded, or failed: a missing file must not hold a screen. */
export function loadImage(src: string): Promise<void> {
  const had = held.get(src);
  if (had) return had.ready;
  const image = new Image();
  image.src = src;
  // One that failed is asked for again by the next call.
  const ready = image.decode().catch(() => void held.delete(src));
  held.set(src, { image, ready });
  return ready;
}

/** Resolves when every image is in and decoded, or after `maxS` seconds, whichever comes first. */
export function loadImages(srcs: readonly string[], maxS: number): Promise<void> {
  if (srcs.length === 0) return Promise.resolve();
  return Promise.race([
    Promise.all(srcs.map(loadImage)).then(() => undefined),
    new Promise<void>((done) => window.setTimeout(done, maxS * 1000)),
  ]);
}

/** While the line is not free, a load in turn looks again this often. Seconds. */
const TURN_POLL_S = 1;

/**
 * Fetches these one after another, in order, behind whatever the page is doing: one at a time, so that they never
 * crowd the line, and the next only while `free` says so (not while a match loads or is played). Returns what stops it.
 */
export function loadImagesInTurn(srcs: readonly string[], free: () => boolean): () => void {
  let stopped = false;
  void (async () => {
    for (const src of srcs) {
      while (!stopped && !free()) await new Promise((r) => setTimeout(r, TURN_POLL_S * 1000));
      if (stopped) return;
      await loadImage(src);
    }
  })();
  return () => {
    stopped = true;
  };
}
