import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { SOFTWARE, compileInSlices, drawLayerOver, holdCompiles, nextBudget } from "./programs.ts";

/** A program as the renderer lists it: when it was waited for (getUniforms), counted against what the GPU was given. */
interface FakeProgram {
  material: string;
  usedTimes: number;
  getUniforms(): void;
}

/**
 * A renderer without background compiles: compile() makes a program for each material it has not seen, as three.js
 * does, and records under what (`void`) each object was compiled and how many programs were waited for in one go.
 * `slowMs`: how long the GPU takes over each program waited for (the clock is performance.now, stubbed).
 */
function fakeRenderer(slowMs = 0) {
  let clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  const programs: FakeProgram[] = [];
  const compiled: { name: string; void: boolean }[] = [];
  const waits: number[] = [];
  /** At which turn of the page (pageTurns) each wait came. */
  const waitedAt: number[] = [];
  let given = 0;
  let waited = 0;
  const state = { void: false };
  const renderer = {
    info: { programs },
    extensions: { has: () => false },
    compile(lot: { traverse(fn: (o: { name: string; material: string }) => void): void }) {
      lot.traverse((o) => {
        compiled.push({ name: o.name, void: state.void });
        const material = `${o.material}${state.void ? "+void" : ""}`;
        if (programs.some((p) => p.material === material)) return;
        given++;
        programs.push({
          material,
          usedTimes: 1,
          getUniforms() {
            // The first wait takes everything handed out since the last one, as the GPU's queue does.
            if (given > waited) {
              waits.push(given - waited);
              waitedAt.push(pageTurns);
              clock += (given - waited) * slowMs;
            }
            waited = given;
          },
        });
      });
    },
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, programs, compiled, waits, waitedAt, state };
}

/** A root of `n` meshes over `kinds` materials, walked as three.js walks a scene. */
function sceneOf(n: number, kinds: number) {
  const meshes = Array.from({ length: n }, (_, i) => ({ name: `m${i}`, material: `mat${i % kinds}` }));
  return { traverse: (fn: (o: unknown) => void) => meshes.forEach(fn) } as unknown as THREE.Object3D;
}

/** How many times the page has run a timer: each is a turn in which it draws and takes input. */
let pageTurns = 0;

const camera = {} as THREE.Camera;
const scene = {} as THREE.Scene;

describe("compiling a renderer's programs in slices", () => {
  beforeEach(() => vi.stubGlobal("document", { hidden: false }));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    holdCompiles(() => false);
  });

  it("hands out more programs before each wait while the waits are quick, and compiles every object", async () => {
    const { renderer, programs, compiled, waits } = fakeRenderer();
    const kept = new WeakSet<object>();
    await compileInSlices(renderer, sceneOf(80, 40), camera, scene, kept);
    expect(programs).toHaveLength(40);
    expect(new Set(compiled.map((c) => c.name)).size).toBe(80);
    expect(waits).toEqual([1, 2, 4, 8, 16, 9]);
    // Kept for the session: one use more than its materials give back.
    expect(programs.every((p) => kept.has(p) && p.usedTimes === 2)).toBe(true);
  });

  it("waits for one program at a time where each takes seconds", async () => {
    const { renderer, programs, waits } = fakeRenderer(2500);
    await compileInSlices(renderer, sceneOf(20, 10), camera, scene, null);
    expect(programs).toHaveLength(10);
    expect(waits.every((w) => w === 1)).toBe(true);
  });

  it("hands out no more than its budget after a run of objects whose programs are made already", async () => {
    const { renderer, programs, waits } = fakeRenderer(2500);
    const meshes = [
      ...Array.from({ length: 16 }, (_, i) => ({ name: `same${i}`, material: "shared" })),
      ...Array.from({ length: 16 }, (_, i) => ({ name: `new${i}`, material: `own${i}` })),
    ];
    const root = { traverse: (fn: (o: unknown) => void) => meshes.forEach(fn) } as unknown as THREE.Object3D;
    await compileInSlices(renderer, root, camera, scene, null);
    expect(programs).toHaveLength(17);
    expect(waits.every((w) => w === 1)).toBe(true);
  });

  it("compiles under what it is asked to and puts it back after each slice", async () => {
    const { renderer, programs, compiled, state } = fakeRenderer();
    const under = () => {
      state.void = true;
      return () => (state.void = false);
    };
    await compileInSlices(renderer, sceneOf(10, 3), camera, scene, null, { under });
    expect(compiled.every((c) => c.void)).toBe(true);
    expect(programs.map((p) => p.material).sort()).toEqual(["mat0+void", "mat1+void", "mat2+void"]);
    expect(state.void).toBe(false);
  });

  it("lets the page run between any two waits, of one compile or of several going on at once", async () => {
    const { renderer, programs, waitedAt } = fakeRenderer(2500);
    const timer = globalThis.setTimeout;
    vi.stubGlobal("setTimeout", (fn: () => void, ms?: number) => timer(() => (pageTurns++, fn()), ms));
    const lots = [0, 1, 2].map((k) => {
      const meshes = Array.from({ length: 4 }, (_, i) => ({ name: `l${k}m${i}`, material: `l${k}mat${i}` }));
      return { traverse: (fn: (o: unknown) => void) => meshes.forEach(fn) } as unknown as THREE.Object3D;
    });
    await Promise.all(lots.map((lot) => compileInSlices(renderer, lot, camera, scene, null)));
    expect(programs).toHaveLength(12);
    expect(waitedAt).toHaveLength(12);
    expect(new Set(waitedAt).size).toBe(waitedAt.length);
  });

  it("stops once the view is gone", async () => {
    const { renderer, programs } = fakeRenderer();
    let alive = true;
    const done = compileInSlices(renderer, sceneOf(20, 20), camera, scene, null, { alive: () => alive });
    await new Promise((r) => setTimeout(r, 0));
    alive = false;
    await done;
    expect(programs.length).toBeGreaterThan(0);
    expect(programs.length).toBeLessThan(20);
  });

  it("compiles nothing while compiles are held, and goes on after", async () => {
    vi.useFakeTimers();
    const { renderer, programs } = fakeRenderer();
    let hold = true;
    holdCompiles(() => hold);
    let finished = false;
    void compileInSlices(renderer, sceneOf(8, 4), camera, scene, null).then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(5000);
    expect(programs).toHaveLength(0);
    hold = false;
    await vi.advanceTimersByTimeAsync(2000);
    expect(programs).toHaveLength(4);
    expect(finished).toBe(true);
  });

  it("holds the background compile too, where the GPU has one", async () => {
    vi.useFakeTimers();
    const compile = vi.fn(() => new Set<THREE.Material>());
    const renderer = { info: { programs: [] }, extensions: { has: () => true }, compile } as unknown as THREE.WebGLRenderer;
    let hold = true;
    holdCompiles(() => hold);
    void compileInSlices(renderer, sceneOf(4, 2), camera, scene, null);
    await vi.advanceTimersByTimeAsync(5000);
    expect(compile).not.toHaveBeenCalled();
    hold = false;
    await vi.advanceTimersByTimeAsync(2000);
    expect(compile).toHaveBeenCalledOnce();
  });

  it("waits for every program handed to a GPU that compiles in the background, whatever its material draws with meanwhile", async () => {
    vi.useFakeTimers();
    const program = () => ({ done: false, usedTimes: 1, isReady() { return this.done; } });
    const plain = program();
    const voided = program();
    const material = {} as THREE.Material;
    const held = { currentProgram: voided, programs: new Map([["plain", plain], ["void", voided]]) };
    const renderer = { info: { programs: [] }, extensions: { has: () => true }, properties: { get: () => held }, compile: () => new Set([material]) } as unknown as THREE.WebGLRenderer;
    let finished = false;
    void compileInSlices(renderer, sceneOf(1, 1), camera, scene, null).then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(100);
    // A frame behind the loading screen has put the material back to its plain program, ready long ago.
    plain.done = true;
    held.currentProgram = plain;
    await vi.advanceTimersByTimeAsync(5000);
    expect(finished).toBe(false);
    voided.done = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(finished).toBe(true);
  });

  it("grows the budget after quick waits and cuts it after slow ones", () => {
    expect(nextBudget(1, 1, 10)).toBe(2);
    expect(nextBudget(32, 32, 10)).toBe(32);
    expect(nextBudget(4, 4, 100)).toBe(4);
    expect(nextBudget(16, 16, 2400)).toBe(1);
    expect(nextBudget(16, 16, 300)).toBe(8);
    // A lot cut short (the objects ran out) says nothing about the budget.
    expect(nextBudget(8, 3, 10)).toBe(8);
  });
});

