// One running match on the client: fixed-tick sim loop, input, and the view. Used for duels vs a bot,
// 2v2 with bots, online rooms (a duel, or both players against two bots), the training range and the bot-vs-bot
// demo behind the menu.

import type { ArenaId, BotDifficulty, Tuning } from "@smash/content";
import {
  championOfSlot,
  champions,
  createMatch,
  emptyInput,
  step,
  summarizeMatch,
  summarizeRounds,
  trainingCommand,
  type MatchState,
  type SimEvent,
  type SummaryRow,
  type TrainingCommand,
  teamOfSlot,
} from "@smash/sim";
import type { AudioEngine } from "../audio/AudioEngine.ts";
import { MUSIC_IDS, MUSIC_MIX } from "../audio/manifest.ts";
import type { VoiceDirector } from "../audio/voice/VoiceDirector.ts";
import type { ActiveOnlineMatch } from "../net/p2p.ts";
import { GuestSession, HostSession, type GameSnapshot } from "@smash/netcode";
import { settings } from "../settings/settings.ts";
import { MatchClock } from "./MatchClock.ts";
import { NetMeter, type NetSample } from "./NetMeter.ts";
import { startSimTicker } from "./simTicker.ts";
import { MatchInput } from "./MatchInput.ts";
import { Hud } from "./Hud.ts";
import { GameView } from "./render/GameView.ts";
import { DEFAULT_FEEL, DeathSlowMo, type ViewFeel } from "./render/feel.ts";
import { applyKitPatch, type KitPatch } from "./kitTuning.ts";
import { LOADED_RESEND_S, MATCH_COMPILE_MAX_S, MATCH_LOAD_MAX_S, MATCH_LOAD_MIN_S, PEER_LOAD_WAIT_S, offlinePlayers } from "./matchLoading.ts";

/** "bots": the player against bots, with bot team-mates in a 2v2 or a 3v3 (`teamSize`). */
export type GameMode = "bots" | "training" | "demo" | "online";

export interface TrainingStats {
  /** Damage per second to the opponent (the dummy or a sparring bot) over the last few seconds. */
  dps: number;
  lastHit: number;
  total: number;
  /** Damage the player has taken in this training match (a sparring bot hits back). */
  taken: number;
  dummyMoves: boolean;
  /** The dummy shoots at the player within its reach. */
  dummyAttacks: boolean;
  suddenDeath: boolean;
  /** The mechanics lab layout is on. */
  lab: boolean;
  /** Buttons with no cooldown, and an energy bar always full. */
  freeCooldowns: boolean;
  freeEnergy: boolean;
  /** Basic attacks drawn on the floor (their wind-up and the flash of their reach), as no other match draws them. */
  basicTelegraphs: boolean;
}

/** A command of the training range: the sim's, or one of the view's own, which never reaches the sim. */
export type RangeCommand = TrainingCommand | { t: "toggleBasicTelegraphs" };

