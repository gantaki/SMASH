// Rooms: the list of public rooms on the game server, a room of one's own, a room joined by its code (ADR 0057). Its
// filters are the format and who is played against; a full room or one in a match cannot be joined from the list.

import { useState } from "react";
import { getChampion, type ArenaId } from "@smash/content";
import { ROOM_NAME_MAX_LENGTH, seatsOf, type Opponents, type RoomSummary, type TeamSize } from "@smash/protocol";
import type { ServerLobby } from "../net/serverLobby.ts";
import type { RoomError } from "../net/useOnlineRoom.ts";
import { arenaName } from "../i18n/content.ts";
import { t } from "../i18n/t.ts";
import { ARENA_THUMBS, TILES } from "./art.ts";
import { ArenaCard, ArenaChooser, Seg, SizeSeg, sizeLabel } from "./menuParts.tsx";
import { CloseButton } from "./Practice.tsx";

/** A room's name as shown: its own, or its host's room. */
export const roomTitle = (name: string, hostName: string): string => name || t("{{name}}'s room", { name: hostName });

const roomFull = (r: RoomSummary): boolean => r.players.length >= seatsOf(r.format);

export interface RoomsProps {
  lobby: ServerLobby;
  error: RoomError | null;
  /** A room is being joined or made. */
  waiting: boolean;
  onClose(): void;
}

export function Rooms({ lobby, error, waiting, onClose }: RoomsProps) {
  const [size, setSize] = useState<TeamSize | 0>(0);
  const [vs, setVs] = useState<Opponents | "any">("any");
  const [hideFull, setHideFull] = useState(false);
  const shown = lobby.rooms.filter((r) => (size === 0 || r.format.size === size) && (vs === "any" || r.format.vs === vs) && (!hideFull || (!roomFull(r) && !r.playing)));
  return (
    <section className="sheet rooms" aria-label={t("Rooms")}>
      <div className="sheet-head">
        <div className="row">
          <h2>{t("Rooms")}</h2>
          <span className="chip">
            <i className={lobby.up ? "dot on" : "dot"} />
            {lobby.up ? t("{{count}} open", { count: lobby.rooms.length }) : t("Server offline")}
          </span>
        </div>
        <div className="row filters">
          <Seg<TeamSize | 0> value={size} label={t("Format")} options={[{ id: 0, label: t("All") }, ...([1, 2, 3] as const).map((s) => ({ id: s, label: sizeLabel(s) }))]} onChange={setSize} />
          <Seg<Opponents | "any">
            value={vs}
            label={t("Against")}
            options={[
              { id: "any", label: t("All") },
              { id: "players", label: t("Players") },
              { id: "bots", label: t("Bots") },
            ]}
            onChange={setVs}
          />
          <label className="switch-row">
            <input type="checkbox" className="switch" checked={hideFull} onChange={(e) => setHideFull(e.target.checked)} />
            {t("Hide full")}
          </label>
          <CloseButton onClick={onClose} />
        </div>
      </div>
      <div className="rooms-body">
        <div className="room-list" role="list">
          {shown.length === 0 && <p className="empty">{lobby.rooms.length === 0 ? t("No open rooms yet: make the first one.") : t("No room matches these filters.")}</p>}
          {shown.map((r) => (
            <RoomRow key={r.code} room={r} disabled={waiting} onJoin={() => lobby.joinRoom(r.code)} />
          ))}
        </div>
        <CreateRoom lobby={lobby} waiting={waiting} error={error} />
      </div>
    </section>
  );
}

function RoomRow({ room, disabled, onJoin }: { room: RoomSummary; disabled: boolean; onJoin(): void }) {
  const full = roomFull(room);
  const teams = room.format.vs === "players" ? ([0, 1] as const) : ([0] as const);
  return (
    <div className="room-row" role="listitem">
      <span className="arena-thumb" style={{ backgroundImage: `url(${ARENA_THUMBS[room.arena]})` }}>
        <b>{arenaName(room.arena)}</b>
      </span>
      <span className="room-name">
        <b>{roomTitle(room.name, room.hostName)}</b>
        <small>{t("Host: {{name}}", { name: room.hostName })}</small>
      </span>
      <span className="room-format">
        <span className="chip gold">{sizeLabel(room.format.size)}</span>
        <span className={room.format.vs === "bots" ? "chip bots" : "chip"}>{room.format.vs === "bots" ? t("vs bots") : t("vs players")}</span>
      </span>
      <span className="room-seats">
        <span className="seats">
          {teams.map((team) => (
            <span key={team} className={`seat-team t${team}`}>
              {Array.from({ length: room.format.size }, (_, i) => {
                const champion = room.players.filter((p) => p.team === team)[i]?.champion;
                const tile = champion ? TILES[champion] : undefined;
                return <i key={i} title={champion ? getChampion(champion).name : t("Open seat")}>{tile && <img src={tile} alt="" draggable={false} />}</i>;
              })}
            </span>
          ))}
        </span>
        <small>
          {room.players.length}/{seatsOf(room.format)}
          {room.spectators > 0 && ` · ${t("{{count}} watching", { count: room.spectators })}`}
        </small>
      </span>
      <span className="room-act">
        {room.playing ? (
          <span className="chip mut">{t("Playing")}</span>
        ) : (
          <button className="go sm" disabled={disabled} onClick={onJoin} title={full ? t("Every seat is taken: you would watch") : undefined}>
            {full ? t("Watch") : t("Join")}
          </button>
        )}
      </span>
    </div>
  );
}

function CreateRoom({ lobby, waiting, error }: { lobby: ServerLobby; waiting: boolean; error: RoomError | null }) {
  const [name, setName] = useState("");
  const [size, setSize] = useState<TeamSize>(1);
  const [vs, setVs] = useState<Opponents>("players");
  const [arena, setArena] = useState<ArenaId>("classic");
  const [secret, setSecret] = useState(false);
  const [code, setCode] = useState("");
  const [choosing, setChoosing] = useState(false);
  return (
    <div className="create-room">
      <h3>{t("Create room")}</h3>
      <input
        className="field-input"
        value={name}
        maxLength={ROOM_NAME_MAX_LENGTH}
        placeholder={roomTitle("", lobby.name)}
        aria-label={t("Room name")}
        onChange={(e) => setName(e.target.value)}
      />
      <SizeSeg value={size} onChange={setSize} />
      <Seg<Opponents>
        value={vs}
        label={t("Against")}
        options={[
          { id: "players", label: t("Vs players") },
          { id: "bots", label: t("Vs bots") },
        ]}
        onChange={setVs}
      />
      <ArenaCard arena={arena} onClick={() => setChoosing(true)} />
      <label className="switch-row">
        <input type="checkbox" className="switch" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
        {t("Private: by code only")}
      </label>
      <button className="go" disabled={waiting} onClick={() => lobby.createRoom({ name, format: { size, vs }, arena, visibility: secret ? "private" : "public" })}>
        {t("Create")}
      </button>
      <form
        className="join-code"
        onSubmit={(e) => {
          e.preventDefault();
          lobby.joinRoom(code);
        }}
      >
        <input className="field-input code" value={code} maxLength={4} placeholder={t("Code")} aria-label={t("Room code")} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button className="ghost" disabled={waiting || code.trim().length === 0}>
          {t("Join")}
        </button>
      </form>
      {error && <p className="keys warn">{t(error.text, error.vars)}</p>}
      {choosing && <ArenaChooser many={false} selected={[arena]} onChange={(a) => a[0] && setArena(a[0])} onClose={() => setChoosing(false)} />}
    </div>
  );
}
