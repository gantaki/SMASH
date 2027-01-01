import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ABILITY_SLOTS, hasTitle, masteryLevel, rules, getChampion, isChampionId, playableChampions, type AbilitySlot, type ArenaId, type BotDifficulty, type Champion, type ChampionId } from "@smash/content";
import { RANDOM_PICK } from "@smash/protocol";
import { account } from "../account/account.ts";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { abilityDescription, championBlurb, championRole, keyLabel } from "../i18n/content.ts";
import { t } from "../i18n/t.ts";
import { worksWithNames } from "./abilityText.ts";
import { ABILITY_ART, LOGO, MODE_ART, PORTRAITS, TILES } from "./art.ts";
import type { ChatLine } from "./chatLog.ts";
import { ABILITY_ICONS, CHAMPION_EMBLEMS, EX_KEY_LABEL } from "./icons.ts";
import { KitSheet } from "./KitSheet.tsx";
import { Lobby } from "./Lobby.tsx";
import { MastersButton, MastersPanel } from "./Masters.tsx";
import { MasteryRing } from "./Mastery.tsx";
import { ArenaChip, ArenaChooser, RandomChampTile, SizeSeg, difficultyLabels, sizeLabel } from "./menuParts.tsx";
import type { MenuPrefs } from "./menuPrefs.ts";
import { BackButton, Practice } from "./Practice.tsx";
import { ProfileButton, ProfilePanel } from "./Profile.tsx";
import { RichText } from "./RichText.tsx";
import { RoomLobby } from "./RoomLobby.tsx";
import { playbooks, type HeroRole } from "./playbooks.ts";
import { Rooms } from "./Rooms.tsx";
import { SettingsButton, SettingsPanel } from "./Settings.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

/** Which of the menu's sheets is open: none (the play bar), Practice, or the rooms (the list, or the room one is in). */
export type MenuView = "home" | "practice" | "rooms";

export { difficultyLabels };
/** How long the outgoing portrait stays mounted to fade out; matches `portrait-out` in styles.css. */
const PORTRAIT_FADE_MS = 220;

interface Props {
  /** The champion shown (and played, unless the pick is random): the demo fight's, the last one picked. */
  champion: ChampionId;
  /** The random pick is on: the menu shows a question mark, and the champion is drawn when the match starts. */
  random: boolean;
  view: MenuView;
  prefs: MenuPrefs;
  difficulty: BotDifficulty;
  arena: ArenaId;
  online: OnlineRoomHandle;
  audio: AudioEngine;
  /** The room's chat, while in a room. */
  chat: readonly ChatLine[];
  onChampion(id: string): void;
  onView(view: MenuView): void;
  onPrefs(change: Partial<MenuPrefs>): void;
  onDifficulty(d: BotDifficulty): void;
  onArena(id: ArenaId): void;
  onRoomChat(text: string): void;
  onStart(): void;
  onTry(): void;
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

/**
 * Tab shows and hides the kit in full (KitSheet), Esc hides it. Tab stays the page's own in a field, in a dialog and for
 * whoever moves about by keyboard: Shift+Tab starts that, and it lasts until the pointer is pressed again.
 */
function useKitKey(on: boolean, open: boolean, set: (open: boolean) => void): void {
  const byKeyboard = useRef(false);
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open && !e.defaultPrevented) return set(false);
      if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.shiftKey) byKeyboard.current = true;
      if (byKeyboard.current || document.activeElement?.closest("input, textarea, select") || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      if (!e.repeat) set(!open);
    };
    const onPointer = () => (byKeyboard.current = false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [on, open, set]);
}

/** Drawn icon when the pack has one, the line icon otherwise. */
export function AbilityIcon({ icon }: { icon: string }) {
  const art = ABILITY_ART[icon];
  return art ? <img src={art} alt="" draggable={false} /> : <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ABILITY_ICONS[icon] ?? "" }} />;
}

