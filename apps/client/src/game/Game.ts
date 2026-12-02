// One running match on the client: fixed-tick sim loop, input, and the view. Used for duels vs a bot,
// 2v2 with bots, online rooms (a duel, or both players against two bots), the training range and the bot-vs-bot
// demo behind the menu.

import { getChampion, type AbilitySlot, type ArenaId, type BotDifficulty, type ChampionId, type Tuning } from "@smash/content";
import {
  TICK_DT,
  championOfSlot,
  champions,
  createMatch,
  createTickClock,
  emptyInput,
  step,
  summarizeMatch,
  summarizeRounds,
  trainingCommand,
  type MatchState,
  type PlayerInput,
  type SimEvent,
  type SummaryRow,
  type TrainingCommand,
  teamOfSlot,
} from "@smash/sim";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import { MUSIC_IDS, MUSIC_MIX } from "../audio/manifest.ts";
import type { VoiceDirector } from "../audio/voice/VoiceDirector.ts";
import type { P2PRoom } from "../net/p2p.ts";
import type { OnlineMode } from "@smash/protocol";
import { GuestSession, HOST_SLOT, HostSession, guestSlotOf, isKillCamPacket } from "../net/reconcile.ts";
import { ReplayRecorder, type Replay } from "../net/replay.ts";
import { Hud } from "./Hud.ts";
import { killCamDuration, planKillCam, type KillCam } from "./killcam.ts";
import { GameView } from "./render/GameView.ts";
import { DEFAULT_FEEL, DeathSlowMo, type ViewFeel } from "./render/feel.ts";
import { applyKitPatch, type KitPatch } from "./kitTuning.ts";
import { LOADED_RESEND_S, MATCH_LOAD_MAX_S, MATCH_LOAD_MIN_S, PEER_LOAD_WAIT_S, lineupOf, type Lineup } from "./matchLoading.ts";

/** "duel2": 2v2, the player with a bot ally against two bots. */
export type GameMode = "duel" | "duel2" | "training" | "demo" | "online";

export interface OnlineGameOptions {
  role: "host" | "guest";
  seed: number;
  hostChampion: ChampionId;
  guestChampion: ChampionId;
  arena: ArenaId;
  /** A duel when left out; "coop": host and guest together against `bots`. */
  mode?: OnlineMode;
  bots?: readonly ChampionId[];
  difficulty?: BotDifficulty;
  room: P2PRoom;
  onOpponentLeft?: () => void;
}

export interface TrainingStats {
  /** Damage per second to the opponent (the dummy or a sparring bot) over the last few seconds. */
  dps: number;
  lastHit: number;
  total: number;
  /** Damage the player has taken in this training match (a sparring bot hits back). */
  taken: number;
  dummyMoves: boolean;
  suddenDeath: boolean;
  /** The mechanics lab layout is on. */
  lab: boolean;
  /** Buttons with no cooldown, and an energy bar always full. */
  freeCooldowns: boolean;
  freeEnergy: boolean;
}

/** The match score as the end screen shows it (GAME_DESIGN §2 "Match score"). */
export interface MatchSummary {
  rows: SummaryRow[];
  /** Who won each round, in order (a team, or -1 for a replayed round). */
  rounds: (0 | 1 | -1)[];
  /** The same table for each round alone, in the order of `rounds`. */
  roundRows: SummaryRow[][];
  viewerSlot: number;
  viewerTeam: 0 | 1;
}

export interface GameOptions {
  mode: GameMode;
  champion: string;
  opponent: string;
  /** 2v2 only: the bot on the player's side, and the second opponent. */
  ally?: string;
  opponent2?: string;
  difficulty: BotDifficulty;
  /** Training only: a bot to spar with in place of the dummy, and how well it plays. */
  sparring?: { champion: string; difficulty: BotDifficulty };
  /** Training only: the kit table's changed numbers (kitTuning.ts). Every other match plays the kits as loaded. */
  kit?: KitPatch;
  /** Which arena offline matches are played on (online: the host's pick, in `online`). */
  arena: ArenaId;
  canvas: HTMLCanvasElement;
  overlay: HTMLElement;
  hud: HTMLElement;
  audio: AudioEngine;
  /** The champions' voice lines; shared with the menu, so that a match starting cuts the menu's line. */
  voice: VoiceDirector;
  online?: OnlineGameOptions;
  /** `summary`: the match score, one row a champion, and which one is the viewer's. */
  onMatchEnd?: (won: boolean, score: [number, number], summary: MatchSummary) => void;
  onPause?: (paused: boolean) => void;
  onTrainingStats?: (s: TrainingStats) => void;
  /**
   * The loading screen before the fight (ADR 0028; not behind the menu): how much has loaded, 0..1, and that the
   * fight has started. Until then the match is drawn but does not run, and takes no input.
   */
  onLoadProgress?: (share: number) => void;
  onBegin?: () => void;
}

