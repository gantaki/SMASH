// The menu's small drawn controls, shared by the play bar, Practice and the rooms (ART_STYLE §7 "Screens"): a segmented
// strip, the bots' skull pips, an arena's card and chip, the window that picks arenas from their stills, and the
// champion picker's random pick: its tile, and its question mark wherever a pick is shown.

import { useEffect } from "react";
import { ARENA_IDS, BOT_DIFFICULTIES, type ArenaId, type BotDifficulty } from "@smash/content";
import { RANDOM_PICK, TEAM_SIZES, type ChampionPick, type TeamSize } from "@smash/protocol";
import { arenaDescription, arenaName } from "../i18n/content.ts";
import { t, tKey } from "../i18n/t.ts";
import { pickedChampion } from "../net/championPick.ts";
import { ARENA_THUMBS, TILES } from "./art.ts";

const DIFFICULTY_LABELS: Record<BotDifficulty, string> = { easy: tKey("Easy"), normal: tKey("Normal"), hard: tKey("Hard") };
/** The difficulties' names in the language in force. */
export const difficultyLabels = (): Record<BotDifficulty, string> => ({ easy: t(DIFFICULTY_LABELS.easy), normal: t(DIFFICULTY_LABELS.normal), hard: t(DIFFICULTY_LABELS.hard) });

/** "2v2": a format's size as everyone writes it, in every language. */
export const sizeLabel = (size: TeamSize): string => `${size}v${size}`;

export interface SegOption<T> {
  id: T;
  label: string;
  title?: string;
}

