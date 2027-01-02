import { Group, type AnimationClip } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const load = vi.hoisted(() => vi.fn<(url: string) => Promise<{ scene: Group; animations: AnimationClip[] }>>());
vi.mock("three/addons/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    loadAsync = load;
    setMeshoptDecoder() {
      return this;
    }
  },
}));

beforeEach(() => {
  vi.resetModules();
  load.mockReset();
});
afterEach(() => vi.restoreAllMocks());

it("makes each hero available independently and gives the latest roster priority over background models", async () => {
  const { preloadMatchCharacters, characterModel, characterModelStatus } = await import("./characters.ts");
  const pending = new Map<string, () => void>();
  const asset = { scene: new Group(), animations: [] };
  load.mockImplementation((url) => new Promise((resolve) => pending.set(url, () => resolve(asset))));
  const requests = () => load.mock.calls.map(([url]) => url);
  const first = preloadMatchCharacters(["pyra", "grakk", "pyra", "dummy"], ["hound", "moon"]);
  expect(requests()).toEqual(["/characters/pyra.glb", "/characters/grakk.glb"]);
  expect(characterModelStatus("dummy")).toBe("unavailable");

  pending.get("/characters/pyra.glb")!();
  await vi.waitFor(() => expect(characterModelStatus("pyra")).toBe("ready"));
  expect(characterModel("pyra")!.model).not.toBe(characterModel("pyra")!.model);
  expect(characterModel("grakk")).toBeNull();
  expect(requests()).toHaveLength(2);

  pending.get("/characters/grakk.glb")!();
  await vi.waitFor(() => expect(requests().slice(2)).toEqual(["/characters/hound.glb", "/characters/grakk_axe.glb", "/characters/standard.glb"]));
  pending.get("/characters/hound.glb")!();
  pending.get("/characters/grakk_axe.glb")!();
  pending.get("/characters/standard.glb")!();
  await first.ready;
  await vi.waitFor(() => expect(requests().slice(5)).toEqual(["/characters/gochu.glb"]));

  const next = preloadMatchCharacters(["quill", "gochu"], []);
  expect(requests().slice(6)).toEqual(["/characters/quill.glb"]);
  pending.get("/characters/gochu.glb")!();
  await first.background;
  expect(requests()).toHaveLength(7);

  load.mockResolvedValue(asset);
  pending.get("/characters/quill.glb")!();
  await next.background;
  expect(new Set(requests()).size).toBe(requests().length);
  expect(characterModelStatus("owl")).toBe("ready");
});

it("holds the other champions' models while a match is on, never the match's own, and goes on after", async () => {
  vi.useFakeTimers();
  try {
    const { preloadMatchCharacters, holdBackgroundModels } = await import("./characters.ts");
    load.mockResolvedValue({ scene: new Group(), animations: [] });
    let fighting = true;
    holdBackgroundModels(() => fighting);
    const match = preloadMatchCharacters(["pyra", "grakk"], ["hound"]);
    await match.ready;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(load.mock.calls.map(([url]) => url)).toEqual(["/characters/pyra.glb", "/characters/grakk.glb", "/characters/hound.glb", "/characters/grakk_axe.glb", "/characters/standard.glb"]);
    fighting = false;
    await vi.advanceTimersByTimeAsync(2000);
    await match.background;
    expect(load.mock.calls.length).toBeGreaterThan(20);
  } finally {
    vi.useRealTimers();
  }
});

it("starts all six heroes in a 3v3 roster before either companion", async () => {
  const { preloadMatchCharacters } = await import("./characters.ts");
  load.mockResolvedValue({ scene: new Group(), animations: [] });
  const heroes = ["quill", "grakk", "pyra", "cairn", "lune", "gochu"];
  const batch = preloadMatchCharacters(heroes, ["owl", "hound"]);
  expect(load.mock.calls).toEqual(heroes.map((id) => [`/characters/${id}.glb`]));
  await batch.ready;
  expect(load.mock.calls.slice(6, 8)).toEqual([["/characters/owl.glb"], ["/characters/hound.glb"]]);
  await batch.background;
});

