// Rooms: the list of public rooms on the game server, a room of one's own, a room joined by its code (ADR 0058). The
// list is the screen: over it, the way in by a code and the one button that makes a room (its form is a window of its
// own, so that the format is chosen in one place at a time); the filters stand over the list only while there is a
// room to filter, drawn as quiet chips, not as the settings' gold strip. A full room is watched, not joined.

import { useEffect, useState } from "react";
import type { ArenaId } from "@smash/content";
import { ROOM_NAME_MAX_LENGTH, seatsOf, type Opponents, type RoomSummary, type TeamSize } from "@smash/protocol";
import type { ServerLobby } from "../net/serverLobby.ts";
import type { RoomError } from "../net/useOnlineRoom.ts";
import { arenaName } from "../i18n/content.ts";
import { t } from "../i18n/t.ts";
import { ARENA_THUMBS, MODE_ART } from "./art.ts";
import { ArenaCard, ArenaChooser, PickFace, Seg, SizeSeg, pickName, sizeLabel } from "./menuParts.tsx";
import { BackButton } from "./Practice.tsx";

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
  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState("");
  const shown = lobby.rooms.filter((r) => (size === 0 || r.format.size === size) && (vs === "any" || r.format.vs === vs) && (!hideFull || (!roomFull(r) && !r.playing)));
  const none = lobby.rooms.length === 0;
  return (
    <section className="sheet rooms" aria-label={t("Rooms")}>
      <div className="sheet-head">
        <div className="row">
          <BackButton onClick={onClose} />
          <h2>{t("Rooms")}</h2>
          <span className="chip">
            <i className={lobby.up ? "dot on" : "dot"} />
            {lobby.up ? t("{{count}} open", { count: lobby.rooms.length }) : t("Server offline")}
          </span>
        </div>
        <div className="row">
          <form
            className="join-code"
            onSubmit={(e) => {
              e.preventDefault();
              lobby.joinRoom(code);
            }}
          >
            <input className="field-input code" value={code} maxLength={4} placeholder={t("Code")} aria-label={t("Room code")} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="ghost" disabled={waiting || code.trim().length === 0}>
              {t("Join by code")}
            </button>
          </form>
          <button className="go" disabled={waiting} onClick={() => setCreating(true)}>
            {t("Create room")}
          </button>
        </div>
      </div>

      <div className="rooms-body">
        {/* Nothing to filter, no filters: an empty list under a format strip reads as the form that makes a room. */}
        {!none && (
          <div className="room-filters">
            <span className="field-label">{t("Show")}</span>
            <Seg<TeamSize | 0>
              className="quiet"
              value={size}
              label={t("Format")}
              options={[{ id: 0, label: t("Any format") }, ...([1, 2, 3] as const).map((s) => ({ id: s, label: sizeLabel(s) }))]}
              onChange={setSize}
            />
            <i className="rule" aria-hidden="true" />
            <Seg<Opponents | "any">
              className="quiet"
              value={vs}
              label={t("Against")}
              options={[
                { id: "any", label: t("Any opponent") },
                { id: "players", label: t("Vs players") },
                { id: "bots", label: t("Vs bots") },
              ]}
              onChange={setVs}
            />
            <label className="switch-row">
              <input type="checkbox" className="switch" checked={hideFull} onChange={(e) => setHideFull(e.target.checked)} />
              {t("Hide full")}
            </label>
          </div>
        )}
        {error && !creating && <p className="keys warn">{t(error.text, error.vars)}</p>}
        {none ? (
          <div className="rooms-empty">
            <img src={MODE_ART.rooms} alt="" draggable={false} />
            <b>{t("No open rooms yet")}</b>
            <p>{t("Make the first one, or join a friend's room by its code.")}</p>
            <button className="go" disabled={waiting} onClick={() => setCreating(true)}>
              {t("Create room")}
            </button>
          </div>
        ) : (
          <div className="room-list" role="list">
            {shown.length === 0 && <p className="empty">{t("No room matches these filters.")}</p>}
            {shown.map((r) => (
              <RoomRow key={r.code} room={r} disabled={waiting} onJoin={() => lobby.joinRoom(r.code)} />
            ))}
          </div>
        )}
      </div>
      {creating && <CreateRoom lobby={lobby} waiting={waiting} error={error} onClose={() => setCreating(false)} />}
    </section>
  );
}

