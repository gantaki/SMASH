// A champion's mastery as the interface shows it (ADR 0070): the level in a ring that fills toward the next one, the
// title that the last level gives (the champion's epithet, in gold, wherever its player is named), and what a match gave.

import { masteryLevel, type ChampionId } from "@smash/content";
import type { MasteryXp } from "@smash/protocol";
import { t } from "../i18n/t.ts";
import { championTitle, earnedTitle } from "./titles.ts";

/** An earned title, in gold. */
export function Title({ champion, level }: { champion: string; level: number | null | undefined }) {
  const title = earnedTitle(champion, level);
  return title ? <span className="title-earned">{title}</span> : null;
}

/** The level and the way to the next, in words. */
function describe(champion: ChampionId, xp: number): string {
  const { level, have, need } = masteryLevel(xp);
  if (!need) return t("Mastery {{level}}: the title {{title}} is yours", { level, title: championTitle(champion) });
  return t("Mastery {{level}}: {{have}} of {{need}} to the next level. Level 20 gives the title {{title}}", { level, have, need, title: championTitle(champion) });
}

export function MasteryRing({ champion, xp }: { champion: ChampionId; xp: number }) {
  const { level, have, need } = masteryLevel(xp);
  const text = describe(champion, xp);
  return (
    <span className={need ? "mastery-ring" : "mastery-ring full"} role="img" aria-label={text} title={text} style={{ "--p": need ? have / need : 1 } as React.CSSProperties}>
      <b>{level}</b>
    </span>
  );
}

/** What the match just played gave, under its result: the level reached, or the way to the next. */
export function MasteryGain({ champion, xp, gained }: { champion: ChampionId; xp: MasteryXp; gained: number }) {
  const now = xp[champion] ?? 0;
  const { level, have, need } = masteryLevel(now);
  const up = level > masteryLevel(now - gained).level;
  // Nothing left to gain.
  if (!need && !up) return null;
  return (
    <p className={up ? "mastery-gain up" : "mastery-gain"} role="status">
      <MasteryRing champion={champion} xp={now} />
      <span>
        {up ? (
          <b>{need ? t("Mastery level {{level}}!", { level }) : t("Title earned: {{title}}", { title: championTitle(champion) })}</b>
        ) : (
          t("Mastery: {{have}} of {{need}}", { have, need })
        )}{" "}
        <small>+{gained}</small>
      </span>
    </p>
  );
}
