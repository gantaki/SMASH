import { useState, type ReactNode } from "react";
import { getChampion, playableChampions, score as scoreRules } from "@smash/content";
import { RANDOM_PICK, type ChampionPick } from "@smash/protocol";
import { TICK_DT, type SummaryRow } from "@smash/sim";
import type { MatchSummary } from "../game/Game.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { championRole } from "../i18n/content.ts";
import { fixed, t, tKey } from "../i18n/t.ts";
import { PORTRAITS, TILES } from "./art.ts";
import { CHAMPION_EMBLEMS } from "./icons.ts";
import { MasteryGain, Title } from "./Mastery.tsx";
import { pickedChampion } from "../net/championPick.ts";
import { PickFace, RandomChampTile, pickName } from "./menuParts.tsx";

export interface EndScreenProps {
  won: boolean;
  /** "us : them". */
  score: [number, number];
  /** The match score, one row a champion. */
  summary: MatchSummary;
  /** What was played, as the line under the score says it (App's `matchLabel`). */
  label: string;
  /** The champion picked for the rematch, or the random pick. */
  champion: ChampionPick;
  onlineRole: "host" | "guest" | null;
  /** Online: the two players were a team against bots. */
  onlineCoop: boolean;
  online: OnlineRoomHandle;
  onChampion(id: string): void;
  onRematch(): void;
  onToggleOnlineRematch(): void;
  onMenu(): void;
}

/**
 * Post-match screen (ART_STYLE §7): the viewer's champion beside the result, the rounds, the match score, and
 * Change champion / Rematch. Exit stays separate at the top left. The champion picker for the rematch opens from its button.
 */
