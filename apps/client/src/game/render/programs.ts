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
 * Programs compiled between two waits for the GPU, where it cannot compile in the background (compileInSlices): one,
 * so that the page never waits for more than one (seconds each in software, with another tab's fight on the GPU).
 */
const SLICE_PROGRAMS = 1;
/** The longest a slice goes on handing out compiles before it waits and lets the page run, in milliseconds. */
const SLICE_MS = 12;
/** The most objects handed to compile() at once while none of them needs a new program. */
const SLICE_OBJECTS = 16;
/** While compiles are held, they look again this often whether they may go on, in milliseconds. */
const HOLD_POLL_MS = 1000;

let held: () => boolean = () => false;

/**
 * Holds every compile in slices while `when` says so (the page is at its menu and another tab of the browser is in a
 * room: App.tsx). Every tab of a browser draws through one GPU process; where that GPU cannot compile in the
 * background, each program a menu tab compiles is one the match in the other tab waits behind, and one the menu tab
 * itself is frozen on for seconds. Held, the menu's demo is simply not drawn until it may go on.
 */
export function holdCompiles(when: () => boolean): void {
  held = when;
}

/**
 * Compiles the programs of `root`, in the light of `scene`, and keeps them (with `kept`). Where the GPU compiles in the
 * background (KHR_parallel_shader_compile) that is compileAsync, all at once. Where it does not (Firefox, Safari, a
 * software renderer), three.js hands the GPU every program at once and the first call that needs one of them waits
 * for all of them on the main thread: a page frozen for seconds on a good GPU, for over a minute in software beside
 * another tab's fight, the loading screen's own limit included. So it goes a program at a time: hands it out, waits
 * for it only (its check and its uniforms, as finishPrograms does), and lets the page run before the next; and waits
 * while compiles are held (holdCompiles).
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
    while (held() && (!opts.alive || opts.alive())) await new Promise((resolve) => setTimeout(resolve, HOLD_POLL_MS));
    if (opts.alive && !opts.alive()) return;
    const before = programs.length;
    const start = performance.now();
    const undo = opts.under?.();
    let step = 1;
    while (next < drawn.length && programs.length - before < SLICE_PROGRAMS && performance.now() - start < SLICE_MS) {
      const had = programs.length;
      compileLot(renderer, drawn.slice(next, next + step), camera, scene);
      next += step;
      // Objects whose programs are made already are handed out in lots; one that made a program, one at a time again.
      step = programs.length === had ? Math.min(step * 2, SLICE_OBJECTS) : 1;
    }
    if (kept) keepPrograms(renderer, kept);
    undo?.();
    for (const p of programs.slice(before)) (p as unknown as { getUniforms(): unknown }).getUniforms();
    await breathe();
  }
}

/**
 * compile() on a few objects at once: it walks what it is given with traverse(), so a list walked as one object, and
 * the lights of `scene` are gathered once for the lot (a call each would walk the whole scene each time).
 */
function compileLot(renderer: THREE.WebGLRenderer, objects: THREE.Object3D[], camera: THREE.Camera, scene: THREE.Scene): void {
  const lot = { traverse: (fn: (o: THREE.Object3D) => void) => objects.forEach(fn), traverseVisible: () => {} };
  renderer.compile(lot as unknown as THREE.Object3D, camera, scene);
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
