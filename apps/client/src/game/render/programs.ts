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

/** How often programs being compiled in the background are asked whether they are ready, in milliseconds. */
const READY_POLL_MS = 10;

/** A program as three.js keeps it (WebGLProgram): isReady asks the GPU without waiting for it. */
interface GpuProgram {
  isReady(): boolean;
}

/** Every program these materials have been given, all their variants (instanced and not, in the void and out of it). */
function programsOf(renderer: THREE.WebGLRenderer, materials: Iterable<THREE.Material>): Set<GpuProgram> {
  const properties = (renderer as unknown as { properties: { get(m: THREE.Material): { programs?: Map<string, GpuProgram> } } }).properties;
  const out = new Set<GpuProgram>();
  for (const m of materials) for (const p of properties.get(m).programs?.values() ?? []) out.add(p);
  return out;
}

/**
 * Resolves once all of these programs are ready, asking the GPU without waiting for it. In place of three.js's
 * compileAsync, which asks after the one program each material has at the time: a material switched meanwhile (to the
 * void and back, or drawn by the frame behind the loading screen) answered for another of its programs, ready long ago,
 * and the warm-up ended with hundreds still compiling.
 */
async function programsReady(programs: Set<GpuProgram>, alive: () => boolean = () => true): Promise<void> {
  for (;;) {
    for (const p of programs) if (p.isReady()) programs.delete(p);
    if (programs.size === 0 || !alive()) return;
    await new Promise((resolve) => setTimeout(resolve, READY_POLL_MS));
  }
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
 * background (KHR_parallel_shader_compile) they are handed out all at once and waited for (programsReady). Where it does not (Firefox, Safari, a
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
    const materials = renderer.compile(root, camera, scene);
    const made = programsOf(renderer, materials);
    if (kept) keepPrograms(renderer, kept);
    undo?.();
    await programsReady(made, opts.alive);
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

/**
 * Draws what of `scene` is on `layer` again over the frame just drawn, without its background, and nothing when nothing
 * visible is on it. The scene's lights are put on the layer too. three.js keeps one count of lights a scene, part of every
 * lit program's key: a pass that sees none resets it, so the shadows drawn next were compiled again for no lights in
 * the middle of the fight, and every lit material looked its program up twice a frame for as long as the pass went on
 * (Atrax's Frenzy). The shadows are the frame's own, not drawn again.
 */
export function drawLayerOver(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, layer: number): void {
  let any = false;
  scene.traverseVisible((o) => {
    if ((o as THREE.Light).isLight) o.layers.enable(layer);
    else if (o.layers.isEnabled(layer)) any = true;
  });
  if (!any) return;
  const auto = renderer.autoClear;
  const shadows = renderer.shadowMap.autoUpdate;
  const mask = camera.layers.mask;
  const background = scene.background;
  renderer.autoClear = false;
  renderer.shadowMap.autoUpdate = false;
  camera.layers.set(layer);
  scene.background = null;
  renderer.render(scene, camera);
  scene.background = background;
  camera.layers.mask = mask;
  renderer.shadowMap.autoUpdate = shadows;
  renderer.autoClear = auto;
}

/** The layer the objects of a slice of drawOnce are put on: nothing else in the game uses it. */
const WARM_LAYER = 30;

/**
 * Draws everything under `roots` once, hidden things included, in the light of `scene` and into a single pixel of the
 * canvas (a root that is no part of the scene, the effects' warm-up kit, is put in it for each slice). A compiled program is not yet a finished one: many drivers (Direct3D under Chrome
 * on Windows above all) make the last version of it, for the vertex format and the target it is drawn with, on the
 * first draw call, and a mesh's buffers go up with its first draw too. The shadow pass has programs of its own, which
 * no compile() reaches at all. So the fight's first draws are done here, behind the loading screen, a slice at a time,
 * and what the GPU was handed is waited for. One object is drawn for all that are alike to the GPU (drawKey). `under` as
 * in compileInSlices.
 */
export async function drawOnce(renderer: THREE.WebGLRenderer, scene: THREE.Scene, roots: readonly THREE.Object3D[], camera: THREE.Camera, kept: WeakSet<object>, opts: SliceOptions = {}): Promise<void> {
  const drawn: THREE.Object3D[] = [];
  const all: THREE.Object3D[] = [];
  const guests = roots.filter((r) => r !== scene && !r.parent);
  for (const root of [scene, ...guests]) root.traverse((o) => all.push(o));
  const seen = new Set<string>();
  for (const root of roots) {
    root.traverse((o) => {
      const key = drawKey(renderer, o);
      if (key === null || seen.has(key)) return;
      seen.add(key);
      drawn.push(o);
    });
  }
  const eye = camera.clone();
  eye.layers.set(WARM_LAYER);
  let next = 0;
  while (next < drawn.length) {
    if (!(await mayCompile(opts))) return;
    const start = performance.now();
    const undo = opts.under?.();
    if (guests.length) scene.add(...guests);
    // The lights that count are those that shine now: their number is part of every program's key.
    const lights: THREE.Object3D[] = [];
    scene.traverseVisible((o) => (o as THREE.Light).isLight && lights.push(o));
    for (const l of lights) l.layers.enable(WARM_LAYER);
    const shown = all.map((o) => o.visible);
    for (const o of all) o.visible = true;
    const scissor = renderer.getScissorTest();
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    try {
      while (next < drawn.length && performance.now() - start < SLICE_MS) {
        const lot = drawn.slice(next, (next += DRAW_LOT)).map(readied);
        try {
          renderer.render(scene, eye);
        } catch (e) {
          console.warn("[draw warm-up]", e);
        } finally {
          for (const back of lot) back();
        }
      }
    } finally {
      renderer.setScissorTest(scissor);
      all.forEach((o, i) => (o.visible = shown[i]!));
      for (const l of lights) l.layers.disable(WARM_LAYER);
      if (guests.length) scene.remove(...guests);
      undo?.();
    }
    keepPrograms(renderer, kept);
    await gpuDone(renderer);
    await breathe();
  }
}

/**
 * Whether the page is drawn by the processor and not by a GPU (a machine with none, CI's browsers). There drawOnce costs
 * a dozen seconds a match and saves nothing worth them: every frame is slow, and a first draw is one more slow frame.
 */
export function drawnInSoftware(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}
/** What software renderers call themselves: Chrome's, Mesa's, Windows'. */
export const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/** Objects drawn in one render of drawOnce. */
const DRAW_LOT = 32;
/** A geometry of this many vertices goes up on its own account, whatever else is drawn like it; so does a small one whose object says so (`userData.ownUpload`: a telegraph has a dozen, all needed on one frame). */
const OWN_UPLOAD = 1000;

/** What two objects share when drawing one readies the GPU for the other: program, how it is blended (part of the pipeline on Metal), vertex format, shadow. Null: nothing to draw. */
function drawKey(renderer: THREE.WebGLRenderer, o: THREE.Object3D): string | null {
  const mesh = o as THREE.Mesh;
  if (!mesh.material) return null;
  const properties = (renderer as unknown as { properties: { get(m: THREE.Material): { currentProgram?: { id: number } } } }).properties;
  const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => `${properties.get(m).currentProgram?.id ?? m.uuid}:${m.side}:${m.blending}:${m.blendSrc}:${m.blendDst}:${m.blendEquation}:${m.premultipliedAlpha}:${m.colorWrite}`);
  const g = mesh.geometry as THREE.BufferGeometry | undefined;
  const format = g?.attributes ? Object.entries(g.attributes).map(([name, a]) => `${name}${a.itemSize}${a.array.constructor.name}${a.normalized}`).join() : "";
  const own = g && (mesh.userData.ownUpload || (g.attributes.position?.count ?? 0) >= OWN_UPLOAD) ? g.uuid : "";
  return [o.type, mats.join(), format, own, mesh.castShadow, !!(o as THREE.InstancedMesh).isInstancedMesh].join("|");
}

/** Puts one object where drawOnce draws it, with something in it to draw, and returns what puts it back. */
function readied(o: THREE.Object3D): () => void {
  const culled = o.frustumCulled;
  o.layers.enable(WARM_LAYER);
  o.frustumCulled = false;
  // An empty batch makes no draw call at all.
  const batch = o as THREE.InstancedMesh;
  const count = batch.isInstancedMesh ? batch.count : -1;
  if (count === 0 && batch.instanceMatrix.count > 0) batch.count = 1;
  const geometry = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined;
  const instances = geometry?.isInstancedBufferGeometry ? geometry.instanceCount : -1;
  if (instances === 0) geometry!.instanceCount = 1;
  return () => {
    o.layers.disable(WARM_LAYER);
    o.frustumCulled = culled;
    if (count === 0) batch.count = 0;
    if (instances === 0) geometry!.instanceCount = 0;
  };
}

/** Resolves once the GPU has done what it was handed so far, without holding the page. */
async function gpuDone(renderer: THREE.WebGLRenderer): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  while (!gl.isContextLost()) {
    const s = gl.clientWaitSync(fence, 0, 0);
    if (s !== gl.TIMEOUT_EXPIRED) break;
    await breathe();
  }
  gl.deleteSync(fence);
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
