# ADR 0026: Player settings, and bloom as an overlay

Status: accepted and built on 2 December 2026.

## Context

The owner asked whether bloom could be added and what it would cost, then asked for it behind a switch, with "settings and the infrastructure" for it. The client had no settings: the sound's state was kept by the audio engine in its own storage key, the training panel's layout in another, and nothing a player could set about graphics.

Bloom the usual way (three.js's `EffectComposer` with `UnrealBloomPass`) changes how every frame is drawn, bloom or not: the scene goes to an off-screen target, so the browser's anti-aliasing is lost unless the target is multisampled, and the tone curve moves to a pass over the whole picture, which would also bend the colours this game keeps off the curve on purpose (team rings, telegraphs, effects: `toneMapped: false`).

## Decisions

1. **Settings are a table and a store** (`apps/client/src/settings/settings.ts`). A setting is a field of `Settings` and a row of `SETTINGS`: its default, its label and hint, and the name it answers to in the page's address. `SettingsStore` keeps the values in `localStorage` under one key, validates what it reads (a wrong kind or an unknown setting is dropped), and tells its listeners when one changes. The settings panel (`ui/Settings.tsx`, the gear in the main menu's corner and the pause menu) draws the rows, a tab a `section`; whatever a setting governs subscribes to the store, so a change takes effect at once, in a running match too.
2. **The page's address can hold a setting for a visit**: `?bloom=1`, `?perf=1`. It overrides the stored value, is never stored, and ends when the player sets that setting themselves. For comparing on a machine without touching what its player chose, and for links ("try it with bloom").
3. **Settings are presentation only.** Nothing in them reaches the sim or the network; two players in one match may differ. What changes the fight is content or tuning, never a setting.
4. **Bloom is laid over the finished frame** (`render/post/Bloom.ts`). The scene is rendered to the screen exactly as before; then the frame is copied once (`copyFramebufferToTexture`), its bright parts are thresholded into a half-size picture, blurred down and up a chain of four levels (dual filtering: five taps down, eight up), and the result is added to the screen. Off, it does not exist: no targets, no passes, no change to the frame. The price is that it works on the picture as shown (8-bit, after the tone curve), so "bright" is a threshold on what is on screen rather than on emitted light; the threshold reads mostly luminance, so sunlit warm stone stays under it.
5. **Off by default.** It is a cost with no gameplay value, and the game is meant to run from a link on a laptop.
6. **The cost can be read on the machine at hand**: the "Frame time" setting shows frames a second, the frame interval, and, where the browser measures it (`EXT_disjoint_timer_query_webgl2`: desktop Chrome and Edge), the graphics card's time for the scene and for the bloom separately (`render/post/GpuTimer.ts`, `PerfMeter.ts`).

## Consequences

- Bloom adds 8 draw calls and writes about two thirds of a screen of pixels through cheap shaders, plus one copy of the frame and one full-screen add. Its time on real hardware has not been measured by us: the readout is there so that it can be.
- Because it thresholds the shown picture, anything pale and brightly lit can glow a little (the dais), and a saturated dark light glows less than a real emitter would. A mask of what emits light would fix both at the price of a second pass over the scene; not built.
- The sound's switches moved into the table when the panel needed them (2 December 2026): **Sound** (effects, cues, voices) and **Music** are two settings in an Audio section, and turning the sound off no longer silences the music. The audio engine follows the store (`AudioEngine` subscribes; the M and N keys and the menu's button set the store); what an earlier version kept in `smash.audio` (`muted`, which silenced everything, and `music`) is carried over once. The volume stays in the engine's own key. Then the levels followed (4 December 2026): **Master volume**, **Effects volume** (the `sfx` and `cue` buses), **Voice volume** (the champions and the announcer) and **Music volume** are level settings (a number 0..1, drawn as a slider in steps of 5%, no address name), each a gain of its own under the master in the engine, heard squared so the slider's middle sounds like half; the master volume left `smash.audio`, carried over once at the same loudness. A setting can also be a choice (a row
with `options`, drawn as a row of buttons; a stored value that is not one of them is dropped): the first is
**Announcer** (Male, Female, Off; ADR 0042).
- A setting that needs a choice of more than two values needs one more control in `ui/Settings.tsx`; the store already keeps any JSON value.