const KEY_SLOTS: Record<string, AbilitySlot> = { Space: "mobility", KeyQ: "q", KeyE: "e", KeyR: "companion", KeyX: "ultimate" };
const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const TRAINING_KEYS: Record<string, TrainingCommand> = {
  Digit1: { t: "toggleFreeCooldowns" },
  Digit2: { t: "toggleFreeEnergy" },
  Digit3: { t: "toggleDummyMove" },
  Digit4: { t: "toggleSuddenDeath" },
  Digit5: { t: "resetArena" },
  Digit6: { t: "toggleLab" },
};
const DPS_WINDOW = 4;
/** Body class while the kill cam plays: hides the HUD and shows letterbox bars (styles.css). */
const KILLCAM_CLASS = "killcam";
/** Mouse buttons in PointerEvent.buttons. */
const LMB_BIT = 1;
const RMB_BIT = 2;
const MMB_BIT = 4;
/** PointerEvent.button (0 left, 1 middle, 2 right) to its bit in PointerEvent.buttons. */
const BUTTON_BITS = [LMB_BIT, MMB_BIT, RMB_BIT];
/** Online: the host holds the match this much longer than the kill cam lasts, so the guest's replay is over too. */
const HOLD_MARGIN = 0.3;
/** Online guest: how long to wait for the kill cam replay before showing the round's end without it. */
const HELD_EVENTS_TIMEOUT = 0.6;

/** Input types that take typed text; a slider or a checkbox with focus must not swallow the game's keys. */
const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "url", "tel", "password", "number"]);
const isTextField = (t: EventTarget | null): boolean =>
  (t instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(t.type)) ||
  t instanceof HTMLTextAreaElement ||
  (t instanceof HTMLElement && t.isContentEditable);

export class Game {
  state: MatchState;
  /** The player slot this client plays (and watches from): 0 offline and for the host, the guest's online. */
  private readonly viewerSlot: number;
  private readonly viewerTeam: 0 | 1;
  private readonly hostSession: HostSession | null = null;
  private readonly guestSession: GuestSession | null = null;
  private readonly view: GameView;
  private readonly hud: Hud | null;
  private readonly clock = createTickClock();
  private readonly keys = new Set<string>();
  /** Presses since the last frame, each with whether the EX modifier (Shift) was down when it was made. */
  private readonly presses: { slot: AbilitySlot; ex: boolean }[] = [];
  /** Shift as the last keyboard or pointer event reported it (for the HUD: the slots that would play their EX version). */
  private exHeld = false;
  private readonly mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  private aim = { x: 0, z: 0 };
  private holdPrimary = false;
  /** PointerEvent.buttons as last seen: presses and releases are the bits that changed (see `onButtons`). */
  private mouseButtons = 0;
  private cancelPressed = false;
  private paused = false;
  private menuOpen = false;
  private raf = 0;
  private last = performance.now();
  private time = 0;
  private disposed = false;
  private readonly hits: { t: number; amount: number }[] = [];
  private totalDamage = 0;
  private taken = 0;
  private lastHit = 0;
  private statsTimer = 0;
  private readonly cleanup: (() => void)[] = [];
  /** Offline: the last moments of the round, for the kill cam replay. Online the host session records them. */
  private readonly recorder = new ReplayRecorder();
  private killcam: KillCam | null = null;
  /** A champion's death slows the whole game for a moment (feel.ts): paces the ticks, never changes them. */
  private readonly deathSlow = new DeathSlowMo();
  /** How the picture answers the fight; the training range's panel changes it, every other match keeps the defaults. */
  private feel: ViewFeel = { ...DEFAULT_FEEL };
  private readonly killcamEnabled: boolean;
  /** Online host: real seconds left before the match held for the kill cam is released. */
  private hostHold = 0;
  /** Online guest: events of the tick that decided a round, kept back for the kill cam replay to show. */
  private held: { events: SimEvent[]; state: MatchState; age: number } | null = null;
  /** The fight has started: before it, the loading screen is up (ADR 0028). The demo behind the menu never waits. */
  private begun: boolean;
  /** Online host: the guest has said it has loaded. */
  private peerLoaded = false;
  private onPeerLoaded: (() => void) | null = null;

