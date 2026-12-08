// A line over the fight while it is paused for a lost connection (ADR 0055): ours ("Reconnecting…"), or the other
// player's, with how long the server still holds its seat, or its page loading the match again.

import { useEffect, useState } from "react";
import { t } from "../i18n/t.ts";

interface Props {
  /** Our own connection is being taken back. */
  reconnecting: boolean;
  /** The server has paused the match for a player who is not there. */
  held: boolean;
  /** The other player's connection dropped: its seat is held until then (performance.now(), ms). */
  awayUntil?: number;
  coop: boolean;
}

export function NetBanner({ reconnecting, held, awayUntil, coop }: Props) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (awayUntil === undefined) return;
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [awayUntil]);
  if (reconnecting) return <div className="net-banner">{t("Pause: connection lost, reconnecting…")}</div>;
  if (awayUntil !== undefined) {
    const s = Math.max(0, Math.ceil((awayUntil - now) / 1000));
    // Not paused when the fight is already decided: the seat is still held, but nothing waits for it.
    const text = held
      ? coop
        ? t("Pause: the team-mate lost the connection. Waiting {{s}} s", { s })
        : t("Pause: the opponent lost the connection. Waiting {{s}} s", { s })
      : coop
        ? t("Team-mate lost the connection: waiting {{s}} s", { s })
        : t("Opponent lost the connection: waiting {{s}} s", { s });
    return <div className="net-banner">{text}</div>;
  }
  // Back, but its page is loading the match again.
  if (held) return <div className="net-banner">{coop ? t("Pause: the team-mate is coming back") : t("Pause: the opponent is coming back")}</div>;
  return null;
}