/** What was shown before (a champion, or the random pick), for as long as its portrait takes to fade out. */
function usePrevious<T extends string>(id: T): T | null {
  const [prev, setPrev] = useState<T | null>(null);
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
  const labels: Record<HeroRole, string> = { melee: t("Melee"), ranged: t("Ranged"), support: t("Support") };
  const canTry = p.view === "home" && !p.online.lobby?.queue && !p.online.lobby?.room && !p.online.code && !p.online.activeMatch;
  const [combos, setCombos] = useState(false);
  const kit = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<AbilitySlot>("primary");
  // As in a fight: with Shift held, a button that has an EX version shows that version.
  const shift = useShiftHeld();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Back from signing in, the profile opens to say how it went.
  const [profileOpen, setProfileOpen] = useState(() => account?.outcome != null);
  const [mastersOpen, setMastersOpen] = useState(false);
  const modal = settingsOpen || profileOpen || mastersOpen;
  // A sheet over the stage: the portrait steps aside for it.
  const sheet = p.view === "rooms";
  // The kit in full, over the portrait (Tab).
  const [kitOpen, setKitOpen] = useState(false);
  const canKit = !sheet && !modal && !p.random;
  useKitKey(canKit, kitOpen, setKitOpen);
  const c = getChampion(p.champion);
  const book = p.champion === "dummy" ? undefined : playbooks[p.champion];
  const showCombos = !!book && combos;
  // Opening a move from a pair transfers keyboard focus to the same tile in the full kit.
  const inspect = useRef(false);
  useLayoutEffect(() => {
    if (!inspect.current) return;
    inspect.current = false;
    kit.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }, [showCombos]);
  // The player's mastery of each champion (ADR 0070): shown once the server has said.
  const mastery = p.online.lobby?.mastery?.xp ?? null;
  const titled = (id: ChampionId) => !!mastery && hasTitle(masteryLevel(mastery[id] ?? 0).level);
  const showing = p.random ? RANDOM_PICK : c.id;
  const prev = usePrevious(showing);
  const base = c.abilities[slot] ?? c.abilities.primary;
  const shown = shift && base?.ex ? base.ex : base;
  const cooldown = shown?.exCooldown ?? shown?.cooldown ?? 0;
  const portrait = p.random ? undefined : PORTRAITS[c.id];
  const leaving = prev && prev !== RANDOM_PICK ? PORTRAITS[prev] : undefined;

  function inspectMove(s: AbilitySlot) {
    inspect.current = true;
    setSlot(s);
    setCombos(false);
  }

  return (
    <div className="menu" style={{ "--c": p.random ? "var(--gold)" : c.color } as React.CSSProperties}>
      <header className="menu-top" inert={modal}>
        <img className="logo" src={LOGO} alt="SMASH" draggable={false} />
        <div className="menu-tools">
          {/* The corner: everyone's mastery, the profile, the sound and the settings, icons alone (their names are in their tooltips). */}
          {account && p.online.lobby && <MastersButton onClick={() => setMastersOpen(true)} />}
          {account && <ProfileButton onClick={() => setProfileOpen(true)} />}
          <SoundToggle audio={p.audio} bare />
          <SettingsButton bare onClick={() => setSettingsOpen(true)} />
        </div>
      </header>

      {leaving && !sheet && <img key={`out-${prev}`} className="portrait out" src={leaving} alt="" draggable={false} />}
      {portrait && !sheet && <img key={c.id} className="portrait" src={portrait} alt="" draggable={false} />}

      <main className="menu-main" inert={modal}>
        <section className="hero" aria-label={t("Champion")}>
          <div className="champs" role="group" aria-label={t("Champion roles")}>
            {(["melee", "ranged", "support"] as const).map(group => (
              <div className={`roster-group ${group}`} key={group} role="group" aria-label={labels[group]}>
                <h2>{labels[group]}</h2>
                {playableChampions.map(ch => {
                  if (!isChampionId(ch.id) || ch.id === "dummy" || playbooks[ch.id].group !== group) return null;
                  const tile = TILES[ch.id];
                  return (
                    <button key={ch.id} className="champ" aria-pressed={!p.random && ch.id === p.champion} style={{ "--c": ch.color } as React.CSSProperties} onClick={() => p.onChampion(ch.id)}>
                      <span className="champ-face">
                        {tile ? (
                          <img src={tile} alt="" draggable={false} />
                        ) : (
                          <svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: CHAMPION_EMBLEMS[ch.id] ?? "" }} />
                        )}
                      </span>
                      {titled(ch.id) ? <span className="title-earned">{ch.name}</span> : ch.name}
                    </button>
                  );
                })}
              </div>
            ))}
            <RandomChampTile pressed={p.random} onPick={() => p.onChampion(RANDOM_PICK)} />
          </div>

          {/* Keyed by the pick: the block replays its entrance when the pick changes. With the random pick on, the last
              champion's block stays underneath, unseen: it holds the height, so the tiles above do not move. */}
          <div className="hero-pick" key={showing}>
            {p.random && (
              <div className="hero-info">
                <div>
                  <div className="eyebrow">{t("Random pick")}</div>
                  <h1 className="hero-name">{t("Random")}</h1>
                </div>
                <p className="hero-blurb">{t("Drawn at match start.")}</p>
              </div>
            )}
            <div className="hero-info" inert={p.random} aria-hidden={p.random}>
              <div className="hero-head">
                <div className={titled(p.champion) ? "eyebrow title-earned" : "eyebrow"}>
                  {mastery && <MasteryRing champion={p.champion} xp={mastery[p.champion] ?? 0} />}
                  <span>{book ? t(book.epithet) : championRole(c)}</span>
                </div>
                <h1 className="hero-name">{c.name}</h1>
                {/* Always there, so its line keeps its height whatever is picked (the tiles above must not move). */}
                <button className="kit-more" disabled={!canKit} aria-expanded={kitOpen && canKit} aria-controls="kit-sheet" title={t("Abilities in detail")} onClick={() => setKitOpen(!kitOpen)}>
                  {t("Details")} <kbd>Tab</kbd>
                </button>
                {book && (
                  <div className="hero-actions">
                    {canTry && <button className="try-hero" onClick={p.onTry} title={t("Try in training range")}>{t("Try")}</button>}
                    <button className="combo-toggle" aria-expanded={showCombos} aria-controls="hero-combos" onClick={() => setCombos(!combos)}>
                      {showCombos ? t("Skills") : t("Combos")} <span aria-hidden="true">{showCombos ? "←" : "→"}</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="hero-details">
                <div className="hero-skills" inert={showCombos} aria-hidden={showCombos}>
                  <p className="hero-blurb">{championBlurb(c)}</p>

                  <div className="kit" ref={kit}>
                    <div className="kit-row">
                      {ABILITY_SLOTS.map((s) => {
                        const a = c.abilities[s];
                        if (!a) return null;
                        // The version on the button right now: its EX with Shift held.
                        const v = shift && a.ex ? a.ex : a;
                        const price = v.energyCost ?? 0;
                        const cost = price ? t("{{n}} energy", { n: price }) : undefined;
                        const state = a.ex ? (shift ? " has-ex ex-on" : " has-ex") : "";
                        return (
                          <div className={`kit-slot ${s}${state}`} key={s}>
                            {price > 0 && <EnergyCost price={price} />}
                            <button
                              title={cost}
                              aria-description={cost}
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
                    {/* Reserve four lines for the description. Narrow screens can wrap to more. */}
                    {shown && (
                      <p className="kit-info">
                        <b>{shown.name}</b>
                        {cooldown >= 1 && <span className="skill-time" title={t("{{n}} s cooldown", { n: cooldown })} role="img" aria-label={t("{{n}} s cooldown", { n: cooldown })}>
                          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M8 3.5V8l3 2" /></svg>
                          {t("{{n}} s", { n: cooldown })}
                        </span>}
                        {" — "}<RichText text={abilityDescription(shown)} tips />
                      </p>
                    )}
                    {/* Two quiet lines under it, kept even when they are empty (the panel must not jump): a button's plain
                        version says that it has another one, and a button says what it works with (R and the buttons that
                        do something with what it puts on the field: content's links.ts). */}
                    <p className="kit-alt">
                      <span>
                        {shown && shown === base && base.ex && (
                          <>
                            {t("Hold {{key}} for EX:", { key: EX_KEY_LABEL })} <b>{base.ex.name}</b>.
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
                {book && (
                  <div id="hero-combos" className="hero-combos" inert={!showCombos} aria-hidden={!showCombos}>
                    <p className="combo-limit"><b>{t("Weakness")}</b> {t(book.weakness)}</p>
                    <Combo champion={c} onInspect={inspectMove} first={book.pair[0]} second={book.pair[1]} text={book.pair[2]} />
                    <Combo champion={c} onInspect={inspectMove} first="companion" second={book.advanced[0]} third={book.advanced[1]} text={book.advanced[2]} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <PlayArea {...p} />
      </main>

      {kitOpen && canKit && <KitSheet champion={c} onClose={() => setKitOpen(false)} />}

      {profileOpen && account && <ProfilePanel account={account} mastery={mastery} name={p.online.lobby?.name ?? p.online.me.name} busy={!!p.online.lobby?.room || !!p.online.lobby?.queue} onClose={() => setProfileOpen(false)} />}
      {mastersOpen && p.online.lobby && <MastersPanel lobby={p.online.lobby} onClose={() => setMastersOpen(false)} />}
      {settingsOpen && <SettingsPanel online={p.online} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

/** The arena's cost plates, always filled here because the menu has no live energy pool. */
function EnergyCost({ price }: { price: number }) {
  const count = Math.max(1, Math.round(price / rules.energy.commandCost));
  return (
    <span className="cost paid" aria-hidden="true" style={{ "--n": count } as React.CSSProperties}>
      {Array.from({ length: count }, (_, i) => <span key={i} className="blk"><i className="f" /></span>)}
    </span>
  );
}

function Combo({ champion, first, second, third, text, onInspect }: {
  champion: Champion;
  first: AbilitySlot;
  second: AbilitySlot;
  third?: AbilitySlot;
  text: string;
  onInspect(slot: AbilitySlot): void;
}) {
  function move(slot: AbilitySlot) {
    const skill = champion.abilities[slot]!;
    const key = keyLabel(slot);
    return (
      <button className="combo-move" aria-label={t("View {{skill}} ({{key}})", { skill: skill.name, key })} title={skill.name} onClick={() => onInspect(slot)}>
        <span className="tile"><AbilityIcon icon={skill.icon} /></span>
        <kbd>{key}</kbd>
      </button>
    );
  }
  return (
    <div className={third ? "combo-row triple" : "combo-row"}>
      {move(first)}
      <span className="combo-arrow" aria-hidden="true">→</span>
      {move(second)}
      {third && <><span className="combo-arrow" aria-hidden="true">→</span>{move(third)}</>}
      <span className="combo-copy">{t(text)}</span>
    </div>
  );
}

/** Ticks while `on`: the time now, performance.now() (ms), every `ms`. */
function useNow(on: boolean, ms = 1000): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!on) return;
    setNow(performance.now());
    const id = window.setInterval(() => setNow(performance.now()), ms);
    return () => window.clearInterval(id);
  }, [on, ms]);
  return now;
}

/** 0:42, 12:05. */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The bottom centre (docs/GAME_DESIGN.md §2 "Modes", ART_STYLE §7): the lobby's numbers, the quick match's plate (its
 * format, its arenas, the big button, or the search under way), and the two doors, Rooms and Practice. A door opens
 * its sheet: Practice in the bar's place (the doors gone with it: its arrow leads back), the rooms over the stage.
 */
function PlayArea(p: Props) {
  const lobby = p.online.lobby;
  const [choosing, setChoosing] = useState(false);
  const searching = lobby?.queue ?? null;
  const now = useNow(searching !== null);
  const room = lobby?.room ?? null;
  const roomOpen = p.view === "rooms";
  const waiting = p.online.status === "waiting";

  // The tab says how long the search has run, for a player who went to another tab meanwhile.
  useEffect(() => {
    if (!searching) return;
    const was = document.title;
    document.title = `(${clock(now - searching.since)}) ${was.replace(/^\(\d+:\d\d\) /, "")}`;
    return () => {
      document.title = was;
    };
  }, [searching, now]);

  // Esc closes an open sheet (not the room one is in: that is left with its own button, a server room's or the P2P
  // sheet's Close, so that a player is never still in a room, ready, behind another sheet).
  const inRoom = room !== null || (!lobby && p.online.code !== null);
  useEffect(() => {
    if (p.view === "home" || (roomOpen && inRoom)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) p.onView("home");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.view, roomOpen, inRoom, p.onView]);

  if (roomOpen) {
    if (!lobby) {
      // The P2P rooms (?p2p=1): their own small lobby, two players.
      return (
        <section className="sheet p2p-rooms" aria-label={t("Rooms")}>
          <div className="sheet-head">
            <div className="row">
              <BackButton
                onClick={() => {
                  p.online.leaveRoom();
                  p.onView("home");
                }}
              />
              <h2>{t("Rooms")}</h2>
            </div>
          </div>
          <Lobby champion={p.random ? RANDOM_PICK : p.champion} online={p.online} difficulty={p.difficulty} onDifficulty={p.onDifficulty} difficultyLabels={difficultyLabels()} />
        </section>
      );
    }
    if (room && room.visibility !== "matched") {
      return (
        <RoomLobby
          lobby={lobby}
          room={room}
          error={p.online.error}
          chat={p.chat}
          onSend={p.onRoomChat}
          onReady={(ready) => p.online.setReady(ready)}
          onLeave={() => p.online.leaveRoom()}
        />
      );
    }
    return <Rooms lobby={lobby} error={p.online.error} waiting={waiting} onClose={() => p.onView("home")} />;
  }

  const stats = lobby?.stats ?? null;
  const searchingCount = stats?.searching[searching?.size ?? p.prefs.quickSize] ?? 0;

  return (
    <section className="playbar" aria-label={t("Game mode")}>
      {/* A match this browser left without leaving it (a tab closed, ADR 0055): the server still holds the seat. */}
      {p.online.returnSeat && !p.online.code && (
        <div className="return-match">
          <span>{t("Your match in room {{code}} is waiting for you", { code: p.online.returnSeat.code })}</span>
          <button className="go" onClick={() => p.online.returnToMatch()}>
            {t("Return to the match")}
          </button>
        </div>
      )}

      {p.view === "practice" ? (
        <Practice
          kind={p.prefs.practiceKind}
          size={p.prefs.practiceSize}
          difficulty={p.difficulty}
          arena={p.arena}
          onKind={(practiceKind) => p.onPrefs({ practiceKind })}
          onSize={(practiceSize) => p.onPrefs({ practiceSize })}
          onDifficulty={p.onDifficulty}
          onArena={p.onArena}
          onStart={p.onStart}
          onClose={() => p.onView("home")}
        />
      ) : (
        <>
          <div className="status-line" aria-live="polite">
            {!lobby ? (
              <span>{t("Direct rooms: no quick match")}</span>
            ) : lobby.up && stats ? (
              <>
                <span>
                  <i className="dot on" />
                  {t("{{count}} online", { count: stats.online })}
                </span>
                {!searching && <span>{sizeLabel(p.prefs.quickSize)} · {t("{{count}} searching", { count: searchingCount })}</span>}
              </>
            ) : (
              <span>
                <i className="dot" />
                {lobby.down ? t("Server offline: trying again") : t("Connecting to the server…")}
              </span>
            )}
          </div>

          <div className={searching ? "qplate searching" : "qplate"}>
            {searching ? (
              <>
                <div className="search-head">
                  <span className="search-spin" aria-hidden="true" />
                  <span>
                    <b>{t("Searching")}</b> · {sizeLabel(searching.size)}
                  </span>
                  <span className="search-time">{clock(now - searching.since)}</span>
                </div>
                <p className="search-note">{searchingCount > 1 ? t("{{count}} searching", { count: searchingCount }) : t("Waiting for players…")}</p>
                <button className="ghost" onClick={() => lobby?.cancelSearch()}>
                  {t("Cancel")}
                </button>
              </>
            ) : (
              <>
                <div className="qrow">
                  <SizeSeg value={p.prefs.quickSize} onChange={(quickSize) => p.onPrefs({ quickSize })} />
                  <ArenaChip pool={p.prefs.quickArenas} disabled={!lobby} onClick={() => setChoosing(true)} />
                </div>
                <button
                  className="go hero"
                  disabled={!lobby || (lobby.down && !lobby.up)}
                  title={!lobby ? t("The quick match needs the game server") : undefined}
                  onClick={() => lobby?.findMatch(p.prefs.quickSize, p.prefs.quickArenas)}
                >
                  {t("Quick match")}
                </button>
                {p.online.error && !room && <p className="keys warn">{t(p.online.error.text, p.online.error.vars)}</p>}
              </>
            )}
          </div>
        </>
      )}

      {/* The doors lead out of the play bar: with Practice open in its place they are gone, and its arrow leads back. */}
      {p.view === "home" && (
        <div className="doors">
          <button className="door" disabled={searching !== null} onClick={() => p.onView("rooms")}>
            <img src={MODE_ART.rooms} alt="" draggable={false} />
            <span>
              <b>{t("Rooms")}</b>
              <small>{lobby?.up && stats?.rooms ? t("{{count}} open", { count: stats.rooms }) : t("Create or join")}</small>
            </span>
            <Chevron />
          </button>
          <button className="door" disabled={searching !== null} onClick={() => p.onView("practice")}>
            <img src={MODE_ART.practice} alt="" draggable={false} />
            <span>
              <b>{t("Practice")}</b>
              <small>{t("Bots · Range")}</small>
            </span>
            <Chevron />
          </button>
        </div>
      )}

      {choosing && <ArenaChooser many selected={p.prefs.quickArenas} onChange={(quickArenas) => p.onPrefs({ quickArenas })} onClose={() => setChoosing(false)} />}
    </section>
  );
}

function Chevron() {
  return (
    <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4 2l4 4-4 4" />
    </svg>
  );
}
