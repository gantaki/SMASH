import * as THREE from "three";

// Pictures an effect loads from a file (a drawing, not a canvas). Such a texture has no image until its file is in, so
// the warm-up's upload would skip it and its first draw, mid-fight, would upload it (docs/PERFORMANCE.md §1). An effect
// loads its picture through `loadImage`; the warm-up waits for every load and uploads each texture once it is in.
const loads: Promise<THREE.Texture>[] = [];

/** A texture from a file, recorded so the warm-up can upload it before the fight (`imagesLoaded`). */
export function loadImage(url: string): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  let done: (t: THREE.Texture) => void = () => {};
  const p = new Promise<THREE.Texture>((resolve) => (done = resolve));
  // A file that fails leaves the texture blank: the fight must not wait for it forever.
  const t = new THREE.TextureLoader().load(url, done, undefined, () => done(t));
  loads.push(p);
  return t;
}

/** Resolves once every picture asked for so far is in and uploaded. */
export function imagesLoaded(renderer: THREE.WebGLRenderer): Promise<unknown> {
  // One texture that fails to upload must not hold the others back, nor the fight.
  return Promise.all(loads.map((p) => p.then((t) => t.image && renderer.initTexture(t)).catch(() => undefined)));
}
