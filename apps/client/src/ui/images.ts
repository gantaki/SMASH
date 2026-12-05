// Pictures fetched ahead of the screen that shows them.

/** Resolves when the image is in the browser's cache and decoded, or failed: a missing file must not hold a screen. */
export function loadImage(src: string): Promise<void> {
  const img = new Image();
  img.src = src;
  return img.decode().catch(() => undefined);
}

/** Resolves when every image is in and decoded, or after `maxS` seconds, whichever comes first. */
export function loadImages(srcs: readonly string[], maxS: number): Promise<void> {
  if (srcs.length === 0) return Promise.resolve();
  return Promise.race([
    Promise.all(srcs.map(loadImage)).then(() => undefined),
    new Promise<void>((done) => window.setTimeout(done, maxS * 1000)),
  ]);
}
