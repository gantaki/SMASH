// Start pnpm dev:client, then run node scripts/vfx-3v3.mjs <output directory> [Vite origin].
// Supply CHROMIUM for a system browser. Add ?bloom=1 to the origin to compare the post effect too.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const [, , out, origin = "http://localhost:5173"] = process.argv;
if (!out) throw Error("Pass an output directory for the 30 fps frames and trace.json");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.route("**/teamfight-fixture*", route => route.fulfill({
    contentType: "text/html",
    body: '<style>body{margin:0}canvas{width:960px;height:540px}</style><canvas></canvas><div id="overlay"></div>',
  }));
  const url = new URL(origin);
  url.pathname = "/teamfight-fixture";
  await page.goto(url.href);
  await page.exposeFunction("saveFrame", (n, jpeg) =>
    writeFile(join(out, String(n).padStart(3, "0") + ".jpg"), Buffer.from(jpeg, "base64")));
  const trace = await page.evaluate(async () => {
    const base = "/src/game/render/";
    const [{ GameView }, { teamfightFixture, fightTicks }, { TICK_DT }, { loadsSettled }] = await Promise.all([
      import(base + "GameView.ts"), import(base + "teamfightFixture.ts"), import("/@id/@smash/sim"), import(base + "loadTracker.ts"),
    ]);
    const { state, champions, advance } = teamfightFixture();
    const canvas = document.querySelector("canvas");
    let seed = 17;
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const view = new GameView(canvas, document.querySelector("#overlay"), state, 0, null, { message() {} });
    await Promise.all([view.modelsReady, view.world.ready, view.spineReady, ...view.compiling]);
    await loadsSettled();
    const frames = [], log = [];
    for (let tick = -12; tick < fightTicks; tick++) {
      view.snapshot(state);
      let aim = { x: 1.2, z: 4.5 };
      if (tick >= 0) {
        const sample = advance(tick);
        aim = sample.aim;
        view.handle(sample.events, state);
        log.push({ tick, events: sample.events, units: champions.map(u => [u.x, u.z, u.hp]) });
      }
      view.drawn = tick >= 0 && tick % 2 === 0;
      view.render(state, 1, TICK_DT, (tick + 60) * TICK_DT, aim);
      if (!view.drawn) continue;
      if (!view.sceneCompiled) throw Error("Scene not ready");
      const info = view.renderer.info;
      frames.push({ tick, calls: info.render.calls, programs: info.programs.length, particles: view.particles.points.geometry.drawRange.count });
      await window.saveFrame(tick / 2, canvas.toDataURL("image/jpeg", 0.96).split(",")[1]);
    }
    const bloom = !!view.bloom;
    view.dispose();
    return { log, frames, bloom };
  });
  if (errors.length) throw Error(errors.join("\n"));
  await writeFile(join(out, "trace.json"), JSON.stringify(trace));
  const initial = trace.frames[0].programs;
  const extra = trace.frames.find(f => f.programs > initial);
  if (extra) console.warn("Shader count grew during combat at tick", extra.tick, initial, "->", extra.programs);
  console.log(out, trace.frames.length, "frames", trace.log.length, "ticks", "bloom", trace.bloom,
    "programs", initial, "->", trace.frames.at(-1).programs, "peak particles", Math.max(...trace.frames.map(f => f.particles)));
} finally {
  await browser.close();
}
