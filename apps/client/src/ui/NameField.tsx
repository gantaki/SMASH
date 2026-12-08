// The player's name in the menu's top bar: typed in place, kept in this browser, said to the server on Enter or when the
// field is left (net/playerName.ts). The P2P rooms read it at the next room.

import { useEffect, useState } from "react";
import { PLAYER_NAME_MAX_LENGTH } from "@smash/protocol";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { t } from "../i18n/t.ts";

export function NameField({ online }: { online: OnlineRoomHandle }) {
  const name = online.lobby?.name ?? online.me.name;
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);
  const commit = () => {
    if (draft.trim() !== name) online.lobby?.setName(draft);
    else setDraft(name);
  };
  return (
    <label className="name-field" title={t("Your name, as other players see it")}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1-4.5 4.4-7 8-7s7 2.5 8 7" />
      </svg>
      <input
        value={draft}
        maxLength={PLAYER_NAME_MAX_LENGTH}
        aria-label={t("Your name")}
        disabled={!online.lobby}
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setDraft(name);
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}
