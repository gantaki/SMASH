// A renderer's shader programs: kept for the session, finished before a fight, and compiled without freezing the page
// (docs/PERFORMANCE.md §1, ADR 0054).

import type * as THREE from "three";

/**
 * Keeps every program the renderer has compiled so far for as long as the renderer lives (call after each render;
 * it only looks at programs it has not seen). three.js drops a program once no material uses it, and the next material
 * that needs it compiles it again mid-frame: a transient (a ring, a flash) that comes and goes would recompile its
 * shader every time. The renderer is the session's (stage.ts, `kept` one set for it): a program stays for every view
 * after the one that compiled it.
 */
export function keepPrograms(renderer: THREE.WebGLRenderer, kept: WeakSet<object>): void {
  const programs = renderer.info.programs;
  if (!programs) return;
  for (const p of programs) {
    if (kept.has(p)) continue;
    kept.add(p);
    // The count of materials using it (WebGLProgram.usedTimes): one more that is never given back.
    (p as unknown as { usedTimes: number }).usedTimes++;
  }
}

/**
 * Finishes every program the renderer has compiled: three.js leaves a program's check (its info log, a call that waits
 * for the GPU to be done linking it) and the lookup of its uniforms to the first frame that draws with it, even after
 * compileAsync. That wait was the freeze when sudden death's void first showed (its variants were compiled on the
 * loading screen, never drawn there). Called once the warm-ups are done, so it costs nothing on a program that is
 * ready and moves the wait for one that is not onto the loading screen. A program already used is passed over.
 */
export function finishPrograms(renderer: THREE.WebGLRenderer): void {
  for (const p of renderer.info.programs ?? []) (p as unknown as { getUniforms(): unknown }).getUniforms();
}

/** What a compile is done under, and for how long it is worth doing (compileInSlices). */
export interface SliceOptions {
  /** Sets what the programs are compiled for (sudden death's void, zone.ts) and returns what puts it back. */
  under?: () => () => void;
  /** False once the view is gone: what is left is not compiled. */
  alive?: () => boolean;
}

/**
 * How long a wait for the GPU may take, where it cannot compile in the background (compileInSlices), in milliseconds:
 * how many programs are handed out before the next wait follows from how long the last one took. Where a program takes
 * seconds (software rendering with another tab's fight on the GPU) that is one at a time; where the GPU is free, a few
 * dozen, so that a match's hundreds of programs are not as many turns of the page.
 */
const WAIT_MS = 150;
/** The most programs handed out before a wait. */
const MOST_PROGRAMS = 32;
/** Programs handed out before the next wait, by renderer: one to begin with. */
const budgets = new WeakMap<object, number>();

/** The programs to hand out before the next wait, after `made` of them took `waitMs` to be ready. */
export function nextBudget(budget: number, made: number, waitMs: number): number {
  if (made < budget) return budget;
  if (waitMs < WAIT_MS / 2) return Math.min(budget * 2, MOST_PROGRAMS);
  if (waitMs > WAIT_MS) return Math.max(1, Math.floor((budget * WAIT_MS) / waitMs));
  return budget;
}
/** The longest a slice goes on handing out compiles before it waits and lets the page run, in milliseconds. */
const SLICE_MS = 12;
/** While compiles are held, they look again this often whether they may go on, in milliseconds. */
const HOLD_POLL_MS = 1000;

let held: () => boolean = () => false;

/**
 * Holds every compile while `when` says so (the page is at its menu and another tab of the browser is in a room:
 * App.tsx). Every tab of a browser draws through one GPU process: each program a menu tab compiles is GPU time the
 * match in the other tab waits behind, and where that GPU cannot compile in the background, seconds the menu tab
 * itself is frozen for. Held, the menu's demo is simply not drawn until it may go on.
 */
export function holdCompiles(when: () => boolean): void {
  held = when;
}

/**
 * Compiles the programs of `root`, in the light of `scene`, and keeps them (with `kept`). Where the GPU compiles in the
 * background (KHR_parallel_shader_compile) that is compileAsync, all at once. Where it does not (Firefox, Safari, a
 * software renderer), three.js hands the GPU every program at once and the first call that needs one of them waits
 * for all of them on the main thread: a page frozen for seconds on a good GPU, for over a minute in software beside
 * another tab's fight, the loading screen's own limit included. So it goes a few programs at a time (as many as the
 * GPU readies in WAIT_MS, one where it is slow): hands them out, waits for those only (their check and their uniforms,
 * as finishPrograms does), and lets the page run before the next; compiles going on side by side take their slices in
 * turn (takeTurn). Either way nothing is compiled while compiles are held (holdCompiles).
 */
