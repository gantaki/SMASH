import { useEffect, useState } from "react";
import { getChampion } from "@smash/content";
import { MATCH_LOAD_FADE_S, matchLoadProgress, type Lineup } from "../game/matchLoading.ts";
import { championRole } from "../i18n/content.ts";
import { t } from "../i18n/t.ts";
import { PORTRAITS_SMALL } from "./art.ts";
import { loadingTips } from "./loading.ts";
import { RichText } from "./RichText.tsx";

function Fighter({ id, side }: { id: string; side: "ally" | "foe" }) {
  const def = getChampion(id);
  // The small cutout: the frame is small, and every champion's is in since the title screen (ui/loading.ts).
  const portrait = PORTRAITS_SMALL[id];
  return (
    <figure className={`ml-fighter ${side}`}>
      <div className="ml-art">{portrait ? <img src={portrait} alt="" draggable={false} /> : <span aria-hidden="true">{def.name.slice(0, 1)}</span>}</div>
      <figcaption>
        <b>{def.name}</b>
        <small>{championRole(def)}</small>
      </figcaption>
    </figure>
  );
}

/**
 * The loading screen before a fight (ADR 0028): who fights on which side, on which arena, and a bar while the match
 * loads under it (Game.ts: models, sounds, every shader compiled and every texture uploaded). The fight starts held
 * and goes the moment this screen starts to fade (`begun`); online, once both players have loaded.
 */
export function MatchLoading({ lineup, arena, mode, share, begun, waitingFor, onGone }: {
  lineup: Lineup | null;
  arena: string;
  /** What is played, under the arena's name: "Duel", "2v2", "Training". */
  mode: string;
  share: number;
  begun: boolean;
  /** Online: what the screen says once this side has loaded and waits for the other player ("Waiting for the opponent"). */
  waitingFor: string | null;
  onGone(): void;
}) {
  const [start] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);
  // Presentation-only randomness: a different tip on each load.
  const [tip] = useState(() => {
    const tips = loadingTips();
    return tips[Math.floor(Math.random() * tips.length)]!;
  });

  useEffect(() => {
    if (begun) return;
    const t = window.setInterval(() => setElapsed((performance.now() - start) / 1000), 100);
    return () => window.clearInterval(t);
  }, [begun, start]);

  useEffect(() => {
    if (!begun) return;
    const t = window.setTimeout(onGone, MATCH_LOAD_FADE_S * 1000);
    return () => window.clearTimeout(t);
  }, [begun, onGone]);

  const progress = matchLoadProgress(elapsed, share, begun);
  const label = !begun && share >= 1 && waitingFor ? waitingFor : t("Loading");
  return (
    <div className={begun ? "match-loading out" : "match-loading"} role="progressbar" aria-label={t("Loading the match")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
      <header className="ml-head">
        <h2>{arena}</h2>
        <p>{mode}</p>
      </header>
      {lineup && (
        <div className="ml-sides">
          <div className="ml-side ally">
            {lineup.allies.map((id, i) => (
              <Fighter key={i} id={id} side="ally" />
            ))}
          </div>
          <div className="ml-vs" aria-label={t("versus")}>
            VS
          </div>
          <div className="ml-side foe">
            {lineup.foes.map((id, i) => (
              <Fighter key={i} id={id} side="foe" />
            ))}
          </div>
        </div>
      )}
      <div className="ml-bar">
        <i style={{ "--p": progress } as React.CSSProperties} />
      </div>
      <p className="ml-label">{label}</p>
      <p className="loading-tip">
        <RichText text={tip} />
      </p>
    </div>
  );
}
