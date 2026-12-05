// Shader warm-up for the effects drawn in code.
//
// three.js compiles a material's program the first time it is drawn, on the main thread, and releases the program as
// soon as the last material using it is disposed. The effects make their materials for each use and dispose them when
// they end, so every cast compiled its shaders again in the middle of a frame: a freeze of tens of milliseconds on a
// good GPU, far more on a weak one. Here every effect is played once, at the start of a match, on a kit of its own
// that is never drawn nor updated: its materials are compiled in the background (compileAsync, parallel where the GPU
// allows) and stay alive, so each program is kept for the session (stage.ts) and a cast only reuses it. Their textures are
// uploaded at the same time.
//
// The warm-up calls each effect's own code with made-up input, so it stays in step with what the effects build: a new
// effect (or a new variant: another step count, blend, map) is warmed by adding its call below.

import * as THREE from "three";
import type { Obstacle } from "@smash/sim";
import type { Particles } from "../Particles.ts";
import { G, basic, type RGB } from "../gfx.ts";
import { BlinkTrail } from "./BlinkTrail.ts";
import { Boulder } from "./Boulder.ts";
import { Colosseum } from "./Colosseum.ts";
import { FaultLine } from "./FaultLine.ts";
import { FireShots } from "./FireShots.ts";
import { Firewall } from "./Firewall.ts";
import { EnergyPillar } from "./EnergyPillar.ts";
import { FlameShield } from "./FlameShield.ts";
import { imagesLoaded } from "./imageLoads.ts";
import { Kit, flatMat, tex } from "./kit.ts";
import { flameNova, flareAt, ringWave, scorch, smokeTexture } from "./light.ts";
import { Maelstrom } from "./Maelstrom.ts";
import { Maul } from "./Maul.ts";
import { Meteor } from "./Meteor.ts";
import { projectileCore } from "./projectileCore.ts";
import { RaiseWall } from "./RaiseWall.ts";
import { Ram } from "./Ram.ts";
import { Ramen } from "./Ramen.ts";
import { Stoneskin } from "./Stoneskin.ts";
import { chipMaterial, stoneBox, stoneMaterial } from "./earth.ts";
import { WispBody } from "./Wisp.ts";
import { CHAMPION_FX } from "./champions.ts";
import type { FxCtx } from "./kits.ts";

const COL: [RGB, RGB] = [
  [1, 0.6, 0.2],
  [0.8, 0.15, 0.02],
];
const HEX = 0x8fc46b;
/** Seconds of made-up time fed to the effects that hold, enough for each to build every part it has. */
const DT = 0.3;

/** A particle cloud that drops everything: the warm-up must not show a spark. */
const silent = { emit() {} } as unknown as Particles;

