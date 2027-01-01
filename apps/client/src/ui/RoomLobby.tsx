// Inside a room on the game server (ADR 0058): what the room plays (the host's controls; for everyone else a line that
// says it, not greyed controls), the two teams' seats, the spectators, Ready (against players) or the host's Start
// (against bots), and the room's chat. Whoever comes in watches until they take a free seat; nobody shuffles the teams.

import { useEffect, useRef, useState } from "react";
import type { BotDifficulty } from "@smash/content";
import { ROOM_SPECTATORS, createChatLimiter, freeTeamOf, sanitizeChatText, teamSeatsOf, CHAT_MAX_LENGTH, type Opponents, type RoomPlayer, type RoomState } from "@smash/protocol";
import type { ServerLobby } from "../net/serverLobby.ts";
import type { RoomError } from "../net/useOnlineRoom.ts";
import { arenaName } from "../i18n/content.ts";
import { t } from "../i18n/t.ts";
import { ARENA_THUMBS } from "./art.ts";
import type { ChatLine } from "./chatLog.ts";
import { Title } from "./Mastery.tsx";
import { ArenaCard, ArenaChooser, DifficultyPips, PickFace, Seg, SizeSeg, Skull, difficultyLabels, pickColor, pickName, sizeLabel } from "./menuParts.tsx";
import { BackButton } from "./Practice.tsx";
import { roomTitle } from "./Rooms.tsx";

export interface RoomLobbyProps {
  lobby: ServerLobby;
  room: RoomState;
  error: RoomError | null;
  chat: readonly ChatLine[];
  onSend(text: string): void;
  onReady(ready: boolean): void;
  onLeave(): void;
}