/** The match score as the end screen shows it (docs/GAME_DESIGN.md §2 "Match score"). */
export interface MatchSummary {
  playerNames?: readonly (string | null)[];
  /** Online: which match it was, and each player's mastery of its champion as it began (ADR 0070). */
  matchId?: number;
  levels?: readonly (number | null)[];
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
  /** Against bots: how many a side. */
  teamSize?: 1 | 2 | 3;
  /** Who the other slots play, slot 1 first (matchLoading.ts `offlinePlayers`). */
  others: readonly string[];
  difficulty: BotDifficulty;
  /** Training only: a bot to spar with in place of the dummy, and how well it plays. */
  sparring?: { champion: string; difficulty: BotDifficulty };
  /** Training only: a dummy on the player's side too, to try what is cast on an ally. */
  allyDummy?: boolean;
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
  online?: ActiveOnlineMatch;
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

const TRAINING_KEYS: Record<string, RangeCommand> = {
  Digit1: { t: "toggleFreeCooldowns" },
  Digit2: { t: "toggleFreeEnergy" },
  Digit3: { t: "toggleDummyMove" },
  Digit4: { t: "toggleSuddenDeath" },
  Digit5: { t: "resetArena" },
  Digit6: { t: "toggleLab" },
  Digit7: { t: "toggleBasicTelegraphs" },
  Digit8: { t: "toggleDummyAttack" },
};
const DPS_WINDOW = 4;
/** The online sim's ticker (simTicker.ts): twice a tick, so a due tick waits at most half a tick. */
const SIM_TICKER_MS = 1000 / 120;
/** How often a guest that missed a snapshot asks the host again for a full one, in milliseconds. */
const RESYNC_ASK_EVERY_MS = 250;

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
  private readonly clock: MatchClock;
  private readonly controls: MatchInput;
  /** Shift as the last keyboard or pointer event reported it (for the HUD: the slots that would play their EX version). */
  private exHeld = false;
  /** Alt is down: the card over a hovered slot says its details (Hud). */
  private altHeld = false;
  private readonly mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  private aim = { x: 0, z: 0 };
  private raf = 0;
  private time = 0;
  private disposed = false;
  private readonly hits: { t: number; amount: number }[] = [];
  private totalDamage = 0;
  private taken = 0;
  /** The range's switch: basic attacks drawn on the floor (GameView.setBasicTelegraphs). */
  private basicTelegraphs = false;
  private lastHit = 0;
  private statsTimer = 0;
  private readonly cleanup: (() => void)[] = [];
  /** A champion's death slows the whole game for a moment (feel.ts): paces the ticks, never changes them. */
  private readonly deathSlow = new DeathSlowMo();
  /** The last round trip measured to the other peer (online), in milliseconds. */
  private pingMs: number | null = null;
  private resyncAskedAt = -Infinity;
  private resyncsAsked = 0;
  /** The network readout (the "Network stats" setting), online only. */
  private netMeter: NetMeter | null = null;
  /** Guest: when the last snapshot came, and the longest wait between two in the readout's window. */
  private lastSnapAt: number | null = null;
  /** Snapshots come in, not yet taken in (`takeSnapshots`). */
  private snapQueue: GameSnapshot[] = [];
  private worstSnapGapMs = 0;
  /** Ticks the sim has run, and the time scale of the last advance (the death slow motion, the guest's clock). */
  private ticksRun = 0;
  private simScale = 1;
  /** How the picture answers the fight; the training range's panel changes it, every other match keeps the defaults. */
  private feel: ViewFeel = { ...DEFAULT_FEEL };
  /** The fight has started: before it, the loading screen is up (ADR 0028). The demo behind the menu never waits. */
  private begun: boolean;
  /** All remote players have confirmed loading this match. */
  private peerLoaded = false;
  private resultShown = false;
  private onPeerLoaded: (() => void) | null = null;

