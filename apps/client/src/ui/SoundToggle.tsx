// The sound on/off button, shown in the main menu and the pause menu. It follows the M key too: both go through
// AudioEngine.setMuted, and the button reads the state back from the engine.

import { useSyncExternalStore } from "react";
import type { AudioEngine } from "../audio/AudioEngine.ts";

export function SoundToggle({ audio }: { audio: AudioEngine }) {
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
    <button className="pill" aria-pressed={muted} title="Звук (M)" onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
      {muted ? "Звук выкл." : "Звук вкл."}
    </button>
  );
}
