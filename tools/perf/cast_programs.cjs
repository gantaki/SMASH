// Shader-compile check of a champion's kit in the training range (docs/PERFORMANCE.md §1): casts every button twice
// and reports, for each cast, the shader programs that were compiled or dropped while it played. Every line must say 0.
//
//   node tools/perf/cast_programs.cjs <Champion name> [url]        (default url http://localhost:5173/, the dev client)
//
// Needs the dev client running (`pnpm dev:client`, or `pnpm --filter @smash/client dev -- --port 5180`): it uses
// window.__smash. Headless Chromium renders in software: frame times mean nothing here, only the program count does.
const { chromium } = require("playwright");
const champ = process.argv[2] ?? "Krom";
const url = process.argv[3] ?? "http://localhost:5173/";
(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const pg = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  const errors = [];
  pg.on("pageerror", (e) => errors.push(e.message));
  await pg.goto(url);
  // The title card waits for a click when the browser holds sound back (ui/LoadingScreen.tsx).
  await pg.waitForFunction(() => !document.querySelector(".loading") || document.querySelector(".loading.gate"), null, { timeout: 120000 });
  if (await pg.$(".loading.gate")) await pg.click(".loading.gate");
  await pg.waitForSelector("button.champ", { timeout: 120000 });
  await pg.locator("button.champ", { hasText: champ }).first().click({ noWaitAfter: true, timeout: 120000 });
  // Practice, then its Training range tab (ui: the menu's doors).
  await pg.locator("button.door", { hasText: "Practice" }).click({ noWaitAfter: true, timeout: 120000 });
  await pg.locator("button.tab", { hasText: "Training range" }).click({ noWaitAfter: true, timeout: 120000 });
  await pg.locator("button.go", { hasText: "To the range" }).click({ noWaitAfter: true, timeout: 120000 });
  // After the loading screen before the fight (ui/MatchLoading.tsx) and the countdown.
  await pg.waitForFunction(() => window.__smash?.state?.phase === "fight", null, { timeout: 120000 });
  for (const k of ["Digit6", "Digit1", "Digit2"]) { await pg.keyboard.press(k); await pg.waitForTimeout(200); }
  // The loading screen's prepare() runs to its end (GameView.prepared). The fight can start before it is done (the
  // loading screen's maximum, which a software renderer reaches): what it compiles after that is not a cast's.
  await pg.waitForFunction(() => window.__smash.view.prepared, null, { timeout: 300000, polling: 500 });
  // Then whatever compiles in the background after it (a view of the title screen's arena warm-up still finishing):
  // wait for the count to settle.
  let prev = -1;
  for (let i = 0; i < 60; i++) { const n = await pg.evaluate(() => window.__smash.view.renderer.info.programs.length); if (n === prev) break; prev = n; await pg.waitForTimeout(2000); }
  console.log(`${champ}: ${prev} programs after the warm-up`);
  await pg.evaluate(() => {
    const v = window.__smash.view, r = v.renderer, props = r.properties;
    v.aimAt = () => ({ x: 1, z: -1 });
    window.__src = new Map();
    const render = r.render.bind(r);
    r.render = (s, c) => { render(s, c); v.scene.traverse((o) => { const m = o.material; if (!m || Array.isArray(m)) return; const p = props.get(m).currentProgram; if (p && !window.__src.has(p.cacheKey)) window.__src.set(p.cacheKey, m.type + (m.fragmentShader ? " " + m.fragmentShader.replace(/\s+/g, " ").slice(0, 90) : ` map=${!!m.map} fog=${m.fog} side=${m.side} tone=${m.toneMapped} vc=${m.vertexColors} ${o.type}${o.isInstancedMesh ? " instanced" : ""} parent=${o.parent?.type}/${o.parent?.name || ""}`)); }); };
  });
  const place = () => pg.evaluate(() => { const s = window.__smash.state; const a = s.units.find((u) => u.kind === "champion" && u.team === 0), b = s.units.find((u) => u.kind === "champion" && u.team === 1); a.x = 0; a.z = 4; b.x = 1.5; b.z = -1; });
  const key = async (k, shift) => { if (shift) await pg.keyboard.down("Shift"); await pg.keyboard.down(k); await pg.waitForTimeout(50); await pg.keyboard.up(k); if (shift) await pg.keyboard.up("Shift"); };
  const btn = async (b, shift) => { if (shift) await pg.keyboard.down("Shift"); await pg.mouse.move(550, 350); await pg.mouse.down({ button: b }); await pg.waitForTimeout(50); await pg.mouse.up({ button: b }); if (shift) await pg.keyboard.up("Shift"); };
  const moves = [["LMB", () => btn("left")], ["RMB", () => btn("right")], ["Space", () => key("Space")], ["Q", () => key("KeyQ")], ["E", () => key("KeyE")], ["R", () => key("KeyR")], ["X", () => key("KeyX")],
    ["Shift+LMB", () => btn("left", true)], ["Shift+RMB", () => btn("right", true)], ["Shift+Space", () => key("Space", true)], ["Shift+Q", () => key("KeyQ", true)], ["Shift+E", () => key("KeyE", true)]];
  let bad = 0;
  for (const pass of [1, 2]) {
    for (const [name, f] of moves) {
      await place(); await pg.waitForTimeout(300);
      await pg.evaluate(() => (window.__keys0 = new Set(window.__smash.view.renderer.info.programs.map((p) => p.cacheKey))));
      await f();
      await pg.waitForTimeout(3000);
      const r = await pg.evaluate(() => { const now = window.__smash.view.renderer.info.programs.map((p) => p.cacheKey); return { added: now.filter((k) => !window.__keys0.has(k)).map((k) => window.__src.get(k) ?? "?"), dropped: [...window.__keys0].filter((k) => !now.includes(k)).map((k) => window.__src.get(k) ?? "?") }; });
      const n = r.added.length + r.dropped.length;
      if (n) bad++;
      console.log(`pass ${pass} ${name}: ${n}${n ? "  compiled " + JSON.stringify(r.added) + " dropped " + JSON.stringify(r.dropped) : ""}`);
      await pg.waitForTimeout(800);
    }
  }
  if (errors.length) console.log("page errors:\n" + [...new Set(errors)].join("\n"));
  console.log(bad ? `FAIL: ${bad} casts compiled or dropped a program` : "OK: no cast compiled or dropped a program");
  await browser.close();
  process.exit(bad || errors.length ? 1 : 0);
})();
