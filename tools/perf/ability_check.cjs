// Every button of every champion, played by its player, and what the GPU is given for the first time then
// (docs/PERFORMANCE.md §1). fight_check.cjs plays bots: a button they seldom press, or one that looks its own way to the
// player who pressed it (Frenzy's blood haze), can pass there and freeze a player's fight. Here each button, plain and
// EX, is aimed at an enemy near and far, a friend, a wall and nothing, held for its charge and pressed again for its
// second press; then all of them once more in sudden death's void. The view is the caster's, then a victim's.
//
//   node tools/perf/ability_check.cjs [url] [champion ...]        all of them by default; a champion takes about a minute
//
// The others of the match are dummies, so nothing is ready only because another champion came with it. PAGES=4 plays
// more at once. It must end with OK. A button that never fired is named: it was not checked. Needs the dev client
// running (`pnpm dev:client`).
const { launch, openPage } = require("./gpu_watch.cjs");
const url = process.argv[2] ?? "http://localhost:5173/";
const named = process.argv.slice(3);

/** In the page: one champion's buttons, watched from `viewer`'s slot. */
async function play({ champion, viewer, arena }) {
  const [{ GameView }, sim, content] = await Promise.all([import("/src/game/render/GameView.ts"), import("/@id/@smash/sim"), import("/@id/@smash/content")]);
  const { rules } = content;
  if (typeof arena === "number") arena = content.ARENA_IDS[arena % content.ARENA_IDS.length];
  const canvas = document.querySelector("canvas");
  canvas.style.width = "96px";
  canvas.style.height = "60px";
  const human = { champion, controller: "human" };
  const dummy = { champion: "dummy", controller: "dummy" };
  const state = sim.createMatch({ seed: 7, mode: "duel", arena, players: [human, dummy, dummy, dummy] });
  const view = new GameView(canvas, document.querySelector("#overlay"), state, viewer, null, { message() {} }, null);
  // What it looks like does not matter, only what is drawn with: a small picture and small shadows are quicker.
  view.scene.traverse((o) => o.isLight && o.shadow?.mapSize.set(64, 64));
  let doing = "";
  const watch = gpuWatch(view, () => doing);
  let time = 0;
  const draw = (dt) => view.render(state, 1, dt, (time += dt), { x: 0, z: 0 }, dt);
  let drawing = true;
  (function frame() { if (!drawing) return; draw(1 / 60); requestAnimationFrame(frame); })();
  const t0 = performance.now();
  await view.prepare(undefined, true);
  drawing = false;
  const loaded = (performance.now() - t0) / 1000;
  watch.start();

  const [me, foe, friend, other] = state.units.filter((u) => u.kind === "champion");
  const inputs = [sim.emptyInput(), sim.emptyInput(), sim.emptyInput(), sim.emptyInput()];
  const fired = new Set();
  const TICKS = 4;
  let sinceBreath = 0;
  let late = false;
  const run = async (seconds) => {
    for (let t = 0; t < Math.round(seconds / sim.TICK_DT); t += TICKS) {
      for (let i = 0; i < TICKS; i++) {
        for (const u of [me, foe, friend, other]) if (!u.dead && u.hp < u.maxHp * 0.6) u.hp = u.healCap = u.maxHp;
        // Before the void: a round that does not get there. In it: one that stays where it is.
        state.roundTime = late ? Math.min(state.roundTime, 40) : Math.min(state.roundTime, 10);
        view.snapshot(state);
        const ev = sim.step(state, inputs);
        for (const e of ev) if (e.t === "abilityFire" && e.unit === me.id) fired.add(e.abilityId);
        for (const input of inputs) { input.press = []; input.ex = []; }
        view.handle(ev, state);
      }
      draw(TICKS * sim.TICK_DT);
      if (++sinceBreath % 20 === 0) await new Promise((r) => setTimeout(r, 0));
    }
  };
  const put = (u, x, z) => { u.x = x; u.z = z; u.vx = u.vz = 0; };
  while (state.phase !== "fight") await run(0.25);

  // A spot clear of everything solid, and the nearest tall wall to it.
  const clear = (x, z) => Math.min(...state.obstacles.filter((o) => o.alive).map((o) => Math.hypot(o.x - x, o.z - z) - o.radius));
  let spot = { x: 0, z: 0 };
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) if (clear(x, z) > clear(spot.x, spot.z)) spot = { x, z };
  const wall = state.obstacles.filter((o) => content.OBSTACLES[o.kind].tall).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  const scenes = {
    near: () => { put(me, spot.x, spot.z); put(foe, spot.x, spot.z + 1.8); put(friend, spot.x - 2, spot.z); put(other, spot.x + 1.5, spot.z + 3); return foe; },
    far: () => { put(me, spot.x, spot.z - 2.5); put(foe, spot.x, spot.z + 2.5); put(friend, spot.x - 2, spot.z + 1); put(other, spot.x + 2, spot.z + 2.5); return foe; },
    friend: () => { put(me, spot.x, spot.z - 2); put(friend, spot.x, spot.z + 2); put(foe, spot.x + 2, spot.z + 2.5); put(other, spot.x - 3, spot.z); return friend; },
    wall: () => { const d = Math.hypot(wall.x, wall.z) || 1, k = (d - wall.radius - 2.5) / d; put(me, wall.x * k, wall.z * k); put(foe, wall.x * (k + 1.2 / d), wall.z * (k + 1.2 / d)); put(friend, spot.x, spot.z); put(other, spot.x + 2, spot.z); return wall; },
    nothing: () => { put(me, spot.x, spot.z); put(foe, spot.x, spot.z - 9); put(friend, spot.x - 5, spot.z - 5); put(other, spot.x + 2, spot.z - 9); return { x: spot.x, z: spot.z + 5 }; },
  };
  const buttons = [];
  for (const slot of content.ABILITY_SLOTS) {
    const a = content.getChampion(champion).abilities[slot];
    if (!a) continue;
    buttons.push({ slot, ex: false, id: a.id });
    if (a.ex) buttons.push({ slot, ex: true, id: a.ex.id });
  }
  const input = inputs[0];
  const press = (b, at) => { input.aim = { x: at.x, z: at.z }; input.press = [b.slot]; input.ex = b.ex ? [b.slot] : []; };
  const cast = async (b, scene) => {
    doing = `${b.id} (${scene}${late ? ", in the void" : ""})`;
    for (const slot of content.ABILITY_SLOTS) me.cooldowns[slot] = 0;
    me.energy = rules.energy.max;
    const at = scenes[scene]();
    await run(0.1);
    press(b, at);
    input.held = [b.slot];
    await run(0.9);
    input.held = [];
    await run(0.3);
    // The second press, for what has one; and a strike to follow, for what empowers it.
    press(b, at);
    await run(0.5);
    press({ slot: "primary", ex: false }, foe);
    await run(1);
    // Whatever it left going ends, or is played out with the next.
    if (me.dead) while (me.dead || state.phase !== "fight") await run(0.5);
  };
  for (const b of buttons) for (const scene of Object.keys(scenes)) await cast(b, scene);
  await run(3);
  late = true;
  state.roundTime = 40;
  doing = "sudden death comes";
  await run(1);
  for (const b of buttons) await cast(b, "near");
  await run(2);
  await new Promise((r) => setTimeout(r, 0));
  return { arena, loaded, played: (performance.now() - t0) / 1000 - loaded, unfired: buttons.filter((b) => !fired.has(b.id)).map((b) => b.id), found: [...watch.found].map(([k, f]) => `${k} x${f.n}, first at ${f.at}`) };
}

