// Screenshots of a VFX preview page at fixed moments, for the agent to look at before publishing it.
//
//   node tools/vfx-preview/shoot.cjs <page.html> <out-dir> <take>:<from>:<to>[:close|game] ...
//
// For each spec: switches the page to that take (button `data-v`), sets its loop clock to `from`, lets it run to `to`,
// freezes it and shoots the stage. The page must expose `window.__kit` = { ui, start(take), setClock(t), clock } as
// pyra_kit.html does. Run it with the Playwright that comes with the session (`require('playwright')` works anywhere);
// headless Chromium renders in software, several times slower than real time, so judge frames, not motion.
const { chromium } = require("playwright");
const path = require("node:path");

(async () => {
  const [page, out, ...specs] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const pg = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  const errors = [];
  pg.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  pg.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 400)));
  await pg.goto("file://" + path.resolve(page));
  await pg.waitForFunction(() => !!window.__kit, null, { timeout: 30000 });
  for (const spec of specs) {
    const [take, from, to, cam] = spec.split(":");
    await pg.evaluate(([t, c]) => {
      const k = window.__kit;
      k.ui.speed = 1;
      k.ui.cam = c || "close";
      if (k.ui.skill !== t) {
        k.ui.skill = t;
        k.start(t);
      }
    }, [take, cam]);
    await pg.evaluate((f) => window.__kit.setClock(Number(f)), from);
    await pg.waitForFunction((x) => window.__kit.clock >= Number(x) || window.__kit.clock < 0.05, to, { timeout: 30000 });
    await pg.evaluate(() => (window.__kit.ui.speed = 0));
    await pg.waitForTimeout(120);
    const file = path.join(out, `${spec.replace(/[:.]/g, "_")}.png`);
    await pg.locator("#stage").screenshot({ path: file });
    console.log(spec, "->", await pg.evaluate(() => window.__kit.clock.toFixed(2)), file);
  }
  if (errors.length) console.log([...new Set(errors)].slice(0, 8).join("\n"));
  await browser.close();
})();
