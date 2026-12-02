import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { defaultTuning, isChampionId, playableChampions, type ArenaId, type BotDifficulty, type ChampionId, type Tuning } from "@smash/content";
import { AudioEngine } from "./audio/AudioEngine.ts";
import { MENU_MUSIC } from "./audio/manifest.ts";
import { VoiceDirector } from "./audio/voice/VoiceDirector.ts";
import { Game, type GameMode, type MatchSummary, type TrainingStats } from "./game/Game.ts";
import { DEFAULT_FEEL, type ViewFeel } from "./game/render/feel.ts";
import type { KitPatch } from "./game/kitTuning.ts";
import { useOnlineRoom } from "./net/useOnlineRoom.ts";
import type { ChatChannel } from "@smash/protocol";
import { Chat } from "./ui/Chat.tsx";
import { appendChatLine, type ChatLine } from "./ui/chatLog.ts";
import { EndScreen } from "./ui/EndScreen.tsx";
import { LoadingScreen } from "./ui/LoadingScreen.tsx";
import { Menu, type PlayMode } from "./ui/Menu.tsx";
import { PauseMenu } from "./ui/PauseMenu.tsx";
import { TrainingPanel } from "./ui/TrainingPanel.tsx";

type Screen = "menu" | "game" | "end";

/** How long the old demo fight keeps playing over the new one while it fades out; matches `stage-leave` in styles.css. */
const LEAVE_MS = 650;
/** Who says the champion select's lines, for the voice director. */
const MENU_SPEAKER = "menu";
const EMPTY_STATS: TrainingStats = { dps: 0, lastHit: 0, total: 0, taken: 0, dummyMoves: false, suddenDeath: false, lab: false, freeCooldowns: false, freeEnergy: false };

const defaultChampion = (): ChampionId => {
  const id = playableChampions[0]!.id;
  return isChampionId(id) ? id : "pyra";
};

