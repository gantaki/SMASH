import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ABILITY_SLOTS, ARENA_IDS, BOT_DIFFICULTIES, getChampion, playableChampions, type AbilitySlot, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { abilityDescription, arenaDescription, arenaName, championBlurb, championRole, keyLabel } from "../i18n/content.ts";
import { t, tKey } from "../i18n/t.ts";
import { abilityCost, worksWithNames } from "./abilityText.ts";
import { ABILITY_ART, LOGO, MODE_ART, PORTRAITS, TILES } from "./art.ts";
import { HowToPlay } from "./HowToPlay.tsx";
import { ABILITY_ICONS, CHAMPION_EMBLEMS, EX_KEY_LABEL } from "./icons.ts";
import { LangPicker } from "./LangPicker.tsx";
import { Lobby } from "./Lobby.tsx";
import { RichText } from "./RichText.tsx";
import { SettingsButton, SettingsPanel } from "./Settings.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

export type PlayMode = "duel" | "duel2" | "online" | "training";

const MODES: readonly { id: PlayMode; label: string }[] = [
  { id: "duel", label: tKey("Vs bot") },
  { id: "duel2", label: tKey("2v2") },
  { id: "online", label: tKey("Online") },
  { id: "training", label: tKey("Training") },
];
const DIFFICULTY_LABELS: Record<BotDifficulty, string> = { easy: tKey("Easy"), normal: tKey("Normal"), hard: tKey("Hard") };
/** The difficulties' names in the language in force. */
export const difficultyLabels = (): Record<BotDifficulty, string> => ({ easy: t(DIFFICULTY_LABELS.easy), normal: t(DIFFICULTY_LABELS.normal), hard: t(DIFFICULTY_LABELS.hard) });
/** How long the outgoing portrait stays mounted to fade out; matches `portrait-out` in styles.css. */
const PORTRAIT_FADE_MS = 220;

interface Props {
  champion: ChampionId;
  mode: PlayMode;
  difficulty: BotDifficulty;
  arena: ArenaId;
  online: OnlineRoomHandle;
  audio: AudioEngine;
  onChampion(id: string): void;
  onMode(mode: PlayMode): void;
  onDifficulty(d: BotDifficulty): void;
  onArena(id: ArenaId): void;
  onStart(): void;
}

/** Shift is down: the EX modifier, in the menu as in a fight. Let go of when the window loses focus. */
function useShiftHeld(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    // Typing a capital letter in a field (the room code) is not asking to see the EX versions.
    const onKey = (e: KeyboardEvent) => setHeld(e.shiftKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement));
    const off = () => setHeld(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", off);
    };
  }, []);
  return held;
}

/** Drawn icon when the pack has one, the line icon otherwise. */
export function AbilityIcon({ icon }: { icon: string }) {
  const art = ABILITY_ART[icon];
  return art ? <img src={art} alt="" draggable={false} /> : <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ABILITY_ICONS[icon] ?? "" }} />;
}

/** A skull pip of the difficulty picker, drawn in ink like the rest of the bar. */
function Skull() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.5C4.4 1.5 2 4 2 7c0 1.8.8 3 2 3.7V13c0 .6.4 1 1 1h6c.6 0 1-.4 1-1v-2.3c1.2-.7 2-1.9 2-3.7 0-3-2.4-5.5-6-5.5z" fill="#f7ebd9" stroke="#0b0705" strokeWidth="1.4" />
      <circle cx="5.7" cy="7.4" r="1.5" fill="#0b0705" />
      <circle cx="10.3" cy="7.4" r="1.5" fill="#0b0705" />
      <path d="M7.4 10.6h1.2M6.5 12v2M9.5 12v2" stroke="#0b0705" strokeWidth="1.1" />
    </svg>
  );
}

