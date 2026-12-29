// The page the checks of docs/PERFORMANCE.md §1 play on, and what they watch there: everything the GPU is given for the
// first time once a view has been prepared (fight_check.cjs: whole bot fights; ability_check.cjs: every button).
const { chromium } = require("playwright");

/** A browser that draws in software. Its frame times mean nothing, only what is listed. */
const launch = () => chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

/** A page with nothing on it but a canvas and an overlay, on the dev client's origin, with `gpuWatch` in it. */
async function openPage(browser, url) {
  const page = await browser.newPage({ viewport: { width: 480, height: 300 } });
  page.setDefaultTimeout(0);
  await page.route("**/fight-check", (r) => r.fulfill({ contentType: "text/html", body: '<canvas style="width:320px;height:200px"></canvas><div id="overlay"></div>' }));
  await page.addInitScript(asBackgroundCompiler);
  await page.addInitScript(`window.gpuWatch = ${gpuWatch}`);
  await page.goto(new URL("/fight-check", url).href);
  return page;
}

/**
 * In the page: says the GPU compiles in the background, as nearly every player's does (Chrome with a graphics card). The
 * software renderer does not, and the warm-up takes another way there (compileInSlices, programs.ts): what only the
 * players' way misses would never be seen.
 */
function asBackgroundCompiler() {
  const DONE = 0x91b1;
  const proto = WebGL2RenderingContext.prototype;
  const { getExtension, getProgramParameter } = proto;
  proto.getExtension = function (name) { return name === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: DONE } : getExtension.call(this, name); };
  proto.getProgramParameter = function (p, what) { return what === DONE ? true : getProgramParameter.call(this, p, what); };
}

/**
 * In the page: made before the view's first frame, so that it knows every program drawn with. `start()` once the view
 * is prepared: from then on `found` gets every program that compiles, every program drawn with for the first time,
 * every texture and every large buffer that goes up, each with where that was made (Map: what → { n, at }). `now()`
 * says when, for the report.
 */
function gpuWatch(view, now) {
  const { renderer, scene } = view;
  const gl = renderer.getContext();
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

  const found = new Map();
  const start = () => {
    // Where an object put in the scene from now on came from, and the names of the page's own files in a stack.
    const where = (stack) => (stack ?? "").split("\n").map((l) => /src\/(?:game\/)?(?:render\/)?([\w/.]+\.ts)[^:]*:(\d+)/.exec(l)).filter(Boolean).map((m) => m[1].split("/").pop() + ":" + m[2]).filter((s) => !s.startsWith("kit.ts")).slice(0, 4).join(" < ");
    const from = new WeakMap();
    let proto = Object.getPrototypeOf(scene);
    while (!Object.hasOwn(proto, "add")) proto = Object.getPrototypeOf(proto);
    const add = proto.add;
    proto.add = function (...o) { for (const x of o) if (!from.has(x)) from.set(x, new Error().stack); return add.apply(this, o); };
    const origin = (o) => { for (let p = o; p; p = p.parent) if (from.has(p)) return where(from.get(p)); return "in the scene from the start: " + [o.name, o.parent?.name, o.type].filter(Boolean).join("/"); };

    const note = (what, at) => { const k = `${what}  [${at}]`; const f = found.get(k) ?? { n: 0, at: now() }; f.n++; found.set(k, f); };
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
    const compiled = new Set();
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
    const at = () => (drawn ? origin(drawn) + " / " + drawn.type + " " + (drawn.material?.type ?? "") : where(new Error().stack));
    for (const name of ["texImage2D", "texSubImage2D", "compressedTexImage2D", "texStorage2D"]) {
      const f = gl[name].bind(gl);
      gl[name] = (...a) => {
        const src = a[a.length - 1];
        const size = name === "texStorage2D" ? `${a[3]}x${a[4]}` : src && src.width ? `${src.width}x${src.height}` : `${a[3]}x${a[4]}`;
        const [w, h] = size.split("x").map(Number);
        // (A texture of data a few texels tall, bones or instances, is an ordinary update.)
        if (w * h >= 64 * 64) note(`TEXTURE ${name} ${size}`, at());
        return f(...a);
      };
    }
    first = (program) => {
      // (One compiled just now is listed as that already.)
      const p = renderer.info.programs.find((x) => x.program === program);
      const place = (p ? unlike(p, renderer.info.programs.filter((x) => used.has(x.program))) + " " : "") + at();
      setTimeout(() => { if (!compiled.has(program)) note(`FIRST DRAW ${p?.name || p?.type || "?"} ${place}`, ""); }, 0);
    };
    const buffer = gl.bufferData.bind(gl);
    gl.bufferData = (target, data, ...rest) => {
      const bytes = typeof data === "number" ? data : data?.byteLength ?? 0;
      if (bytes >= 100_000) note(`BUFFER ${Math.round(bytes / 1024)} KB`, at());
      return buffer(target, data, ...rest);
    };
  };
  return { found, start };
}

module.exports = { launch, openPage };