  constructor(private readonly opts: GameOptions) {
    const { mode } = opts;
    // Before the match is built (it reads the champions' health): the range's kit changes, or the kits as loaded.
    applyKitPatch(mode === "training" ? (opts.kit ?? {}) : {});
    this.clock = new MatchClock(performance.now(), mode === "online");
    this.viewerSlot = opts.online?.localSlot ?? 0;
    this.viewerTeam = teamOfSlot(this.viewerSlot);
    if (mode === "online" && opts.online) {
      if (opts.online.role === "host") {
        this.hostSession = new HostSession(opts.online);
        this.state = this.hostSession.state;
      } else {
        this.guestSession = new GuestSession(opts.online, this.viewerSlot);
        this.state = this.guestSession.state;
      }
    } else {
      this.state = createMatch({
        seed: (Math.random() * 0xffffffff) >>> 0,
        mode: mode === "training" ? "training" : "duel",
        players: offlinePlayers(opts),
        // The training range opens on the mechanics lab; 6 switches back to the arena's own layout.
        lab: mode === "training",
        arena: opts.arena,
      });
    }
    this.deathSlow.reset(this.state);
    const me = championOfSlot(this.state, this.viewerSlot);
    const enemy = champions(this.state).find((u) => u.team !== this.viewerTeam)!;
    this.controls = new MatchInput(me.champion);
    this.hud = mode === "demo" ? null : new Hud(opts.hud, me, enemy, mode === "training", mode === "online", champions(this.state));
    if (this.hud) this.hud.onPowerReady = () => opts.audio.play("power_ready");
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
      false,
      opts.online?.levels,
    );
    this.view.orbit = mode === "demo";
    if (this.hud) this.hud.onPreview = (id) => this.view.previewReach(id);
    this.aim = { x: me.x, z: me.z + (this.viewerTeam === 0 ? -6 : 6) };
    this.begun = mode === "demo";
    if (mode !== "demo") this.bindInput();
    // Presentation-only randomness: which battle track plays never reaches the sim. It starts on the loading screen.
    if (mode !== "demo" && MUSIC_IDS.length > 0) opts.audio.playMusic(MUSIC_IDS[Math.floor(Math.random() * MUSIC_IDS.length)]!, this);
    if (mode === "online" && opts.online) {
      this.bindOnline(opts.online);
      this.cleanup.push(startSimTicker(() => this.pump(performance.now()), SIM_TICKER_MS));
      const applyNet = () => {
        const on = settings.get().netStats;
        if (on && !this.netMeter) this.netMeter = new NetMeter(opts.canvas.parentElement ?? document.body);
        else if (!on && this.netMeter) {
          this.netMeter.dispose();
          this.netMeter = null;
        }
      };
      applyNet();
      this.cleanup.push(settings.subscribe(applyNet), () => this.netMeter?.dispose());
    }
    this.raf = requestAnimationFrame(this.frame);
    if (!this.begun) void this.load();
  }

  /**
   * The loading screen (ADR 0028): everything the fight can show is loaded, compiled and uploaded while the match is
   * drawn but held (GameView.prepare), the sounds and voices are decoded, the screen has shown for its minimum, and
   * online both players are done; then the fight starts. Never longer than the maximum for files, and another for this
   * machine's own work once they are in: what is left then finishes in the fight.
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
      Promise.race([this.opts.audio.settled(), sleep(MATCH_LOAD_MAX_S)]),
    ]).then(() => !this.disposed && this.opts.onLoadProgress?.(1));
    await Promise.race([work, sleep(MATCH_LOAD_MAX_S + MATCH_COMPILE_MAX_S)]);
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
      online.room.sendControl({ t: "go", matchId: online.matchId });
      return this.begin();
    }
    // The guest waits for the host's word (or its first snapshot), saying again now and then that it is ready.
    while (!this.begun && !this.disposed) {
      online.room.sendControl({ t: "loaded", matchId: online.matchId });
      await sleep(LOADED_RESEND_S);
    }
  }

  /** The fight starts: the sim runs, input counts, the champions speak. */
  private begin(): void {
    if (this.begun || this.disposed) return;
    this.begun = true;
    const { mode } = this.opts;
    this.view.begin();
    this.opts.onBegin?.();
    // The player looked away while it loaded: an offline match starts paused, as it would have on the blur.
    if (mode !== "online" && !document.hasFocus()) this.setPaused(true);
  }

  private bindOnline(online: ActiveOnlineMatch): void {
    const { room, peerIds } = online;
    const loadingPeers = new Set(peerIds.filter((id): id is string => id !== null));
    if (this.hostSession) {
      this.cleanup.push(
        room.onInput((inp, fromId) => {
          const slot = peerIds.indexOf(fromId);
          if (slot > 0) this.hostSession!.pushInput(slot, inp);
        }),
      );
    } else if (this.guestSession) {
      this.cleanup.push(
        room.onSnap((snap, fromId) => {
          if (fromId !== peerIds[0]) return;
          const arrived = performance.now();
          if (this.lastSnapAt !== null) this.worstSnapGapMs = Math.max(this.worstSnapGapMs, arrived - this.lastSnapAt);
          this.lastSnapAt = arrived;
          // Taken in on the next pump: snapshots that come in together (a link's hiccup, a slow frame) cost one
          // rewind and replay, not one each (ADR 0061).
          this.snapQueue.push(snap);
        }),
      );
    }
    this.cleanup.push(
      room.onControl((msg, fromId) => {
        if (msg?.t === "loaded" && msg.matchId === online.matchId && this.hostSession && loadingPeers.delete(fromId) && loadingPeers.size === 0) this.peerReady();
        if (msg?.t === "go" && msg.matchId === online.matchId && this.guestSession && fromId === peerIds[0]) this.begin();
        if (msg?.t === "resync" && msg.matchId === online.matchId && this.hostSession && peerIds.indexOf(fromId) > 0) this.hostSession.requestFull();
      }),
    );
  }

  /** Release the host loading screen after the last participant is ready. */
  private peerReady(): void {
    this.peerLoaded = true;
    this.onPeerLoaded?.();
  }

  setPing(ms: number | null): void {
    this.pingMs = ms;
    this.hud?.setPing(ms, this.opts.online?.room.path() ?? "p2p");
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
      this.altHeld = e.altKey;
      if (this.state.phase === "matchEnd") {
        if (k === "KeyM" && !e.repeat) this.opts.audio.setMuted(!this.opts.audio.muted);
        if (k === "KeyN" && !e.repeat) this.opts.audio.toggleMusic();
        return;
      }
      if (!e.repeat) {
        if (k === "Escape" || k === "KeyP") return this.setPaused(!this.isPaused);
        if (k === "KeyM") return this.opts.audio.setMuted(!this.opts.audio.muted);
        if (k === "KeyN") return this.opts.audio.toggleMusic();
      }
      if (this.controls.menuOpen) return;
      if (k === "KeyF" && (e.ctrlKey || e.metaKey)) return;
      // Alt held over a slot reads its details, and the fight goes on meanwhile: Alt alone would open the browser's menu
      // bar, and Alt with a key played is often the browser's own (Alt+D, Alt+F, Alt+Left).
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^(Alt|Key|Digit|Arrow)/.test(k)) e.preventDefault();
      if (k === "AltLeft" || k === "AltRight") return;
      if (k === "Space" || k.startsWith("Arrow")) e.preventDefault();
      // Tab held: the match score (Hud.showScore), not the browser's focus going round the page.
      if (k === "Tab") {
        e.preventDefault();
        this.hud?.showScore(true);
        return;
      }
      if (e.repeat) {
        this.controls.keyDown(k, true);
        return;
      }
      this.controls.keyDown(k, false, e.shiftKey);
      const cmd = TRAINING_KEYS[k];
      if (cmd) this.command(cmd);
    });
    this.listen(window, "keyup", (e) => {
      this.controls.keyUp(e.code);
      if (e.code === "Tab") this.hud?.showScore(false);
      // The browser's menu bar opens on Alt's release.
      if (/^Alt/.test(e.code) && this.begun && !isTextField(e.target)) e.preventDefault();
      this.exHeld = e.shiftKey;
      this.altHeld = e.altKey;
    });
    // Opening the chat lets go of everything held: the keys typed next will not reach the game to release them.
    this.listen(window, "focusin", (e) => {
      if (!isTextField(e.target)) return;
      this.controls.clear();
      this.exHeld = false;
      this.altHeld = false;
      this.hud?.showScore(false);
    });
    // Pointer events are per pointer, not per button: pressing a second button while one is held, or letting go of one
    // while another is still down, comes as a pointermove. So every pointer event goes through `onButtons`, which reads
    // the presses and releases from the change in `buttons`.
    this.listen(window, "pointermove", (e) => {
      // Free look (the viewer's champion is down): dragging with the left button over the arena moves the camera.
      if (this.begun && !this.isPaused && e.buttons & 1 && e.target === canvas && this.view.freeLook) this.view.dragLook(this.mouse.x, this.mouse.y, e.clientX, e.clientY);
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.exHeld = e.shiftKey;
      this.altHeld = e.altKey;
      this.controls.pointer(e.buttons, this.begun && e.target === canvas, undefined, e.shiftKey);
    });
    // On the window, so a button pressed over the interface is known to be down and dragging it onto the arena is no press.
    // Its own button is always a press, even if the last known `buttons` had it down already: a release outside the
    // window after it lost focus is never seen, and the next click may come without a move to catch up first.
    this.listen(window, "pointerdown", (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.exHeld = e.shiftKey;
      this.altHeld = e.altKey;
      this.controls.pointer(e.buttons, this.begun && e.target === canvas, e.button, e.shiftKey);
    });
    this.listen(canvas, "pointerdown", () => this.opts.audio.unlock());
    this.listen(window, "pointerup", (e) => this.controls.pointer(e.buttons, false));
    // Mouse events do come for every button: no autoscroll on a middle click, chorded or not.
    this.listen(canvas, "mousedown", (e) => {
      if (e.button === 1) e.preventDefault();
    });
    this.listen(window, "contextmenu", (e) => e.preventDefault());
    // The wheel brings the camera close to the viewer's champion, or, while it is down, in and out round the free
    // look (render/zoomCam.ts).
    // Not passive, so the page does not scroll (and the browser does not pinch-zoom on ctrl+wheel).
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      if (!this.isPaused) this.view.wheel(e.deltaY, e.deltaMode);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    this.cleanup.push(() => canvas.removeEventListener("wheel", onWheel));
    this.listen(window, "blur", () => {
      this.controls.clear();
      this.exHeld = false;
      this.altHeld = false;
      this.hud?.showScore(false);
      if (this.opts.mode !== "online" && this.state.phase !== "matchEnd") this.setPaused(true);
    });
  }

  get isPaused(): boolean {
    return this.controls.menuOpen;
  }

  setPaused(paused: boolean): void {
    if (this.opts.mode === "demo" || !this.begun || this.state.phase === "matchEnd" || this.isPaused === paused) return;
    if (paused) this.hud?.showScore(false);
    this.controls.setMenuOpen(paused);
    this.opts.onPause?.(paused);
    this.dimMusic();
  }

  /** Music sits lower in the pause menu. */
  private dimMusic(): void {
    this.opts.audio.setMusicDim(this.isPaused ? MUSIC_MIX.paused : 1);
  }

  /** Training range commands (cooldowns, energy, dummy, sudden death, tuning; what the floor shows). */
  command(cmd: RangeCommand): void {
    if (this.opts.mode !== "training") return;
    if (cmd.t === "toggleBasicTelegraphs") {
      this.basicTelegraphs = !this.basicTelegraphs;
      this.view.setBasicTelegraphs(this.basicTelegraphs);
      this.pushStats();
      return;
    }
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

  private track(events: SimEvent[], auth: MatchState = this.state): void {
    // A returning guest may receive the final state without the event that ended the match.
    if (auth.phase === "matchEnd" && this.opts.mode !== "demo" && !this.resultShown) {
      this.resultShown = true;
      this.opts.audio.stopMusic(this);
      this.opts.onMatchEnd?.(auth.winner === this.viewerTeam, [...auth.score], { playerNames: this.opts.online?.playerNames, matchId: this.opts.online?.matchId, levels: this.opts.online?.levels, rows: summarizeMatch(auth), rounds: [...auth.stats.rounds], roundRows: summarizeRounds(auth), viewerSlot: this.viewerSlot, viewerTeam: this.viewerTeam });
    }
    if (this.opts.mode !== "training") return;
    const dummy = championOfSlot(this.state, 1);
    for (const e of events) {
      if (e.t === "damage" && e.target === dummy.id) {
        this.hits.push({ t: this.time, amount: e.amount + e.absorbed });
        this.totalDamage += e.amount + e.absorbed;
        this.lastHit = e.amount + e.absorbed;
      }
      if (e.t === "damage" && e.target === championOfSlot(this.state, this.viewerSlot).id) this.taken += e.amount + e.absorbed;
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
      dummyAttacks: this.state.training.dummyAttacks,
      suddenDeath: this.state.suddenDeath.active,
      lab: this.state.training.lab,
      freeCooldowns: this.state.training.freeCooldowns,
      freeEnergy: this.state.training.freeEnergy,
      basicTelegraphs: this.basicTelegraphs,
    });
  }

  private updateAim(): void {
    if (this.opts.mode !== "demo") this.aim = this.view.aimAt(this.mouse.x, this.mouse.y) ?? this.aim;
  }

  private frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    // performance.now(), not the frame's own time stamp, which can be older than the ticker's last beat.
    this.pump(performance.now(), true);
    const paused = this.simPaused;
    const { elapsed, visualDt: dt } = this.clock.advanceFrame(now, paused);
    this.time += this.opts.mode === "online" ? elapsed : dt;
    if (this.opts.mode !== "demo") this.view.setTimeSoundRate(this.deathSlow.soundRate(this.feel));
    const simDt = dt * this.simScale;
    // The demo behind the menu loops forever.
    if (this.opts.mode === "demo" && this.state.phase === "matchEnd") {
      this.opts.onMatchEnd?.(false, [0, 0], { rows: [], rounds: [], roundRows: [], viewerSlot: this.viewerSlot, viewerTeam: this.viewerTeam });
      return;
    }
    const me = championOfSlot(this.state, this.viewerSlot);
    // The keys held move the camera in free look (GameView.setPan); the sim ignores a fallen champion's walk.
    this.view.setPan(this.opts.mode === "demo" ? { x: 0, z: 0 } : this.controls.moveDir(this.view.turned));
    this.view.render(this.state, paused ? 1 : this.clock.alpha, simDt, this.time, this.aim, dt);
    this.hud?.update(this.state, me, dt, !this.controls.menuOpen && this.exHeld, !this.controls.menuOpen && this.altHeld);
    this.statsTimer -= dt;
    if (this.statsTimer <= 0) {
      this.statsTimer = 0.25;
      this.pushStats();
    }
    if (this.netMeter?.update(now, this.netSample())) this.worstSnapGapMs = 0;
  };

  private get simPaused(): boolean {
    return !this.begun || this.netHold || (this.isPaused && this.opts.mode !== "online");
  }

  /** Online: the match is paused for a player whose connection is lost (ADR 0055), ours or another's. */
  private netHold = false;

  /**
   * Pauses the fight while the server does (a player away) or while our own connection is being taken back: nothing
   * is predicted or sent meanwhile, and it goes on where the server's next snapshot says.
   */
  setNetHold(held: boolean): void {
    if (this.opts.mode !== "online" || this.netHold === held) return;
    this.netHold = held;
    // Presses made during the pause are dropped, not all cast on its first tick.
    this.controls.dropEdges();
  }

  /**
   * The snapshots that came in since the last pump, taken in together: each one's patch on the server's state, then a
   * single rewind and replay of the prediction when the state is next read, then their events in order.
   */
  private takeSnapshots(): void {
    const guest = this.guestSession;
    if (!guest || this.snapQueue.length === 0) return;
    const snaps = this.snapQueue;
    this.snapQueue = [];
    const before = this.state;
    const taken: { events: SimEvent[]; authState: MatchState }[] = [];
    for (const snap of snaps) {
      const res = guest.applySnapshot(snap);
      if (res) taken.push(res);
    }
    // A missed snapshot: the deltas after it cannot be applied until the host sends a full one. Asked again now and
    // then, in case the request itself is lost with the connection's hiccup.
    const now = performance.now();
    if (guest.needsFull && now - this.resyncAskedAt > RESYNC_ASK_EVERY_MS) {
      this.resyncAskedAt = now;
      this.resyncsAsked++;
      this.opts.online!.room.sendControl({ t: "resync", matchId: this.opts.online!.matchId });
    }
    if (taken.length === 0) return;
    this.begin();
    this.state = guest.state;
    const shown = !document.hidden;
    if (shown) this.view.correct(before, this.state);
    for (const res of taken) {
      // From the host's state, not the prediction: the guest slows with the host, not ticks ahead of it (it
      // would stop sending inputs while the host still runs at full speed), and never for a death it mispredicted.
      // The host has been slowing for the snapshot's trip already: the guest starts that far into it, in step.
      if (this.deathSlow.observe(res.authState) && this.pingMs) this.deathSlow.advance(this.pingMs / 2000);
      this.track(res.events, res.authState);
      if (shown) this.view.handle(res.events, res.authState);
    }
  }

  /**
   * Runs the ticks that are due: from every frame and, online, from the sim's own ticker between frames
   * (simTicker.ts), so a hidden tab or slow frames do not hold the match up for the other player. While the tab is
   * hidden nothing is drawn, so the fight's effects and sounds are not started either: they would pile up undrawn.
   */
  private pump(now: number, rendering = false): void {
    if (this.disposed) return;
    this.takeSnapshots();
    const { ticks, scale } = this.clock.advanceSim(now, this.simPaused, (realDt) => {
      // Real time, not the clamped frame: on slow frames the slow motion would last many times its length.
      this.deathSlow.advance(realDt);
      const deathScale = this.opts.mode === "demo" ? 1 : this.deathSlow.scale(this.feel);
      return (this.guestSession?.clockScale ?? 1) * deathScale;
    });
    this.simScale = scale;
    if (ticks > 0 || rendering) this.updateAim();
    if (ticks === 0) return;
    this.ticksRun += ticks;
    const shown = !document.hidden;
    // Key presses are edges: they go into the first tick of the batch only.
    const input = this.opts.mode !== "demo" ? this.controls.read(this.aim, this.view.turned) : null;
    for (let i = 0; i < ticks; i++) {
      const tickInput = input && i > 0 ? { ...input, press: [], cancel: false, ex: [] } : input;
      if (this.hostSession) {
        this.view.snapshot(this.state);
        const { events, snapshot } = this.hostSession.stepTick(tickInput ?? emptyInput(), this.opts.online!.room.canSendSnap());
        this.deathSlow.observe(this.state);
        this.track(events);
        if (shown) this.view.denied(events, this.state);
        if (snapshot) this.opts.online!.room.sendSnap(snapshot);
        if (shown) this.view.handle(events, this.state);
        continue;
      }
      if (this.guestSession) {
        if (this.state.phase === "matchEnd") continue;
        this.view.snapshot(this.state);
        const net = this.guestSession.stepLocal(tickInput ?? emptyInput());
        this.state = this.guestSession.state;
        // A refused press is answered at once from the prediction; the host's report of it comes too late to matter.
        if (shown) this.view.denied(this.guestSession.localEvents, this.state);
        if (net) {
          const online = this.opts.online!;
          online.room.sendInput(net, online.peerIds[0]!, this.guestSession.ackTick);
        }
        continue;
      }
      this.view.snapshot(this.state);
      const inputs = this.state.config.players.map((_, slot) => slot === this.viewerSlot ? tickInput : null);
      const events = step(this.state, inputs);
      this.deathSlow.observe(this.state);
      this.track(events);
      this.view.denied(events, this.state);
      this.view.handle(events, this.state);
    }
  }

  private netSample(): NetSample {
    const online = this.opts.online!;
    const c = online.room.netCounters();
    const input = this.hostSession?.inputStats(online.peerIds.findIndex((id, slot) => slot > 0 && id !== null));
    return {
      role: online.role,
      pingMs: this.pingMs,
      ...c,
      heldTicks: this.hostSession?.heldTicks ?? 0,
      inputQueue: input?.queue ?? 0,
      inputStarved: input?.starved ?? 0,
      worstGapMs: Math.max(this.worstSnapGapMs, this.lastSnapAt === null ? 0 : performance.now() - this.lastSnapAt),
      pending: this.guestSession?.pendingCount ?? 0,
      missed: this.guestSession?.missedCount ?? 0,
      resyncs: this.resyncsAsked,
      ticks: this.ticksRun,
      droppedTicks: this.clock.dropped,
    };
  }

  /** When the match's own models are in (or failed): the arenas' warm-up waits for the menu demo's (App.tsx). */
  modelsReady(): Promise<void> {
    return this.view.modelsReady;
  }

  /** The picture as it is now, on a canvas of its own (the menu's cross-fade to the next demo, App.tsx). */
  still(): HTMLCanvasElement {
    return this.view.still();
  }

  dispose(): void {
    this.disposed = true;
    this.opts.audio.stopMusic(this);
    this.opts.audio.setMusicDim(1);
    cancelAnimationFrame(this.raf);
    for (const fn of this.cleanup) fn();
    this.hud?.dispose();
    this.view.dispose();
  }
}