  constructor(private readonly opts: GameOptions) {
    const { mode } = opts;
    // Before the match is built (it reads the champions' health): the range's kit changes, or the kits as loaded.
    applyKitPatch(mode === "training" ? (opts.kit ?? {}) : {});
    this.viewerSlot = mode === "online" && opts.online?.role === "guest" ? guestSlotOf(opts.online) : HOST_SLOT;
    this.viewerTeam = teamOfSlot(this.viewerSlot);
    if (mode === "online" && opts.online) {
      if (opts.online.role === "host") {
        this.hostSession = new HostSession(opts.online);
        this.state = this.hostSession.state;
      } else {
        this.guestSession = new GuestSession(opts.online);
        this.state = this.guestSession.state;
      }
    } else {
      const bot = (champion: string) => ({ champion, controller: "bot" as const, difficulty: opts.difficulty });
      this.state = createMatch({
        seed: (Math.random() * 0xffffffff) >>> 0,
        mode: mode === "training" ? "training" : "duel",
        // Slots alternate teams: the player, an opponent, then (2v2) the player's ally and the second opponent.
        players: [
          { champion: opts.champion, controller: mode === "demo" ? "bot" : "human", difficulty: opts.difficulty },
          mode !== "training"
            ? bot(opts.opponent)
            : opts.sparring
              ? { champion: opts.sparring.champion, controller: "bot" as const, difficulty: opts.sparring.difficulty }
              : { champion: "dummy", controller: "dummy" as const },
          ...(mode === "duel2" ? [bot(opts.ally ?? opts.champion), bot(opts.opponent2 ?? opts.opponent)] : []),
        ],
        // The training range opens on the mechanics lab; 6 switches back to the arena's own layout.
        lab: mode === "training",
        arena: opts.arena,
      });
    }
    this.deathSlow.reset(this.state.units);
    this.killcamEnabled = (mode === "duel" || mode === "duel2" || mode === "online") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const me = championOfSlot(this.state, this.viewerSlot);
    const enemy = champions(this.state).find((u) => u.team !== this.viewerTeam)!;
    this.hud = mode === "demo" ? null : new Hud(opts.hud, me, enemy, mode === "training", mode === "online", champions(this.state));
    if (this.hud) this.hud.onEnergyFull = () => opts.audio.play("energy_full");
    // The demo behind the menu is silent: no sounds, no voices.
    this.view = new GameView(
      opts.canvas,
      opts.overlay,
      this.state,
      this.viewerSlot,
      mode === "demo" ? null : opts.audio,
      { message: (text, seconds, big) => this.hud?.message(text, seconds, big) },
      mode === "demo" ? null : opts.voice,
    );
    this.view.orbit = mode === "demo";
    this.aim = { x: me.x, z: me.z + (this.viewerTeam === 0 ? -6 : 6) };
    this.begun = mode === "demo";
    if (mode !== "demo") this.bindInput();
    // Presentation-only randomness: which battle track plays never reaches the sim. It starts on the loading screen.
    if (mode !== "demo" && MUSIC_IDS.length > 0) opts.audio.playMusic(MUSIC_IDS[Math.floor(Math.random() * MUSIC_IDS.length)]!, this);
    if (mode === "online" && opts.online) this.bindOnline(opts.online);
    this.raf = requestAnimationFrame(this.frame);
    if (!this.begun) void this.load();
  }

  /** Who fights, as the loading screen shows them. */
  get lineup(): Lineup {
    return lineupOf(this.state, this.viewerSlot);
  }

