// What three.js is still fetching: every TextureLoader and GLTFLoader that is given no manager of its own reports to
// THREE.DefaultLoadingManager (an arena's painted paving, the orb's model, a champion's model, a Spine sheet's page).
// The loading screen before a fight waits until nothing is in flight, so that no picture arrives (and uploads) in the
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

/** Resolves once three.js has nothing left in flight (at once when it has nothing now). */
export function loadsSettled(): Promise<void> {
  if (inFlight === 0) return Promise.resolve();
  return new Promise((resolve) => waiters.push(resolve));
}