export function EndScreen({
  won,
  score,
  summary,
  label,
  champion,
  onlineRole,
  onlineCoop,
  online,
  onChampion,
  onRematch,
  onToggleOnlineRematch,
  onMenu,
}: EndScreenProps) {
  const [picking, setPicking] = useState(false);
  /** Which table is shown: the whole match (null, what the screen opens on) or one round. */
  const [round, setRound] = useState<number | null>(null);
  const rows = round === null ? summary.rows : (summary.roundRows[round] ?? summary.rows);
  const picked = pickedChampion(champion);
  const rematchFace = (
    <span className="rematch-face" title={pickName(champion)} aria-label={pickName(champion)} role="img">
      <PickFace pick={champion} />
    </span>
  );
  const onlineConnected = onlineRole !== null && online.status === "connected";
  const canPick = !onlineRole || onlineConnected;
  // The champion the viewer fought with, not the one picked for the rematch.
  const played = summary.rows.find((r) => r.slot === summary.viewerSlot)?.champion ?? picked?.id;
  const portrait = played ? PORTRAITS[played] : undefined;

  const mastery = online.lobby?.mastery;
  // A server room: everyone who played, from its seats (a 2v2 or a 3v3 has more than one other player).
  const room = online.lobby?.room ?? null;
  const myTeam = room?.players.find((p) => p.id === online.lobby?.myId)?.team ?? null;
  const others = room ? room.players.filter((p) => p.team !== null && p.id !== online.lobby?.myId) : [];
  const { asking, seated } = online.rematchState;
  const counted = asking !== undefined && seated !== undefined && seated > 2 ? ` (${asking}/${seated})` : "";

  return (
    <div className="screen end-screen" style={{ "--c": played ? getChampion(played).color : "var(--gold)" } as React.CSSProperties}>
      <button className="end-exit" onClick={onMenu}>
        <span aria-hidden="true">←</span> {t("Back to menu")}
      </button>
      {portrait && <img className="end-portrait" src={portrait} alt="" draggable={false} />}

      <div className="end-body">
        <h1 className={won ? "end-title won" : "end-title lost"}>{won ? t("Victory") : t("Defeat")}</h1>
        <div className="end-score" aria-label={t("Score {{us}} to {{them}}", { us: score[0], them: score[1] })}>
          <b className="us">{score[0]}</b>
          <span>:</span>
          <b className="them">{score[1]}</b>
        </div>
        <RoundStrip
          summary={summary}
          selected={round}
          onSelect={(r) => {
            setRound(r);
            setPicking(false);
          }}
        />
        <p className="sub end-sub">{label}</p>
        {mastery?.gained && mastery.gained.matchId === summary.matchId && <MasteryGain champion={mastery.gained.champion} xp={mastery.xp} gained={mastery.gained.xp} />}

        {onlineRole && online.status !== "connected" && <p className="keys warn">{onlineCoop ? t("The team-mate left the room.") : t("The opponent left the room.")}</p>}

        {picking && canPick && (
          <div className="end-pick">
            <div className="end-pick-head">
              <span>{t("Rematch champion")}</span>
              <b>
                {picked ? `${picked.name} · ${championRole(picked)}` : t("Random")}
              </b>
            </div>
            <div className="champs end-champs" role="group" aria-label={t("Rematch champion")}>
              {playableChampions.map((ch) => {
                const tile = TILES[ch.id];
                return (
                  <button
                    key={ch.id}
                    className="champ"
                    aria-pressed={ch.id === champion}
                    style={{ "--c": ch.color } as React.CSSProperties}
                    onClick={() => {
                      onChampion(ch.id);
                      setPicking(false);
                    }}
                  >
                    <span className="champ-face">
                      {tile ? (
                        <img src={tile} alt="" draggable={false} />
                      ) : (
                        <svg
                          viewBox="0 0 48 48"
                          aria-hidden="true"
                          dangerouslySetInnerHTML={{
                            __html: CHAMPION_EMBLEMS[ch.id] ?? "",
                          }}
                        />
                      )}
                    </span>
                    {ch.name}
                  </button>
                );
              })}
              <RandomChampTile
                pressed={champion === RANDOM_PICK}
                onPick={() => {
                  onChampion(RANDOM_PICK);
                  setPicking(false);
                }}
              />
            </div>
          </div>
        )}
        {/* Keep the comparison tab and highlighted slots while choosing a rematch champion. */}
        <div hidden={picking && canPick}>
          <ScoreTable playerNames={summary.playerNames} levels={summary.levels} rows={rows} viewerSlot={summary.viewerSlot} viewerTeam={summary.viewerTeam} />
        </div>

        <div className="end-actions">
          {canPick && (
            <button className="ghost" aria-pressed={picking} onClick={() => setPicking((v) => !v)}>
              {picking ? t("Results") : t("Change champion")}
            </button>
          )}
          {onlineRole ? (
            onlineConnected && (
              // Held while the connection is being taken back: the server would not hear it.
              <button className="go" aria-pressed={online.rematchState.mine} disabled={online.reconnecting} onClick={onToggleOnlineRematch}>
                {!online.rematchState.mine && rematchFace}
                {online.rematchState.mine
                  ? t("Cancel") + counted
                  : online.rematchState.theirs
                    ? others.length > 1
                      ? t("Rematch · All ready")
                      : onlineCoop
                        ? t("Rematch · Teammate ready")
                        : t("Rematch · Opponent ready")
                    : t("Rematch") + counted}
              </button>
            )
          ) : (
            <button className="go" onClick={onRematch}>
              {rematchFace}
              {t("Rematch")}
            </button>
          )}
        </div>

        {onlineConnected && online.rematchState.mine && (
          <p className="play-note end-note">{others.length > 1 ? t("Waiting for players to confirm…") : onlineCoop ? t("Waiting for teammate…") : t("Waiting for opponent…")}</p>
        )}

        {onlineConnected && (
          <ul className="players end-players">
            <li className="ally">
              <span>
                {online.me.name} · {pickName(champion)}
              </span>
              <i className={online.rematchState.mine ? "ready" : ""}>{online.rematchState.mine ? t("Ready for rematch") : t("picking")}</i>
            </li>
            {room
              ? others.map((p) => (
                  <li key={p.id} className={p.team === myTeam ? "ally" : "enemy"}>
                    <span>
                      {p.name} · {pickName(p.champion)}
                    </span>
                    <i className={p.rematch ? "ready" : ""}>{p.rematch ? t("Ready for rematch") : t("picking")}</i>
                  </li>
                ))
              : online.opponent && (
                  <li className={onlineCoop ? "ally" : "enemy"}>
                    <span>
                      {online.opponent.name} · {pickName(online.opponent.champion)}
                    </span>
                    <i className={online.rematchState.theirs ? "ready" : ""}>{online.rematchState.theirs ? t("Ready for rematch") : t("picking")}</i>
                  </li>
                )}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * One chip a round (won, lost, or a draw that was replayed), after a chip for the whole match: each picks which table
 * is shown. The match is picked when the screen opens.
 */
function RoundStrip({ summary, selected, onSelect }: { summary: MatchSummary; selected: number | null; onSelect(round: number | null): void }) {
  if (!summary.rounds.length) return null;
  return (
    <div className="end-rounds" role="group" aria-label={t("Score of the match or of one round")}>
      <button className="match" aria-pressed={selected === null} onClick={() => onSelect(null)}>
        {t("Match")}
      </button>
      {summary.rounds.map((w, i) => {
        const result = w === -1 ? "draw" : w === summary.viewerTeam ? "won" : "lost";
        // A round with no table of its own (a summary from before they were kept) is only a chip.
        const has = !!summary.roundRows[i]?.length;
        return (
          <button key={i} className={result} aria-pressed={selected === i} disabled={!has} onClick={() => onSelect(i)}>
            {t(ROUND_CHIPS[result], { n: i + 1 })}
          </button>
        );
      })}
    </div>
  );
}

/** A round's chip: its number and how it went for the viewer. */
const ROUND_CHIPS = { won: tKey("R{{n}} won"), lost: tKey("R{{n}} lost"), draw: tKey("R{{n}} draw") } as const;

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

interface Column {
  name: string;
  hint: string;
  value: (row: SummaryRow) => number;
  display?: (row: SummaryRow) => ReactNode;
  /** For equal kills, fewer deaths lead. */
  deaths?: boolean;
  total?: boolean;
}

/** A missed cast counts as an attempt. A dash means the player never cast. */
function rate(hits: number, casts: number) {
  if (!casts) return "—";
  const percent = Math.round(100 * hits / casts);
  return (
    <span className="score-rate">
      <small>{hits}/{casts}</small>
      <b>{percent}%</b>
    </span>
  );
}

/** All views keep the same team order, player column and MVP. Only the overview determines the score. */
function columns(view: View): Column[] {
  const seconds = (n: number) => t("{{n}} s", { n: fixed(n, 1) });
  if (view === "accuracy") {
    const hint = t("One enemy hit, counter or block per cast. A dash means no attempts.");
    return [
      { name: t("LMB"), hint, value: r => r.basicCasts ? r.basicHits / r.basicCasts : 0, display: r => rate(r.basicHits, r.basicCasts) },
      { name: t("RMB"), hint, value: r => r.heavyCasts ? r.heavyHits / r.heavyCasts : 0, display: r => rate(r.heavyHits, r.heavyCasts) },
      { name: t("Counters and blocks"), hint, value: r => r.defenses ? r.defensesTriggered / r.defenses : 0, display: r => rate(r.defensesTriggered, r.defenses) },
    ];
  }
  if (view === "actions") return [
    { name: t("Cast switches"), hint: t("Cast switches"), value: r => r.replacements },
    { name: t("Cancelled with C"), hint: t("Cancelled with C"), value: r => r.manualCancels },
    { name: t("Allies saved"), hint: t("A save prevents a lethal hit on an ally."), value: r => r.saves },
  ];
  if (view === "ultimate") {
    const hint = t("Each target counts once per cast. Direct damage and healing only.");
    return [
      { name: t("Ultimate casts"), hint, value: r => r.ultimates },
      { name: t("Enemies hit"), hint, value: r => r.ultimateTargets },
      { name: t("Damage"), hint, value: r => Math.round(r.ultimateDamage) },
      { name: t("Healing done"), hint, value: r => Math.round(r.ultimateHealing) },
    ];
  }
  if (view === "combat") return [
    { name: t("Slams"), hint: t("Enemy champions slammed into hard surfaces"), value: r => r.slams },
    { name: t("Interrupts"), hint: t("Enemy wind-ups and channels stopped by your control"), value: r => r.interrupts },
    { name: t("Counters"), hint: t("Attacks that triggered your counter"), value: r => r.counters },
    { name: t("Companions"), hint: t("Enemy companions you defeated"), value: r => r.companionsKilled },
  ];
  if (view === "resources") return [
    { name: t("Center"), hint: t("Time in the uncontested centre, even at full energy"), value: r => Math.round(10 * r.centerTicks * TICK_DT), display: r => seconds(r.centerTicks * TICK_DT) },
    { name: t("Shards"), hint: t("Health and energy shards collected"), value: r => r.shards },
    { name: t("R spent"), hint: t("Energy spent on companion commands"), value: r => r.commandEnergy },
    { name: t("EX spent"), hint: t("Energy spent on EX abilities"), value: r => r.exEnergy },
    { name: t("X spent"), hint: t("Energy spent on ultimates"), value: r => r.ultimateEnergy },
  ];
  return [
    { name: t("K/D"), hint: t("Kills / deaths"), value: r => r.kills, deaths: true, display: r => `${r.kills}/${r.deaths}` },
    { name: t("Damage"), hint: t("Damage dealt to enemy champions"), value: r => Math.round(r.damage) },
    { name: t("Protection"), hint: t("Healing on yourself and allies plus damage prevented by shields, guards and stances"), value: r => Math.round(r.protection) },
    { name: t("Control"), hint: t("Seconds of control on enemies; a slow counts for less than a stun"), value: r => Math.round(10 * r.control), display: r => seconds(r.control) },
    { name: t("Score"), hint: scoreFormula(), value: r => r.score, total: true },
  ];
}

function ScoreTable({ rows, viewerSlot, viewerTeam, playerNames, levels }: Pick<MatchSummary, "viewerSlot" | "viewerTeam" | "playerNames" | "levels"> & { rows: readonly SummaryRow[] }) {
  const [selected, setView] = useState<View>("overview");
  const [marked, setMarked] = useState<number[]>([]);
  if (!rows.length) return null;
  // Older servers may supply only the overview or only the first three views.
  const available: View[] = ["overview"];
  if (rows.every(r => Number.isFinite(r.centerTicks))) available.push("combat", "resources");
  if (rows.every(r => Number.isFinite(r.basicCasts))) available.push("accuracy", "actions", "ultimate");
  const view = available.includes(selected) ? selected : "overview";
  function toggle(slot: number) {
    setMarked(prev => prev.includes(slot) ? prev.filter(s => s !== slot) : [...prev, slot]);
  }
  // Compare the current round across both teams. A column of zeros has no leader.
  const fields = columns(view).map(field => {
    const max = Math.max(0, ...rows.map(field.value));
    const fewestDeaths = field.deaths ? Math.min(...rows.filter(r => r.kills === max).map(r => r.deaths)) : 0;
    return { ...field, max, fewestDeaths };
  });
  const teams = [rows.filter((r) => r.team === viewerTeam), rows.filter((r) => r.team !== viewerTeam)];
  return (
    <div className="score-panel">
      {available.length > 1 && (
        <div className="score-views" role="group" aria-label={t("Statistics")}>
          {available.map((key) => (
            <button key={key} aria-pressed={view === key} onClick={() => setView(key)}>{t(views[key])}</button>
          ))}
        </div>
      )}
      <div className="score-scroll">
        <table className="score-table" aria-label={t(views[view])}>
          <thead>
            <tr>
              <th>{t("Player")}</th>
              {fields.map((field) => <th key={field.name} scope="col" title={field.hint}>{field.name}</th>)}
            </tr>
          </thead>
          {teams.map((team, side) => (
            <tbody key={side} className={side === 0 ? "ally" : "enemy"}>
              {team.map((r) => {
                const ch = getChampion(r.champion);
                const tile = TILES[r.champion];
                const name = playerNames?.[r.slot];
                return (
                  <tr key={r.unit} onClick={() => toggle(r.slot)} data-marked={marked.includes(r.slot)} className={r.slot === viewerSlot ? "me" : undefined} style={{ "--c": ch.color } as React.CSSProperties}>
                    <td>
                      <button className="score-who" aria-pressed={marked.includes(r.slot)} title={t("Highlight player")}>
                        <span className="score-face">{tile ? <img src={tile} alt="" draggable={false} /> : null}</span>
                        <span className="score-identity">
                          {name && <span title={name} dir="auto">{name}</span>}
                          <span>{ch.name}</span>
                          <Title champion={ch.id} level={levels?.[r.slot]} />
                          {view === "ultimate" && <small>{ch.abilities.ultimate?.name}</small>}
                        </span>
                        {r.slot === viewerSlot && <i>{t("you")}</i>}
                        {r.mvp && <b className="mvp">{CROWN}MVP</b>}
                      </button>
                    </td>
                    {fields.map(field => {
                      const n = field.value(r);
                      const leader = n > 0 && n === field.max && (!field.deaths || r.deaths === field.fewestDeaths);
                      const share = view === "accuracy" ? n : field.max ? n / field.max : 0;
                      return (
                        <td key={field.name} className={field.total ? "score-total" : undefined}
                          data-leader={leader} title={leader ? t("Highest in column") : undefined}
                          style={{ "--share": share * 100 + "%" } as React.CSSProperties}>
                          {field.display ? field.display(r) : n}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
