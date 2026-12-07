// A line over the fight while a connection to the game server is lost and being taken back (ADR 0055): ours
// ("Reconnecting…"), or the other player's, with how long the server still holds its seat. The match goes on meanwhile.

import { useEffect, useState } from "react";
import { t } from "../i18n/t.ts";

interface Props {
  /** Our own connection is being taken back. */
  reconnecting: boolean;
  /** The other player's connection dropped: its seat is held until then (performance.now(), ms). */
  awayUntil?: number;
  coop: boolean;
}

export function NetBanner({ reconnecting, awayUntil, coop }: Props) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (awayUntil === undefined) return;
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [awayUntil]);
  if (reconnecting) return <div className="net-banner">{t("Connection lost. Reconnecting…")}</div>;
  if (awayUntil === undefined) return null;
  const s = Math.max(0, Math.ceil((awayUntil - now) / 1000));
  return (
    <div className="net-banner">
      {coop ? t("Team-mate lost the connection: waiting {{s}} s", { s }) : t("Opponent lost the connection: waiting {{s}} s", { s })}
    </div>
  );
}
