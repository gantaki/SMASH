// The sound on/off button, shown in the main menu's corner (a bare speaker beside the settings gear) and in the pause
// menu: everything the game plays, the music too. It follows the M key and the panel too: all of them set the "Sound"
// setting, and the button reads the state back from the engine.

import { useSyncExternalStore } from "react";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import { t } from "../i18n/t.ts";

/** `className`: a pill in a toolbar by default; the pause menu stacks it as a plain button. `bare`: the icon alone. */
export function SoundToggle({ audio, className = "pill", bare = false }: { audio: AudioEngine; className?: string; bare?: boolean }) {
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
    <button className={bare ? `${className} icon` : className} aria-pressed={muted} aria-label={bare ? t("Mute") : undefined} title={t("Sound (M)")} onClick={toggle}>
      <SpeakerIcon muted={muted} />
      {!bare && (muted ? t("Sound off") : t("Sound on"))}
    </button>
  );
}

/** A speaker: waves when the sound is on, a cross when it is off. Also drawn beside the master volume (Settings.tsx). */
export function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
    </svg>
  );
}
