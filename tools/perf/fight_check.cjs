// What still compiles or uploads in a fight (docs/PERFORMANCE.md §1): whole bot fights, drawn, on a page that has
// warmed nothing before, so what `GameView.prepare` (the loading screen) misses shows whoever plays and wherever.
// Every shader program and every texture that comes after it is listed with what it was for and where that was made; so
// is a program drawn with for the first time (many drivers finish a program only then) and a model's worth of vertices
// (BUFFER) going up. It must end with OK.
//
//   node tools/perf/fight_check.cjs [url] [arena:champion,champion[,champion,champion] ...]
//
// With no fight named: six 2v2 fights that hold every champion and every arena. Two run at once; FIGHTS=1 for a slow
// machine. Needs the dev client running (`pnpm dev:client`). Headless Chromium renders in software: its frame times mean
// nothing, only what it lists. cast_programs.cjs asks the same of one champion's buttons in the training range.
const { launch, openPage } = require("./gpu_watch.cjs");
const url = process.argv[2] ?? "http://localhost:5173/";
const named = process.argv.slice(3);
/** Seconds of the fight's own time: the first part with everybody kept alive, into sudden death; then rounds that end. */
const KEPT_ALIVE = 55;
const SECONDS = 100;

/** In the page: builds a match, prepares its view as the loading screen does, then plays and draws it. */
async function play({ arena, champions, kept, seconds, seed }) {
  const [{ GameView }, sim, { rules }] = await Promise.all([import("/src/game/render/GameView.ts"), import("/@id/@smash/sim"), import("/@id/@smash/content")]);
  const canvas = document.querySelector("canvas");
  const state = sim.createMatch({ seed, mode: "duel", arena, players: champions.map((champion) => ({ champion, controller: "bot", difficulty: "hard" })) });
  const view = new GameView(canvas, document.querySelector("#overlay"), state, 0, null, { message() {} }, null);
  const watch = gpuWatch(view, () => state.roundTime);
  let time = 0;
  const draw = (dt) => view.render(state, 1, dt, (time += dt), { x: 0, z: 0 }, dt);
  let drawing = true;
  (function frame() { if (!drawing) return; draw(1 / 60); requestAnimationFrame(frame); })();
  const t0 = performance.now();
  // Everything drawn once, as on a machine with a GPU: in software (this browser) a match skips that.
  await view.prepare(undefined, true);
  drawing = false;
  const loaded = (performance.now() - t0) / 1000;

  watch.start();
  const TICKS = 5;
  const ticks = Math.round(seconds / sim.TICK_DT);
  const events = {};
  let lived = 0;
  for (let t = 0; t < ticks && state.phase !== "matchEnd"; t += TICKS) {
    for (let i = 0; i < TICKS; i++) {
      for (const u of state.units) {
        if (u.kind !== "champion" || state.phase !== "fight") continue;
        if (state.tick % 90 === 0) u.energy = rules.energy.max;
        if (lived < kept) { if (u.hp < u.maxHp * 0.5) u.hp = u.healCap = u.maxHp; } else if (u.hp > u.maxHp * 0.3) u.hp = u.maxHp * 0.3;
      }
      if (state.phase === "fight") lived += sim.TICK_DT;
      view.snapshot(state);
      const ev = sim.step(state, []);
      for (const e of ev) events[e.t] = (events[e.t] ?? 0) + 1;
      view.handle(ev, state);
    }
    draw(TICKS * sim.TICK_DT);
    if (t % 100 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  for (let i = 0; i < 40; i++) draw(TICKS * sim.TICK_DT);
  await new Promise((r) => setTimeout(r, 0));
  return { loaded, programs: view.renderer.info.programs.length, seen: ["slam", "bump", "suddenDeath", "death", "roundEnd", "matchEnd"].map((k) => `${k} ${events[k] ?? 0}`).join(", "), found: [...watch.found].map(([k, f]) => `${k} x${f.n} at ${f.at.toFixed(0)} s`) };
}

(async () => {
  let fights = named.map((f) => { const [arena, c] = f.split(":"); return { arena, champions: c.split(",") }; });
  if (!fights.length) {
    const page = await openPage(await launch(), url);
    const { ids, arenas } = await page.evaluate(async () => { const c = await import("/@id/@smash/content"); return { ids: c.playableChampions.map((x) => x.id), arenas: [...c.ARENA_IDS] }; });
    await page.context().browser().close();
    fights = arenas.map((arena, i) => ({ arena, champions: [0, 1, 2, 3].map((k) => ids[(i * 4 + k) % ids.length]) }));
  }
  let bad = 0;
  const queue = fights.map((f, i) => ({ ...f, seed: 11 + i }));
  await Promise.all(Array.from({ length: Number(process.env.FIGHTS ?? 2) }, async () => {
    // A browser each: all the pages of one draw through its one GPU process.
    const browser = await launch();
    for (let f = queue.shift(); f; f = queue.shift()) {
      const page = await openPage(browser, url);
      const errors = [];
      page.on("pageerror", (e) => errors.push("PAGE ERROR " + e.message));
      const r = await page.evaluate(play, { ...f, kept: KEPT_ALIVE, seconds: SECONDS }).catch((e) => ({ found: ["FAILED " + e.message], loaded: 0, programs: 0, seen: "" }));
      const lines = [...r.found, ...new Set(errors)];
      bad += lines.length;
      console.log(`${f.arena} ${f.champions.join(",")}: ${lines.length} (loading screen ${r.loaded.toFixed(0)} s, ${r.programs} programs; ${r.seen})\n${lines.map((l) => "  " + l).join("\n")}`);
      await page.close();
    }
    await browser.close();
  }));
  console.log(bad ? `FAIL: ${bad} things compiled or uploaded in a fight` : "OK: nothing compiled or uploaded in a fight");
  process.exit(bad ? 1 : 0);
})();
