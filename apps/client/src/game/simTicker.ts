// The online sim's own beat, apart from the animation frames. A browser stops animation frames in a hidden tab and
// slows the page's timers there to once a second; a worker's timer keeps its pace, and its messages wake the page. So
// a host that switches to another tab, or whose frames are slow, keeps the match running for the other player.

/** Calls `fn` about every `ms` milliseconds until the returned function is called. */
export function startSimTicker(fn: () => void, ms: number): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: "text/javascript" }));
    const worker = new Worker(url);
    worker.onmessage = () => fn();
    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    // No workers here: the page's own timer, which a hidden tab slows.
    const id = window.setInterval(fn, ms);
    return () => window.clearInterval(id);
  }
}