/** One arena at a time with an arrow button at each end; the list wraps round. The arena's description is its tooltip. */
function ArenaPicker({ arena, onArena }: { arena: ArenaId; onArena(id: ArenaId): void }) {
  const i = ARENA_IDS.indexOf(arena);
  const step = (d: number) => onArena(ARENA_IDS[(i + d + ARENA_IDS.length) % ARENA_IDS.length]!);
  return (
    <div className="arena-pick" role="group" aria-label={t("Arena")} title={arenaDescription(arena)}>
      <button aria-label={t("Previous arena")} onClick={() => step(-1)}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M8.5 1.5v9L2 6z" />
        </svg>
      </button>
      <span aria-live="polite">{arenaName(arena)}</span>
      <button aria-label={t("Next arena")} onClick={() => step(1)}>
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3.5 1.5v9L10 6z" />
        </svg>
      </button>
    </div>
  );
}

/** The champion that was shown before the current one, for as long as its portrait takes to fade out. */
function usePrevious(id: ChampionId): ChampionId | null {
  const [prev, setPrev] = useState<ChampionId | null>(null);
  const current = useRef(id);
  // Layout effect: the outgoing portrait must be back in the tree before the browser paints the new one.
  useLayoutEffect(() => {
    if (current.current === id) return;
    setPrev(current.current);
    current.current = id;
    const t = window.setTimeout(() => setPrev(null), PORTRAIT_FADE_MS);
    return () => window.clearTimeout(t);
  }, [id]);
  return prev;
}

/**
 * Main menu. The demo fight stays visible in the middle: the champion picker and the picked champion's kit are on the
 * left, the portrait on the right, the play controls at the bottom centre.
 */
