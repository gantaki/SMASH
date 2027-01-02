# Performance contract

Mandatory for anything that is drawn: effects (code or Spine), textures, models, the world. The game runs in a browser
on whatever GPU a player has; a frame that takes too long is seen as a freeze, and a freeze in a fight is a lost fight.
Read this before making an effect, a texture or a model, and check your work against it before calling it done.

The budget: **60 frames a second (16.7 ms a frame) on an ordinary laptop's integrated GPU**, the whole fight on screen,
with no single frame over the budget when an ability is cast.

## 1. Nothing compiles or uploads during a fight

The worst freezes are not slow shaders but work done once, in the middle of a frame:

- **A shader program compiles the first time a material is drawn**, on the main thread: tens of milliseconds on a good
  GPU, hundreds on a weak one. three.js also **drops a program as soon as the last material using it is disposed**, so
  an effect that makes and disposes its materials on every use compiles its shaders on every cast. That is what
  froze the game when code effects were cast.
- **A texture uploads to the GPU the first time it is drawn**: a 2048² texture is milliseconds on its own.
- A new **material variant** is a new program: another map or none, another `side`, fog or none, instanced or not,
  another `#define`, another ray-march step count, another light count in the scene.

What the game does about it, and what you must keep true:

| Rule | Where |
|---|---|
| Every code effect is played once at the start of a match on a kit that is never drawn: its programs compile in the background (`compileInSlices`) and its textures upload, before the fight | `render/vfx/warm.ts`; a champion's module does it in its `warm()` (`vfx/kits.ts`); a picture an effect loads from a file goes through `loadImage` (`vfx/imageLoads.ts`), so the warm-up waits for it and uploads it |
| Build arena warnings before scene compilation. Each active rift, lit barrel and closing wall uses one draw for its floor mark. Rifts reuse paths across rounds and meter jets by elapsed time with a cap of 12 per frame per crack. | `render/Hazards.ts`, `BlastMark.ts`, `PressWalls.ts` |
| What the scene holds hidden (an objective's ball before it spawns, the orb's clock), the Spine sheets, each champion's veiled look and each companion's model are compiled before the fight too; something built only when it first appears keeps a hidden sample in the scene from the start | `warmHidden` in `render/vfx/warm.ts`, `SpineFx.warm`, `GameView` (`warmCompanions`), `Objectives.ts` |
| A thrown weapon cut from its champion's model (Grakk's axe, Rosmar's harpoon, Trill's Fork) has a texture of its own: it is uploaded and its programs compiled before the fight, not on the first throw | `GameView` (`warmProps`), `propsOf` in `render/characters.ts` |
| Sudden death's void switches every toon material and outline to a second variant of its program, the one that can cut (`discard`, kept out of the fight before it: it costs early depth rejection). Those variants are compiled before the fight with the rest: the scene, the effects' kit, each champion's veiled look, each companion. A toon material made some other way than `toon()`/`toonCopy()` has no void variant to compile | `render/zone.ts` (`setVoid`), `GameView` (`prepare`, `compileWithVoid`), ADR 0053 |
| Every program compiled stays for the session (`keepPrograms`): one renderer draws every view, the demo, each match and the warm-up ([ADR 0054](adr/0054-one-renderer-for-the-session.md)), so a transient that comes back, or the next view, does not recompile. A shader material's program is found again only while a material with its source lives: the first compiled one of each source is kept as its anchor (`release`, `discard`, `freeMaterial`) | `render/programs.ts`, called by `GameView` after each render; `render/stage.ts`; `render/gfx.ts` |
| three.js checks a program and looks up its uniforms on the first frame that draws with it, even after `compileAsync`: a wait for the GPU. Every program is finished on the loading screen instead (`finishPrograms`), above all sudden death's void variants, which no frame before the void draws | `render/programs.ts`, at the end of `GameView.prepare` |
| A compiled program is not a finished one: many drivers (Direct3D under Chrome on Windows above all) make its last version on the first draw with it, the shadow pass has programs no `compile()` reaches, and a mesh's buffers go up with its first draw. So behind the loading screen everything is drawn once, hidden things and the effects' kit included, into a single pixel, one object for all that are alike to the GPU (each of the telegraphs of the match's buttons, though, `userData.ownUpload`: their dozen of small buffers are all needed on the first frame of a wind-up). A kit whose busiest moment sets up many pieces at once makes them, hidden, while the match loads (Solara's `Sunlight.reserve`): out of the void and in it, the champions see-through as well. Not where the processor draws (`drawnInSoftware`: a machine without a GPU, CI): there it took a dozen seconds a match, and the online tests ran out of time | `drawOnce` in `render/programs.ts`, at the end of `GameView.prepare` |
| What `Fx` builds only when it first shows (a wind-up's telegraph, a trap) has a sample in the warm-up, one for every button of the match's champions | `Fx.warmViews` |
| Whether a geometry has normals (or colours) is part of its program's key: a shape built by hand carries them like the shared ones do, or it compiles a program of its own | `upright` in `render/telegraphShapes.ts` |
| The fight waits for this machine's own work: 25 s at most for the files (one that is stuck is given up on, and what is in is compiled all the same), then for everything to be compiled and drawn once, up to 70 s in all. Behind the loading screen no frame is drawn until every program is ready: a frame that needs one still in the queue holds the page until the GPU is through all that came before it | `MATCH_LOAD_MAX_S`, `MATCH_COMPILE_MAX_S` in `game/matchLoading.ts`; `GameView.prepare`, `compilingAll` |
| A warm-up is over when every program it handed out is ready, all the variants of a material. three.js's own `compileAsync` asks after the one a material has at the moment, and a material switched meanwhile (the void) answers for the wrong one | `programsReady` in `render/programs.ts` |
| A second pass over the frame sees the scene's lights, even if it draws one mesh: the light count is one a scene, and a pass that sees none has the shadows compiled again for no lights, mid-fight, and every lit material look its program up twice a frame | `drawLayerOver` in `render/programs.ts` |
| What is drawn in a scene of its own (the fog's mask, Frenzy's passes) is reached by no warm-up of the match's scene: it compiles itself, into the target it is drawn to | `Fog.compile`, `FrenzySight.warm` |
| Nothing is unpacked in a fight: a model takes the main thread 20–90 ms. The other champions' models come in behind the menu only, and the title screen's round of the arenas is dropped where it stands when a match loads | `holdBackgroundModels` in `render/characters.ts`, `render/arenaWarmup.ts` |
| A warm-up never freezes the page. Where the GPU compiles in the background (`KHR_parallel_shader_compile`), it hands them all out and waits for them (`programsReady`). Where it does not (Firefox, Safari, a software renderer such as CI's), three.js hands every program over at once and the first call that needs one waits for all of them on the main thread: seconds on a good GPU, over a minute in software beside another tab's fight, with the title screen's own time limit stuck behind it. So every warm-up goes through `compileInSlices`: a few programs handed out (as many as the GPU readies in 150 ms by the last wait, one where each takes seconds), a wait for those only, then the page runs before the next; warm-ups going on at once take their slices in turn, so the page runs between any two of them. A view draws no frame before its scene is compiled that way (the first frame would compile it all at once). A menu opened while another tab of the browser is in a room compiles nothing (its demo is not drawn meanwhile): one GPU process draws every tab, and that tab's match comes first | `compileInSlices`, `holdCompiles` in `render/programs.ts`; `GameView` (`sceneCompiled`); `App.tsx`, ADR 0054 |
| Every arena is built and prepared on the title screen, so the menu's demo on any arena (it has no loading screen) and the first match on it compile nothing. It waits while another tab of the browser is in a room: one GPU process draws every tab, and that tab's match comes first | `render/arenaWarmup.ts` (`held`), `roomInAnotherTab` in `net/reconnect.ts`, ADR 0054 |
| A view frees what it made when it goes, and only that (`release`): a texture a module caches for the session is marked `shareTexture`, a cached geometry `share`; one not marked is uploaded again by the next view | `render/gfx.ts`, `GameView.dispose` |
| **A new effect, or a new material variant, gets a call in the warm-up.** No exceptions | your module's `warm()`, or `warm.ts` for the older effects |
| The warm-up adds no lights to the scene it compiles against (the light count is in every program's key) | `warm.ts` removes them |
| The loading screen before a fight is where compiling and loading happen, never the fight: the match is drawn but held until every model, Spine sheet and texture in flight is in, every warm-up has compiled and a last pass over the whole scene is done (ADR 0028). The wait sees what three.js's loaders fetch; a file fetched some other way (the floor's painting is a plain `Image`) reports itself with `trackLoad`, or the fight starts without it and uploads it mid-fight | `GameView.prepare`, `Game.load`, `render/loadTracker.ts` (`trackLoad`), `render/Floor.ts` |

**Check:** `node tools/perf/fight_check.cjs` (with the dev client running) plays whole bot fights with every champion on
every arena, on a page that has warmed nothing before, and lists every program that compiles, every program drawn with
for the first time, and every texture and large buffer that goes up once the loading screen is over, each with the line
that made it. It must end with OK; `fight_check.cjs <url> forge:pyra,efua` plays one fight. Run it after a new champion, effect,
arena or material.

`node tools/perf/ability_check.cjs [url] [champion ...]` asks the same of every button, plain and EX, pressed by its
player: at an enemy near and far, a friend, a wall and nothing, held and pressed again, then in sudden death's void; seen
by the caster and by an enemy. Bots seldom press some buttons, and a look only the caster sees (Frenzy) shows in a bot
fight only when the first of the line-up has it. Run it for a champion whose kit or effects changed (a minute or two), and
for all of them (some 20 minutes) after a change to the renderer. It must end with OK.

For one champion's buttons: in the training range, cast every ability twice and read `window.__smash.view.renderer.info.programs.length`
before and after each cast: it must not change. `node tools/perf/cast_programs.cjs <Champion>` (with the dev client
running) casts every button twice and reports what compiled or was dropped; it must end with OK. It starts casting
only once the loading screen's `prepare()` has run to its end (`GameView.prepared`): on a slow renderer the fight starts
at the loading screen's maximum with the warm-up unfinished, and what compiles after that is the warm-up's, not a cast's.

## 2. Effects

- **No allocation of the GPU kind per frame.** Geometry, materials and textures are made when an effect starts (or once
  for the module), never in a frame loop. Shared geometry (`G`, the floor squares and strips of `earth.ts`) is never
  disposed.
- **Textures drawn on a canvas are made once and shared** (`tex()`, `smokeTexture()`, `stoneTextures()`), at most 256²
  for an effect's detail, 512² for something large. Never a canvas per cast.
- **Many of the same thing is one draw:** sixteen quills, a crown of slabs, a spray of chips are one `InstancedMesh`
  with shared geometry and material (`earth.ts` `heave`, `fling`). A few hundred particles are the shared particle cloud,
  not meshes.
- **Ray-marched volumes are the most expensive thing we draw**: every pixel of their box runs the whole march. At most
  one or two on screen at a time per ability, 20–36 steps, the box tight around what can burn, and only where volume
  is the point (a fireball, a wall of flame). Prefer flat floor shaders, ribbons and sprites.
- **Overdraw:** large additive quads stacked on each other cost fill-rate on high-DPI screens. Keep a floor effect's
  quad no bigger than what it draws; a dark pass doubles a layer, so give it only to layers that need it.
- **Shaders:** no loops longer than they need (a crack shader loops over 7 cracks, not 30), no `fbm` of more than four
  octaves per pixel on a large area, no texture lookups in a loop.
- **Lights:** an effect has none (VFX_GUIDE §0): a new light recompiles every lit material in the scene, and on the toon
  floor a point light is a hard white disc. Glow is a sprite or a floor shader.
- **Trails that follow a body.** A sprite or a solid ribbon dragged behind a moving champion looks static and cheap.
  Leave it out, or make it a near-transparent ribbon whose look comes from a noise flow (noise pinned to the ground or
  to the path travelled, scrolling, fading out softly along its length and over its life), never a stretched sprite.

## 3. Textures

- **Size by what the camera sees.** At the game camera a champion is about 100–150 px tall: a 1024² texture is enough for
  a champion, 512² for a prop or a companion, 256² for an effect's detail or a tileable surface (his stone is 256²
  tiled every 2 m). Nothing over 2048².
- **Power-of-two sizes**, mipmaps on (the default), `anisotropy` only on floors and walls seen at a grazing angle.
- **Colour textures in sRGB, data textures (masks, glow maps, normal maps) linear** (`colorSpace`), so nothing is
  converted twice.
- **Tile, don't paint.** A surface of any size (a wall, a floor) is a small tileable texture with UVs in metres
  (`stoneBox` in `earth.ts`), not a texture per object.
- **Detail in the texture, not the geometry**: cracks, moss, seams and rivets are painted (and lit through an emissive
  map where they glow), on plain boxes and low-poly shapes.
- Every texture a fight can show is created before the fight and uploaded by the warm-up (`renderer.initTexture`) or
  the loading screen.

## 4. Models

- **Triangle budget at the game camera:** a champion about 10–15 k triangles, a companion 3–6 k, a prop or a thrown
  weapon under 2 k, an arena piece under 1 k a metre of wall. Not met yet: `anim_import.py` keeps the body as Meshy's
  smart topology gives it (18–24 k a champion; Pyra, 16.4 k body and 1.96 k staff, no decimation to preserve face and costume; Grakk, 16.36 k body + 3.85 k axe/shield; Gochu, 15.94 k; Phalena, 16.72 k body + 1.94 k lantern; Hystrix, remade in Tripo, 23 k; Rosmar, whose `haul_rig.py` collapses Tripo's 37 k after weighting, 18 k; Jana, made in Tripo and decimated by `tripo_rig.py`'s `tris`, 12 k: up to six of her stand on the field; Senba, made in Tripo and decimated the same way, 14 k; Trill, the same way, 13 k and his Fork's 1 k; Chanchu, the same way, 14 k; Borza, the same way, 13 k and her crossbow's 1.8 k; Zari, the same way, 14 k; Varga, 19.3 k body, retaining face and garment geometry, and her bat 7.08 k) and the companion rigs keep theirs (12.5–18 k); only carried
  props are decimated (`tris`). `rig_import.py` and `prop_import.py` decimate to a face count.
- **One material per model where possible** (one texture atlas); every extra material is an extra draw and a possible
  extra program.
- **Bones:** the humanoid skeleton as Meshy gives it; normally no extra bones for cloth or hair. A body rigged in Tripo keeps
  the fingers too, for hand-keyed poses ([ADR 0040](adr/0040-tripo-bodies-hand-keyed-clips.md): Hystrix, 64 joints).
  Efua (made in Tripo, 97 joints, 14.1 k triangles) adds 32 for her braids, eight chains of three links and a tip,
  and one for the mask in her hand; one skin and one material with the body, 1.2 MB packed.
- **Clips:** only the ones the game plays (`characters.ts`); no unused clips in the file.
- **glTF**: `.glb` with textures inside, geometry and clips packed with meshopt by `pnpm models:pack` (ADR 0039; decoded by
  `render/gltf.ts`, held by `tests/assets.test.ts`); the match preloads its champions, companions and weapon props
  (`preloadMatchCharacters`) before the fight. The rest of the catalog downloads separately.
- Shadows: models cast shadows; effects never do (`castShadow` stays off on effect meshes).

## 5. How to check

- **Lightweight graphics** (`?economy=1`) caps the 3D buffer at 1.5 device pixels per CSS pixel instead of 2.
  The interface stays at native resolution. It drops ambient snow, embers, mist, petals, maple leaves, spray and steam.
  The drum warning and wave stay visible. Even at full
  quality, the shared particle pool cuts back on scenery at 65% occupancy. Only live points are drawn and
  updated. Check the same camera and ability with each setting, keeping Bloom fixed.
- **Swings and waves** share a single prewarmed shader in `vfx/kit.ts`. Check that a melee sector and a
  simultaneous wave together add just two calls, even over pale stone. Both keep their maximum reach.
  Pyra's held shield, charge and shot trail use `sparkStep` to cap each effect at 60 emissions per second,
  skipping missed emissions on a slow frame. Compare equal spans of game time at 60 and 144 Hz.
- **Combat feedback** in `vfx/CombatLight.ts` uses one prewarmed program. A hit, block or EX flash adds
  one short-lived draw. Healing uses the shared particle cloud. Hit and shield cues each have a 105 ms
  cooldown per target, healing has 240 ms. Check that rapid volleys coalesce and that reduced motion or
  a crowded particle pool skips the flash mesh. Death uses at most 57 points plus the existing wave.
- **Impact and debris** use `vfx/impacts.ts` and the instanced `fling` in `vfx/earth.ts`. Both contacts
  use one glow and one prewarmed shader draw for the leading rim and trailing arc. The wall slam
  (260 ms) adds a crack decal. The bump (190 ms) adds seven instanced splinters.
  During the shared 90 ms cooldown and with reduced motion, only the simpler wave and particle fan play.
  Meteor keeps twelve rocks in one draw and
  uses 28 volume samples on both descent and impact.

- **Programs:** the count does not change when you cast (§1).
- **Draw calls and triangles:** `renderer.info.render.calls` and `.triangles` in the training range with the effect
  playing: an effect adds a handful of calls, not dozens.
- **Frame time:** on a real GPU (the headless browser renders in software and cannot judge it), Chrome's performance
  panel while casting; no frame over 16.7 ms on an integrated GPU.
- **Memory:** `renderer.info.memory.geometries` and `.textures` before and after a round: they come back to where they
  were (what an effect makes, it disposes; what is shared, it keeps). The renderer outlives every view (ADR 0054): switch
  the menu's arena round all of them twice; `.textures`, `.geometries` and `renderer.info.programs.length` must read the
  same on the same arena each time round (a count that grows is a view's resource never freed, or a shader material
  that lost its anchor).