export function RoomLobby({ lobby, room, error, chat, onSend, onReady, onLeave }: RoomLobbyProps) {
  const [choosing, setChoosing] = useState(false);
  const [copied, setCopied] = useState(false);
  const me = room.players.find((p) => p.id === lobby.myId);
  const host = room.hostId === lobby.myId;
  const hostName = room.players.find((p) => p.id === room.hostId)?.name ?? "";
  const bots = room.format.vs === "bots";
  const seated = room.players.filter((p) => p.team !== null);
  const watching = room.players.filter((p) => p.team === null);
  const seats = teamSeatsOf(room.format, 0) + teamSeatsOf(room.format, 1);
  const free = freeTeamOf(room.format, room.players);
  const copy = () => {
    void navigator.clipboard?.writeText(`${location.origin}/r/${room.code}`).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <section className="sheet room-lobby" aria-label={roomTitle(room.name, hostName)}>
      <div className="sheet-head">
        <div className="row">
          <BackButton label={t("Leave")} text onClick={onLeave} />
          <h2>{roomTitle(room.name, hostName)}</h2>
          <span className="chip gold code" title={t("Room code")}>
            {room.code}
          </span>
          <span className="chip">{room.visibility === "private" ? t("Private") : t("Public")}</span>
          <span className="chip" title={t("Seats taken")}>
            {seated.length} / {seats}
          </span>
        </div>
        <div className="row">
          <button className="ghost sm" onClick={copy}>
            {copied ? t("Copied") : t("Copy link")}
          </button>
        </div>
      </div>

      <div className="lobby-body">
        <div className="lobby-main">
          <div className="lobby-scroll">
            {host ? (
              <div className={bots ? "room-settings with-bots" : "room-settings"}>
                <div className="field">
                  <span>{t("Format")}</span>
                  <SizeSeg value={room.format.size} onChange={(size) => lobby.configure({ format: { ...room.format, size } })} />
                </div>
                <div className="field">
                  <span>{t("Against")}</span>
                  <Seg<Opponents>
                    value={room.format.vs}
                    label={t("Against")}
                    options={[
                      { id: "players", label: t("Players") },
                      { id: "bots", label: t("Bots") },
                    ]}
                    onChange={(vs) => lobby.configure({ format: { ...room.format, vs } })}
                  />
                </div>
                {bots && (
                  <div className="field">
                    <span>{t("Bot difficulty")}</span>
                    <DifficultyPips value={room.difficulty} onChange={(difficulty) => lobby.configure({ difficulty })} />
                  </div>
                )}
                <div className="field">
                  <span>{t("Arena")}</span>
                  <ArenaCard arena={room.arena} onClick={() => setChoosing(true)} />
                </div>
              </div>
            ) : (
              // Not the host's: what the room plays as a line to read, never as controls that do not answer.
              <div className="room-plays">
                <span className="arena-thumb" style={{ backgroundImage: `url(${ARENA_THUMBS[room.arena]})` }} />
                <span className="room-plays-text">
                  <b>
                    <span className="chip gold">{sizeLabel(room.format.size)}</span>
                    <span className={bots ? "chip bots" : "chip"}>{bots ? t("vs bots") : t("vs players")}</span>
                    {bots && <span className="chip">{difficultyLabels()[room.difficulty]}</span>}
                    {arenaName(room.arena)}
                  </b>
                  <small>{t("{{name}} sets the room rules", { name: hostName })}</small>
                </span>
              </div>
            )}

            <div className={bots ? "teams vs-bots" : "teams"}>
              <TeamColumn room={room} team={0} myId={lobby.myId} onSit={() => lobby.sit(0)} />
              <div className="vs" aria-hidden="true">
                VS
              </div>
              {bots ? <BotColumn size={room.format.size} difficulty={room.difficulty} /> : <TeamColumn room={room} team={1} myId={lobby.myId} onSit={() => lobby.sit(1)} />}
            </div>

            <div className="spectators">
              <span className="field-label">
                {t("Spectators")} · {watching.length}/{ROOM_SPECTATORS}
              </span>
              <span className="spectator-list">
                {watching.length === 0 && <i className="none">{t("Nobody watching")}</i>}
                {watching.map((p) => (
                  <span key={p.id} className={p.id === lobby.myId ? "spectator me" : "spectator"}>
                    {p.name}
                  </span>
                ))}
              </span>
              {me && me.team !== null && !room.playing && (
                <button className="ghost sm" onClick={() => lobby.sit(null)}>
                  {t("Watch")}
                </button>
              )}
            </div>

          </div>

          {/* The main button keeps to the bottom of the window, however much is above it. */}
          <div className="room-actions">
            {error && <p className="keys warn">{t(error.text, error.vars)}</p>}
            <LobbyAction room={room} me={me} host={host} hostName={hostName} free={free} onReady={onReady} onStart={lobby.start} onSit={(team) => lobby.sit(team)} />
          </div>
        </div>

        <RoomChat lines={chat} onSend={onSend} />
      </div>
      {choosing && <ArenaChooser many={false} selected={[room.arena]} onChange={(a) => a[0] && lobby.configure({ arena: a[0] })} onClose={() => setChoosing(false)} />}
    </section>
  );
}

