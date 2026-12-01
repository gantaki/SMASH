// Screenshots of the champions' VFX preview at fixed moments:
//   node tools/vfx-preview/kits/shoot.cjs <out-dir> <champ.take>:<from>:<to>[:close|game] ...
// Loads kits/index.html (the source files, not the built page); prints page errors at the end.
const { chromium } = require("playwright");
const path = require("node:path");
(async () => {
  const [out, ...specs] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const pg = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
  const errors = [];
  pg.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  pg.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 600)));
  await pg.goto("file://" + path.resolve(__dirname, "index.html"));
  await pg.waitForFunction(() => !!window.__kit, null, { timeout: 60000 });
  for (const spec of specs) {
    const [take, from, to, cam] = spec.split(":");
    await pg.evaluate(([t, c]) => { const k = window.__kit; k.ui.speed = 1; k.ui.cam = c || "close"; k.start(t); }, [take, cam]);
    await pg.evaluate((f) => { window.__kit.setClock(Number(f)); window.__kit.from = Number(f); }, from);
    try { await pg.waitForFunction((x) => window.__kit.clock >= Number(x) || window.__kit.clock + 0.2 < window.__kit.from, to, { timeout: 60000 }); } catch (e) { errors.push(`timeout ${spec}`); }
    await pg.evaluate(() => (window.__kit.ui.speed = 0));
    await pg.waitForTimeout(150);
    const file = path.join(out, `${spec.replace(/[:.]/g, "_")}.png`);
    await pg.locator("#stage").screenshot({ path: file });
    console.log(spec, "->", await pg.evaluate(() => window.__kit.clock.toFixed(2)), file);
  }
  if (errors.length) console.log("ERRORS:\n" + [...new Set(errors)].slice(0, 12).join("\n"));
  await browser.close();
})();
