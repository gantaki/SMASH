import { useLayoutEffect, useRef, useState } from "react";
import { ABILITY_SLOTS, ARENA_IDS, BOT_DIFFICULTIES, arenas, getChampion, playableChampions, rules, type Ability, type AbilitySlot, type ArenaId, type BotDifficulty, type ChampionId } from "@smash/content";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { ABILITY_ART, MODE_ART, PORTRAITS, TILES } from "./art.ts";
import { HowToPlay } from "./HowToPlay.tsx";
import { ABILITY_ICONS, CHAMPION_EMBLEMS, EX_KEY_LABEL, KEY_LABELS } from "./icons.ts";
import { Lobby } from "./Lobby.tsx";
import { RichText } from "./RichText.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

export type PlayMode = "duel" | "duel2" | "online" | "training";

const MODES: readonly { id: PlayMode; label: string }[] = [
  { id: "duel", label: "Vs bot" },
  { id: "duel2", label: "2v2" },
  { id: "online", label: "Online" },
  { id: "training", label: "Training" },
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
  /** The tile looked at is the slot's EX version. */
  const [ex, setEx] = useState(false);
  const pick = (s: AbilitySlot, isEx = false) => {
    setSlot(s);
    setEx(isEx);
  };
  const [help, setHelp] = useState(false);
  const c = getChampion(p.champion);
  const prev = usePrevious(p.champion);
  const base = c.abilities[slot] ?? c.abilities.primary;
  const shown = ex && base?.ex ? base.ex : base;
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
                  return a ? (
                    <div className={`kit-slot ${s}`} key={s}>
                      <button
                        className="tile"
                        aria-pressed={a === shown}
                        aria-label={`${a.name}, ${KEY_LABELS[s]}`}
                        style={{ "--c": a.color } as React.CSSProperties}
                        onPointerEnter={() => pick(s)}
                        onFocus={() => pick(s)}
                        onClick={() => pick(s)}
                      >
                        <AbilityIcon icon={a.icon} />
                      </button>
                      <kbd>{KEY_LABELS[s]}</kbd>
                    </div>
                  ) : null;
                })}
                {/* The EX versions, after the six buttons: the same button with Shift held, for energy. */}
                {ABILITY_SLOTS.map((s) => {
                  const e = c.abilities[s]?.ex;
                  return e ? (
                    <div className="kit-slot ex" key={`${s}-ex`}>
                      <button
                        className="tile"
                        aria-pressed={e === shown}
                        aria-label={`${e.name}, ${EX_KEY_LABEL} + ${KEY_LABELS[s]}`}
                        style={{ "--c": e.color } as React.CSSProperties}
                        onPointerEnter={() => pick(s, true)}
                        onFocus={() => pick(s, true)}
                        onClick={() => pick(s, true)}
                      >
                        <AbilityIcon icon={e.icon} />
                      </button>
                      <kbd>
                        {EX_KEY_LABEL} + {KEY_LABELS[s]}
                      </kbd>
                    </div>
                  ) : null;
                })}
              </div>
              {/* A fixed four lines high, whatever the ability: the panel above does not jump as the pointer moves along the row. */}
              {shown && (
                <p className="kit-info">
                  <b>{shown.name}</b>
                  {abilityCost(shown) && <span className="cost"> · {abilityCost(shown)}</span>} — <RichText text={shown.description} />
                </p>
              )}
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
          <div className="levels arenas" role="group" aria-label="Arena">
            {ARENA_IDS.map((id) => (
              <button key={id} aria-pressed={p.arena === id} title={arenas[id].description} onClick={() => p.onArena(id)}>
                {arenas[id].name}
              </button>
            ))}
          </div>

          {(p.mode === "duel" || p.mode === "duel2") && (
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

          {p.mode === "online" && <Lobby champion={p.champion} online={p.online} />}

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