function TeamColumn({ room, team, myId, onSit }: { room: RoomState; team: 0 | 1; myId: string | null; onSit(): void }) {
  const players = room.players.filter((p) => p.team === team);
  const size = teamSeatsOf(room.format, team);
  const mine = room.players.find((p) => p.id === myId);
  const bots = room.format.vs === "bots";
  const ready = players.filter((p) => p.ready).length;
  return (
    <div className={`team-col t${team}`}>
      <div className="team-head">
        <span>{bots ? t("Your team") : team === 0 ? t("Team 1") : t("Team 2")}</span>
        {!bots && <small>{t("{{count}} ready", { count: ready })}</small>}
      </div>
      {Array.from({ length: size }, (_, i) => {
        const p = players[i];
        if (p) return <SeatRow key={p.id} player={p} me={p.id === myId} host={p.id === room.hostId} showReady={!bots} />;
        return (
          <div key={`open-${i}`} className="seat open">
            <span>{bots ? t("Open seat: a bot ally plays it") : t("Open seat")}</span>
            {mine?.team !== team && !room.playing && i === players.length && (
              <button className="ghost sm" onClick={onSit}>
                {mine?.team === null ? t("Sit here") : t("Move here")}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SeatRow({ player, me, host, showReady }: { player: RoomPlayer; me: boolean; host: boolean; showReady: boolean }) {
  const tags = [me && t("you"), host && t("host")].filter(Boolean).join(", ");
  return (
    <div className={me ? "seat me" : "seat"} style={{ "--c": pickColor(player.champion) } as React.CSSProperties}>
      <span className="seat-face">
        <PickFace pick={player.champion} />
      </span>
      <span className="seat-text">
        <b>
          <span>{player.name}</span>
          {tags && <small>· {tags}</small>}
        </b>
        <span>{pickName(player.champion)}</span>
        <Title champion={player.champion} level={player.level} />
      </span>
      {typeof player.away === "number" ? (
        <span className="chip warn">{t("Away")}</span>
      ) : showReady ? (
        <span className={player.ready ? "chip ok" : "chip mut"}>{player.ready ? t("Ready") : t("Picking")}</span>
      ) : null}
    </div>
  );
}

function BotColumn({ size, difficulty }: { size: number; difficulty: BotDifficulty }) {
  const level = difficultyLabels()[difficulty];
  return (
    <div className="team-col t1 bots">
      <div className="team-head">
        <span>{t("Bots")}</span>
        <small>{level}</small>
      </div>
      {Array.from({ length: size }, (_, i) => (
        <div key={i} className="seat bot">
          <span className="seat-face">
            <Skull />
          </span>
          <span className="seat-text">
            <b>{t("Bot")}</b>
            <span>{t("Picked at the start")}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function LobbyAction(p: { room: RoomState; me: RoomPlayer | undefined; host: boolean; hostName: string; free: 0 | 1 | null; onReady(ready: boolean): void; onStart(): void; onSit(team: 0 | 1): void }) {
  const { room, me } = p;
  if (room.playing) return <p className="lobby-note">{t("Match in progress")}</p>;
  if (!me) return null;
  const seated = room.players.filter((q) => q.team !== null);
  const start = (
    <button className="go big" disabled={seated.length === 0 || seated.some((q) => typeof q.away === "number")} onClick={p.onStart}>
      {t("Start")}
    </button>
  );
  if (me.team === null) {
    // Against bots the host starts with whoever sits, watching or not.
    if (room.format.vs === "bots" && p.host && seated.length > 0) return start;
    return p.free === null ? (
      <p className="lobby-note">{t("Every seat is taken: you watch until one is free.")}</p>
    ) : (
      <button className="go big" onClick={() => p.onSit(p.free!)}>
        {t("Take a seat")}
      </button>
    );
  }
  if (room.format.vs === "bots") {
    return p.host ? start : <p className="lobby-note">{t("{{name}} starts the match.", { name: p.hostName })}</p>;
  }
  const missing = 2 * room.format.size - seated.length;
  return (
    <>
      <button className="go big" aria-pressed={me.ready} onClick={() => p.onReady(!me.ready)}>
        {me.ready ? t("Ready ✓") : t("Ready")}
      </button>
      <p className="lobby-note">
        {missing > 0 ? t("Waiting for {{count}} more to take a seat", { count: missing }) : seated.every((q) => q.ready) ? t("Starting…") : t("Starts when everyone is ready")}
      </p>
    </>
  );
}

/** The room's chat: everyone in it, spectators too. Enter sends. */
function RoomChat({ lines, onSend }: { lines: readonly ChatLine[]; onSend(text: string): void }) {
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const limiter = useRef(createChatLimiter());
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <div className="room-chat">
      <span className="field-label">{t("Room chat")}</span>
      <div className="room-chat-log" ref={log}>
        {lines.length === 0 && <i className="none">{t("Message everyone in the room")}</i>}
        {lines.map((line) => (
          <div key={line.id}>
            <b className={line.side}>{line.from}:</b> {line.text}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = sanitizeChatText(draft);
          if (!text || !limiter.current.take(Date.now())) return;
          onSend(text);
          setDraft("");
        }}
      >
        <input className="field-input" value={draft} maxLength={CHAT_MAX_LENGTH} placeholder={t("Say something…")} aria-label={t("Room chat")} onChange={(e) => setDraft(e.target.value)} />
      </form>
    </div>
  );
}