export async function compileInSlices(
  renderer: THREE.WebGLRenderer,
  root: THREE.Object3D,
  camera: THREE.Camera,
  scene: THREE.Scene,
  kept: WeakSet<object> | null,
  opts: SliceOptions = {},
): Promise<void> {
  const programs = renderer.info.programs;
  if (!programs || renderer.extensions.has("KHR_parallel_shader_compile")) {
    if (!(await mayCompile(opts))) return;
    const undo = opts.under?.();
    const done = renderer.compileAsync(root, camera, scene);
    if (kept) keepPrograms(renderer, kept);
    undo?.();
    await done;
    return;
  }
  const drawn: THREE.Object3D[] = [];
  root.traverse((o) => (o as THREE.Mesh).material && drawn.push(o));
  let next = 0;
  while (next < drawn.length) {
    if (!(await mayCompile(opts))) return;
    const release = await takeTurn();
    try {
      // Another compile's slices went first: whether this one may still go on is asked again.
      if (held()) continue;
      if (opts.alive && !opts.alive()) return;
      const before = programs.length;
      const budget = budgets.get(renderer) ?? 1;
      const start = performance.now();
      const undo = opts.under?.();
      // An object at a time: which of them needs a new program is known only once it is handed out.
      while (next < drawn.length && programs.length - before < budget && performance.now() - start < SLICE_MS) {
        compileOne(renderer, drawn[next++]!, camera, scene);
      }
      if (kept) keepPrograms(renderer, kept);
      undo?.();
      const made = programs.slice(before);
      const waited = performance.now();
      for (const p of made) (p as unknown as { getUniforms(): unknown }).getUniforms();
      if (made.length) budgets.set(renderer, nextBudget(budget, made.length, performance.now() - waited));
      await breathe();
    } finally {
      release();
    }
  }
}

/** The end of the last slice queued, by any compile of the page (takeTurn). */
let turns: Promise<void> = Promise.resolve();

/**
 * Waits for this compile's turn at the GPU and returns what ends it. Every compile of the page (a match warms its
 * scene, its effects and each champion's two passes at once) takes its slices in turn, and a turn ends only after the
 * page has run (breathe): side by side, their waits would follow one another with nothing between them, each slice's
 * freeze added to the others'.
 */
function takeTurn(): Promise<() => void> {
  let release!: () => void;
  const mine = new Promise<void>((resolve) => (release = resolve));
  const before = turns;
  turns = before.then(() => mine);
  return before.then(() => release);
}

/** Waits while compiles are held; false once the view is gone, and nothing is to be compiled for it any more. */
async function mayCompile(opts: SliceOptions): Promise<boolean> {
  const alive = opts.alive ?? (() => true);
  while (held() && alive()) await new Promise((resolve) => setTimeout(resolve, HOLD_POLL_MS));
  return alive();
}

/**
 * compile() on one object, without its children (they are handed out on their own), in the light of `scene`: compile()
 * walks what it is given with traverse(), and the lights of `scene` with its traverseVisible().
 */
function compileOne(renderer: THREE.WebGLRenderer, object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): void {
  const one = { traverse: (fn: (o: THREE.Object3D) => void) => fn(object), traverseVisible: () => {} };
  renderer.compile(one as unknown as THREE.Object3D, camera, scene);
}

let breaths: { port: MessagePort; waiting: (() => void)[] } | null = null;

/**
 * Lets the page run (its timers, input, a frame) and goes on. Through a timer while the tab is seen: the page's own
 * timers (the title screen's limit) then come in their turn, where a message would go ahead of them. Through a message
 * in a hidden tab, which holds a timer back for a second.
 */
function breathe(): Promise<void> {
  if (!document.hidden) return new Promise((resolve) => setTimeout(resolve, 0));
  if (!breaths) {
    const channel = new MessageChannel();
    const b = { port: channel.port2, waiting: [] as (() => void)[] };
    channel.port1.onmessage = () => b.waiting.shift()?.();
    breaths = b;
  }
  const b = breaths;
  return new Promise((resolve) => {
    b.waiting.push(resolve);
    b.port.postMessage(0);
  });
}
