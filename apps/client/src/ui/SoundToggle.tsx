// The sound on/off button, shown in the main menu and the pause menu: effects, cues and voices, not the music (N, and
// the settings panel). It follows the M key and the panel too: all of them set the "Sound" setting, and the button
// reads the state back from the engine.

import { useSyncExternalStore } from "react";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import { t } from "../i18n/t.ts";

/** `className`: a pill in a toolbar by default; the pause menu stacks it as a plain button. */
export function SoundToggle({ audio, className = "pill" }: { audio: AudioEngine; className?: string }) {
  const muted = useSyncExternalStore(
    (cb) => audio.onMuteChange(cb),
    () => audio.muted,
  );
  const toggle = () => {
    audio.unlock();
    audio.setMuted(!muted);
    // Turning the sound back on confirms itself.
    if (muted) audio.play("ui_click");
  };
  return (
    <button className={className} aria-pressed={muted} title={t("Sound (M)")} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
      {muted ? t("Sound off") : t("Sound on")}
    </button>
  );
}
