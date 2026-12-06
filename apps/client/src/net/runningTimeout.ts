// A timeout that counts only the time the page ran. A plain setTimeout counts the wall clock, so a page whose main
// thread is busy for seconds (loading a slow device's models and shaders) times out on a server that answered: the
// timer's task and the socket's message are both waiting when the thread frees, and the timer may run first.
// Here a short tick adds the time since the last one, but never more than a tick's worth plus a little: a stall
// counts as one tick.

export interface RunningTimeoutClock {
  now(): number;
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
}

const browserClock: RunningTimeoutClock = {
  now: () => performance.now(),
  setInterval: (fn, ms) => window.setInterval(fn, ms),
  clearInterval: (id) => window.clearInterval(id),
};

/** Calls `onTimeout` once `ms` of running time has passed, unless cancelled first. Returns the cancel. */
export function runningTimeout(ms: number, onTimeout: () => void, { tickMs = 250, clock = browserClock } = {}): () => void {
  const maxStep = tickMs * 2;
  let ran = 0;
  let last = clock.now();
  const id = clock.setInterval(() => {
    const now = clock.now();
    ran += Math.min(now - last, maxStep);
    last = now;
    if (ran < ms) return;
    clock.clearInterval(id);
    onTimeout();
  }, tickMs);
  return () => clock.clearInterval(id);
}