it("keeps the fallback on failure and retries a missing model when a later match needs it", async () => {
  const { preloadMatchCharacters, characterModel, characterModelStatus } = await import("./characters.ts");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  load.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ scene: new Group(), animations: [] });
  await preloadMatchCharacters(["pyra", "grakk"], []).background;
  expect(warn).toHaveBeenCalledTimes(1);
  expect(characterModelStatus("pyra")).toBe("unavailable");
  expect(characterModel("pyra")).toBeNull();
  expect(characterModelStatus("grakk")).toBe("ready");
  const firstRequests = load.mock.calls.length;

  await preloadMatchCharacters(["grakk"], []).background;
  expect(load).toHaveBeenCalledTimes(firstRequests);
  await preloadMatchCharacters(["pyra"], []).background;
  expect(load.mock.calls.slice(firstRequests)).toEqual([["/characters/pyra.glb"]]);
  expect(characterModelStatus("pyra")).toBe("ready");
});

it("names the props a line-up can throw or stand on the field, and loads them with a warm-up's models", async () => {
  const { loadCharacters, propsOf } = await import("./characters.ts");
  expect(propsOf(["pyra", "lune"])).toEqual([]);
  expect(propsOf(["grakk", "haul", "pyra"]).sort()).toEqual(["grakk_axe", "haul_harpoon"]);
  load.mockResolvedValue({ scene: new Group(), animations: [] });
  await loadCharacters(["trill"], []);
  expect(load.mock.calls.map(([url]) => url).sort()).toEqual(["/characters/trill.glb", "/characters/trill_fork.glb"]);
});


it("preloads every solid R even before a unit is summoned, with independent model copies", async () => {
  const { loadCharacters, rObjectsOf, characterModel, characterModelStatus } = await import("./characters.ts");
  const heroes = ["grakk", "gochu", "latch", "nagi", "haul"];
  const ids = rObjectsOf(heroes);
  expect(ids).toEqual(["standard", "kimchiJar", "stake", "shuttle", "anchor"]);
  expect(rObjectsOf(["grakk", "grakk", "pyra"])).toEqual(["standard"]);
  load.mockResolvedValue({ scene: new Group(), animations: [] });
  await loadCharacters(heroes, []);
  for (const id of ids) {
    expect(load.mock.calls.filter(([url]) => url === `/characters/${id}.glb`)).toHaveLength(1);
    expect(characterModelStatus(id)).toBe("ready");
    expect(characterModel(id)!.model).not.toBe(characterModel(id)!.model);
  }
});

it("preloads the six smaller ability models from the owning champion roster", async () => {
  const { loadCharacters, smallObjectsOf, characterModelStatus } = await import("./characters.ts");
  const heroes = ["quill", "nagi", "borza", "wick", "cairn"];
  const ids = ["hystrixQuill", "zariNeedle", "borzaTrap", "effigy", "votive", "boulder"];
  expect(smallObjectsOf(heroes)).toEqual(ids);
  expect(smallObjectsOf(["quill", "quill", "pyra"])).toEqual(["hystrixQuill"]);
  load.mockResolvedValue({ scene: new Group(), animations: [] });
  await loadCharacters(heroes, []);
  for (const id of ids) {
    expect(load.mock.calls.filter(([url]) => url === `/characters/${id}.glb`)).toHaveLength(1);
    expect(characterModelStatus(id)).toBe("ready");
  }
});

it("loads both Varga's rig and bat and maps every wind-up to its own clip", async () => {
  const { loadCharacters, characterModelStatus, modelAnim, abilityClip } = await import("./characters.ts");
  load.mockResolvedValue({ scene: new Group(), animations: [] });
  await loadCharacters(["varga"], ["bat"]);
  expect(characterModelStatus("varga")).toBe("ready");
  expect(characterModelStatus("bat")).toBe("ready");
  expect(load.mock.calls.map(([url]) => url)).toEqual(["/characters/varga.glb", "/characters/bat.glb"]);
  const setup = modelAnim("varga");
  expect(abilityClip(setup, "varga.possession.ex")).toEqual(abilityClip(setup, "varga.possession"));
  expect(abilityClip(setup, "varga.rite")).toEqual({ clip: "rite", strike: 7 / 16 });
});