export function App() {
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
  const [champion, setChampion] = useState<ChampionId>(defaultChampion);
  const [mode, setMode] = useState<PlayMode>(() => (location.pathname.startsWith("/r/") ? "online" : "duel"));
  const [difficulty, setDifficulty] = useState<BotDifficulty>("normal");
  const [arenaId, setArenaId] = useState<ArenaId>("classic");
  const [paused, setPaused] = useState(false);
  const [opponentLeft, setOpponentLeft] = useState(false);
  const [lastOnlineRole, setLastOnlineRole] = useState<"host" | "guest" | null>(null);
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
  // The range's free buttons and energy, as last switched: the next training match starts with them the same way.
  const freeRange = useRef({ freeCooldowns: false, freeEnergy: false });
  // Bumping the run number gives the next match a fresh canvas (and WebGL context).
  const [run, setRun] = useState(0);
  // A champion swap is a cross-fade, not a cut: the old demo fight keeps playing on its own canvas, laid over the new
  // one, until it has faded out. `leaving` is the run number of that old fight, `leavingGame` the game still driving it.
  const [leaving, setLeaving] = useState<number | null>(null);
  const leavingGame = useRef<Game | null>(null);
  // Set just before a swap so that the effect cleanup hands the old game over instead of disposing it.
  const handOver = useRef(false);
  // The demo fades in from the background only when there is nothing to cross-fade from (first load, back from a match).
  const [fadeIn, setFadeIn] = useState(true);
  const swap = useRef(0);

  const online = useOnlineRoom(champion, arenaId, difficulty);

  const [chat, setChat] = useState<ChatLine[]>([]);
  const chatId = useRef(0);
  const pushChat = useCallback((line: Omit<ChatLine, "id" | "at">) => {
    setChat((lines) => appendChatLine(lines, { ...line, id: ++chatId.current, at: performance.now() }));
  }, []);
  // No chat is shown in the menu: a message that arrives there would only turn up in the next match.
  const inMenu = useRef(true);
  inMenu.current = screen === "menu";
  // In a duel whatever reaches us came from the other side; in co-op from our team-mate.
  const peerSide = online.mode === "coop" ? "ally" : "foe";
  useEffect(() => {
    online.setChatListener((packet, from) => {
      if (!inMenu.current) pushChat({ ...packet, from, side: peerSide });
    });
    return () => online.setChatListener(null);
  }, [online.setChatListener, pushChat, peerSide]);
  const sendChat = useCallback(
    (channel: ChatChannel, text: string) => {
      pushChat({ channel, text, from: online.me.name, side: "me" });
      online.sendChat({ channel, text });
    },
    [online.me.name, online.sendChat, pushChat],
  );

  const dropLeaving = useCallback(() => {
    window.clearTimeout(swap.current);
    leavingGame.current?.dispose();
    leavingGame.current = null;
    setLeaving(null);
  }, []);

  // Browsers only allow audio after a user gesture: start loading sounds on the first click anywhere.
  useEffect(() => {
    const unlock = () => audio.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, [audio]);

  // The menu has its own track. It starts on the first gesture (the browser holds audio until then); a match's track
  // replaces it, and it comes back with the menu.
  useEffect(() => {
    if (screen !== "menu") return;
    audio.playMusic(MENU_MUSIC, MENU_MUSIC);
    return () => audio.stopMusic(MENU_MUSIC);
  }, [audio, screen]);

  // A pick is answered at once, so every champion's select lines are fetched up front; the rest of a pack comes with
  // the pick, in time for the fight.
  useEffect(() => voice.preload(playableChampions.map((c) => c.id), ["select"]), [voice]);
  useEffect(() => voice.preload([champion]), [voice, champion]);

  useEffect(() => {
    if (!online.activeMatch) return;
    dropLeaving();
    setOpponentLeft(false);
    setPaused(false);
    setResult(null);
    setLastOnlineRole(online.activeMatch.role);
    setScreen("game");
    setRun((n) => n + 1);
  }, [online.activeMatch]);

  useEffect(() => {
    game.current?.setPing(online.pingMs);
  }, [online.pingMs, run]);

  useEffect(() => {
    online.setPingListener((ms) => game.current?.setPing(ms));
    return () => online.setPingListener(null);
  }, [online.setPingListener]);

  const isOnlineMatch = screen !== "menu" && online.activeMatch !== null;
  const gameMode: GameMode = screen === "menu" ? "demo" : isOnlineMatch ? "online" : mode === "online" ? "duel" : mode;

  useEffect(() => {
    if (!canvas.current || !overlay.current || !hud.current) return;
    const active = isOnlineMatch ? online.activeMatch : null;
    // Bots play someone else from the roster, drawn afresh for every match (without repeats while there are enough).
    const others = playableChampions.map((c) => c.id).filter((id) => id !== champion);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j]!, others[i]!];
    }
    const pick = (i: number) => others[i % Math.max(1, others.length)] ?? champion;
    const g = new Game({
      mode: gameMode,
      champion,
      opponent: pick(0),
      ally: pick(2),
      opponent2: pick(1),
      difficulty,
      sparring: sparring ?? undefined,
      kit,
      // The demo fight behind the menu shows the arena that is picked.
      arena: arenaId,
      canvas: canvas.current,
      overlay: overlay.current,
      hud: hud.current,
      audio,
      voice,
      online: active
        ? {
            role: active.role,
            seed: active.seed,
            hostChampion: active.hostChampion,
            guestChampion: active.guestChampion,
            arena: active.arena,
            mode: active.mode,
            bots: active.bots,
            difficulty: active.difficulty,
            room: active.room,
            onOpponentLeft: () => setOpponentLeft(true),
          }
        : undefined,
      onMatchEnd: (won, score, summary) => {
        // A demo that is fading out may still finish its match: only the current one restarts the loop.
        if (gameMode === "demo") {
          if (game.current === g) setRun((n) => n + 1);
        }
        else {
          setResult({ won, score, summary });
          setScreen("end");
        }
      },
      onPause: setPaused,
      onTrainingStats: (s) => {
        if (game.current === g) freeRange.current = { freeCooldowns: s.freeCooldowns, freeEnergy: s.freeEnergy };
        setStats(s);
      },
    });
    g.setPing(online.pingMs);
    // Read before anything is applied: every command reports the new match's stats, which would overwrite it.
    const free = freeRange.current;
    game.current = g;
    if (gameMode === "training") {
      g.setTuning(tuning);
      g.setFeel(feel);
      if (free.freeCooldowns) g.command({ t: "toggleFreeCooldowns" });
      if (free.freeEnergy) g.command({ t: "toggleFreeEnergy" });
    }
    // Handle for Playwright smoke tests and console debugging.
    if (import.meta.env.DEV) (window as unknown as { __smash?: Game }).__smash = g;
    return () => {
      if (handOver.current) handOver.current = false;
      else g.dispose();
      if (game.current === g) game.current = null;
    };
    // The match is rebuilt only when a new run starts; menu selections apply to the next run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const start = useCallback(() => {
    dropLeaving();
    audio.unlock();
    audio.play("ui_click");
    setPaused(false);
    setOpponentLeft(false);
    setLastOnlineRole(null);
    setResult(null);
    setStats(EMPTY_STATS);
    setScreen("game");
    setRun((n) => n + 1);
  }, [audio, dropLeaving]);

  const toMenu = useCallback(() => {
    if (online.activeMatch || lastOnlineRole) {
      online.leaveRoom();
    }
    setPaused(false);
    setOpponentLeft(false);
    setLastOnlineRole(null);
    setResult(null);
    setScreen("menu");
    setChat([]);
    setFadeIn(true);
    setRun((n) => n + 1);
  }, [lastOnlineRole, online]);

  // The new demo fight starts at once; the old one plays on above it and fades away.
  const crossFade = () => {
    if (screen !== "menu") return;
    dropLeaving();
    leavingGame.current = game.current;
    handOver.current = game.current !== null;
    setLeaving(run);
    setFadeIn(false);
    setRun((n) => n + 1);
    swap.current = window.setTimeout(dropLeaving, LEAVE_MS);
  };

  const pick = (id: string) => {
    if (!isChampionId(id)) return;
    audio.unlock();
    audio.play("ui_click");
    // The champion answers the pick, also when it is picked again; whoever was talking stops.
    voice.clear();
    voice.say(MENU_SPEAKER, id, "select");
    if (id === champion) return;
    setChampion(id);
    online.setChampion(id);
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
  // The score reads "us : them": a duel's guest is team 1, a co-op guest is on the host's team.
  const coop = online.activeMatch?.mode === "coop";
  const displayScore: [number, number] | null = result
    ? lastOnlineRole === "guest" && !coop
      ? [result.score[1], result.score[0]]
      : result.score
    : null;

  return (
    <>
      <canvas key={`stage-${run}`} ref={canvas} className={screen === "menu" && fadeIn ? "stage demo" : "stage"} tabIndex={0} aria-label="Arena" />
      <div key={`ov-${run}`} ref={overlay} className="ov" />
      {leaving !== null && <canvas key={`stage-${leaving}`} className="stage leaving" aria-hidden="true" />}
      {leaving !== null && <div key={`ov-${leaving}`} className="ov leaving" />}
      <div ref={hud} className="hud" hidden={!inGame || screen === "end"} />

      {screen !== "menu" && <Chat lines={chat} enabled={!paused && !(isOnlineMatch && opponentLeft)} onSend={sendChat} />}

      {loading && <LoadingScreen champion={champion} onDone={endLoading} />}

      {screen === "menu" && (
        <Menu
          champion={champion}
          mode={mode}
          difficulty={difficulty}
          arena={arenaId}
          online={online}
          audio={audio}
          onChampion={pick}
          onArena={pickArena}
          onMode={setMode}
          onDifficulty={setDifficulty}
          onStart={start}
        />
      )}

      {screen === "game" && mode === "training" && !isOnlineMatch && !paused && (
        <TrainingPanel
          champion={champion}
          stats={stats}
          tuning={tuning}
          feel={feel}
          sparring={sparring}
          onSparring={(next) => {
            setSparring(next);
            setStats(EMPTY_STATS);
            setRun((n) => n + 1);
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
            <h1>{coop ? "Team-mate disconnected" : "Opponent disconnected"}</h1>
            <p className="sub">The P2P connection to the {coop ? "team-mate" : "opponent"} was lost.</p>
            <div className="row">
              <button className="go" onClick={toMenu}>
                Back to menu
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
          mode={mode}
          difficulty={difficulty}
          champion={champion}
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
