// How far a champion's planted feet slide on the floor (docs/MODELS.md §7), measured in the game on its built model.
//
//   node tools/characters/foot_slip.cjs <Champion name> [more names] [--fit] [--url http://localhost:5173/]
//
// Needs the dev client running (`pnpm dev:client`): it opens the training range with the champion and uses
// window.__smash. The model is not watched on screen: its skeleton is cloned in the page and a fresh Animator drives it
// at 120 Hz, carried over the floor at a run (6.6 m/s) and a walk (2.2 m/s) in five directions from its facing (0° ahead,
// 180° straight back). A foot is planted while the lower of its heel and toe is within 2 cm of the lowest it gets; the
// median speed of that point over the floor is its slide. A stride that fits reads about 0.3 to 0.6 m/s (no clip plants
// a foot dead still). "old" is the legs always running toward the facing, as before the legs were turned to the way.
//
// --fit instead tries the model's `gait` (characters.ts) from 0.6 to 1.6 times its value, straight ahead, and prints the
// one the feet slide least at: set `gait` to it. A body whose heel and toe bones are not what it stands on (Rosmar's
// flippers, Tenebra's wax) reads its whole speed as slide whatever the stride: this is not the measure for it.
const { chromium } = require("playwright");
const args = process.argv.slice(2);
const fit = args.includes("--fit");
const urlAt = args.indexOf("--url");
const url = urlAt >= 0 ? args[urlAt + 1] : "http://localhost:5173/";
const champs = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--url");

/** Runs in the page: the slide of the planted feet for each case, carried at `speed` along `way` from the facing. */
function measure({ cases }) {
  const g = window.__smash;
  const me = g.state.units.find((u) => u.kind === "champion" && u.team === 0);
  const view = g.view.champs.get(me.id);
  const anim = view.rig.anim;
  const Animator = view.animator.constructor;
  const dt = 1 / 120;
  return cases.map(({ speed, deg, turn, scale, clip }) => {
    const model = anim.root.clone(true);
    const holder = new model.constructor();
    holder.add(model);
    holder.scale.copy(view.body.scale);
    const gait = { ...anim.setup.gait, [clip]: anim.setup.gait[clip] * scale };
    const animator = new Animator(model, anim.clips, gait, anim.setup.stride);
    const feet = ["LeftToeBase", "LeftFoot", "RightToeBase", "RightFoot"].map((n) => model.getObjectByName(n));
    const way = (deg * Math.PI) / 180;
    const p = new holder.position.constructor();
    const samples = [];
    for (let i = 0; i < 600; i++) {
      holder.position.x += Math.sin(way) * speed * dt;
      holder.position.z += Math.cos(way) * speed * dt;
      animator.locomote(speed, "idle", turn ? way : 0);
      animator.update(dt);
      holder.updateMatrixWorld(true);
      // The first second settles the cross-fade from the idle and the turn of the hips.
      if (i >= 120) samples.push(feet.map((b) => (b.getWorldPosition(p), [p.x, p.y, p.z])));
    }
    const slides = [];
    for (const side of [0, 2]) {
      const low = samples.map((s) => Math.min(s[side][1], s[side + 1][1]));
      const floor = Math.min(...low);
      const speeds = [];
      for (let i = 1; i < samples.length; i++) {
        if (low[i] > floor + 0.02 || low[i - 1] > floor + 0.02) continue;
        const j = samples[i][side][1] < samples[i][side + 1][1] ? side : side + 1;
        speeds.push(Math.hypot(samples[i][j][0] - samples[i - 1][j][0], samples[i][j][2] - samples[i - 1][j][2]) / dt);
      }
      speeds.sort((a, b) => a - b);
      slides.push(speeds.length ? speeds[Math.floor(speeds.length / 2)] : NaN);
    }
    return { gait: gait[clip], slide: (slides[0] + slides[1]) / 2 };
  });
}

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const champ of champs) {
    const pg = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await pg.goto(url);
    // The title card waits for a click when the browser holds sound back (ui/LoadingScreen.tsx).
    await pg.waitForFunction(() => !document.querySelector(".loading") || document.querySelector(".loading.gate"), null, { timeout: 120000 });
    if (await pg.$(".loading.gate")) await pg.click(".loading.gate");
    await pg.waitForSelector("button.champ", { timeout: 120000 });
    await pg.locator("button.champ", { hasText: champ }).first().click({ noWaitAfter: true });
    await pg.locator("button.door", { hasText: "Practice" }).click({ noWaitAfter: true });
    await pg.locator("button.tab", { hasText: "Training range" }).click({ noWaitAfter: true });
    await pg.locator("button.go", { hasText: "To the range" }).click({ noWaitAfter: true });
    await pg.waitForFunction(() => window.__smash?.state?.phase === "fight", null, { timeout: 120000 });
    const gaits = [["run", 6.6], ["walk", 2.2]];
    if (fit) {
      for (const [clip, speed] of gaits) {
        const scales = Array.from({ length: 51 }, (_, i) => 0.6 + i * 0.02);
        const rows = await pg.evaluate(measure, { cases: scales.map((scale) => ({ speed, deg: 0, turn: true, scale, clip })) });
        const now = rows[20];
        const best = rows.reduce((a, b) => (b.slide < a.slide ? b : a));
        console.log(`${champ.padEnd(8)} ${clip.padEnd(4)} gait ${now.gait.toFixed(2)} slides ${now.slide.toFixed(2)} m/s; least at ${best.gait.toFixed(2)}: ${best.slide.toFixed(2)} m/s`);
      }
    } else {
      const degs = [0, 45, 90, 135, 180];
      for (const [clip, speed] of gaits) {
        const cases = degs.flatMap((deg) => [false, true].map((turn) => ({ speed, deg, turn, scale: 1, clip })));
        const rows = await pg.evaluate(measure, { cases });
        const cells = degs.map((deg, i) => `${String(deg).padStart(3)}° ${rows[2 * i].slide.toFixed(2)} → ${rows[2 * i + 1].slide.toFixed(2)}`);
        console.log(`${champ.padEnd(8)} ${clip.padEnd(4)} ${speed} m/s, slide old → now (m/s): ${cells.join("  ")}`);
      }
    }
    await pg.close();
  }
  await browser.close();
})();
