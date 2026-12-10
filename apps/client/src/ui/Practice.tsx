// Practice: what is played offline, in one sheet over the play bar (docs/GAME_DESIGN.md §2 "Modes"). Two tabs: against
// bots (1v1, 2v2 or 3v3, the player's team-mates bots too) and the training range.

import { useState } from "react";
import type { ArenaId, BotDifficulty } from "@smash/content";
import type { TeamSize } from "@smash/protocol";
import { t, tKey } from "../i18n/t.ts";
import { MODE_ART } from "./art.ts";
import { ArenaCard, ArenaChooser, DifficultyPips, SizeSeg } from "./menuParts.tsx";
import type { PracticeKind } from "./menuPrefs.ts";

const NOTES: Record<TeamSize, string> = {
  1: tKey("You against a bot"),
  2: tKey("You and a bot ally against two bots"),
  3: tKey("You and two bot allies against three bots"),
};

export interface PracticeProps {
  kind: PracticeKind;
  size: TeamSize;
  difficulty: BotDifficulty;
  arena: ArenaId;
  onKind(kind: PracticeKind): void;
  onSize(size: TeamSize): void;
  onDifficulty(d: BotDifficulty): void;
  onArena(id: ArenaId): void;
  onStart(): void;
  onClose(): void;
}

export function Practice(p: PracticeProps) {
  const [choosing, setChoosing] = useState(false);
  const bots = p.kind === "bots";
  return (
    <section className="sheet practice" aria-label={t("Practice")}>
      <div className="sheet-head">
        <div className="row">
          <BackButton onClick={p.onClose} />
          <h2>{t("Practice")}</h2>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {(["bots", "training"] as const).map((k) => (
          <button key={k} role="tab" className="tab" aria-selected={p.kind === k} onClick={() => p.onKind(k)}>
            <img src={MODE_ART[k]} alt="" draggable={false} />
            {k === "bots" ? t("Vs bots") : t("Training range")}
          </button>
        ))}
      </div>
      {bots ? (
        <div className="sheet-grid">
          <label className="field">
            <span>{t("Format")}</span>
            <SizeSeg value={p.size} onChange={p.onSize} />
          </label>
          <label className="field">
            <span>{t("Bot difficulty")}</span>
            <DifficultyPips value={p.difficulty} onChange={p.onDifficulty} />
          </label>
        </div>
      ) : (
        <p className="sheet-note">{t("Dummy, damage meter and balance sliders")}</p>
      )}
      <div className="field">
        <span>{t("Arena")}</span>
        <ArenaCard arena={p.arena} note={bots ? t(NOTES[p.size]) : t("Opens on the mechanics lab: 6 switches to the arena")} onClick={() => setChoosing(true)} />
      </div>
      <button className="go big" onClick={p.onStart}>
        {bots ? t("Fight") : t("To the range")}
      </button>
      {choosing && <ArenaChooser many={false} selected={[p.arena]} onChange={(a) => a[0] && p.onArena(a[0])} onClose={() => setChoosing(false)} />}
    </section>
  );
}

/**
 * The way back out of a sheet, in front of its title: an arrow to where the player came from (the play bar, the room
 * list). With `text` the arrow carries its label, for a way back that gives something up (leaving a room).
 */
export function BackButton({ onClick, label, text }: { onClick(): void; label?: string; text?: boolean }) {
  const name = label ?? t("Back");
  return (
    <button className={text ? "back wide" : "back"} aria-label={name} title={text ? undefined : name} onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M9.5 3L4.5 8l5 5M5 8h8" />
      </svg>
      {text && name}
    </button>
  );
}