/** Builds one of each effect on a kit of its own (never drawn), and returns its root. */
function build(ctx: FxCtx | null): { kit: Kit; extra: THREE.Object3D[] } {
  const kit = new Kit(silent);
  const extra: THREE.Object3D[] = [];
  const quiet = (f: () => void): void => {
    try {
      f();
    } catch (e) {
      console.warn("[vfx warm-up]", e);
    }
  };
  // Pyra's.
  quiet(() => new BlinkTrail(kit).play(0, 0, 4, 0, COL));
  quiet(() => {
    const s = new FireShots(kit);
    for (const [heavy, kindled] of [[false, false], [true, false], [false, true], [true, true]] as const) s.fly(heavy ? 1 : 2, 0, 1, 0, 0, 1, heavy ? 0.44 : 0.24, heavy, kindled, COL, DT);
    s.gather(3, 0, 0, 0, 1, 0.5, COL, DT);
    s.blast(0, 0, 0.44, COL);
  });
  quiet(() => new FlameShield(kit).hold(1, 0, 0, COL, DT));
  quiet(() => {
    const w = new Firewall(kit);
    w.burn({ id: 1, x: 0, z: 0, ux: 1, uz: 0, halfLength: 3, halfWidth: 0.4, time: 2, duration: 3.5, tickInterval: 0.5 }, DT, COL);
    w.kindle(0, 0);
  });
  quiet(() => {
    const m = new Meteor(kit);
    m.fall(1, 0, 0, 3.6, 0.6, 1.2, DT, COL);
    m.flare(0, 0, COL);
    m.impact(2, 0, 0, 3.6, COL);
  });
  quiet(() => {
    flameNova(kit, 0, 0, 3, COL);
    ringWave(kit, 0, 0, 0.5, 2, 0.4, COL);
    scorch(kit, 0, 0, 1.5, 1, COL);
    flareAt(kit, tex().glow, 0, 1, 0, 2, 0.2);
  });
  // The energy bar filling (any champion): its column, bands and the ring and flare it starts with.
  quiet(() => new EnergyPillar(kit).play(() => ({ x: 0, z: 0 })));
  quiet(() => {
    const w = new WispBody(COL);
    extra.push(w.group, w.trail);
  });
  quiet(() => extra.push(projectileCore("#ffe2a0", "#ff7a2b", 0.24, 1).group));
  // Lune's and Gochu's ultimates.
  quiet(() => {
    const m = new Maelstrom(kit);
    m.swirl(1, 0, 0, 3.5, 0.5, 0.9, DT, COL, HEX);
    m.burst(2, 0, 0, 3.5, COL, HEX);
  });
  quiet(() => {
    const r = new Ramen(kit);
    r.fall(1, 0, 0, 0.4, 0.8, DT, COL, HEX);
    r.land(2, 0, 0, 3.4, COL, HEX);
    r.simmer(3, 0, 0, 3.4, DT, COL);
  });
  // Cairn's.
  quiet(() => {
    const m = new Maul(kit);
    m.play(1, 0, 0, 1.6, COL, HEX);
    // A charged wind-up held (its runes and pebbles), and a charged blow of another unit with a rooted foe.
    m.windUp(2, 0, 0, 0, 1, 0, 2, 2.2, 0.8, COL, HEX, DT);
    m.play(3, 0, 2, 2.2, COL, HEX, true, [{ x: 0, z: 2 }], 0.6);
  });
  quiet(() => {
    const w = new RaiseWall(kit);
    w.raise(1, { x: 0, z: 0, ux: 1, uz: 0, halfWidth: 1.5 }, COL, HEX);
    w.retain(new Set([1]), DT);
    w.retain(new Set(), DT);
  });
  quiet(() => {
    const r = new Ram(kit);
    r.hold(1, 0, 0, 0, 1, false, COL, HEX, DT);
    r.hold(2, 0, 0, 0, 1, true, COL, HEX, DT);
    r.hold(2, 0, 2, 0, 1, true, COL, HEX, DT);
    r.hit(0, 0, COL, HEX);
    r.retain(new Set());
  });
  quiet(() => {
    const s = new Stoneskin(kit);
    s.hold(1, 0, 0, 0.5, 1, COL, HEX, DT);
    // A burst of another unit: one of the held brace's would dispose its runes, and the warm-up keeps everything.
    s.burst(2, 0, 0, 3, COL, HEX);
  });
  quiet(() => {
    const f = new FaultLine(kit);
    f.play(0, 0, 8, 0, COL, HEX);
    f.hold({ id: 1, x: 4, z: 0, rot: 0, halfWidth: 4, halfDepth: 0.4 } as Obstacle, COL, HEX, DT);
    f.retain(new Set());
  });
  quiet(() => {
    const b = new Boulder(kit);
    b.summon(0, 0, COL, HEX);
    b.hold(1, 0, 0, 0, 10, COL, HEX, DT);
    b.bounce(0, 0, COL, HEX);
    b.retain(new Set(), new Set([1]));
  });
  quiet(() => {
    const c = new Colosseum(kit);
    c.raise(0, 0, 4.5, COL, HEX);
    c.hold(1, 0, 0, 4.5, 3, DT, COL, HEX);
    c.slam(4, 0);
  });
  // A raised wall (World.ts) is a plain mesh of his stone, not instanced: its own program variant. Chips plain too.
  quiet(() => extra.push(new THREE.Mesh(stoneBox(1, 1, 1), stoneMaterial(0xffffff, HEX, 0.3)), new THREE.Mesh(stoneBox(1, 1, 1), chipMaterial())));
  // The plain flashes and rings every effect falls back on (Fx's transients, Kit.wave and decals): basic materials
  // with and without fog (additive ones have none), with and without a map.
  quiet(() => {
    for (const m of [basic(0xffffff, 0.5), basic(0xffffff, 0.5, true), basic(0xffffff), flatMat(0xffffff), flatMat(0xffffff, { additive: true, map: tex().glow })]) extra.push(new THREE.Mesh(G.circle, m));
    // The finer rings a telegraph's edge is drawn with (telegraph.ts), so their buffers are up before the fight.
    for (const g of [G.fineRing, G.hairline]) extra.push(new THREE.Mesh(g, basic(0xffffff, 0.5)));
  });
  // Every champion's module plays its own kit (kits.ts: ChampionFx.warm).
  if (ctx) for (const f of CHAMPION_FX) quiet(() => f(kit).warm(kit, { ...ctx, kit }));
  // Smoke of both kinds (the inked puff and the soft one) share a sprite program; keep one of each map.
  quiet(() => {
    kit.puff(0, 0, 0, {});
    kit.puff(0, 0, 0, { map: smokeTexture() });
  });
  return { kit, extra };
}

