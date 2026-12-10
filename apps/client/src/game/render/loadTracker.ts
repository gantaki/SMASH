// What three.js is still fetching: every TextureLoader and GLTFLoader that is given no manager of its own reports to
// THREE.DefaultLoadingManager (an arena's wall drawings, the orb's model, a Spine sheet's page). A picture fetched some
// other way (the floor's painting, a plain image drawn onto a canvas) is reported with `trackLoad`.
// The loading screen before a fight waits until nothing tracked is in flight, so that no picture arrives (and uploads) in the
// middle of the fight.

import * as THREE from "three";

let inFlight = 0;
let waiters: (() => void)[] = [];
let hooked = false;

function hook(): void {
  if (hooked) return;
  hooked = true;
  const m = THREE.DefaultLoadingManager;
  const start = m.itemStart.bind(m);
  const end = m.itemEnd.bind(m);
  m.itemStart = (url: string) => {
    inFlight++;
    start(url);
  };
  // A failed load calls itemError and then itemEnd: one end for every start either way.
  m.itemEnd = (url: string) => {
    end(url);
    inFlight = Math.max(0, inFlight - 1);
    if (inFlight > 0) return;
    const done = waiters;
    waiters = [];
    for (const fn of done) fn();
  };
}

// Hooked as soon as the module loads: whatever starts loading after that is counted.
hook();

/**
 * Counts a load three.js's loaders do not make (a plain `Image`): call it when the load starts, and what it returns
 * when the load is over, whether it came in or failed. The loading screen before a fight waits for it like any other.
 */
export function trackLoad(url: string): () => void {
  const m = THREE.DefaultLoadingManager;
  m.itemStart(url);
  let over = false;
  return () => {
    if (over) return;
    over = true;
    m.itemEnd(url);
  };
}

/** Resolves once three.js has nothing left in flight (at once when it has nothing now). */
export function loadsSettled(): Promise<void> {
  if (inFlight === 0) return Promise.resolve();
  return new Promise((resolve) => waiters.push(resolve));
}
