# ADR 0054: One renderer for the session, and the arenas warmed on the title screen

Status: accepted and built in December 2026, on the owner's request (the menu froze on every arena switch; the fight
froze when sudden death came).
Numbered 0045 when written, beside another ADR 0045; renumbered in the docs audit of December 2026.

## Context

Every run (each demo fight behind the menu, each match) got a fresh canvas and its own WebGL context (ADR 0028), and
dropped it when it ended. Nothing compiled or uploaded for one run survived into the next. The demo has no loading
screen, so switching the menu's arena (or champion) compiled every shader of the scene, uploaded every texture,
resized a new drawing buffer and tore down the old context on the first frame of the new demo: about two seconds of
main thread in software rendering, a hard freeze on a weak GPU.

Sudden death froze for another reason. Its void switches every toon material to the variant of its program that can
cut (ADR 0053), and those variants were compiled on the loading screen (`compileAsync`). But three.js leaves a
program's check (its info log, a call that waits for the GPU to be done linking it) and the lookup of its uniforms
to the first frame that draws with it. No frame drew the void's variants before the void came, so that frame paid for
all of them at once (about 150 ms in software).

## Decisions

1. **One renderer for the session** (`render/stage.ts`). The page keeps one canvas; `stageRenderer(canvas)` makes its
   renderer once, and every `GameView` (the demo, every match, the arenas' warm-up) draws through it. A view no longer
   disposes the renderer or forces its context lost; it frees what it made itself (`release` in `gfx.ts`: its
   geometries, materials, their textures, its skeletons' bone textures, its lights' shadow maps), and leaves what is
   shared. What its effects hold off the scene between casts (a meteor's rock, kept for the next one) is reached
   through the effects themselves (`releaseOwned`, a walk over the fields of `Fx`). The canvas is replaced only when its context is lost and the browser does not give it back (App.tsx).
2. **What is shared is marked.** A module's cache of textures marks them (`shareTexture`: the effects' canvases, the
   arena paintings, the toon ramp, the Spine pages, every texture of a cached glTF model); a cached model's geometry is
   `share`d. Anything not marked is freed with its view and uploaded again by the next: a texture missed here costs an
   upload, never a wrong picture.
3. **Programs stay for the session.** `keepPrograms` holds every program compiled on the renderer, in one set for the
   renderer (`keptPrograms`). A shader material's program is keyed by a number three.js gives each distinct shader
   source, and gives anew once the last material with that source is disposed; so the first compiled material of each
   source is kept, never disposed (its source's anchor, `gfx.ts`): the set is one material a shader the game has.
4. **The Spine sheets are loaded once a session** (`SpineFx`): every view plays from the same data and page.
5. **The arenas are warmed on the title screen** (`render/arenaWarmup.ts`). Each arena is built once as a view of its
   own, with four champions of the roster (so the whole roster's models load and compile across the arenas), and
   prepared as a match's loading screen prepares it; then it goes. The title screen counts it in its bar
   (`LOADING_WEIGHT.arenas`) and still leaves at `LOADING_MAX_S` (15 s): what is not warmed by then goes on behind the
   menu, preparing without drawing, so it never draws over the demo. It starts once the first demo's models are in
   (they come first), loads its models without taking the roster that `preloadMatchCharacters` gives a match
   (`loadCharacters`), and stops for good as soon as a match starts, the arena under way dropped where it stands: a
   match's own loading screen prepares what it needs. While another tab of the browser is in a room (`roomInAnotherTab`, read off the seat that
   tab keeps alive in localStorage, ADR 0055) it begins no arena and waits: every tab of a browser draws through one
   GPU process, so a menu opened beside a match, or to come back to it, would take the GPU from that match. The title
   screen does not wait for it meanwhile.
6. **Every program is finished on the loading screen** (`finishPrograms` in `render/programs.ts`, at the end of
   `GameView.prepare`): its check and its uniforms are done there, not on the first frame that draws with it.
7. **The menu's cross-fade lays the old fight's last picture over the new one** (`GameView.still`), instead of the old
   fight playing on in a canvas of its own: there is one canvas now. The demo's loop to its next fight fades the same way.
8. **A compile never freezes the page** (`compileInSlices` in `render/programs.ts`). Where the GPU cannot compile in
   the background (no `KHR_parallel_shader_compile`: Firefox, Safari, a software renderer), three.js hands it every
   program of a `compile` at once and the first call that needs one waits for all of them; a warm-up of a whole scene
   then held the menu for over a minute beside another tab's software-rendered fight. Every warm-up hands out a few
   programs instead (as many as the GPU readied in 150 ms at the last wait: one where each takes seconds, a few dozen
   where the GPU is free, so a match's hundreds are not as many turns of the page), waits for those, and lets the page
   run. Warm-ups going on at once (a match's scene, its effects, each champion's two passes) take their slices in
   turn, one queue for the page, and the page runs between any two of them: side by side their waits followed one
   another with nothing between, a freeze of many seconds in a 2v2. A view draws nothing until its own scene is
   compiled (`sceneCompiled`). Where the extension exists all of them are handed out at once and
   waited for without holding the page (`programsReady`: every variant of a material, which `compileAsync` does not ask after). A menu opened while another tab of
   the browser is in a room compiles nothing at all (`holdCompiles`, set by `App.tsx`): each program it compiled would
   be one that tab's match waits behind (one GPU process draws every tab) and seconds this tab is frozen for, so its
   demo is not drawn until that tab has left its room or this one starts a match.

## Consequences

- Switching the menu's arena or champion compiles nothing and uploads only what the new view paints for itself (its
  floor, a few small canvases); going into a match and back compiles nothing that was compiled before; a match's
  loading screen is short once the title screen has warmed its arena.
- The renderer holds every arena's paintings and every champion's textures for the session (on the order of 200 MB of
  GPU memory with today's art), the price of never uploading them twice.
- The old demo fight no longer moves while it fades out (0.6 s); under the still picture, a frame the new fight drops
  while it is built is not seen.
- A view's own GPU resources must be reachable from its scene when it is disposed, or be freed by the view
  (`Fog`, `Bloom`, `Particles` free theirs; their shader materials go through `freeMaterial`, which keeps an anchor).
  The check is `renderer.info.memory` and `renderer.info.programs.length` across arena switches: they must come back
  to the same numbers for the same arena (docs/PERFORMANCE.md §5).
- Two views may be alive on the renderer at once (the warm-up and the demo): what is module-wide is set per frame by
  each (the toon ambient in `present`, sudden death's uniforms in `Hazards`).
