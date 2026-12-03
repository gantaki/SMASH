import { useState } from "react";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import { t } from "../i18n/t.ts";
import { HowToPlay } from "./HowToPlay.tsx";
import { SettingsButton, SettingsPanel } from "./Settings.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

export interface PauseMenuProps {
  /** Online the match does not stop: the panel is a menu over a running fight. */
  online: boolean;
  audio: AudioEngine;
  onResume(): void;
  onLeave(): void;
}

/** The pause menu: one inked panel, the buttons stacked, Resume the main action (ART_STYLE §7). */
export function PauseMenu({ online, audio, onResume, onLeave }: PauseMenuProps) {
  const [help, setHelp] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <div className="screen">
      <div className="panel pause" inert={help || settingsOpen}>
        <h1>{online ? t("Menu") : t("Paused")}</h1>
        {online && <p className="sub">{t("The match goes on in the background")}</p>}
        <div className="pause-actions">
          <button className="go" onClick={onResume}>
            {t("Resume")}
          </button>
          <SoundToggle audio={audio} className="ghost" />
          <SettingsButton className="ghost" onClick={() => setSettingsOpen(true)} />
          <button className="ghost" onClick={() => setHelp(true)}>
            {t("How to play")}
          </button>
          <button className="ghost" onClick={onLeave}>
            {t("Leave match")}
          </button>
        </div>
        <p className="pause-hint">
          <kbd>Esc</kbd> {t("resume")}
        </p>
      </div>
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
