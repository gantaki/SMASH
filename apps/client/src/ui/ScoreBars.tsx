// The match score on the end screen: the board of Tab (game/scoreBoard.ts) with room for more. The same two teams' bars
// (teamBars.ts), a view for each group of figures, and a head that says who each champion was: the player, the kills and
// deaths, the MVP. Pressing a champion there keeps its parts lit and dims the others, across views and rounds.

import { useState } from "react";
import { getChampion, score as scoreRules } from "@smash/content";
import { TICK_DT, type PlayerStats, type SummaryRow } from "@smash/sim";
import type { MatchSummary } from "../game/Game.ts";
import { t, tKey } from "../i18n/t.ts";
import { TILES } from "./art.ts";
import { Title } from "./Mastery.tsx";
import { FACE_SHARE, barRow, scoreFigures, seconds, tenths, type BarSide, type Figure } from "./teamBars.ts";

const per = (n: number, what: string) => (n === 1 ? what : `${n} × ${what}`);
/** The score's formula, from the weights in content, in the language in force. */
const scoreFormula = (): string =>
  [
    per(scoreRules.perDamage, t("damage")),
    per(scoreRules.perProtection, t("protection")),
    t("{{n}} a second of control", { n: scoreRules.perControlSecond }),
    t("{{n}} a kill", { n: scoreRules.perKill }),
  ].join(" + ");

const CROWN = (
  <svg viewBox="0 0 24 16" aria-hidden="true">
    <path d="M2 14 L1 3 L7 8 L12 1 L17 8 L23 3 L22 14 Z" />
  </svg>
);

const views = { overview: tKey("Overview"), combat: tKey("Combat"), resources: tKey("Resources"), accuracy: tKey("Accuracy"), actions: tKey("Actions"), ultimate: tKey("Ultimate") };
type View = keyof typeof views;

/** The rows of a view. Only the overview determines the score. */
function figures(view: View): Figure[] {
  if (view === "accuracy") {
    const hint = t("One enemy hit, counter or block per cast. A dash means no attempts.");
    return [
      { name: t("LMB"), hint, rate: (p) => [p.basicHits, p.basicCasts] },
      { name: t("RMB"), hint, rate: (p) => [p.heavyHits, p.heavyCasts] },
      { name: t("Counters and blocks"), hint, rate: (p) => [p.defensesTriggered, p.defenses] },
    ];
  }
  if (view === "actions") return [
    { name: t("Cast switches"), of: (p) => p.replacements },
    { name: t("Cancelled with C"), of: (p) => p.manualCancels },
    { name: t("Allies saved"), hint: t("A save prevents a lethal hit on an ally."), of: (p) => p.saves },
  ];
  if (view === "ultimate") {
    const hint = t("Each target counts once per cast. Direct damage and healing only.");
    return [
      { name: t("Ultimate casts"), hint, of: (p) => p.ultimates },
      { name: t("Enemies hit"), hint, of: (p) => p.ultimateTargets },
      { name: t("Damage"), hint, of: (p) => Math.round(p.ultimateDamage) },
      { name: t("Healing done"), hint, of: (p) => Math.round(p.ultimateHealing) },
    ];
  }
  if (view === "combat") return [
    { name: t("Slams"), hint: t("Enemy champions slammed into hard surfaces"), of: (p) => p.slams },
    { name: t("Interrupts"), hint: t("Enemy wind-ups and channels stopped by your control"), of: (p) => p.interrupts },
    { name: t("Counters"), hint: t("Attacks that triggered your counter"), of: (p) => p.counters },
    { name: t("Companions"), hint: t("Enemy companions you defeated"), of: (p) => p.companionsKilled },
  ];
  if (view === "resources") return [
    { name: t("Center"), hint: t("Time in the uncontested centre, even at full energy"), of: (p) => tenths(p.centerTicks * TICK_DT), text: seconds },
    { name: t("Shards"), hint: t("Health and energy shards collected"), of: (p) => p.shards },
    { name: t("R spent"), hint: t("Energy spent on companion commands"), of: (p) => p.commandEnergy },
    { name: t("EX spent"), hint: t("Energy spent on EX abilities"), of: (p) => p.exEnergy },
    { name: t("X spent"), hint: t("Energy spent on ultimates"), of: (p) => p.ultimateEnergy },
  ];
  return scoreFigures().map((f) => (f.total ? { ...f, hint: scoreFormula() } : f));
}

const style = (vars: Record<string, string | number>) => vars as React.CSSProperties;

function Face({ champion }: { champion: string }) {
  const tile = TILES[champion];
  return tile ? <img src={tile} alt="" draggable={false} /> : null;
}