describe("a software renderer (drawnInSoftware)", () => {
  it("is known by its name, and no GPU is taken for one", () => {
    for (const name of ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)", "llvmpipe (LLVM 15.0.7, 256 bits)", "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)"])
      expect(SOFTWARE.test(name), name).toBe(true);
    for (const name of ["ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)", "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0)", "ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)", "Apple GPU", "Mali-G78"])
      expect(SOFTWARE.test(name), name).toBe(false);
  });
});

describe("a layer drawn again over the frame (drawLayerOver)", () => {
  const LAYER = 5;
  /** A renderer that notes, for each render, how many lights and meshes the camera's layers let through, and whether shadows are drawn. */
  function setup() {
    const renders: { lights: number; meshes: number; shadows: boolean; background: unknown }[] = [];
    const renderer = {
      autoClear: true,
      shadowMap: { autoUpdate: true },
      render(s: THREE.Scene, c: THREE.Camera) {
        const seen = { lights: 0, meshes: 0, shadows: this.shadowMap.autoUpdate, background: s.background };
        s.traverseVisible((o) => {
          if (!o.layers.test(c.layers)) return;
          if ((o as THREE.Light).isLight) seen.lights++;
          if ((o as THREE.Mesh).isMesh) seen.meshes++;
        });
        renders.push(seen);
      },
    };
    const world = new THREE.Scene();
    world.background = new THREE.Color(0x123456);
    const mark = new THREE.Mesh();
    mark.layers.enable(LAYER);
    world.add(new THREE.HemisphereLight(), new THREE.DirectionalLight(), new THREE.PointLight(), new THREE.Mesh(), mark);
    return { renders, renderer, world, mark, eye: new THREE.PerspectiveCamera() };
  }

  it("sees every light of the frame, so no program is made for a scene without them, and draws no shadows again", () => {
    const { renders, renderer, world, eye } = setup();
    renderer.render(world, eye);
    drawLayerOver(renderer as unknown as THREE.WebGLRenderer, world, eye, LAYER);
    expect(renders).toHaveLength(2);
    expect(renders[1]).toEqual({ lights: renders[0]!.lights, meshes: 1, shadows: false, background: null });
  });

  it("puts back what it changed, and draws nothing when nothing is on the layer", () => {
    const { renders, renderer, world, mark, eye } = setup();
    const { mask } = eye.layers;
    drawLayerOver(renderer as unknown as THREE.WebGLRenderer, world, eye, LAYER);
    expect([renderer.autoClear, renderer.shadowMap.autoUpdate, eye.layers.mask, world.background !== null]).toEqual([true, true, mask, true]);
    mark.visible = false;
    drawLayerOver(renderer as unknown as THREE.WebGLRenderer, world, eye, LAYER);
    expect(renders).toHaveLength(1);
  });
});