/** A segmented strip: the picked option a gold pill inside it (`.levels`). */
export function Seg<T extends string | number>(p: { value: T | null; options: readonly SegOption<T>[]; label: string; disabled?: boolean; onChange(v: T): void; className?: string }) {
  return (
    <div className={`levels seg${p.className ? ` ${p.className}` : ""}`} role="group" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={String(o.id)} aria-pressed={o.id === p.value} title={o.title} disabled={p.disabled} onClick={() => p.onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 1v1, 2v2, 3v3. */
export function SizeSeg(p: { value: TeamSize; label?: string; disabled?: boolean; onChange(size: TeamSize): void }) {
  return <Seg value={p.value} label={p.label ?? t("Format")} disabled={p.disabled} options={TEAM_SIZES.map((s) => ({ id: s, label: sizeLabel(s) }))} onChange={p.onChange} />;
}

/** A skull pip of the difficulty picker, drawn in ink like the rest of the bar. */
export function Skull() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.5C4.4 1.5 2 4 2 7c0 1.8.8 3 2 3.7V13c0 .6.4 1 1 1h6c.6 0 1-.4 1-1v-2.3c1.2-.7 2-1.9 2-3.7 0-3-2.4-5.5-6-5.5z" fill="#f7ebd9" stroke="#0b0705" strokeWidth="1.4" />
      <circle cx="5.7" cy="7.4" r="1.5" fill="#0b0705" />
      <circle cx="10.3" cy="7.4" r="1.5" fill="#0b0705" />
      <path d="M7.4 10.6h1.2M6.5 12v2M9.5 12v2" stroke="#0b0705" strokeWidth="1.1" />
    </svg>
  );
}

/** The bots' difficulty as one, two or three skulls over the level's name. */
export function DifficultyPips(p: { value: BotDifficulty; disabled?: boolean; onChange(d: BotDifficulty): void }) {
  return (
    <div className="pips" role="group" aria-label={t("Bot difficulty")}>
      {BOT_DIFFICULTIES.map((d, i) => (
        <button key={d} aria-pressed={p.value === d} disabled={p.disabled} onClick={() => p.onChange(d)}>
          <span className="skulls" aria-hidden="true">
            {Array.from({ length: i + 1 }, (_, k) => (
              <Skull key={k} />
            ))}
          </span>
          <b>{t(DIFFICULTY_LABELS[d])}</b>
        </button>
      ))}
    </div>
  );
}

/** The arenas of a pool as a strip of their stills (all of them for "any"). */
export function ArenaMosaic({ pool }: { pool: readonly ArenaId[] }) {
  const shown = pool.length > 0 ? pool : ARENA_IDS;
  return (
    <span className="mosaic" aria-hidden="true">
      {shown.map((id) => (
        <i key={id} style={{ backgroundImage: `url(${ARENA_THUMBS[id]})` }} />
      ))}
    </span>
  );
}

/** What a pool of arenas reads as: any, the one, or how many. */
export function poolLabel(pool: readonly ArenaId[]): string {
  if (pool.length === 0 || pool.length === ARENA_IDS.length) return t("Any arena");
  if (pool.length === 1) return arenaName(pool[0]!);
  return t("{{count}} arenas", { count: pool.length });
}

/** The quick match's arenas, as a chip that opens their picker. */
export function ArenaChip(p: { pool: readonly ArenaId[]; disabled?: boolean; onClick(): void }) {
  return (
    <button className="minichip" disabled={p.disabled} onClick={p.onClick} title={t("Arenas you accept")}>
      <ArenaMosaic pool={p.pool} />
      <span>{poolLabel(p.pool)}</span>
      <Caret />
    </button>
  );
}

function Caret() {
  return (
    <svg className="caret" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2 4h8L6 9z" />
    </svg>
  );
}

/** The arena of a match: its still, its name and a line under it; pressed, it opens the picker. */
export function ArenaCard(p: { arena: ArenaId; note?: string; disabled?: boolean; onClick(): void }) {
  return (
    <button className="arena-card" disabled={p.disabled} onClick={p.onClick} title={arenaDescription(p.arena)}>
      <span className="arena-thumb" style={{ backgroundImage: `url(${ARENA_THUMBS[p.arena]})` }} />
      <span className="arena-text">
        <b>{arenaName(p.arena)}</b>
        {p.note && <small>{p.note}</small>}
      </span>
      {!p.disabled && <span className="arena-choose">{t("Choose")}</span>}
    </button>
  );
}

/**
 * The window that picks arenas from their stills. `many`: a pool (the quick match), each still a switch and none
 * picked meaning any; otherwise one arena, picked by a click that closes the window.
 */
export function ArenaChooser(p: { many: boolean; selected: readonly ArenaId[]; onChange(arenas: ArenaId[]): void; onClose(): void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        p.onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [p.onClose]);
  const any = p.many && (p.selected.length === 0 || p.selected.length === ARENA_IDS.length);
  const toggle = (id: ArenaId) => {
    if (!p.many) {
      p.onChange([id]);
      p.onClose();
      return;
    }
    const now = any ? [] : [...p.selected];
    const next = now.includes(id) ? now.filter((a) => a !== id) : [...now, id];
    p.onChange(next.length === ARENA_IDS.length ? [] : ARENA_IDS.filter((a) => next.includes(a)));
  };
  return (
    <div className="screen arena-chooser" onPointerDown={(e) => e.target === e.currentTarget && p.onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label={p.many ? t("Arenas you accept") : t("Arena")}>
        <div className="panel-head">
          <h2>{p.many ? t("Arenas you accept") : t("Arena")}</h2>
          {p.many && <p className="sub">{t("The match is played on one of them. None picked: any arena.")}</p>}
        </div>
        <div className="arena-grid">
          {ARENA_IDS.map((id) => {
            const on = p.many ? !any && p.selected.includes(id) : p.selected[0] === id;
            return (
              <button key={id} className="arena-tile" aria-pressed={on} onClick={() => toggle(id)}>
                <span className="arena-thumb" style={{ backgroundImage: `url(${ARENA_THUMBS[id]})` }}>
                  {on && <i className="tick" aria-hidden="true" />}
                </span>
                <b>{arenaName(id)}</b>
                <small>{arenaDescription(id)}</small>
              </button>
            );
          })}
        </div>
        <div className="row panel-foot">
          {p.many && (
            <button className="ghost" aria-pressed={any} onClick={() => p.onChange([])}>
              {t("Any arena")}
            </button>
          )}
          <button className="go" onClick={p.onClose}>
            {t("Done")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** The random pick's question mark, in the title font (Knewave), sized by its place in the CSS (`.qmark`). */
export function QuestionMark() {
  return (
    <span className="qmark" aria-hidden="true">
      ?
    </span>
  );
}

/** What a pick is called: the champion's name, or "Random". */
export const pickName = (pick: ChampionPick): string => pickedChampion(pick)?.name ?? t("Random");

/** A pick's colour for `--c`: the champion's, or gold for the random pick. */
export const pickColor = (pick: ChampionPick): string => pickedChampion(pick)?.color ?? "var(--gold)";

/** A pick's face in a seat or a tile: the champion's drawing, or the question mark. */
export function PickFace({ pick }: { pick: ChampionPick }) {
  if (pick === RANDOM_PICK) return <QuestionMark />;
  const tile = TILES[pick];
  return tile ? <img src={tile} alt="" draggable={false} /> : null;
}

/**
 * The last tile of a champion picker: the random pick. Nobody knows the champion until the match starts, the player
 * included; the server draws it then (net/championPick.ts).
 */
export function RandomChampTile(p: { pressed: boolean; onPick(): void }) {
  return (
    <button className="champ champ-random" aria-pressed={p.pressed} title={t("A champion drawn when the match starts")} style={{ "--c": "var(--gold)" } as React.CSSProperties} onClick={p.onPick}>
      <span className="champ-face">
        <QuestionMark />
      </span>
      {t("Random")}
    </button>
  );
}
