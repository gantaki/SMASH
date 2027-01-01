import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defaultTuning, getChampion, isChampionId, playableChampions, type ArenaId, type BotDifficulty, type ChampionId, type Tuning } from "@smash/content";
import { AudioEngine } from "./audio/AudioEngine.ts";
import { MENU_MUSIC } from "./audio/manifest.ts";
import { VoiceDirector } from "./audio/voice/VoiceDirector.ts";
import { teamOfSlot } from "@smash/sim";
import { Game, type GameMode, type MatchSummary, type TrainingStats } from "./game/Game.ts";
import { DEFAULT_FEEL, type ViewFeel } from "./game/render/feel.ts";
import { warmArenas, type ArenaWarmup } from "./game/render/arenaWarmup.ts";
import { holdBackgroundModels, loadCharacters } from "./game/render/characters.ts";
import { holdCompiles } from "./game/render/programs.ts";
import { dropStage } from "./game/render/stage.ts";
import { MATCH_PORTRAIT_WAIT_S, fightersOf, lineupFor, roomPicks, type Lineup } from "./game/matchLoading.ts";
import type { KitPatch } from "./game/kitTuning.ts";
import { arenaName } from "./i18n/content.ts";
import { useLang } from "./i18n/locale.ts";
import { t } from "./i18n/t.ts";
import { drawChampion } from "./net/championPick.ts";
import { useOnlineRoom } from "./net/useOnlineRoom.ts";
import { benchedAfterMatch } from "./net/rematch.ts";
import { roomInAnotherTab } from "./net/reconnect.ts";
import { useServerRoom } from "./net/useServerRoom.ts";
import { RANDOM_PICK, sanitizeChatText, type ChampionPick, type ChatChannel, type TeamSize } from "@smash/protocol";
import type { ChatSide } from "./ui/chatLog.ts";
import { Chat } from "./ui/Chat.tsx";
import { appendChatLine, type ChatLine } from "./ui/chatLog.ts";
import { PORTRAITS, PORTRAITS_SMALL } from "./ui/art.ts";
import { EndScreen } from "./ui/EndScreen.tsx";
import { loadImage, loadImages, loadImagesInTurn } from "./ui/images.ts";
import { menuPortraits } from "./ui/loading.ts";
import { LoadingScreen } from "./ui/LoadingScreen.tsx";
import { MatchLoading } from "./ui/MatchLoading.tsx";
import { NetBanner } from "./ui/NetBanner.tsx";
import { MatchFound } from "./ui/MatchFound.tsx";
import { Menu, type MenuView } from "./ui/Menu.tsx";
import { difficultyLabels, sizeLabel } from "./ui/menuParts.tsx";
import { loadPrefs, savePrefs, type MenuPrefs } from "./ui/menuPrefs.ts";
import { PauseMenu } from "./ui/PauseMenu.tsx";
import { TrainingPanel } from "./ui/TrainingPanel.tsx";

/**
 * Online play goes through the authoritative game server (ADR 0051); `?p2p=1` plays the older direct WebRTC room
 * instead (ADR 0050). Read once per page, so the hook below is the same one on every render.
 */
const useRoom = new URLSearchParams(location.search).get("p2p") === "1" ? useOnlineRoom : useServerRoom;

type Screen = "menu" | "game" | "end";

/** The loading screen before a fight (ui/MatchLoading.tsx), for the match of one run. */
interface MatchLoad {
  run: number;
  share: number;
  lineup: Lineup | null;
  begun: boolean;
  /** Faded out: the fight is on screen. */
  gone: boolean;
}
const freshLoad = (run: number): MatchLoad => ({ run, share: 0, lineup: null, begun: false, gone: false });

/** How long the old demo fight's last picture stays over the new one while it fades out; matches `stage-leave` in styles.css. */
const LEAVE_MS = 650;
/** Who says the champion select's lines, for the voice director. */
const MENU_SPEAKER = "menu";
const EMPTY_STATS: TrainingStats = { dps: 0, lastHit: 0, total: 0, taken: 0, dummyMoves: false, dummyAttacks: false, suddenDeath: false, lab: false, freeCooldowns: false, freeEnergy: false, basicTelegraphs: false };

const defaultChampion = (): ChampionId => {
  const id = playableChampions[0]!.id;
  return isChampionId(id) ? id : "pyra";
};

