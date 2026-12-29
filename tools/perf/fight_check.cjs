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
const { chromium } = require("playwright");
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
  const { renderer, scene } = view;
  const gl = renderer.getContext();
  // Programs drawn with, from the first frame of the loading screen on.
  const used = new WeakSet();
  let current = null;
  let first = () => {};
  const use = gl.useProgram.bind(gl);
  gl.useProgram = (p) => ((current = p), use(p));
  for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const f = gl[name].bind(gl);
    gl[name] = (...a) => {
      if (current && !used.has(current)) { used.add(current); first(current); }
      return f(...a);
    };
  }
  let time = 0;
  const draw = (dt) => view.render(state, 1, dt, (time += dt), { x: 0, z: 0 }, dt);
  let drawing = true;
  (function frame() { if (!drawing) return; draw(1 / 60); requestAnimationFrame(frame); })();
  const t0 = performance.now();
  // Everything drawn once, as on a machine with a GPU: in software (this browser) a match skips that.
  await view.prepare(undefined, true);
  drawing = false;
  const loaded = (performance.now() - t0) / 1000;

  // Where an object put in the scene from now on came from, and the names of the page's own files in a stack.
  const where = (stack) => (stack ?? "").split("\n").map((l) => /src\/(?:game\/)?(?:render\/)?([\w/.]+\.ts)[^:]*:(\d+)/.exec(l)).filter(Boolean).map((m) => m[1].split("/").pop() + ":" + m[2]).filter((s) => !s.startsWith("kit.ts")).slice(0, 4).join(" < ");
  const from = new WeakMap();
  let proto = Object.getPrototypeOf(scene);
  while (!Object.hasOwn(proto, "add")) proto = Object.getPrototypeOf(proto);
  const add = proto.add;
  proto.add = function (...o) { for (const x of o) if (!from.has(x)) from.set(x, new Error().stack); return add.apply(this, o); };
  const origin = (o) => { for (let p = o; p; p = p.parent) if (from.has(p)) return where(from.get(p)); return "in the scene from the start: " + [o.name, o.parent?.name, o.type].filter(Boolean).join("/"); };

  const found = new Map();
  const note = (what, at) => { const k = `${what}  [${at}]`; const f = found.get(k) ?? { n: 0, at: state.roundTime }; f.n++; found.set(k, f); };
  // The two nearest programs among others: what differs says which variant was not warmed.
  const unlike = (p, others) => {
    const key = p.cacheKey.split(",");
    const near = [];
    for (const q of others) {
      const k = q.cacheKey.split(",");
      if (q === p || k[0] !== key[0] || k.length !== key.length) continue;
      near.push(key.flatMap((v, i) => (v === k[i] ? [] : [`${i}:${k[i].slice(0, 24)}>${v.slice(0, 24)}`])));
    }
    near.sort((x, y) => x.length - y.length);
    return near.length ? "differs " + near.slice(0, 2).map((d) => d.join(" ")).join(" or ") : "new source";
  };
  let drawn = null;
  let compiled = new Set();
  const direct = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, sc, geometry, material, object, group) {
    const was = drawn;
    drawn = object;
    const before = new Set(renderer.info.programs);
    direct.call(this, camera, sc, geometry, material, object, group);
    if (renderer.info.programs.length !== before.size || renderer.info.programs.some((p) => !before.has(p))) {
      for (const p of renderer.info.programs) {
        if (before.has(p)) continue;
        compiled.add(p.program);
        note(`PROGRAM ${material.type}${material.name ? " " + material.name : ""} ${unlike(p, before)} transparent=${material.transparent} side=${material.side} fog=${material.fog} ${object.type}`, origin(object));
      }
    }
    drawn = was;
  };
  for (const name of ["texImage2D", "texSubImage2D", "compressedTexImage2D", "texStorage2D"]) {
    const f = gl[name].bind(gl);
    gl[name] = (...a) => {
      const src = a[a.length - 1];
      const size = name === "texStorage2D" ? `${a[3]}x${a[4]}` : src && src.width ? `${src.width}x${src.height}` : `${a[3]}x${a[4]}`;
      const [w, h] = size.split("x").map(Number);
      // (A texture of data a few texels tall, bones or instances, is an ordinary update.)
      if (w * h >= 64 * 64) note(`TEXTURE ${name} ${size}`, drawn ? origin(drawn) + " / " + drawn.type + " " + (drawn.material?.type ?? "") : where(new Error().stack));
      return f(...a);
    };
  }

  first = (program) => {
    // (One compiled just now is listed as that already.)
    const p = renderer.info.programs.find((x) => x.program === program);
    setTimeout(() => { if (!compiled.has(program)) note(`FIRST DRAW ${p?.name || p?.type || "?"} ${at}`, ""); }, 0);
    const at = (p ? unlike(p, renderer.info.programs.filter((x) => used.has(x.program))) + " " : "") + (drawn ? origin(drawn) + " / " + drawn.type + " " + (drawn.material?.type ?? "") : where(new Error().stack));
  };
  const buffer = gl.bufferData.bind(gl);
  gl.bufferData = (target, data, ...rest) => {
    const bytes = typeof data === "number" ? data : data?.byteLength ?? 0;
    if (bytes >= 100_000) note(`BUFFER ${Math.round(bytes / 1024)} KB`, drawn ? origin(drawn) + " / " + drawn.type + " " + (drawn.material?.type ?? "") : where(new Error().stack));
    return buffer(target, data, ...rest);
  };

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
  return { loaded, programs: renderer.info.programs.length, seen: ["slam", "bump", "suddenDeath", "death", "roundEnd", "matchEnd"].map((k) => `${k} ${events[k] ?? 0}`).join(", "), found: [...found].map(([k, f]) => `${k} x${f.n} at ${f.at.toFixed(0)} s`) };
}

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 480, height: 300 } });
    page.setDefaultTimeout(0);
    await page.route("**/fight-check", (r) => r.fulfill({ contentType: "text/html", body: '<canvas style="width:320px;height:200px"></canvas><div id="overlay"></div>' }));
    await page.goto(new URL("/fight-check", url).href);
    return page;
  };
  let fights = named.map((f) => { const [arena, c] = f.split(":"); return { arena, champions: c.split(",") }; });
  if (!fights.length) {
    const page = await open();
    const { ids, arenas } = await page.evaluate(async () => { const c = await import("/@id/@smash/content"); return { ids: c.playableChampions.map((x) => x.id), arenas: [...c.ARENA_IDS] }; });
    await page.close();
    fights = arenas.map((arena, i) => ({ arena, champions: [0, 1, 2, 3].map((k) => ids[(i * 4 + k) % ids.length]) }));
  }
  let bad = 0;
  const queue = fights.map((f, i) => ({ ...f, seed: 11 + i }));
  await Promise.all(Array.from({ length: Number(process.env.FIGHTS ?? 2) }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const page = await open();
      const errors = [];
      page.on("pageerror", (e) => errors.push("PAGE ERROR " + e.message));
      const r = await page.evaluate(play, { ...f, kept: KEPT_ALIVE, seconds: SECONDS }).catch((e) => ({ found: ["FAILED " + e.message], loaded: 0, programs: 0, seen: "" }));
      const lines = [...r.found, ...new Set(errors)];
      bad += lines.length;
      console.log(`${f.arena} ${f.champions.join(",")}: ${lines.length} (loading screen ${r.loaded.toFixed(0)} s, ${r.programs} programs; ${r.seen})\n${lines.map((l) => "  " + l).join("\n")}`);
      await page.close();
    }
  }));
  console.log(bad ? `FAIL: ${bad} things compiled or uploaded in a fight` : "OK: nothing compiled or uploaded in a fight");
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