  /**
   * The loading screen (ADR 0028): everything the fight can show is loaded, compiled and uploaded while the match is
   * drawn but held (GameView.prepare), the sounds and voices are decoded, the screen has shown for its minimum, and
   * online both players are done; then the fight starts. Never longer than the maximum: what is left finishes in the
   * fight.
   */
  private async load(): Promise<void> {
    const started = performance.now();
    const sleep = (s: number) => new Promise<void>((r) => window.setTimeout(r, s * 1000));
    let view = 0;
    const work = Promise.all([
      this.view.prepare((share) => {
        view = share;
        if (!this.disposed) this.opts.onLoadProgress?.(view * 0.9);
      }),
      this.opts.audio.settled(),
    ]).then(() => !this.disposed && this.opts.onLoadProgress?.(1));
    await Promise.race([work, sleep(MATCH_LOAD_MAX_S)]);
    const waited = (performance.now() - started) / 1000;
    if (waited < MATCH_LOAD_MIN_S) await sleep(MATCH_LOAD_MIN_S - waited);
    if (this.disposed || this.begun) return;
    const online = this.opts.online;
    if (this.opts.mode !== "online" || !online) return this.begin();
    if (online.role === "host") {
      // Both have loaded, or the guest is taking too long: the fight starts for both.
      if (!this.peerLoaded) await Promise.race([new Promise<void>((r) => (this.onPeerLoaded = r)), sleep(PEER_LOAD_WAIT_S)]);
      this.onPeerLoaded = null;
      if (this.disposed) return;
      online.room.sendControl({ t: "go" });
      return this.begin();
    }
    // The guest waits for the host's word (or its first snapshot), saying again now and then that it is ready.
    while (!this.begun && !this.disposed) {
      online.room.sendControl({ t: "loaded" });
      await sleep(LOADED_RESEND_S);
    }
  }

  /** The fight starts: the sim runs, input counts, the champions speak. */
  private begin(): void {
    if (this.begun || this.disposed) return;
    this.begun = true;
    const { mode } = this.opts;
    this.view.begin();
    if (mode === "duel" || mode === "duel2" || mode === "online") this.hud?.message("Round 1", 1.1, true);
    if (mode === "training") this.hud?.message("Training: 1–6 are the range commands; 6 switches between the mechanics lab and the arena", 2.5);
    this.opts.onBegin?.();
    // The player looked away while it loaded: an offline match starts paused, as it would have on the blur.
    if (mode !== "online" && !document.hasFocus()) this.setPaused(true);
  }

  private bindOnline(online: OnlineGameOptions): void {
    const { room, onOpponentLeft } = online;
    if (this.hostSession) {
      this.cleanup.push(
        room.onInput((inp) => {
          // A guest sends no input before the fight starts: one that does is an older client already playing, which
          // never says "loaded". Waiting for it would only hold both.
          if (!this.begun) this.peerReady();
          this.hostSession!.pushGuestInput(inp);
        }),
      );
    } else if (this.guestSession) {
      this.cleanup.push(
        room.onSnap((snap) => {
          // The host is playing: the fight has started (a host that never says "go" starts it this way too).
          this.begin();
          const before = this.state;
          const res = this.guestSession!.applySnapshot(snap);
          if (!res) return;
          this.state = this.guestSession!.state;
          this.deathSlow.observe(this.state.units);
          this.view.correct(before, this.state);
          this.track(res.events, res.authState);
          if (this.killcamEnabled && res.events.some((e) => e.t === "roundEnd")) {
            // The tick that decides a round is shown by the kill cam replay, which the host sends next.
            // (If the replay is already playing, it shows these events itself.)
            if (!this.killcam) this.held = { events: res.events, state: res.authState, age: 0 };
            return;
          }
          if (res.events.some((e) => e.t === "phase" && e.phase !== "roundEnd")) this.endKillcam();
          this.view.handle(res.events, res.authState);
        }),
        room.onKillCam((packet) => {
          if (!isKillCamPacket(packet)) return;
          // The host holds the match while both players watch: stop predicting until it moves again.
          this.guestSession!.freeze(packet.tick);
          this.state = this.guestSession!.state;
          const started = this.killcamEnabled && this.startKillcam(packet);
          if (!started) this.flushHeld();
          this.held = null;
        }),
      );
    }
    this.cleanup.push(
      room.onPeerLeave(() => onOpponentLeft?.()),
      room.onControl((msg) => {
        if (msg.t === "leave") onOpponentLeft?.();
        if (msg.t === "loaded" && this.hostSession) this.peerReady();
        if (msg.t === "go" && this.guestSession) this.begin();
      }),
    );
  }

  /** Host: the guest has loaded (or is playing already). */
  private peerReady(): void {
    this.peerLoaded = true;
    this.onPeerLoaded?.();
  }

  /** Guest: show the round's end right away (no kill cam is coming, or it is switched off). */
  private flushHeld(): void {
    const held = this.held;
    this.held = null;
    if (held) this.view.handle(held.events, held.state);
  }