export function Menu(p: Props) {
  const [slot, setSlot] = useState<AbilitySlot>("primary");
  // As in a fight: with Shift held, a button that has an EX version shows that version.
  const shift = useShiftHeld();
  const [help, setHelp] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const modal = help || settingsOpen;
  const c = getChampion(p.champion);
  const prev = usePrevious(p.champion);
  const base = c.abilities[slot] ?? c.abilities.primary;
  const shown = shift && base?.ex ? base.ex : base;
  const portrait = PORTRAITS[c.id];
  const bots = p.mode === "duel" || p.mode === "duel2";
  const leaving = prev ? PORTRAITS[prev] : undefined;

  return (
    <div className="menu" style={{ "--c": c.color } as React.CSSProperties}>
      <header className="menu-top" inert={modal}>
        <img className="logo" src={LOGO} alt="SMASH" draggable={false} />
        <div className="menu-tools">
          <LangPicker />
          <SoundToggle audio={p.audio} />
          <SettingsButton onClick={() => setSettingsOpen(true)} />
          <button className="pill" onClick={() => setHelp(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.01" />
            </svg>
            {t("How to play")}
          </button>
        </div>
      </header>

      {leaving && <img key={`out-${prev}`} className="portrait out" src={leaving} alt="" draggable={false} />}
      {portrait && <img key={c.id} className="portrait" src={portrait} alt="" draggable={false} />}

      <main className="menu-main" inert={modal}>
        <section className="hero" aria-label={t("Champion")}>
          <div className="champs">
            {playableChampions.map((ch) => {
              const tile = TILES[ch.id];
              return (
                <button key={ch.id} className="champ" aria-pressed={ch.id === p.champion} style={{ "--c": ch.color } as React.CSSProperties} onClick={() => p.onChampion(ch.id)}>
                  <span className="champ-face">
                    {tile ? (
                      <img src={tile} alt="" draggable={false} />
                    ) : (
                      <svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CHAMPION_EMBLEMS[ch.id] ?? "" }} />
                    )}
                  </span>
                  {ch.name}
                </button>
              );
            })}
          </div>

          {/* Keyed by champion: the block replays its entrance when the pick changes. */}
          <div className="hero-info" key={c.id}>
            <div>
              <div className="eyebrow">{championRole(c)}</div>
              <h1 className="hero-name">{c.name}</h1>
            </div>

            <p className="hero-blurb">{championBlurb(c)}</p>

            <div className="kit">
              <div className="kit-row">
                {ABILITY_SLOTS.map((s) => {
                  const a = c.abilities[s];
                  if (!a) return null;
                  // The version on the button right now: its EX with Shift held.
                  const v = shift && a.ex ? a.ex : a;
                  const state = a.ex ? (shift ? " has-ex ex-on" : " has-ex") : "";
                  return (
                    <div className={`kit-slot ${s}${state}`} key={s}>
                      <button
                        className="tile"
                        aria-pressed={v === shown}
                        aria-label={`${v.name}, ${a.ex && shift ? `${EX_KEY_LABEL} + ` : ""}${keyLabel(s)}`}
                        style={{ "--c": v.color } as React.CSSProperties}
                        onPointerEnter={() => setSlot(s)}
                        onFocus={() => setSlot(s)}
                        onClick={() => setSlot(s)}
                      >
                        <AbilityIcon icon={v.icon} />
                      </button>
                      <kbd>{keyLabel(s)}</kbd>
                    </div>
                  );
                })}
              </div>
              {/* A fixed four lines high, whatever the ability: the panel above does not jump as the pointer moves along the row. */}
              {shown && (
                <p className="kit-info">
                  <b>{shown.name}</b>
                  {abilityCost(shown) && <span className="cost"> · {abilityCost(shown)}</span>} — <RichText text={abilityDescription(shown)} />
                </p>
              )}
              {/* Two quiet lines under it, kept even when they are empty (the panel must not jump): a button's plain
                  version says that it has another one, and a button says what it works with (R and the buttons that
                  do something with what it puts on the field: content's links.ts). */}
              <p className="kit-alt">
                <span>
                  {shown && shown === base && base.ex && (
                    <>
                      {t("Hold {{key}} for its EX version:", { key: EX_KEY_LABEL })} <b>{base.ex.name}</b>.
                    </>
                  )}
                </span>
                <span>
                  {worksWithNames(c, slot).length > 0 && (
                    <>
                      {t("Works with:")} <b>{worksWithNames(c, slot).join(", ")}</b>
                    </>
                  )}
                </span>
              </p>
            </div>
          </div>
        </section>

        <section className="playbar" aria-label={t("Game mode")}>
          {/* A match this browser left without leaving it (a tab closed, ADR 0055): the server still holds the seat. */}
          {p.online.returnSeat && !p.online.code && (
            <div className="return-match">
              <span>{t("Your match in room {{code}} is waiting for you", { code: p.online.returnSeat.code })}</span>
              <button
                className="go"
                onClick={() => {
                  if (p.mode !== "online") p.onMode("online");
                  p.online.returnToMatch();
                }}
              >
                {t("Return to the match")}
              </button>
            </div>
          )}
          <div className="modes">
            {MODES.map((m) => (
              <button key={m.id} className="mode" aria-pressed={p.mode === m.id} onClick={() => p.onMode(m.id)}>
                <img src={MODE_ART[m.id]} alt="" draggable={false} />
                {t(m.label)}
              </button>
            ))}
          </div>

          {/* The arena (online, the host's pick is the one played), and beside it the bots' difficulty. */}
          <div className="playbar-pick" style={bots ? undefined : { gridTemplateColumns: "minmax(0, 1fr)" }}>
            <ArenaPicker arena={p.arena} onArena={p.onArena} />
            {bots && (
              <div className="pips" role="group" aria-label={t("Bot difficulty")}>
                {BOT_DIFFICULTIES.map((d, i) => (
                  <button key={d} aria-pressed={p.difficulty === d} aria-label={t(DIFFICULTY_LABELS[d])} title={t(DIFFICULTY_LABELS[d])} onClick={() => p.onDifficulty(d)}>
                    {Array.from({ length: i + 1 }, (_, k) => (
                      <Skull key={k} />
                    ))}
                  </button>
                ))}
              </div>
            )}
          </div>

          {bots && (
            <button className="go big" onClick={p.onStart}>
              {t("Fight")}
            </button>
          )}

          {p.mode === "online" && (
            <Lobby champion={p.champion} online={p.online} difficulty={p.difficulty} onDifficulty={p.onDifficulty} difficultyLabels={difficultyLabels()} />
          )}

          {p.mode === "training" && (
            <div className="playbar-row range">
              <p className="playbar-note">{t("Dummy, damage meter and balance sliders")}</p>
              <button className="go big" onClick={p.onStart}>
                {t("To the range")}
              </button>
            </div>
          )}
        </section>
      </main>

      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
