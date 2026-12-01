import { useEffect, useState } from "react";
import { LOADING_ART } from "./art.ts";
import { LOADING_FADE_S, LOADING_FONTS, loadingAssets, loadingDone, loadingProgress, loadingTips } from "./loading.ts";
import { RichText } from "./RichText.tsx";

/** Resolves when the image is in the browser's cache and decoded, or failed: a missing file must not hold the screen. */
function loadImage(src: string): Promise<void> {
  const img = new Image();
  img.src = src;
  return img.decode().catch(() => undefined);
}

/** Fetches a file into the HTTP cache, so that the element that plays it later starts at once. */
function loadFile(src: string): Promise<void> {
  return fetch(src)
    .then((r) => r.blob())
    .then(() => undefined)
    .catch(() => undefined);
}

function loadFont(font: string): Promise<void> {
  return document.fonts.load(font).then(() => undefined, () => undefined);
}

/**
 * The title card over the menu while its first screen loads (ui/loading.ts says what and for how long). index.html
 * draws the same markup before the script arrives, and this takes it over. The menu and its demo fight are mounted
 * under it from the start, so the arena and the models load at the same time.
 */
export function LoadingScreen({ champion, onDone }: { champion: string; onDone(): void }) {
  const [loaded, setLoaded] = useState(0);
  const [elapsed, setElapsed] = useState(() => performance.now() / 1000);
  const [{ images, audio }] = useState(() => loadingAssets(champion));
  // Presentation-only randomness: a different tip on each load.
  const [tip] = useState(() => {
    const tips = loadingTips();
    return tips[Math.floor(Math.random() * tips.length)]!;
  });
  const total = images.length + audio.length + LOADING_FONTS.length;
  const done = loadingDone(elapsed, loaded, total);

  useEffect(() => {
    const tick = () => setLoaded((n) => n + 1);
    for (const src of images) void loadImage(src).then(tick);
    for (const src of audio) void loadFile(src).then(tick);
    for (const f of LOADING_FONTS) void loadFont(f).then(tick);
    // Counted from the page's opening, not from this mount: on a slow line the script itself takes a while, and the
    // maximum is the player's wait, whatever it was spent on.
    const t = window.setInterval(() => setElapsed(performance.now() / 1000), 100);
    return () => window.clearInterval(t);
  }, [images, audio]);

  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(onDone, LOADING_FADE_S * 1000);
    return () => window.clearTimeout(t);
  }, [done, onDone]);

  const progress = loadingProgress(elapsed, loaded, total);
  return (
    <div className={done ? "loading out" : "loading"} role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
      <div className="loading-logo">
        <img className="loading-swoosh track" src={LOADING_ART.swoosh} alt="" draggable={false} />
        <img className="loading-swoosh fill" src={LOADING_ART.swoosh} alt="" draggable={false} style={{ "--p": progress } as React.CSSProperties} />
        <img src={LOADING_ART.word} alt="SMASH" draggable={false} />
      </div>
      <p className="loading-label">Loading</p>
      <p className="loading-tip">
        <RichText text={tip} />
      </p>
    </div>
  );
}
