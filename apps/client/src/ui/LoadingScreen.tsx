import { useEffect, useState } from "react";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import { MENU_MUSIC } from "../audio/manifest.ts";
import type { ArenaWarmup } from "../game/render/arenaWarmup.ts";
import { loadCharacter } from "../game/render/characters.ts";
import { LOADING_ART } from "./art.ts";
import { t } from "../i18n/t.ts";
import { LOADING_FADE_S, LOADING_FONTS, LOADING_WEIGHT, loadingAssets, loadingDone, loadingNeedsGesture, loadingProgress, loadingTips } from "./loading.ts";
import { RichText } from "./RichText.tsx";

/** Resolves when the image is in the browser's cache and decoded, or failed: a missing file must not hold the screen. */
function loadImage(src: string): Promise<void> {
  const img = new Image();
  img.src = src;
  return img.decode().catch(() => undefined);
}

function loadFont(font: string): Promise<void> {
  return document.fonts.load(font).then(() => undefined, () => undefined);
}

/**
 * The title card over the menu while the game loads (ui/loading.ts says what and for how long). index.html draws the
 * same markup before the script arrives, and this takes it over. The menu's music is the first thing it starts, so
 * that it plays on this screen already; then the menu's pictures, the faces, every sound and the selected champion's model.
 * The menu and its demo fight are mounted under it from the start, so the arena loads at the same time, and every
 * arena is warmed on the session's renderer behind it (`warmup`, render/arenaWarmup.ts): the menu's arena switch then
 * loads nothing. When the browser holds sound back until the player does something, the screen asks for a click (or a
 * key) before it goes. `onReveal`: the screen starts to fade, and no longer hides the canvas.
 */
export function LoadingScreen({ champion, audio, warmup, onReveal, onDone }: { champion: string; audio: AudioEngine; warmup: ArenaWarmup | null; onReveal(): void; onDone(): void }) {
  const [loaded, setLoaded] = useState(0);
  const [elapsed, setElapsed] = useState(() => performance.now() / 1000);
  const [audible, setAudible] = useState(() => audio.audible);
  // A click or a key has been given: that is all a browser asks for, whether or not its sound then starts.
  const [gestured, setGestured] = useState(false);
  const [{ images, featuredChampion }] = useState(() => ({ ...loadingAssets(champion), featuredChampion: champion }));
  // Presentation-only randomness: a different tip on each load.
  const [tip] = useState(() => {
    const tips = loadingTips();
    return tips[Math.floor(Math.random() * tips.length)]!;
  });
  const W = LOADING_WEIGHT;
  const total = images.length * W.image + LOADING_FONTS.length * W.font + W.music + W.sounds + W.models + W.arenas;
  // The arenas' warm-up is read as it goes (the interval below draws the screen again every tick).
  const have = loaded + W.arenas * (warmup?.share() ?? 0);
  const ready = loadingDone(elapsed, have, total);
  const gate = ready && !gestured && loadingNeedsGesture(audible, audio.musicEnabled);
  const done = ready && !gate;

  useEffect(() => {
    const add = (w: number) => () => setLoaded((n) => n + w);
    // The music first: the track starts buffering (and playing, if the browser lets it) before anything else is asked for.
    audio.playMusic(MENU_MUSIC, MENU_MUSIC);
    audio.prime();
    void audio.musicReady().then(add(W.music));
    // Every sound of the manifest is fetched and decoded with the context that `prime` made.
    void audio.settled().then(add(W.sounds));
    void loadCharacter(featuredChampion).then(add(W.models));
    for (const src of images) void loadImage(src).then(add(W.image));
    for (const f of LOADING_FONTS) void loadFont(f).then(add(W.font));
    // Counted from the page's opening, not from this mount: on a slow line the script itself takes a while, and the
    // maximum is the player's wait, whatever it was spent on.
    const t = window.setInterval(() => {
      setElapsed(performance.now() / 1000);
      setAudible(audio.audible);
    }, 100);
    return () => window.clearInterval(t);
  }, [featuredChampion, images, audio, W]);

  // A click or a key anywhere lets the sound out: the music starts on this screen, and a waiting screen goes.
  useEffect(() => {
    const unlock = (e: Event) => {
      // Escape is no gesture to a browser: it lets no sound out.
      if (e instanceof KeyboardEvent && e.key === "Escape") return;
      audio.unlock();
      setGestured(true);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [audio]);

  useEffect(() => {
    if (!done) return;
    onReveal();
    const t = window.setTimeout(onDone, LOADING_FADE_S * 1000);
    return () => window.clearTimeout(t);
  }, [done, onDone, onReveal]);

  const progress = loadingProgress(elapsed, have, total);
  return (
    <div className={done ? "loading out" : gate ? "loading gate" : "loading"} role="progressbar" aria-label={t("Loading")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
      <div className="loading-logo">
        <img className="loading-swoosh track" src={LOADING_ART.swoosh} alt="" draggable={false} />
        <img className="loading-swoosh fill" src={LOADING_ART.swoosh} alt="" draggable={false} style={{ "--p": progress } as React.CSSProperties} />
        <img src={LOADING_ART.word} alt="SMASH" draggable={false} />
      </div>
      <p className="loading-label">{gate ? t("Click to start") : t("Loading")}</p>
      <p className="loading-tip">
        <RichText text={tip} />
      </p>
    </div>
  );
}