  setPing(ms: number | null): void {
    this.hud?.setPing(ms);
  }

  private listen<K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void): void {
    target.addEventListener(type, fn as EventListener);
    this.cleanup.push(() => target.removeEventListener(type, fn as EventListener));
  }

  private bindInput(): void {
    const { canvas } = this.opts;
    this.listen(window, "keydown", (e) => {
      // Typing in the chat (or any other field) is not playing; nor is anything pressed on the loading screen.
      if (isTextField(e.target) || !this.begun) return;
      const k = e.code;
      this.exHeld = e.shiftKey;
      if (this.state.phase === "matchEnd") {
        if (k === "KeyM" && !e.repeat) this.opts.audio.setMuted(!this.opts.audio.muted);
        if (k === "KeyN" && !e.repeat) this.opts.audio.setMusicEnabled(!this.opts.audio.musicEnabled);
        return;
      }
      if (k === "Space" || k.startsWith("Arrow")) e.preventDefault();
      // Tab held: the whole kit over the slots (Hud.showKit), not the browser's focus going round the page.
      if (k === "Tab") {
        e.preventDefault();
        this.hud?.showKit(!this.menuOpen);
        return;
      }
      if (MOVE_KEYS.has(k) && !this.menuOpen) this.keys.add(k);
      if (e.repeat) return;
      if (k === "Escape" || k === "KeyP") return this.setPaused(!this.isPaused);
      if (k === "KeyM") return this.opts.audio.setMuted(!this.opts.audio.muted);
      if (k === "KeyN") return this.opts.audio.setMusicEnabled(!this.opts.audio.musicEnabled);
      if (this.menuOpen) return;
      if (k === "KeyC") this.cancelPressed = true;
      if (k === "Space" && this.killcam) return this.endKillcam(true);
      this.keys.add(k);
      const slot = KEY_SLOTS[k];
      if (slot) this.presses.push({ slot, ex: e.shiftKey });
      const cmd = TRAINING_KEYS[k];
      if (cmd) this.command(cmd);
    });
    this.listen(window, "keyup", (e) => {
      this.keys.delete(e.code);
      if (e.code === "Tab") this.hud?.showKit(false);
      this.exHeld = e.shiftKey;
    });
    // Opening the chat lets go of everything held: the keys typed next will not reach the game to release them.
    this.listen(window, "focusin", (e) => {
      if (!isTextField(e.target)) return;
      this.keys.clear();
      this.hud?.showKit(false);
      this.holdPrimary = false;
    });
    // Pointer events are per pointer, not per button: pressing a second button while one is held, or letting go of one
    // while another is still down, comes as a pointermove. So every pointer event goes through `onButtons`, which reads
    // the presses and releases from the change in `buttons`.
    this.listen(window, "pointermove", (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.exHeld = e.shiftKey;
      this.onButtons(e.buttons, e.target === canvas, 0, e.shiftKey);
    });
    // On the window, so a button pressed over the interface is known to be down and dragging it onto the arena is no press.
    // Its own button is always a press, even if the last known `buttons` had it down already: a release outside the
    // window after it lost focus is never seen, and the next click may come without a move to catch up first.
    this.listen(window, "pointerdown", (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.exHeld = e.shiftKey;
      // On the loading screen a button is only remembered as held: still held when the fight starts, it is no press.
      if (!this.begun) {
        this.mouseButtons = e.buttons;
        return;
      }
      this.onButtons(e.buttons, e.target === canvas, BUTTON_BITS[e.button] ?? 0, e.shiftKey);
    });
    this.listen(canvas, "pointerdown", () => this.opts.audio.unlock());
    this.listen(window, "pointerup", (e) => this.onButtons(e.buttons, false));
    // Mouse events do come for every button: no autoscroll on a middle click, chorded or not.
    this.listen(canvas, "mousedown", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    this.listen(window, "contextmenu", (e) => e.preventDefault());
    // The wheel brings the camera close to the viewer's champion, outside the fight only (render/zoomCam.ts).
    // Not passive, so the page does not scroll (and the browser does not pinch-zoom on ctrl+wheel).
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      if (!this.isPaused) this.view.wheel(e.deltaY, e.deltaMode);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    this.cleanup.push(() => canvas.removeEventListener("wheel", onWheel));
    this.listen(window, "blur", () => {
      this.keys.clear();
      this.hud?.showKit(false);
      this.holdPrimary = false;
      if (this.opts.mode !== "online" && this.state.phase !== "matchEnd") this.setPaused(true);
    });
  }

  get isPaused(): boolean {
    return this.opts.mode === "online" ? this.menuOpen : this.paused;
  }

  setPaused(paused: boolean): void {
    if (this.opts.mode === "demo" || !this.begun || this.state.phase === "matchEnd") return;
    if (paused) this.hud?.showKit(false);
    if (this.opts.mode === "online") {
      if (paused === this.menuOpen) return;
      this.menuOpen = paused;
      if (paused) {
        this.holdPrimary = false;
          this.keys.clear();
      }
      this.opts.onPause?.(paused);
      this.dimMusic();
      return;
    }
    if (paused === this.paused) return;
    this.paused = paused;
    this.holdPrimary = false;
    this.keys.clear();
    this.opts.onPause?.(paused);
    this.dimMusic();
  }

  /** Music sits lower in the pause menu and under the kill cam. */
  private dimMusic(): void {
    this.opts.audio.setMusicDim(this.isPaused ? MUSIC_MIX.paused : this.killcam ? MUSIC_MIX.killcam : 1);
  }

  /** Training range commands (cooldowns, energy, dummy, sudden death, tuning). */
  command(cmd: TrainingCommand): void {
    this.view.handle(trainingCommand(this.state, cmd), this.state);
    if (cmd.t === "resetArena") this.view.reset(this.state);
    this.pushStats();
  }

  setTuning(tuning: Partial<Tuning>): void {
    this.command({ t: "setTuning", tuning });
  }

  /**
   * The training range's kit table: numbers the sim reads from content as it goes take effect at once; the health
   * a champion or companion is given when it appears takes effect at the next reset of the arena.
   */
  setKit(kit: KitPatch): void {
    if (this.opts.mode === "training") applyKitPatch(kit);
  }

  /** The training range's panel: how the camera answers the fight (presentation only, never the sim). */
  setFeel(feel: Partial<ViewFeel>): void {
    this.feel = { ...this.feel, ...feel };
    this.view.setFeel(feel);
  }

  private input(): PlayerInput {
    if (this.menuOpen) {
      this.presses.length = 0;
      this.cancelPressed = false;
      return { move: { x: 0, z: 0 }, aim: { ...this.aim }, press: [], holdPrimary: false, cancel: false, ex: [], held: [] };
    }
    const k = this.keys;
    let x = 0;
    let z = 0;
    // The camera looks down -z, so "up" on screen is -z.
    if (k.has("KeyW") || k.has("ArrowUp")) z -= 1;
    if (k.has("KeyS") || k.has("ArrowDown")) z += 1;
    if (k.has("KeyA") || k.has("ArrowLeft")) x -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) x += 1;
    const l = Math.hypot(x, z);
    const cancel = this.cancelPressed;
    this.cancelPressed = false;
    const made = this.presses.splice(0);
    const press = made.map((m) => m.slot);
    // A press made with Shift down asks for the EX version.
    const ex = made.filter((m) => m.ex).map((m) => m.slot);
    return { move: l ? { x: x / l, z: z / l } : { x: 0, z: 0 }, aim: { ...this.aim }, press, holdPrimary: this.holdPrimary, cancel, ex, held: this.heldSlots() };
  }

  /** The slots whose key or mouse button is down now: how long one is held sets how far a charge goes (ChargeSpec). */
  private heldSlots(): AbilitySlot[] {
    const held = new Set<AbilitySlot>();
    for (const [key, slot] of Object.entries(KEY_SLOTS)) if (this.keys.has(key)) held.add(slot);
    if (this.holdPrimary) held.add("primary");
    if (this.mouseButtons & RMB_BIT) held.add("secondary");
    if (this.mouseButtons & MMB_BIT) held.add("companion");
    return [...held];
  }

  /**
   * The mouse buttons now held. A button that has come down is a press (only over the canvas, and not behind the menu);
   * one that has gone up ends its hold, wherever the pointer is. `pressed`: bits known to have just come down.
   */
  private onButtons(buttons: number, overCanvas: boolean, pressed = 0, shift = false): void {
    const down = (buttons & ~this.mouseButtons) | pressed;
    const up = this.mouseButtons & ~buttons;
    this.mouseButtons = buttons;
    if (up & LMB_BIT) this.holdPrimary = false;
    if (!overCanvas || this.menuOpen) return;
    if (down & LMB_BIT) {
      this.holdPrimary = true;
      this.presses.push({ slot: "primary", ex: shift });
    }
    if (down & RMB_BIT) this.presses.push({ slot: "secondary", ex: shift });
    if (down & MMB_BIT) this.presses.push({ slot: "companion", ex: shift });
  }

  private track(events: SimEvent[], auth: MatchState = this.state): void {
    const dummy = championOfSlot(this.state, 1);
    for (const e of events) {
      if (e.t === "matchEnd") {
        this.opts.audio.stopMusic(this);
        this.opts.onMatchEnd?.(e.winner === this.viewerTeam, e.score, { rows: summarizeMatch(auth), rounds: [...auth.stats.rounds], roundRows: summarizeRounds(auth), viewerSlot: this.viewerSlot, viewerTeam: this.viewerTeam });
      }
      if (this.opts.mode === "training" && e.t === "damage" && e.target === dummy.id) {
        this.hits.push({ t: this.time, amount: e.amount + e.absorbed });
        this.totalDamage += e.amount + e.absorbed;
        this.lastHit = e.amount + e.absorbed;
      }
      if (this.opts.mode === "training" && e.t === "damage" && e.target === championOfSlot(this.state, this.viewerSlot).id) this.taken += e.amount + e.absorbed;
    }
  }

  private pushStats(): void {
    if (this.opts.mode !== "training") return;
    while (this.hits.length && this.hits[0]!.t < this.time - DPS_WINDOW) this.hits.shift();
    const sum = this.hits.reduce((s, h) => s + h.amount, 0);
    this.opts.onTrainingStats?.({
      dps: sum / DPS_WINDOW,
      lastHit: this.lastHit,
      total: this.totalDamage,
      taken: this.taken,
      dummyMoves: this.state.training.dummyMoves,
      suddenDeath: this.state.suddenDeath.active,
      lab: this.state.training.lab,
      freeCooldowns: this.state.training.freeCooldowns,
      freeEnergy: this.state.training.freeEnergy,
    });
  }

  // ---------- kill cam ----------

  /** The round was just decided: rewind and replay the final blow from the side, in slow motion. */
  private startKillcam(replay: Replay): boolean {
    const cam = planKillCam(replay);
    if (!cam) return false;
    this.killcam = cam;
    // The deciding tick's own events are not shown now: the replay produces them again at the dramatic moment.
    this.view.clearTransients();
    this.view.setKillShot(cam.shot);
    this.dimMusic();
    document.body.classList.add(KILLCAM_CLASS);
    return true;
  }

  /** Back to the gameplay camera. With `skip`, the rest of the replay is fast-forwarded first. */
  private endKillcam(skip = false): void {
    const cam = this.killcam;
    if (!cam) return;
    if (skip && cam.replaying) {
      this.view.clearTransients();
      this.view.setKillShot(null);
      this.view.handle(cam.finish(), this.state);
      this.view.snapshot(this.state);
    }
    this.killcam = null;
    this.view.setKillShot(null);
    this.dimMusic();
    document.body.classList.remove(KILLCAM_CLASS);
  }

  private frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    let dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    // Held on the loading screen: drawn (the first frames build what the fight shows), never run.
    if (this.paused || !this.begun) dt = 0;
    this.time += dt;
    // Slow motion scales game time; the guest gently matches its sim rate to the host's input buffer. A death slows
    // everything for a moment (on the host and the guest alike, from the same state), unless the kill cam has it.
    this.deathSlow.advance(dt);
    const deathScale = this.opts.mode === "demo" || this.killcam ? 1 : this.deathSlow.scale(this.feel);
    if (!this.killcam && this.opts.mode !== "demo") this.view.setTimeSoundRate(this.deathSlow.soundRate(this.feel));
    const simDt = this.killcam ? dt * this.killcam.timeScale() : (this.guestSession ? dt * this.guestSession.clockScale : dt) * deathScale;

    const aim = this.view.aimAt(this.mouse.x, this.mouse.y);
    if (aim && this.opts.mode !== "demo" && !this.killcam) this.aim = aim;

    const ticks = this.clock.advance(simDt);
    // Key presses are edges: they go into the first tick of the frame only.
    const input = ticks > 0 && this.opts.mode !== "demo" ? this.input() : null;
    for (let i = 0; i < ticks; i++) {
      const cam = this.killcam;
      if (cam?.replaying) {
        this.view.snapshot(cam.state);
        this.view.handle(cam.stepReplay(), cam.state);
        if (!cam.replaying && import.meta.env.DEV && JSON.stringify(cam.state) !== JSON.stringify(this.state)) {
          console.warn("Kill cam replay diverged from the live state: the simulation is not deterministic.");
        }
        continue;
      }
      const tickInput = input && i > 0 ? { ...input, press: [], cancel: false, ex: [] } : input;
      if (this.hostSession) {
        this.view.snapshot(this.state);
        const { events, snapshot, replay } = this.hostSession.stepTick(tickInput ?? emptyInput());
        this.deathSlow.observe(this.state.units);
        this.track(events);
        this.view.denied(events, this.state);
        const room = this.opts.online!.room;
        if (snapshot) room.sendSnap(snapshot);
        if (replay) {
          // Round decided: the guest gets the replay, and the match waits until both have watched it.
          room.sendKillCam(replay);
          this.hostHold = killCamDuration(replay.inputs.length) + HOLD_MARGIN;
          if (this.killcamEnabled && this.startKillcam(replay)) break;
        }
        if (events.some((e) => e.t === "phase" && e.phase !== "roundEnd")) this.endKillcam();
        this.view.handle(events, this.state);
        continue;
      }
      if (this.guestSession) {
        if (this.state.phase === "matchEnd") continue;
        this.view.snapshot(this.state);
        const net = this.guestSession.stepLocal(tickInput ?? emptyInput());
        this.state = this.guestSession.state;
        // A refused press is answered at once from the prediction; the host's report of it comes too late to matter.
        this.view.denied(this.guestSession.localEvents, this.state);
        this.deathSlow.observe(this.state.units);
        if (net) this.opts.online!.room.sendInput(net);
        continue;
      }
      this.view.snapshot(this.state);
      if (this.killcamEnabled && this.state.phase === "fight") this.recorder.record(this.state, [tickInput, null]);
      const events = step(this.state, [tickInput, null]);
      this.deathSlow.observe(this.state.units);
      this.track(events);
      if (!cam) this.view.denied(events, this.state);
      if (cam) {
        cam.advance(TICK_DT);
        if (cam.settled) this.view.normalSoundRate();
        // The next round (or the end screen) takes the camera back.
        if (events.some((e) => e.t === "phase" && e.phase !== "roundEnd")) this.endKillcam();
      } else if (this.killcamEnabled && events.some((e) => e.t === "roundEnd")) {
        const replay = this.recorder.take();
        if (replay && this.startKillcam(replay)) break;
      }
      this.view.handle(events, this.state);
    }
    if (this.opts.mode === "online") {
      // The match is held during the kill cam, so its aftermath (the body flying) runs on the clock, not on ticks.
      const cam = this.killcam;
      if (cam && !cam.replaying) {
        cam.advance(simDt);
        if (cam.settled) this.view.normalSoundRate();
      }
      if (this.hostHold > 0) {
        this.hostHold -= dt;
        if (this.hostHold <= 0) this.hostSession?.release();
      }
      if (this.held && (this.held.age += dt) > HELD_EVENTS_TIMEOUT) this.flushHeld();
    }
    // The demo behind the menu loops forever.
    if (this.opts.mode === "demo" && this.state.phase === "matchEnd") {
      this.opts.onMatchEnd?.(false, [0, 0], { rows: [], rounds: [], roundRows: [], viewerSlot: this.viewerSlot, viewerTeam: this.viewerTeam });
      return;
    }
    const me = championOfSlot(this.state, this.viewerSlot);
    const shown = this.killcam?.replaying ? this.killcam.state : this.state;
    this.view.render(shown, this.paused ? 1 : this.clock.alpha, simDt, this.time, this.aim, dt);
    this.hud?.update(this.state, me, dt, !this.menuOpen && this.exHeld);
    this.statsTimer -= dt;
    if (this.statsTimer <= 0) {
      this.statsTimer = 0.25;
      this.pushStats();
    }
  };

  dispose(): void {
    this.disposed = true;
    document.body.classList.remove(KILLCAM_CLASS);
    this.opts.audio.stopMusic(this);
    this.opts.audio.setMusicDim(1);
    cancelAnimationFrame(this.raf);
    for (const fn of this.cleanup) fn();
    this.hud?.dispose();
    this.view.dispose();
  }
}