(async () => {
  let champions = named;
  if (!champions.length) {
    const page = await openPage(await launch(), url);
    champions = await page.evaluate(async () => (await import("/@id/@smash/content")).playableChampions.map((c) => c.id));
    await page.context().browser().close();
  }
  let bad = 0;
  // A round of the arenas, each with its own light, and another for each of the two views.
  const queue = champions.flatMap((champion, i) => [0, 1].map((viewer) => ({ champion, viewer, arena: process.env.ARENA ?? i + viewer })));
  await Promise.all(Array.from({ length: Number(process.env.PAGES ?? 3) }, async () => {
    // A browser each: all the pages of one draw through its one GPU process.
    const browser = await launch();
    for (let f = queue.shift(); f; f = queue.shift()) {
      const page = await openPage(browser, url);
      const errors = [];
      page.on("pageerror", (e) => errors.push("PAGE ERROR " + e.message));
      const r = await page.evaluate(play, f).catch((e) => ({ found: ["FAILED " + e.message], loaded: 0, unfired: [] }));
      const lines = [...r.found, ...new Set(errors)];
      bad += lines.length;
      console.log([`${f.champion}, seen by ${f.viewer ? "an enemy" : "the player"} on ${r.arena}: ${lines.length} (loading screen ${r.loaded.toFixed(0)} s, then ${(r.played ?? 0).toFixed(0)} s)${r.unfired.length ? "; never fired: " + r.unfired.join(", ") : ""}`, ...lines.map((l) => "  " + l)].join("\n"));
      await page.close();
    }
    await browser.close();
  }));
  console.log(bad ? `FAIL: ${bad} things compiled or uploaded on a cast` : "OK: nothing compiled or uploaded on a cast");
  process.exit(bad ? 1 : 0);
})();