/**
 * Compiles every effect's shaders and uploads their textures in the background, against `scene`'s lights, and keeps
 * them alive. Returns the root to free with the view (its programs stay on the renderer, and a shader material of
 * each source as its anchor: gfx.ts `release`), and when the compile is done (the loading screen before a fight
 * waits for it).
 */
export function warmEffects(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, ctx: FxCtx | null = null): { root: THREE.Object3D; compiled: Promise<unknown> } {
  const { kit, extra } = build(ctx);
  const root = new THREE.Group();
  root.add(kit.group, ...extra);
  // compile() skips what is not visible; nothing here is ever drawn.
  root.traverse((o) => (o.visible = true));
  // No light may count: the number of lights is part of every program's key (even a ShaderMaterial's), and one light
  // more than the scene has would compile programs no effect in the scene can use. (Effects carry none: VFX_GUIDE §0.)
  const lights: THREE.Object3D[] = [];
  root.traverse((o) => (o as THREE.Light).isLight && lights.push(o));
  for (const l of lights) l.removeFromParent();
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v);
      const u = (mat as THREE.ShaderMaterial).uniforms;
      if (u) for (const x of Object.values(u)) if (x.value instanceof THREE.Texture) textures.add(x.value);
    }
  });
  for (const t of textures) renderer.initTexture(t);
  const compiled = Promise.all([
    renderer.compileAsync(root, camera, scene).catch((e: unknown) => console.warn("[vfx warm-up] compile", e)),
    // Pictures loaded from files (an effect's drawing) are uploaded when they are in; the fight waits for them.
    imagesLoaded(renderer),
  ]);
  return { root, compiled };
}

/**
 * Keeps every program the renderer has compiled so far for as long as the renderer lives (call after each render;
 * it only looks at programs it has not seen). three.js drops a program once no material uses it, and the next material
 * that needs it compiles it again mid-frame: a transient (a ring, a flash) that comes and goes would recompile its
 * shader every time. The renderer is the session's (stage.ts, `kept` one set for it): a program stays for every view
 * after the one that compiled it.
 */
export function keepPrograms(renderer: THREE.WebGLRenderer, kept: WeakSet<object>): void {
  const programs = renderer.info.programs;
  if (!programs) return;
  for (const p of programs) {
    if (kept.has(p)) continue;
    kept.add(p);
    // The count of materials using it (WebGLProgram.usedTimes): one more that is never given back.
    (p as unknown as { usedTimes: number }).usedTimes++;
  }
}

/**
 * Finishes every program the renderer has compiled: three.js leaves a program's check (its info log, a call that waits
 * for the GPU to be done linking it) and the lookup of its uniforms to the first frame that draws with it, even after
 * compileAsync. That wait was the freeze when sudden death's void first showed (its variants were compiled on the
 * loading screen, never drawn there). Called once the warm-ups are done, so it costs nothing on a program that is
 * ready and moves the wait for one that is not onto the loading screen. A program already used is passed over.
 */
export function finishPrograms(renderer: THREE.WebGLRenderer): void {
  for (const p of renderer.info.programs ?? []) (p as unknown as { getUniforms(): unknown }).getUniforms();
}

/**
 * Compiles, and keeps, the programs of everything already in `scene` that is hidden now and shown later in the fight
 * (an objective's ball before it spawns, the orb's clock), and uploads their textures: shown for the first time, they
 * would compile mid-frame. Lights keep their visibility (the light count is part of every program's key). Resolves
 * when the compile is done.
 */
export function warmHidden(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, kept: WeakSet<object>): Promise<unknown> {
  const shown: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible && !(o as THREE.Light).isLight) {
      o.visible = true;
      shown.push(o);
    }
  });
  const textures = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v);
      const u = (mat as THREE.ShaderMaterial).uniforms;
      if (u) for (const x of Object.values(u)) if (x.value instanceof THREE.Texture) textures.add(x.value);
    }
  });
  for (const t of textures) renderer.initTexture(t);
  // compile() reads visibility before it returns; the programs exist from then on, kept before anything can drop them.
  const compiled = renderer.compileAsync(scene, camera, scene).catch((e: unknown) => console.warn("[scene warm-up] compile", e));
  keepPrograms(renderer, kept);
  for (const o of shown) o.visible = false;
  return compiled;
}