/** One team's half of a row: its sum at the outer end, and its bar. A rate's bar is a place of the same size for each champion, filled as far as its own rate. */
function Half({ side, rate, team, marked, viewerSlot }: { side: BarSide; rate: boolean; team: readonly SummaryRow[]; marked: readonly number[]; viewerSlot: number }) {
  return (
    <>
      <b className={side.leads ? "sb-sum lead" : "sb-sum"}>{side.text}</b>
      <div className="sb-track">
        <div className={rate ? "sb-bar rates" : "sb-bar"} style={{ width: `${(100 * side.share).toFixed(1)}%` }}>
          {team.map((r, i) => {
            const p = side.parts[i]!;
            // Nothing done is no part of the bar; a rate keeps its place, empty.
            if (p.weight <= 0) return null;
            const { name, color } = getChampion(r.champion);
            const alone = team.length === 1;
            const label = rate ? (
              <>
                {!alone && p.text} {p.tries && <small>{p.tries}</small>}
              </>
            ) : (
              // A champion alone on its team is the whole bar, and the sum beside it is its number.
              !alone && (
                <>
                  {p.share >= FACE_SHARE && <Face champion={r.champion} />}
                  {p.text}
                </>
              )
            );
            return (
              <span
                key={r.unit}
                // At full colour: the viewer's own, or whoever is pressed in the head.
                className={(marked.length ? marked.includes(r.slot) : r.slot === viewerSlot) ? "own" : undefined}
                data-slot={r.slot}
                data-dim={marked.length > 0 && !marked.includes(r.slot)}
                title={`${name}: ${p.text}${p.tries ? ` (${p.tries})` : ""}`}
                style={style({ "--c": color, flexGrow: p.weight, ...(rate && { "--fill": `${Math.round(100 * p.share)}%` }) })}
              >
                {label}
              </span>
            );
          })}
        </div>
      </div>
    </>
  );
}

type Props = Pick<MatchSummary, "viewerSlot" | "viewerTeam" | "playerNames" | "levels"> & { rows: readonly SummaryRow[] };

export function ScoreBars({ rows, viewerSlot, viewerTeam, playerNames, levels }: Props) {
  const [selected, setView] = useState<View>("overview");
  const [marked, setMarked] = useState<number[]>([]);
  if (!rows.length) return null;
  // Older servers may supply only the overview or only the first three views.
  const has = (key: keyof PlayerStats) => rows.every((r) => Number.isFinite(r[key]));
  const available: View[] = ["overview"];
  if (has("centerTicks")) available.push("combat", "resources");
  if (has("basicCasts")) available.push("accuracy", "actions", "ultimate");
  const view = available.includes(selected) ? selected : "overview";
  const toggle = (slot: number) => setMarked((prev) => (prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot]));
  // The order of the board on Tab, the viewer next to the middle: a champion stays in its place from round to round.
  const order = [...rows].sort((a, b) => Number(b.slot === viewerSlot) - Number(a.slot === viewerSlot) || a.slot - b.slot);
  const mine = order.filter((r) => r.team === viewerTeam);
  const theirs = order.filter((r) => r.team !== viewerTeam);

  const who = (r: SummaryRow) => {
    const ch = getChampion(r.champion);
    const name = playerNames?.[r.slot];
    return (
      <button key={r.unit} className={r.slot === viewerSlot ? "sb-who me" : "sb-who"} data-slot={r.slot} aria-pressed={marked.includes(r.slot)} title={t("Highlight player")} style={style({ "--c": ch.color })} onClick={() => toggle(r.slot)}>
        <span className="sb-face">
          <Face champion={r.champion} />
          {r.mvp && <em className="mvp">{CROWN}MVP</em>}
        </span>
        <b>{ch.name}</b>
        <span className="sb-kd" title={t("Kills / deaths")}>
          <span>{r.slot === viewerSlot && <i>{t("you")} · </i>}{t("K/D")} </span>
          <b>{r.kills}/{r.deaths}</b>
        </span>
        {name && <span className="sb-name" title={name} dir="auto">{name}</span>}
        {/* A line kept for everyone, so that the head is as tall in every view. */}
        {view === "ultimate" ? <small>{ch.abilities.ultimate?.name}</small> : <small><Title champion={ch.id} level={levels?.[r.slot]} />&nbsp;</small>}
      </button>
    );
  };
  return (
    <div className="score-panel">
      {available.length > 1 && (
        <div className="score-views" role="group" aria-label={t("Statistics")}>
          {available.map((key) => (
            <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{t(views[key])}</button>
          ))}
        </div>
      )}
      <div className="score-bars" role="group" aria-label={t(views[view])}>
        <div className="sb-head">
          <div className="sb-half me">{mine.map(who)}</div>
          <div className="sb-half foe">{theirs.map(who)}</div>
        </div>
        <div className="sb-rows">{figures(view).map((figure) => {
          const row = barRow(figure, mine, theirs);
          return (
            <div key={row.name} className={row.total ? "sb-row total" : "sb-row"} role="group" aria-label={row.name}>
              <div className="sb-half me"><Half side={row.sides[0]} rate={row.rate} team={mine} marked={marked} viewerSlot={viewerSlot} /></div>
              <small title={row.hint}>{row.name}</small>
              <div className="sb-half foe"><Half side={row.sides[1]} rate={row.rate} team={theirs} marked={marked} viewerSlot={viewerSlot} /></div>
            </div>
          );
        })}</div>
      </div>
    </div>
  );
}