function RoomRow({ room, disabled, onJoin }: { room: RoomSummary; disabled: boolean; onJoin(): void }) {
  const full = roomFull(room);
  const teams = room.format.vs === "players" ? ([0, 1] as const) : ([0] as const);
  return (
    <div className={full || room.playing ? "room-row shut" : "room-row"} role="listitem">
      <span className="arena-thumb" style={{ backgroundImage: `url(${ARENA_THUMBS[room.arena]})` }} />
      <span className="room-name">
        <b>{roomTitle(room.name, room.hostName)}</b>
        <small>
          {arenaName(room.arena)} · {t("Host: {{name}}", { name: room.hostName })}
        </small>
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
                return (
                  <i key={i} title={champion ? pickName(champion) : t("Open seat")}>
                    {champion && <PickFace pick={champion} />}
                  </i>
                );
              })}
            </span>
          ))}
        </span>
        <small>
          {t("{{taken}} of {{seats}} seats", { taken: room.players.length, seats: seatsOf(room.format) })}
          {room.spectators > 0 && ` · ${t("{{count}} watching", { count: room.spectators })}`}
        </small>
      </span>
      <span className="room-act">
        {room.playing ? (
          <span className="chip mut">{t("Playing")}</span>
        ) : full ? (
          // Another action, another button: a full room is watched, and the fire is kept for a seat to take.
          <button className="ghost sm" disabled={disabled} onClick={onJoin} title={t("Every seat is taken: you would watch")}>
            {t("Watch")}
          </button>
        ) : (
          <button className="go sm" disabled={disabled} onClick={onJoin}>
            {t("Join")}
          </button>
        )}
      </span>
    </div>
  );
}

/** The window that makes a room: its name, what it plays, where, and whether the list shows it. */
function CreateRoom({ lobby, waiting, error, onClose }: { lobby: ServerLobby; waiting: boolean; error: RoomError | null; onClose(): void }) {
  const [name, setName] = useState("");
  const [size, setSize] = useState<TeamSize>(1);
  const [vs, setVs] = useState<Opponents>("players");
  const [arena, setArena] = useState<ArenaId>("classic");
  const [secret, setSecret] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const create = () => lobby.createRoom({ name, format: { size, vs }, arena, visibility: secret ? "private" : "public" });
  // Esc closes this window and not the sheet under it; with the arena picker open over it, Esc is the picker's.
  useEffect(() => {
    if (choosing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [choosing, onClose]);
  return (
    <div className="screen create-room" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label={t("Create room")}>
        <div className="panel-head">
          <h2>{t("Create room")}</h2>
        </div>
        <label className="field">
          <span>{t("Room name")}</span>
          <input className="field-input" value={name} maxLength={ROOM_NAME_MAX_LENGTH} placeholder={roomTitle("", lobby.name)} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !waiting && create()} />
        </label>
        <div className="sheet-grid">
          <div className="field">
            <span>{t("Format")}</span>
            <SizeSeg value={size} onChange={setSize} />
          </div>
          <div className="field">
            <span>{t("Against")}</span>
            <Seg<Opponents>
              value={vs}
              label={t("Against")}
              options={[
                { id: "players", label: t("Players") },
                { id: "bots", label: t("Bots") },
              ]}
              onChange={setVs}
            />
          </div>
        </div>
        <div className="field">
          <span>{t("Arena")}</span>
          <ArenaCard arena={arena} onClick={() => setChoosing(true)} />
        </div>
        <label className="switch-row">
          <input type="checkbox" className="switch" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
          <span>
            {t("Private room")}
            <small>{t("Not in the list: friends come in by its code or its link")}</small>
          </span>
        </label>
        {error && <p className="keys warn">{t(error.text, error.vars)}</p>}
        <div className="row panel-foot">
          <button className="ghost" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="go" disabled={waiting} onClick={create}>
            {t("Create")}
          </button>
        </div>
      </div>
      {choosing && <ArenaChooser many={false} selected={[arena]} onChange={(a) => a[0] && setArena(a[0])} onClose={() => setChoosing(false)} />}
    </div>
  );
}
