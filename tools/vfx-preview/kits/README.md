# Champions' VFX preview

One page with every ability of every champion (Pyra's own page is `../pyra_kit.html`), for the owner to approve before
anything goes into the game (`docs/VFX_GUIDE.md` §9 "Preview first").

| File | What |
|---|---|
| `index.html` | The page: champion tabs, ability tabs, camera, speed, the card, the overview table |
| `core.js` | The game's camera, lights, floor, figures, particles, and the parts drawn as light (`window.K`) |
| `<championId>.js` | One champion: palette, takes (one per button); a long kit goes on in `<championId>_*.js` (Trill's `trill_kit.js`, built from what `trill.js` hands over in `K.trillLib`, and `trill_vote.js`, the ballot that saves a choice per button to the published artifact's db) |
| `page.js` | The page's wiring |
| `build.cjs` | Inlines everything into one HTML file for publishing: `node tools/vfx-preview/kits/build.cjs out.html`; `… out.html trill` keeps one champion |
| `shoot.cjs` | Screenshots: `node tools/vfx-preview/kits/shoot.cjs <out-dir> grakk.cleave:1.3:1.55 grakk.whirl:1:1.2:game` |

## A kit file

```js
(() => {
const { THREE, V, rand, TAU, clamp01, easeOut } = K;
K.kit("cairn", {
  name: "Krom", body: "#4f6b3a",                        // the stand-in's colour
  pal: { hot: "#f0ffd8", main: "#8fc46b", deep: "#4f6b3a", dark: "#16241a" },
  note: "the kit's shared language, one paragraph (Russian)",
  takes: {
    maul: {
      name: "Maul", short: "Maul", slot: "ЛКМ", key: "ЛКМ · основная атака",
      how: "code" | "hybrid",                            // hybrid: an approved Spine effect stays beside it
      loop: 2.0, wide: false,                            // seconds; wide: a camera that sees ~20 m
      cam: { pos: [0, 8.6, 9.5], look: [0, 0.8, -0.3] }, // optional
      now: "what the game draws now", neu: "what this take draws, in order", time: "the numbers from content",
      parts: "which parts", cost: "how heavy", summary: "one line for the overview table",
      init() {},                                         // make held objects with K.hold(...)
      restart() {},                                      // optional: every loop start
      frame(t, dt, ev) {},                               // t: loop clock; ev(t0) is true once when t passes t0
    },
  },
});
})();
```

Every loop starts with the hero at `K.HOME` (0, 0, 4) facing −z, the foe at `K.FOE` (0, 0, −6) and the ally
hidden. `K.hand(K.hero)` is the hand; `K.face(fig, point)` turns a figure; `K.hop(h)`, `K.push(from, dist, dur)`,
`K.pushDir(dir, dist, dur)` move the foe.

## Parts (`core.js`)

All take the palette of the champion of the take (`K.pal`; `K.P0`, `K.P1`, `K.WHITE`, `K.YEL` as particle colours).

| Part | Draws |
|---|---|
| `K.orb({tail, steps, gain, flow, rough, core})` | Ray-marched ball, unit radius, tail along −z. `rough` 1.35 fire, 0.4–0.7 a calm glow. Set `uAge` to burn it away |
| `K.ringWall(rmax, h, {rough, rise})` + `K.setRing(m, r, life, w, gain)` | A ring curtain of light/flame at radius r |
| `K.cloud({steps, gain, flow, dens})` | A soft ray-marched puff (unit radius); `uA` fades it |
| `K.ribbon(width, taper, gain, {rough, headSoft})`, `K.beam(width, taper, gain, {hot})`, `K.aim(r, head, dir, len, dist)` | A trail with noise pinned to the path / a clean tracer |
| `K.tracer(a, b, width, dur)` | A tracer that fades out (a shot that has landed) |
| `K.wave(x, z, r0, r1, dur, wid, a)` | A ring growing on the floor |
| `K.cracks(r)`, `K.scorch(x, z, r, dur, {crack, warm, char})`, `K.stain(x, z, r, dur, op)` | Cracks and heat in the floor, cooling; a dark stain |
| `K.slash(x, z, angle, {r, inner, arc, dur, trail, a, flip, under})` | A crescent swept on the floor along the angle |
| `K.gust(x, z, angle, {r, arc, dur, len, a, under})` | Streaks rushing out in a cone |
| `K.line(L, W, {style})` | A line on the floor along local +z: `uK` reveals it, `uCool` cools it; style 0 crack, 1 soft trail |
| `K.vortex(r, {arms, twist, spin, eye})` | A spiral turning on the floor (`uA`) |
| `K.runes(r, {n})` | A ring of marks on the floor (`uOn` lights them in turn, `uRot` turns them) |
| `K.pool(r, {flow})` | A pool of liquid, normal blend: dark → deep → main, highlights |
| `K.net(r, {spokes, rings})` | A web of wire (`uOpen` 0..1) |
| `K.shell(radius, {lick, cells, rise})` | A shell bright at its rim (`uA`) |
| `K.pillar(r, h, {rise})` | An open column of light from the floor (`uA`) |
| `K.flare`, `K.smoke`, `K.dustRing`, `K.debris`, `K.sprite` | Sprites, soft smoke (normal blend), rock chips |
| `K.under(mesh, op)` | A dark partner under an additive floor mesh, so it does not burn white on the pale floor |
| `K.fade(obj, dur, step(k, dt))`, `K.after(dur, step)`, `K.hold(obj)` | One-shots and held objects |
| `K.mat(vert, frag, uniforms, {additive})`, `K.floorMesh(frag, r, uniforms)`, `K.marched(frag, uniforms, box)`, `K.GLSL` | A shader of your own: `K.GLSL.PALU` + `K.GLSL.NOISE` give the palette uniforms, noise and `palCol(v)`; end with `K.GLSL.END` |

Every material made through `K.mat` gets `uTime` each frame.

## Zari

Run `node tools/vfx-preview/kits/build.cjs tools/vfx-preview/kits/dist/zari.html nagi` before using the raw index
or shooting Zari after a checkout or shader edit. This also creates `dist/nagi_silk.js` from the client's
`vfx/nagi/silk.ts`. The review stage substitutes Three.js and the shared quad. The same GLSL, motion,
palette and drawing functions run in both places. The full build refreshes this file too.