export function App() {
  // The whole tree is drawn again in a newly picked language (the Language row of the settings panel, ui/Settings.tsx).
  const language = useLang();
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const audio = useMemo(() => new AudioEngine(), []);
  const voice = useMemo(() => new VoiceDirector(audio), [audio]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const hud = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);

  const [screen, setScreen] = useState<Screen>("menu");
  // The title card over the menu on first load (ui/LoadingScreen.tsx); the menu is mounted under it from the start.
  const [loading, setLoading] = useState(true);
  const endLoading = useCallback(() => setLoading(false), []);
  // The title card hides the canvas until it starts to fade: the arenas' warm-up may draw on it until then.
  const covered = useRef(true);
  const reveal = useCallback(() => (covered.current = false), []);
  const [warmup, setWarmup] = useState<ArenaWarmup | null>(null);
  // The champion shown in the menu (its demo fight, its kit) and played, unless the random pick is on: then the menu shows
  // a question mark and the champion is drawn when a match starts (by the server online, here for Practice).
  const [champion, setChampion] = useState<ChampionId>(defaultChampion);
  const [random, setRandom] = useState(false);
  const chosen: ChampionPick = random ? RANDOM_PICK : champion;
  // The champion of the match being played offline (the random pick drawn), for the training range's panel.
  const [inPlay, setInPlay] = useState<ChampionId>(champion);
  // The menu's open sheet: a link to a room opens on the rooms.
  const [view, setView] = useState<MenuView>(() => (location.pathname.startsWith("/r/") ? "rooms" : "home"));
  const [prefs, setPrefsState] = useState<MenuPrefs>(loadPrefs);
  const setPrefs = useCallback((change: Partial<MenuPrefs>) => {
    setPrefsState((now) => {
      const next = { ...now, ...change };
      savePrefs(next);
      return next;
    });
  }, []);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("normal");
  const [arenaId, setArenaId] = useState<ArenaId>("classic");
  const [paused, setPaused] = useState(false);
  const [lastOnlineRole, setLastOnlineRole] = useState<"host" | "guest" | null>(null);
  const [lastOnlineSlot, setLastOnlineSlot] = useState(0);
  const [result, setResult] = useState<{ won: boolean; score: [number, number]; summary: MatchSummary } | null>(null);
  const [stats, setStats] = useState<TrainingStats>(EMPTY_STATS);
  // The training range's tuning (its panel): kept here so that it outlives the panel (a pause) and the match (a
  // restart, another champion). Applied to every training match; never to any other.
  const [tuning, setTuning] = useState<Tuning>(() => ({ ...defaultTuning }));
  const [feel, setFeel] = useState<ViewFeel>(() => ({ ...DEFAULT_FEEL }));
  // The range's kit table: numbers changed in the champions' kits, by champion. Kept like the tuning.
  const [kit, setKit] = useState<KitPatch>({});
  // The range's opponent: the dummy (null) or a bot to spar with. Kept like the tuning; changing it restarts the range.
  const [sparring, setSparring] = useState<{ champion: string; difficulty: BotDifficulty } | null>(null);
  // The range's ally dummy, on or off: kept like the opponent; changing it restarts the range.
  const [allyDummy, setAllyDummy] = useState(false);
  // The range's free buttons and energy, as last switched: the next training match starts with them the same way.
  const freeRange = useRef({ freeCooldowns: false, freeEnergy: false, basicTelegraphs: false });
  // What the range had switched on when it was restarted from its own panel (another champion, another opponent): the
  // dummy's moves and the lab come back as they were. Only for that restart: a range opened from the menu starts fresh.
  const rangeCarry = useRef<{ dummyMoves: boolean; dummyAttacks: boolean; lab: boolean } | null>(null);
  // Each run (a demo fight, a match) is a new game on the page's one canvas, drawn by the session's renderer
  // (render/stage.ts, ADR 0054).
  const [run, setRun] = useState(0);
  // The canvas gets a fresh one (and a fresh renderer) only when its WebGL context was lost and not given back.
  const [stageGen, setStageGen] = useState(0);
  const stageLost = useRef(false);
  const nextRun = useCallback(() => {
    if (stageLost.current && canvas.current) {
      stageLost.current = false;
      dropStage(canvas.current);
      setStageGen((n) => n + 1);
    }
    setRun((n) => n + 1);
  }, []);
  // Every match (not the demo behind the menu) starts behind its loading screen. Kept by run: a new run starts fresh.
  const [matchLoad, setMatchLoad] = useState<MatchLoad>(() => freshLoad(-1));
  const load = matchLoad.run === run ? matchLoad : freshLoad(run);
  // Only the current run's match speaks for the screen: a match already replaced (disposed, or still finishing a load
  // that ran past its maximum) must not reset the screen of the one after it.
  const runNow = useRef(run);
  runNow.current = run;
  const loadOf = useCallback((r: number, change: Partial<MatchLoad>) => {
    if (r === runNow.current) setMatchLoad((now) => ({ ...(now.run === r ? now : freshLoad(r)), ...change }));
  }, []);
  const loadGone = useCallback(() => loadOf(run, { gone: true }), [loadOf, run]);
  // A champion or arena swap is a cross-fade, not a cut: the old demo fight's last picture, copied off the canvas, lies
  // over the new fight (which draws on the same canvas) until it has faded out. `leaving` is that old run and its picture.
  const [leaving, setLeaving] = useState<{ run: number; frame: HTMLCanvasElement } | null>(null);
  // The demo fades in from the background only when there is nothing to cross-fade from (first load, back from a match).
  const [fadeIn, setFadeIn] = useState(true);
  const swap = useRef(0);

  const online = useRoom(chosen, arenaId, difficulty);

  const [chat, setChat] = useState<ChatLine[]>([]);
  const chatId = useRef(0);
  const pushChat = useCallback((line: Omit<ChatLine, "id" | "at">) => {
    setChat((lines) => appendChatLine(lines, { ...line, id: ++chatId.current, at: performance.now() }));
  }, []);
  // In the menu only a room's lobby shows the chat: a message that arrives elsewhere would only turn up in the next match.
  const inMenu = useRef(true);
  inMenu.current = screen === "menu";
  // A menu opened while another tab of the browser is in a room compiles nothing (render/programs.ts holdCompiles):
  // that match would wait behind each program on the GPU all tabs share, and where it cannot compile in the background
  // this tab would freeze too.
  useEffect(() => holdCompiles(() => inMenu.current && roomInAnotherTab()), []);
  // The other champions' models come in behind the menu only: unpacking one in a fight is a frozen frame.
  useEffect(() => holdBackgroundModels(() => !inMenu.current), []);
  const lobbyRoom = online.lobby?.room ?? null;
  const roomPick = lobbyRoom ? online.me.champion : null;
  useEffect(() => {
    if (!roomPick) return;
    setRandom(roomPick === RANDOM_PICK);
    if (roomPick !== RANDOM_PICK) setChampion(roomPick);
  }, [roomPick]);
  const inRoom = useRef(false);
  inRoom.current = lobbyRoom !== null;
  // Whose side a message is from: by the sender's team where the server says it, else (the P2P rooms) a duel's other
  // player is the other side and co-op's the team-mate.
  const myTeam = lobbyRoom?.players.find((p) => p.id === online.lobby?.myId)?.team ?? (online.activeMatch ? teamOfSlot(online.activeMatch.localSlot) : null);
  const myTeamRef = useRef(myTeam);
  myTeamRef.current = myTeam;
  const peerSide: ChatSide = online.mode === "coop" ? "ally" : "foe";
  useEffect(() => {
    online.setChatListener((packet, from, team) => {
      if (inMenu.current && !inRoom.current) return;
      const side: ChatSide = team === undefined ? peerSide : team === -1 ? "spec" : team === (myTeamRef.current ?? -1) ? "ally" : "foe";
      pushChat({ ...packet, from, side });
    });
    return () => online.setChatListener(null);
  }, [online.setChatListener, pushChat, peerSide]);
  // A room's chat starts empty, and so does the next room's.
  const roomCode = lobbyRoom?.code ?? null;
  useEffect(() => setChat([]), [roomCode]);
  const sendRoomChat = useCallback(
    (text: string) => {
      const clean = sanitizeChatText(text);
      if (!clean) return;
      pushChat({ channel: "all", text: clean, from: online.me.name, side: "me" });
      online.sendChat({ channel: "all", text: clean });
    },
    [online.me.name, online.sendChat, pushChat],
  );

  // The menu asks the server for the lobby's numbers and rooms while it shows (and not during a match).
  useEffect(() => {
    online.lobby?.setBrowsing(screen === "menu");
  }, [online.lobby?.setBrowsing, screen]);
  // In a room (joined, made, or come back to by its link), the menu shows it; a quick match's room has its splash.
  const roomShown = lobbyRoom !== null && lobbyRoom.visibility !== "matched";
  useEffect(() => {
    if (roomShown) setView("rooms");
  }, [roomShown]);
  const sendChat = useCallback(
    (channel: ChatChannel, text: string) => {
      pushChat({ channel, text, from: online.me.name, side: "me" });
      online.sendChat({ channel, text });
    },
    [online.me.name, online.sendChat, pushChat],
  );

  const dropLeaving = useCallback(() => {
    window.clearTimeout(swap.current);
    setLeaving(null);
  }, []);

  // The session's renderer warms every arena while the title card is up (render/arenaWarmup.ts): the menu's arena
  // switch and the first match on each then compile and upload nothing. It starts once the first demo's own models
  // are in (they come first), warms the featured champion first, stops when a match starts loading, and waits while
  // another tab of the browser is in a room (its match has the GPU).
  const warmStarted = useRef(false);
  const startWarmup = useCallback((first: Game, lead: string) => {
    if (warmStarted.current) return;
    warmStarted.current = true;
    void first.modelsReady().then(() => {
      const el = canvas.current;
      if (!el) return;
      const roster = [lead, ...playableChampions.map((c) => c.id).filter((id) => id !== lead)];
      setWarmup(warmArenas(el, roster, () => covered.current, () => covered.current || inMenu.current, () => roomInAnotherTab()));
    });
  }, []);

  // A lost WebGL context is given back by the browser in most cases (three.js takes it up again); one that is not
  // gets the next run a fresh canvas.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const lost = () => {
      stageLost.current = true;
      // Behind the menu nothing is lost by starting over at once.
      if (inMenu.current) nextRun();
    };
    const restored = () => (stageLost.current = false);
    el.addEventListener("webglcontextlost", lost);
    el.addEventListener("webglcontextrestored", restored);
    return () => {
      el.removeEventListener("webglcontextlost", lost);
      el.removeEventListener("webglcontextrestored", restored);
    };
  }, [stageGen, nextRun]);

  // Browsers only allow audio after a user gesture: a click or a key anywhere lets it out (the loading screen asks for
  // one, ui/LoadingScreen.tsx). Listened for until the sound runs: a key that is no gesture to the browser (Escape)
  // does not let it out, and the next one may.
  useEffect(() => {
    const off = () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    const unlock = () => (audio.audible ? off() : audio.unlock());
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return off;
  }, [audio]);

  // The menu has its own track. The loading screen starts it first of all (the browser may hold it until the first
  // gesture); a match's track replaces it, and it comes back with the menu.
  useEffect(() => {
    if (screen !== "menu") return;
    audio.playMusic(MENU_MUSIC, MENU_MUSIC);
    return () => audio.stopMusic(MENU_MUSIC);
  }, [audio, screen]);

  // A pick is answered at once, so every champion's select lines are fetched up front; the rest of a pack comes with
  // the pick, in time for the fight.
  useEffect(() => voice.preload(playableChampions.map((c) => c.id), ["select"]), [voice]);
  useEffect(() => voice.preload([champion]), [voice, champion]);

  // The menu's other portraits come in behind it once the title card is gone, one at a time and only while the menu
  // is up: a pick then shows its portrait at once, and the end of a match has the one that was played.
  useEffect(() => {
    if (loading) return;
    return loadImagesInTurn(menuPortraits(champion, playableChampions.map((c) => c.id)), () => inMenu.current);
    // The champion on screen when the title card goes; a later pick changes nothing about what is left to fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  // A room shows who will fight before the match starts: the picks' models (their companions' and thrown weapons'
  // too) are fetched while it waits, and on a quick match's splash, where the picks stand, their voices as well, so
  // the match's loading screen has less left to do. A voice pack is not fetched for every pick tried on in a room:
  // decoded, it is megabytes kept for the session.
  const picks = lobbyRoom ? roomPicks(lobbyRoom.players).join() : "";
  const picksStand = lobbyRoom?.visibility === "matched";
  useEffect(() => {
    if (!picks) return;
    const ids = picks.split(",");
    void loadCharacters(ids, ids.flatMap((id) => getChampion(id).companion?.id ?? []));
    if (picksStand) voice.preload(ids);
  }, [picks, picksStand, voice]);

  useEffect(() => {
    if (!online.activeMatch) return;
    dropLeaving();
    setPaused(false);
    setResult(null);
    setLastOnlineRole(online.activeMatch.role);
    setLastOnlineSlot(online.activeMatch.localSlot);
    setScreen("game");
    nextRun();
  }, [online.activeMatch]);

  useEffect(() => {
    game.current?.setPing(online.pingMs);
  }, [online.pingMs, run]);

  // A player's connection lost: the server pauses the match (ADR 0055), and so does ours while it is being taken back.
  // Read through a ref by a game made later (a page that comes back into its match builds the game after the news).
  const netHold = useRef(false);
  netHold.current = online.held || online.reconnecting;
  useEffect(() => {
    game.current?.setNetHold(netHold.current);
  }, [online.held, online.reconnecting, run]);

  useEffect(() => {
    online.setPingListener((ms) => game.current?.setPing(ms));
    return () => online.setPingListener(null);
  }, [online.setPingListener]);

  const isOnlineMatch = screen !== "menu" && online.activeMatch !== null;
  const opponentLeft = isOnlineMatch && online.status === "disconnected";
  // A one-off visit to the range must not change the saved Practice tab.
  const [localMode, setLocalMode] = useState<"training" | "bots">("bots");
  const gameMode: GameMode = screen === "menu" ? "demo" : isOnlineMatch ? "online" : localMode;
  const teamSize: TeamSize = prefs.practiceSize;

  useEffect(() => {
    if (opponentLeft || !canvas.current || !overlay.current || !hud.current) return;
    const active = isOnlineMatch ? online.activeMatch : null;
    // The random pick is drawn for every match the page runs itself; online the server draws it.
    // A restart from the range's own panel (another opponent, the ally dummy) keeps the champion drawn.
    const restart = gameMode === "training" && rangeCarry.current !== null;
    const mine = random && gameMode !== "demo" && gameMode !== "online" ? (restart ? inPlay : drawChampion()) : champion;
    if (gameMode !== "demo") setInPlay(mine);
    // Bots play someone else from the roster, drawn afresh for every match (without repeats while there are enough).
    const others = playableChampions.map((c) => c.id).filter((id) => id !== mine);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j]!, others[i]!];
    }
    const r = run;
    const canvasEl = canvas.current;
    const overlayEl = overlay.current;
    const hudEl = hud.current;
    let g: Game | null = null;
    const players = {
      mode: gameMode,
      champion: mine,
      teamSize,
      others,
      difficulty,
      sparring: sparring ?? undefined,
      allyDummy: gameMode === "training" && allyDummy,
      online: active ?? undefined,
    };
    const build = (): Game => new Game({
      ...players,
      kit,
      // The demo fight behind the menu shows the arena that is picked.
      arena: arenaId,
      canvas: canvasEl,
      overlay: overlayEl,
      hud: hudEl,
      audio,
      voice,
      onMatchEnd: (won, score, summary) => {
        // The demo loops: the next fight comes in under the last picture of this one.
        if (gameMode === "demo") {
          if (game.current === g && g) crossFadeRef.current();
        }
        else {
          setResult({ won, score, summary });
          setScreen("end");
        }
      },
      onPause: setPaused,
      onTrainingStats: (s) => {
        if (game.current === g && g) freeRange.current = { freeCooldowns: s.freeCooldowns, freeEnergy: s.freeEnergy, basicTelegraphs: s.basicTelegraphs };
        setStats(s);
      },
      onLoadProgress: (share) => loadOf(r, { share }),
      onBegin: () => loadOf(r, { begun: true }),
    });
    const setUp = (): void => {
      const made = build();
      g = made;
      made.setPing(online.pingMs);
      made.setNetHold(netHold.current);
      // Read before anything is applied: every command reports the new match's stats, which would overwrite it.
      const free = freeRange.current;
      game.current = made;
      if (gameMode === "training") {
        made.setTuning(tuning);
        made.setFeel(feel);
        if (free.freeCooldowns) made.command({ t: "toggleFreeCooldowns" });
        if (free.freeEnergy) made.command({ t: "toggleFreeEnergy" });
        if (free.basicTelegraphs) made.command({ t: "toggleBasicTelegraphs" });
        const carry = rangeCarry.current;
        rangeCarry.current = null;
        if (carry) {
          if (carry.lab !== made.state.training.lab) made.command({ t: "toggleLab" });
          if (carry.dummyMoves) made.command({ t: "toggleDummyMove" });
          if (carry.dummyAttacks) made.command({ t: "toggleDummyAttack" });
        }
      }
      if (gameMode === "demo") startWarmup(made, champion);
      // Handle for Playwright smoke tests and console debugging.
      if (import.meta.env.DEV) (window as unknown as { __smash?: Game }).__smash = made;
    };
    // The demo starts at once. A match is built once its loading screen is on screen with the line-up's portraits
    // drawn: building it (the warm-ups start there) holds the page for a moment, and a portrait still on its way then
    // would show only after, the models it starts loading competing for the line. The small portraits it shows came
    // with the title screen (ui/loading.ts), so there is nothing to wait for unless that screen gave up before them.
    let frame = 0;
    let later = 0;
    let gone = false;
    if (gameMode === "demo") setUp();
    else {
      const lineup = lineupFor(players);
      loadOf(r, { lineup });
      const faces = [...lineup.allies, ...lineup.foes].flatMap((id) => PORTRAITS_SMALL[id] ?? []);
      // The end of the match shows the full portrait of the champion that was played (ui/EndScreen.tsx). The menu
      // has not shown it when the pick was random, and the portraits coming in behind the menu wait while a match
      // is on: asked for now, not waited for.
      const played = PORTRAITS[lineup.allies[0] ?? ""];
      if (played) void loadImage(played);
      void loadImages(faces, MATCH_PORTRAIT_WAIT_S).then(() => {
        if (!gone) frame = requestAnimationFrame(() => (later = window.setTimeout(setUp, 0)));
      });
    }
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(later);
      const made = g as Game | null;
      if (!made) return;
      made.dispose();
      if (game.current === made) game.current = null;
    };
    // A run owns its game until the run changes or the opponent disconnects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, opponentLeft]);

  const start = useCallback(() => {
    dropLeaving();
    audio.unlock();
    audio.play("ui_start");
    setPaused(false);
    setLastOnlineRole(null);
    setResult(null);
    setStats(EMPTY_STATS);
    setScreen("game");
    nextRun();
  }, [audio, dropLeaving, nextRun]);

  const toMenu = useCallback(() => {
    if (online.activeMatch || lastOnlineRole) {
      online.leaveRoom();
    }
    setPaused(false);
    setLastOnlineRole(null);
    setResult(null);
    // A range restarted from its panel and left before it was built: what it was to carry is not for the next one.
    rangeCarry.current = null;
    setScreen("menu");
    setChat([]);
    setFadeIn(true);
    nextRun();
  }, [lastOnlineRole, online, nextRun]);

  // A fighter the host's smaller format put among the spectators after the match has no rematch to ask for: it goes
  // back to the room's lobby, still in the room, to watch or take a seat again.
  const benched = screen === "end" && lastOnlineRole !== null && benchedAfterMatch(lobbyRoom, online.lobby?.myId);
  const clearOnlineMatch = online.clearActiveMatch;
  useEffect(() => {
    if (!benched) return;
    clearOnlineMatch();
    setPaused(false);
    setLastOnlineRole(null);
    setResult(null);
    setScreen("menu");
    setView("rooms");
    setFadeIn(true);
    nextRun();
  }, [benched, clearOnlineMatch, nextRun]);

  // The new demo fight starts at once; the old one's last picture lies above it and fades away.
  const crossFade = () => {
    if (screen !== "menu") return;
    dropLeaving();
    const frame = game.current?.still();
    if (frame) {
      setLeaving({ run, frame });
      swap.current = window.setTimeout(dropLeaving, LEAVE_MS);
    }
    setFadeIn(false);
    nextRun();
  };
  const crossFadeRef = useRef(crossFade);
  crossFadeRef.current = crossFade;

  const pick = (id: string) => {
    if (id !== RANDOM_PICK && !isChampionId(id)) return;
    audio.unlock();
    audio.play("ui_select");
    // The champion answers the pick, also when it is picked again; whoever was talking stops. The random pick has
    // nobody to answer it: the demo fight goes on with the champion shown last.
    voice.clear();
    if (id === RANDOM_PICK) {
      if ((roomPick ?? chosen) === RANDOM_PICK) return;
      setRandom(true);
      online.setChampion(RANDOM_PICK);
      return;
    }
    voice.say(MENU_SPEAKER, id, "select");
    if (id === (roomPick ?? chosen)) return;
    setRandom(false);
    online.setChampion(id);
    if (id === champion) return;
    setChampion(id);
    crossFade();
  };

  const pickArena = (id: ArenaId) => {
    if (id === arenaId) return;
    audio.unlock();
    audio.play("ui_click");
    setArenaId(id);
    crossFade();
  };

  const toggleOnlineRematch = useCallback(() => {
    audio.unlock();
    audio.play("ui_click");
    online.setRematch(!online.rematchState.mine);
  }, [audio, online]);

  const inGame = screen !== "menu";
  // The score reads "us : them": the online player's team is that of its slot (a duel's second player is team 1).
  const coop = online.activeMatch?.mode === "coop";
  const displayScore: [number, number] | null = result
    ? lastOnlineRole && teamOfSlot(lastOnlineSlot) === 1
      ? [result.score[1], result.score[0]]
      : result.score
    : null;
  // The online match's size: its champions are both teams, bots included.
  const onlineSize = online.activeMatch ? Math.max(1, Math.floor(online.activeMatch.champions.length / 2)) : 1;
  // A team match has a team-mate to talk to (a bot one offline too); a duel or the range has no team channel in the chat.
  const hasTeamMate = isOnlineMatch ? onlineSize > 1 : gameMode === "bots" && teamSize > 1;
  const level = difficultyLabels()[(isOnlineMatch && online.activeMatch?.difficulty) || difficulty];
  // What is played, as the loading screen and the end screen say it.
  const matchLabel = isOnlineMatch || lastOnlineRole
    ? coop
      ? t("Online · {{format}} against bots ({{level}})", { format: sizeLabel(onlineSize as TeamSize), level })
      : t("Online · {{format}}", { format: sizeLabel(onlineSize as TeamSize) })
    : gameMode === "training"
      ? t("Training range")
      : t("{{format}} against bots ({{level}})", { format: sizeLabel(teamSize), level });

  return (
    <>
      <canvas key={`stage-${stageGen}`} ref={canvas} className={screen === "menu" && fadeIn ? "stage demo" : "stage"} tabIndex={0} aria-label={t("Arena")} />
      <div key={`ov-${run}`} ref={overlay} className="ov" />
      {leaving !== null && (
        <div
          key={`still-${leaving.run}`}
          className="stage leaving"
          aria-hidden="true"
          ref={(el) => {
            if (el && el.firstChild !== leaving.frame) el.replaceChildren(leaving.frame);
          }}
        />
      )}
      <div ref={hud} className="hud" hidden={!inGame || screen === "end"} />

      {screen !== "menu" && load.gone && <Chat lines={chat} enabled={!paused && !(isOnlineMatch && opponentLeft)} teamChannel={hasTeamMate} onSend={sendChat} />}

      {screen === "game" && isOnlineMatch && !opponentLeft && (
        <NetBanner reconnecting={online.reconnecting} held={online.held} awayUntil={online.opponent?.awayUntil} coop={coop} />
      )}

      {screen === "menu" && online.lobby?.foundUntil != null && lobbyRoom?.visibility === "matched" && !online.activeMatch && (
        <MatchFound room={lobbyRoom} myId={online.lobby.myId} until={online.lobby.foundUntil} />
      )}

      {loading && <LoadingScreen champion={champion} audio={audio} warmup={warmup} onReveal={reveal} onDone={endLoading} />}

      {screen === "game" && !load.gone && !(isOnlineMatch && opponentLeft) && (
        <MatchLoading
          key={run}
          lineup={load.lineup}
          people={isOnlineMatch && online.activeMatch ? fightersOf(online.activeMatch) : null}
          arena={arenaName(isOnlineMatch && online.activeMatch ? online.activeMatch.arena : arenaId)}
          mode={matchLabel}
          share={load.share}
          begun={load.begun}
          waitingFor={isOnlineMatch ? (onlineSize > 1 ? t("Waiting for the other players") : coop ? t("Waiting for the team-mate") : t("Waiting for the opponent")) : null}
          onGone={loadGone}
        />
      )}

      {screen === "menu" && (
        <Menu
          champion={champion}
          random={random}
          view={view}
          prefs={prefs}
          difficulty={difficulty}
          arena={arenaId}
          online={online}
          audio={audio}
          chat={chat}
          onChampion={pick}
          onArena={pickArena}
          onView={(next) => {
            audio.play("ui_click");
            // Leaving the rooms leaves the room one was in (the P2P room too).
            if (next !== "rooms" && view === "rooms" && online.code) online.leaveRoom();
            setView(next);
          }}
          onPrefs={setPrefs}
          onDifficulty={setDifficulty}
          onRoomChat={sendRoomChat}
          onStart={() => {
            setLocalMode(prefs.practiceKind);
            start();
          }}
          onTry={() => {
            setLocalMode("training");
            start();
          }}
        />
      )}

      {screen === "game" && load.gone && gameMode === "training" && !paused && (
        <TrainingPanel
          champion={inPlay}
          stats={stats}
          tuning={tuning}
          feel={feel}
          sparring={sparring}
          onSparring={(next) => {
            rangeCarry.current = { dummyMoves: stats.dummyMoves, dummyAttacks: stats.dummyAttacks, lab: stats.lab };
            setSparring(next);
            setStats(EMPTY_STATS);
            nextRun();
          }}
          allyDummy={allyDummy}
          onAllyDummy={(on) => {
            rangeCarry.current = { dummyMoves: stats.dummyMoves, dummyAttacks: stats.dummyAttacks, lab: stats.lab };
            setAllyDummy(on);
            setStats(EMPTY_STATS);
            nextRun();
          }}
          onChampion={(id) => {
            if (!isChampionId(id) || id === inPlay) return;
            rangeCarry.current = { dummyMoves: stats.dummyMoves, dummyAttacks: stats.dummyAttacks, lab: stats.lab };
            // The menu's pick follows, so the menu opens on the champion last played (not on the random pick).
            setRandom(false);
            setChampion(id);
            online.setChampion(id);
            setStats(EMPTY_STATS);
            nextRun();
          }}
          onCommand={(c) => game.current?.command(c)}
          onTuning={(t) => {
            setTuning((now) => ({ ...now, ...t }));
            game.current?.setTuning(t);
          }}
          onFeel={(f) => {
            setFeel((now) => ({ ...now, ...f }));
            game.current?.setFeel(f);
          }}
          kit={kit}
          onKit={(next) => {
            setKit(next);
            game.current?.setKit(next);
          }}
        />
      )}

      {screen === "game" && isOnlineMatch && opponentLeft && (
        <div className="screen">
          <div className="panel small">
            {online.transport === "server" && online.error ? (
              // Our own connection to the server is gone (it could not be taken back): not the other player's.
              <>
                <h1>{t("Disconnected from the game server")}</h1>
                <p className="sub">{t(online.error.text, online.error.vars)}</p>
              </>
            ) : (
              <>
                <h1>{coop ? t("Team-mate disconnected") : t("Opponent disconnected")}</h1>
                <p className="sub">{coop ? t("The connection to the team-mate was lost.") : t("The connection to the opponent was lost.")}</p>
              </>
            )}
            <div className="row">
              <button className="go" onClick={toMenu}>
                {t("Back to menu")}
              </button>
            </div>
          </div>
        </div>
      )}

      {screen === "game" && paused && !opponentLeft && (
        <PauseMenu online={isOnlineMatch} audio={audio} onResume={() => game.current?.setPaused(false)} onLeave={toMenu} />
      )}

      {screen === "end" && result && displayScore && (
        <EndScreen
          won={result.won}
          score={displayScore}
          summary={result.summary}
          label={matchLabel}
          champion={roomPick ?? chosen}
          onlineRole={lastOnlineRole}
          onlineCoop={coop}
          online={online}
          onChampion={pick}
          onRematch={start}
          onToggleOnlineRematch={toggleOnlineRematch}
          onMenu={toMenu}
        />
      )}
    </>
  );
}
