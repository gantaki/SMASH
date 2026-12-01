import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ABILITY_SLOTS, ARENA_IDS, BOT_DIFFICULTIES, arenas, getChampion, rosterFor, rules, type Ability, type AbilitySlot, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { ABILITY_ART, MODE_ART, PORTRAITS, TILES } from "./art.ts";
import { HowToPlay } from "./HowToPlay.tsx";
import { ABILITY_ICONS, CHAMPION_EMBLEMS, EX_KEY_LABEL, KEY_LABELS } from "./icons.ts";
import { Lobby } from "./Lobby.tsx";
import { RichText } from "./RichText.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

/** "carom": the Carom table (ADR 0019), a separate experimental mode with rules and a roster of its own, against a bot. */
export type PlayMode = "duel" | "duel2" | "online" | "training" | "carom";

const MODES: readonly { id: PlayMode; label: string }[] = [
  { id: "duel", label: "Vs bot" },
  { id: "duel2", label: "2v2" },
  { id: "online", label: "Online" },
  { id: "training", label: "Training" },
  { id: "carom", label: "Carom" },
];
const DIFFICULTY_LABELS: Record<BotDifficulty, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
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

/** What an ability costs: energy and the cooldown (left out for a basic attack's sub-second one). */
function abilityCost(a: Ability): string | null {
  if (a.energyCost === rules.energy.max) return "full energy bar";
  const parts: string[] = [];
  if (a.energyCost) parts.push(`${a.energyCost} energy`);
  if (a.cooldown >= 1) parts.push(`${a.cooldown} s cooldown`);
  return parts.length ? parts.join(", ") : null;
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
  const c = getChampion(p.champion);
  const prev = usePrevious(p.champion);
  const base = c.abilities[slot] ?? c.abilities.primary;
  const shown = shift && base?.ex ? base.ex : base;
  const portrait = PORTRAITS[c.id];
  const leaving = prev ? PORTRAITS[prev] : undefined;

  return (
    <div className="menu" style={{ "--c": c.color } as React.CSSProperties}>
      <header className="menu-top" inert={help}>
        <div className="wordmark">SMASH</div>
        <div className="menu-tools">
          <SoundToggle audio={p.audio} />
          <button className="pill" onClick={() => setHelp(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.01" />
            </svg>
            How to play
          </button>
        </div>
      </header>

      {leaving && <img key={`out-${prev}`} className="portrait out" src={leaving} alt="" draggable={false} />}
      {portrait && <img key={c.id} className="portrait" src={portrait} alt="" draggable={false} />}

      <main className="menu-main" inert={help}>
        <section className="hero" aria-label="Champion">
          <div className="champs">
            {rosterFor(p.arena).map((ch) => {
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
              <div className="eyebrow">{c.role}</div>
              <h1 className="hero-name">{c.name}</h1>
            </div>

            <p className="hero-blurb">{c.blurb}</p>

            <dl className="stats">
              <div>
                <dt>health</dt>
                <dd>{c.stats.hp}</dd>
              </div>
              <div>
                <dt>speed</dt>
                <dd>{c.stats.moveSpeed}</dd>
              </div>
              <div title="The heavier the champion, the shorter a shove sends them">
                <dt>weight</dt>
                <dd>{c.stats.weight}</dd>
              </div>
            </dl>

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
                        aria-label={`${v.name}, ${a.ex && shift ? `${EX_KEY_LABEL} + ` : ""}${KEY_LABELS[s]}`}
                        style={{ "--c": v.color } as React.CSSProperties}
                        onPointerEnter={() => setSlot(s)}
                        onFocus={() => setSlot(s)}
                        onClick={() => setSlot(s)}
                      >
                        <AbilityIcon icon={v.icon} />
                      </button>
                      <kbd>{KEY_LABELS[s]}</kbd>
                    </div>
                  );
                })}
              </div>
              {/* A fixed four lines high, whatever the ability: the panel above does not jump as the pointer moves along the row. */}
              {shown && (
                <p className="kit-info">
                  <b>{shown.name}</b>
                  {abilityCost(shown) && <span className="cost"> · {abilityCost(shown)}</span>} — <RichText text={shown.description} />
                </p>
              )}
              {/* One quiet line under it, kept even when it is empty (the panel must not jump): a button's plain
                  version says that it has another one. */}
              <p className="kit-alt">
                {shown && shown === base && base.ex && (
                  <>
                    Hold {EX_KEY_LABEL} for its EX version: <b>{base.ex.name}</b>.
                  </>
                )}
              </p>
            </div>
          </div>
        </section>

        <section className="playbar" aria-label="Game mode">
          <div className="modes">
            {MODES.map((m) => (
              <button key={m.id} className="mode" aria-pressed={p.mode === m.id} onClick={() => p.onMode(m.id)}>
                <img src={MODE_ART[m.id]} alt="" draggable={false} />
                {m.label}
              </button>
            ))}
          </div>

          {/* Online, the host's pick is the one played. */}
          {/* The Carom table is its own mode, not one of the arenas of the ordinary game. */}
          {p.mode !== "carom" && (
          <div className="levels arenas" role="group" aria-label="Arena">
            {ARENA_IDS.filter((id) => !arenas[id].ruleset).map((id) => (
              <button key={id} aria-pressed={p.arena === id} title={arenas[id].description} onClick={() => p.onArena(id)}>
                {arenas[id].name}
              </button>
            ))}
          </div>
          )}

          {p.mode === "carom" && <p className="playbar-note">Experimental: billiards rules on the Carom table. Only impacts hurt; knock them into a pocket.</p>}

          {(p.mode === "duel" || p.mode === "duel2" || p.mode === "carom") && (
            <div className="playbar-row">
              <div className="levels" role="group" aria-label="Bot difficulty">
                {BOT_DIFFICULTIES.map((d) => (
                  <button key={d} aria-pressed={p.difficulty === d} onClick={() => p.onDifficulty(d)}>
                    {DIFFICULTY_LABELS[d]}
                  </button>
                ))}
              </div>
              <button className="go big" onClick={p.onStart}>
                Fight
              </button>
            </div>
          )}

          {p.mode === "online" && (
            <Lobby champion={p.champion} online={p.online} difficulty={p.difficulty} onDifficulty={p.onDifficulty} difficultyLabels={DIFFICULTY_LABELS} />
          )}

          {p.mode === "training" && (
            <div className="playbar-row">
              <p className="playbar-note">Dummy, damage meter and balance sliders</p>
              <button className="go big" onClick={p.onStart}>
                To the range
              </button>
            </div>
          )}
        </section>
      </main>

      {help && <HowToPlay onClose={() => setHelp(false)} />}
    </div>
  );
}
