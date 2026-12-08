import { useEffect, useState, type ReactNode } from "react";
import { BOT_DIFFICULTIES, defaultTuning, dummy, playableChampions, rules, surfaces, type BotDifficulty, type SurfaceKind, type Tuning } from "@smash/content";
import type { TrainingCommand } from "@smash/sim";
import type { RangeCommand, TrainingStats } from "../game/Game.ts";
import { DEFAULT_FEEL, type ViewFeel } from "../game/render/feel.ts";
import { surfaceDescription, surfaceName } from "../i18n/content.ts";
import { fixed, t, tKey, type Vars } from "../i18n/t.ts";
import { difficultyLabels } from "./Menu.tsx";
import { kitChanges, kitChangesText, kitGroups, type KitField, type KitPatch } from "../game/kitTuning.ts";

interface Props {
  champion: string;
  stats: TrainingStats;
  /** The range's tuning: the sim's (multipliers and rules) and the camera's. Kept by the app, so it outlives the panel. */
  tuning: Tuning;
  feel: ViewFeel;
  /** The range's opponent: the dummy (null) or a bot to spar with. Changing it restarts the range. */
  sparring: { champion: string; difficulty: BotDifficulty } | null;
  onSparring(next: { champion: string; difficulty: BotDifficulty } | null): void;
  /** A dummy on the player's side too, to try heals, shields and shots that pass an ally. Changing it restarts the range. */
  allyDummy: boolean;
  onAllyDummy(on: boolean): void;
  /** Play another champion: the range restarts with it, its tuning, kit table and switches kept. */
  onChampion(id: string): void;
  onCommand(cmd: RangeCommand): void;
  onTuning(t: Partial<Tuning>): void;
  onFeel(f: Partial<ViewFeel>): void;
  /** The kit table's changed numbers, by champion (kitTuning.ts). */
  kit: KitPatch;
  onKit(next: KitPatch): void;
}

type NumKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T];

/** One slider: a sim value (`Tuning`) or a camera one (`ViewFeel`). */
type Param =
  | ({ src: "sim"; key: NumKey<Tuning> } & Range)
  | ({ src: "view"; key: NumKey<ViewFeel> } & Range);

interface Range {
  label: string;
  /** Shown on hover: what it changes. */
  hint: string;
  /** The numbers the hint names. */
  hintVars?: Vars;
  min: number;
  max: number;
  step: number;
  format(v: number, champion: string): string;
}

type Row = Param | { heading: string } | { choice: "kickDirection" } | { action: TrainingCommand["t"]; label: string; hint: string } | { note: string };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const ms = (v: number) => `${Math.round(v * 1000)} ms`;
const m = (v: number) => `${v.toFixed(2)} m`;
const perS = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}/s`;

type TabId = "move" | "combat" | "camera" | "death" | "kit" | "lab";

const TABS: { id: TabId; label: string; rows: Row[] }[] = [
  {
    id: "move",
    label: tKey("Move"),
    rows: [
      { src: "sim", key: "moveSpeed", label: tKey("Run speed"), hint: tKey("Every champion's and companion's run speed."), min: 0.6, max: 1.5, step: 0.02, format: (v) => `${(rules.movement.speed * v).toFixed(1)} m/s` },
      { src: "sim", key: "accelTime", label: tKey("Acceleration"), hint: tKey("Time to reach full speed from a stand."), min: 0, max: 0.3, step: 0.01, format: ms },
      { src: "sim", key: "decelTime", label: tKey("Deceleration"), hint: tKey("Time to stop once the keys are let go."), min: 0, max: 0.3, step: 0.01, format: ms },
      { src: "sim", key: "turnRate", label: tKey("Turn"), hint: tKey("How fast the champion turns to the cursor while walking (share of the angle a second)."), min: 2, max: 40, step: 1, format: perS },
      { src: "sim", key: "castTurnRate", label: tKey("Turn, wind-up"), hint: tKey("How fast it turns to the cursor during a wind-up."), min: 2, max: 60, step: 1, format: perS },
    ],
  },
  {
    id: "combat",
    label: tKey("Combat"),
    rows: [
      { src: "sim", key: "castTime", label: tKey("Wind-up"), hint: tKey("Every wind-up, as a share of its time in content."), min: 0, max: 2, step: 0.05, format: pct },
      { src: "sim", key: "cooldown", label: tKey("Cooldown"), hint: tKey("Every cooldown, as a share of its time in content."), min: 0, max: 1.5, step: 0.05, format: pct },
      { src: "sim", key: "projectileSpeed", label: tKey("Projectile speed"), hint: tKey("Every projectile's speed."), min: 0.4, max: 1.8, step: 0.02, format: pct },
      { src: "sim", key: "damage", label: tKey("Damage"), hint: tKey("All damage dealt, by everyone."), min: 0, max: 3, step: 0.05, format: pct },
      { src: "sim", key: "knockback", label: tKey("Knockback"), hint: tKey("The distance of every shove (a charge's carry keeps pace with the charge)."), min: 0, max: 3, step: 0.05, format: pct },
      { src: "sim", key: "slamStun", label: tKey("Slam stun"), hint: tKey("The stun of a slam into something hard ({{stun}} s by default), and of Hystrix's quills driven in by a slam or a bump."), hintVars: { stun: rules.slam.stun }, min: 0, max: 3, step: 0.05, format: (v) => `${(rules.slam.stun * v).toFixed(2)} s` },
    ],
  },
  {
    id: "camera",
    label: tKey("Camera"),
    rows: [
      { heading: tKey("Hit kick: your own big hits") },
      { src: "view", key: "kick", label: tKey("Kick"), hint: tKey("How far a big hit of yours (see Big hit from) knocks the picture, before damage is counted."), min: 0, max: 0.6, step: 0.01, format: m },
      { src: "view", key: "kickPerDamage", label: tKey("Per damage"), hint: tKey("Added to the kick for every point of damage dealt."), min: 0, max: 0.04, step: 0.001, format: (v) => `${(v * 100).toFixed(1)} cm` },
      { src: "view", key: "kickMax", label: tKey("Max kick"), hint: tKey("The most the picture is knocked, however many hits land at once."), min: 0, max: 1.5, step: 0.05, format: m },
      { src: "view", key: "kickReturn", label: tKey("Return"), hint: tKey("How fast it springs back: the spring's frequency."), min: 1, max: 15, step: 0.5, format: (v) => `${v.toFixed(1)} Hz` },
      { src: "view", key: "kickDamping", label: tKey("Bounce"), hint: tKey("The spring's damping: 1 settles without going past, lower bounces past the rest point."), min: 0.1, max: 1.5, step: 0.05, format: (v) => v.toFixed(2) },
      { choice: "kickDirection" },
      { heading: tKey("Shake") },
      { src: "view", key: "shake", label: tKey("Shake"), hint: tKey("Every shake: a big hit dealt or taken, slams, falling ultimates, the orb."), min: 0, max: 2.5, step: 0.05, format: pct },
      { src: "view", key: "bigHit", label: tKey("Big hit from"), hint: tKey("A hit you deal or take shakes the view, and one you deal kicks it, only from this much damage on."), min: 0, max: 50, step: 1, format: (v) => `${v.toFixed(0)} dmg` },
      { src: "view", key: "shakeDecay", label: tKey("Shake decay"), hint: tKey("How fast a shake dies down."), min: 0.5, max: 8, step: 0.1, format: perS },
      { heading: tKey("Follow") },
      { src: "view", key: "follow", label: tKey("Follow"), hint: tKey("How fast the camera catches up with the champion."), min: 1, max: 20, step: 0.5, format: perS },
      { src: "view", key: "lookAhead", label: tKey("Look-ahead"), hint: tKey("How far the camera leans toward the cursor, as a share of the distance to it."), min: 0, max: 0.6, step: 0.01, format: pct },
      { src: "view", key: "lookAheadMax", label: tKey("Look-ahead max"), hint: tKey("The most it leans toward the cursor."), min: 0, max: 12, step: 0.5, format: (v) => `${v.toFixed(1)} m` },
      { src: "view", key: "distance", label: tKey("Distance"), hint: tKey("The camera's height and distance: more sees more of the arena."), min: 0.6, max: 1.6, step: 0.02, format: pct },
    ],
  },
  {
    id: "death",
    label: tKey("Death"),
    rows: [
      { note: tKey("When any champion dies, in any mode, the whole game runs slow, then eases back. The death that ends the round is slower and longer (the Final rows).") },
      { src: "view", key: "deathFreeze", label: tKey("Freeze"), hint: tKey("How long everything stands still the moment a champion dies, before the slow motion."), min: 0, max: 0.4, step: 0.01, format: ms },
      { src: "view", key: "deathSlow", label: tKey("Slow to"), hint: tKey("How fast the game runs after a death: 100% is no slow motion."), min: 0.01, max: 1, step: 0.01, format: pct },
      { src: "view", key: "deathSlowHold", label: tKey("Hold"), hint: tKey("How long it stays that slow."), min: 0, max: 1.5, step: 0.05, format: ms },
      { src: "view", key: "deathSlowReturn", label: tKey("Ease back"), hint: tKey("How long it takes to get back to full speed."), min: 0, max: 1.5, step: 0.05, format: ms },
      { src: "view", key: "finalSlow", label: tKey("Final: slow to"), hint: tKey("How fast the game runs after the death that ends the round."), min: 0.01, max: 1, step: 0.01, format: pct },
      { src: "view", key: "finalSlowHold", label: tKey("Final: hold"), hint: tKey("How long the round's last death stays that slow."), min: 0, max: 3, step: 0.05, format: ms },
      { src: "view", key: "finalSlowReturn", label: tKey("Final: ease back"), hint: tKey("How long it takes to get back to full speed after it."), min: 0, max: 1.5, step: 0.05, format: ms },
      { action: "killDummy", label: tKey("Kill the opponent"), hint: tKey("Strike the opponent (the dummy or the sparring bot) down on the spot, to see the death again") },
    ],
  },
];

const isParam = (r: Row): r is Param => "key" in r;
/** Every tab the panel can open (the lab's only while the lab is laid out). */
const TAB_IDS: readonly TabId[] = [...TABS.map((t) => t.id), "kit", "lab"];

/** Surfaces laid out on the mechanics lab, in the order a player walks past them. */
const LAB_SURFACES: SurfaceKind[] = ["ice", "water", "mud", "hot", "conveyor", "grass"];
const SWATCH: Record<SurfaceKind, string> = {
  stone: "#b5834f",
  ice: "#c4e8fa",
  water: "#468cc8",
  mud: "#543a22",
  hot: "#a8361a",
  conveyor: "#ffce3c",
  grass: "#4e8c3a",
  canal: "#3b6a6c",
};
const LAB_OBJECTS: { name: string; color: string; text: string; vars?: Vars }[] = [
  {
    name: tKey("Bumpers"),
    color: "#ff5fa8",
    text: tKey("Touch one and it kicks you {{kick}} m away; a fighter thrown into it bounces {{bounce}} m instead of a wall slam."),
    vars: { kick: rules.bumper.kick, bounce: rules.bumper.bounce },
  },
  { name: tKey("Spikes"), color: "#9aa0a8", text: tKey("A slam into spikes: +{{damage}} damage on top of the wall slam."), vars: { damage: rules.spikes.slamDamage } },
  {
    name: tKey("Powder barrels"),
    color: "#c0392b",
    text: tKey("Hit one and it catches: it blows up {{burn}} s later, sooner if hit again, at once if hit hard enough. {{damage}} damage and a shove to everyone within {{radius}} m."),
    vars: { burn: rules.barrel.lightAt / rules.barrel.burnRate, damage: rules.barrel.onHit.damage, radius: rules.barrel.radius },
  },
  { name: tKey("Portal"), color: "#9b74ef", text: tKey("In through one ring, out of the other. Projectiles and crates too.") },
  { name: tKey("Jump pads"), color: "#3f9fd8", text: tKey("Throw you to the blue circle.") },
  {
    name: tKey("Rift"),
    color: "#ff5a1f",
    text: tKey("Glows for {{warn}} s, then erupts: {{damage}} damage every {{tick}} s to whoever stands on it."),
    vars: { warn: rules.rifts.cycle.warn, damage: rules.rifts.damage, tick: rules.rifts.tickInterval },
  },
];

/** How far the dummy's shot reaches: it shoots at the player only that close. */
const DUMMY_REACH = dummy.abilities.primary?.kind === "projectile" ? dummy.abilities.primary.range : 0;

const COMMANDS: { key: number; label: string; hint: string; vars?: Vars; cmd: RangeCommand["t"]; on?: (s: TrainingStats) => boolean }[] = [
  { key: 1, label: tKey("No CD"), hint: tKey("Every button but the basic attack ready again right away (LMB keeps its cooldown, and Tala's drum still reloads), on or off"), cmd: "toggleFreeCooldowns", on: (s) => s.freeCooldowns },
  { key: 2, label: tKey("Full energy"), hint: tKey("The energy bar always full: ultimates and EX whenever you like, on or off"), cmd: "toggleFreeEnergy", on: (s) => s.freeEnergy },
  { key: 3, label: tKey("Strafe"), hint: tKey("The dummy walks from side to side"), cmd: "toggleDummyMove", on: (s) => s.dummyMoves },
  { key: 4, label: tKey("Death zone"), hint: tKey("The sudden death zone, on or off"), cmd: "toggleSuddenDeath", on: (s) => s.suddenDeath },
  { key: 5, label: tKey("Reset arena"), hint: tKey("Put the arena back as it was: crates, barrels, walls"), cmd: "resetArena" },
  { key: 6, label: tKey("Lab"), hint: tKey("The mechanics lab (floor surfaces, bumpers, portals) or the arena"), cmd: "toggleLab", on: (s) => s.lab },
  { key: 7, label: tKey("LMB reach"), hint: tKey("Basic attacks drawn on the floor (the wind-up and the reach of the blow), as no fight draws them, on or off"), cmd: "toggleBasicTelegraphs", on: (s) => s.basicTelegraphs },
  { key: 8, label: tKey("Shoots"), hint: tKey("The dummy shoots at you whenever you are within its reach ({{range}} m): a slow shot to learn to step out of"), vars: { range: DUMMY_REACH }, cmd: "toggleDummyAttack", on: (s) => s.dummyAttacks },
];

/** The panel's own layout (open tab, folded), remembered in this browser. The values themselves are not. */
const LAYOUT_KEY = "smash.trainingPanel";
interface Layout {
  tab: TabId;
  folded: boolean;
  /** The champion whose kit the Kit tab shows; "" for the player's own. */
  kitChampion: string;
}
const loadLayout = (): Layout => {
  try {
    const raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}") as Partial<Layout>;
    const known = TAB_IDS.includes(raw.tab as TabId);
    const kitChampion = playableChampions.some((c) => c.id === raw.kitChampion) ? raw.kitChampion! : "";
    return { tab: known ? (raw.tab as TabId) : "move", folded: !!raw.folded, kitChampion };
  } catch {
    return { tab: "move", folded: false, kitChampion: "" };
  }
};
const saveLayout = (layout: Layout) => {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Storage blocked: the panel just opens as it does the first time.
  }
};

/** Floating-point slack when telling a changed value from its default. */
const SAME = 1e-9;

/** Practice range: dummy and arena commands, and live tuning of the sim and the camera by category. */
export function TrainingPanel({ champion, stats, tuning, feel, sparring, onSparring, allyDummy, onAllyDummy, onChampion, onCommand, onTuning, onFeel, kit, onKit }: Props) {
  const [layout, setLayout] = useState(loadLayout);
  const [copied, setCopied] = useState(false);
  useEffect(() => saveLayout(layout), [layout]);
  // The lab's legend is a tab only while the lab is laid out.
  const tab = layout.tab === "lab" && !stats.lab ? "move" : layout.tab;

  const valueOf = (p: Param): number => (p.src === "sim" ? tuning[p.key] : feel[p.key]);
  const defaultOf = (p: Param): number => (p.src === "sim" ? defaultTuning[p.key] : DEFAULT_FEEL[p.key]);
  const changed = (p: Param) => Math.abs(valueOf(p) - defaultOf(p)) > SAME;
  const set = (p: Param, v: number) => (p.src === "sim" ? onTuning({ [p.key]: v }) : onFeel({ [p.key]: v }));
  const paramsOf = (id: TabId) => TABS.find((t) => t.id === id)?.rows.filter(isParam) ?? [];
  const kitChampion = layout.kitChampion || champion;
  const kitChanged = Object.keys(kitChanges(kit)).length > 0;
  const tabChanged = (id: TabId) =>
    id === "kit" ? kitChanged : paramsOf(id).some(changed) || (id === "camera" && feel.kickDirection !== DEFAULT_FEEL.kickDirection);
  const setKitValue = (f: KitField, v: number) => {
    const mine = { ...kit[kitChampion] };
    if (Math.abs(v - f.base) > SAME) mine[f.path] = v;
    else delete mine[f.path];
    onKit({ ...kit, [kitChampion]: mine });
  };
  const resetTab = (id: TabId) => {
    if (id === "kit") {
      const { [kitChampion]: _dropped, ...rest } = kit;
      onKit(rest);
      return;
    }
    const ps = paramsOf(id);
    onTuning(Object.fromEntries(ps.filter((p) => p.src === "sim").map((p) => [p.key, defaultOf(p)])));
    const view: Partial<ViewFeel> = Object.fromEntries(ps.filter((p) => p.src === "view").map((p) => [p.key, defaultOf(p)]));
    if (id === "camera") view.kickDirection = DEFAULT_FEEL.kickDirection;
    onFeel(view);
  };
  const resetAll = () => {
    onTuning({ ...defaultTuning });
    onFeel({ ...DEFAULT_FEEL });
    onKit({});
  };
  const anyChanged = TABS.some((t) => tabChanged(t.id)) || kitChanged;
  const copy = () => {
    const pick = <T extends object>(now: T, base: T) =>
      Object.fromEntries(Object.entries(now).filter(([k, v]) => Math.abs((v as number) - (base[k as keyof T] as number)) > SAME));
    const text = JSON.stringify({ sim: pick(tuning, defaultTuning), camera: pick(feel, DEFAULT_FEEL), ...(kitChanged ? { kit: kitChangesText(kit) } : {}) }, null, 2);
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      },
      () => undefined,
    );
  };
  // Let go of the focus after a click, so the keys go back to the game (a focused button would take Space or Enter).
  const blur = (e: { currentTarget: HTMLElement }) => e.currentTarget.blur();

  const rows = TABS.find((t) => t.id === tab)?.rows ?? [];
  let body: ReactNode;
  if (tab === "kit") {
    const mine = kit[kitChampion] ?? {};
    body = (
      <div className="tp-rows">
        <div className="tp-foe" title={t("Whose kit the table shows: yours, or the sparring bot's (or any other, for the next range)")}>
          <span className="tp-label">{t("Champion")}</span>
          <select
            value={kitChampion}
            onChange={(e) => {
              const id = e.currentTarget.value;
              setLayout({ ...layout, kitChampion: id === champion ? "" : id });
              e.currentTarget.blur();
            }}
          >
            {playableChampions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.id === champion ? ` (${t("you")})` : c.id === sparring?.champion ? ` (${t("bot")})` : ""}
                {kit[c.id] && Object.keys(kitChanges({ [c.id]: kit[c.id]! })).length ? " •" : ""}
              </option>
            ))}
          </select>
        </div>
        <p className="tp-note">{t("Every number of the kit, live. Health counts from the next Reset arena (5). Copy changes gives them as path: before → after.")}</p>
        {kitGroups(kitChampion).map((g) => (
          <section key={g.title} className="tp-kit">
            <h4>{g.title}</h4>
            {g.fields.map((f) => (
              <KitRow key={`${g.title}/${f.label}`} f={f} value={mine[f.path] ?? f.base} onChange={(v) => setKitValue(f, v)} />
            ))}
          </section>
        ))}
      </div>
    );
  } else if (tab === "lab") {
    body = (
      <ul className="tp-legend">
        {LAB_SURFACES.map((k) => (
          <li key={k}>
            <i style={{ background: SWATCH[k] }} />
            <span>
              <b>{surfaceName(k)}.</b> {surfaceDescription(k)}
            </span>
          </li>
        ))}
        {LAB_OBJECTS.map((o) => (
          <li key={o.name}>
            <i style={{ background: o.color }} />
            <span>
              <b>{t(o.name)}.</b> {t(o.text, o.vars)}
            </span>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className="tp-rows">
        {rows.map((r, i) => {
          if ("heading" in r) return <h4 key={i}>{t(r.heading)}</h4>;
          if ("note" in r) return <p key={i} className="tp-note">{t(r.note)}</p>;
          if ("action" in r) {
            return (
              <button key={i} className="tp-action" title={t(r.hint)} onClick={(e) => (onCommand({ t: r.action } as TrainingCommand), blur(e))}>
                {t(r.label)}
              </button>
            );
          }
          if ("choice" in r) {
            return (
              <div key={i} className="tp-row" title={t("Which way the picture jumps when your hit lands.")}>
                <span className="tp-label">{t("Direction")}</span>
                <div className="tp-seg">
                  {([1, -1] as const).map((d) => (
                    <button key={d} aria-pressed={feel.kickDirection === d} onClick={(e) => (onFeel({ kickDirection: d }), blur(e))}>
                      {d === 1 ? t("With the blow") : t("Against")}
                    </button>
                  ))}
                </div>
              </div>
            );
          }
          return (
            <ParamRow key={r.key} p={r} value={valueOf(r)} changed={changed(r)} champion={champion} onChange={(v) => set(r, v)} onReset={() => set(r, defaultOf(r))} />
          );
        })}
      </div>
    );
  }

  return (
    <aside className={`training${layout.folded ? " folded" : ""}${tab === "kit" ? " wide" : ""}`}>
      <header className="tp-head">
        <h3>{t("Range")}</h3>
        <div className="tp-stats" title={t("Damage per second to the opponent, the last hit, the total, and the damage you have taken")}>
          <b>{fixed(stats.dps, 1)}</b>
          <span>{t("dps")}</span>
          <b>{Math.round(stats.lastHit)}</b>
          <span>{t("last")}</span>
          <b>{Math.round(stats.total)}</b>
          <span>{t("total")}</span>
          <b className="tp-taken">{Math.round(stats.taken)}</b>
          <span>{t("taken")}</span>
        </div>
        <button
          className="tp-fold"
          aria-label={layout.folded ? t("Unfold the panel") : t("Fold the panel")}
          title={layout.folded ? t("Unfold") : t("Fold")}
          onClick={(e) => (setLayout({ ...layout, folded: !layout.folded }), blur(e))}
        >
          {layout.folded ? "▸" : "▾"}
        </button>
      </header>
      {!layout.folded && (
        <>
          <div className="tp-cmds">
            {COMMANDS.map((c) => (
              <button
                key={c.key}
                title={t(c.hint, c.vars)}
                // Only the dummy strafes and shoots on command: a sparring bot walks where it likes and fights back.
                disabled={(c.cmd === "toggleDummyMove" || c.cmd === "toggleDummyAttack") && !!sparring}
                aria-pressed={c.on ? c.on(stats) : undefined}
                onClick={(e) => (onCommand({ t: c.cmd } as RangeCommand), blur(e))}
              >
                <kbd>{c.key}</kbd>
                {t(c.label)}
              </button>
            ))}
          </div>
          <div className="tp-foe" title={t("The champion you play (the range restarts with it, its settings kept)")}>
            <span className="tp-label">{t("You")}</span>
            <select
              value={champion}
              onChange={(e) => {
                onChampion(e.currentTarget.value);
                e.currentTarget.blur();
              }}
            >
              {playableChampions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="tp-foe" title={t("Who stands across: the dummy, or a bot that fights back (the range restarts)")}>
            <span className="tp-label">{t("Opponent")}</span>
            <select
              value={sparring?.champion ?? ""}
              onChange={(e) => {
                const id = e.currentTarget.value;
                onSparring(id ? { champion: id, difficulty: sparring?.difficulty ?? "normal" } : null);
                e.currentTarget.blur();
              }}
            >
              <option value="">{t("Dummy")}</option>
              {playableChampions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({t("bot")})
                </option>
              ))}
            </select>
            {sparring && (
              <div className="tp-seg">
                {BOT_DIFFICULTIES.map((d) => (
                  <button key={d} aria-pressed={sparring.difficulty === d} onClick={(e) => (d !== sparring.difficulty && onSparring({ ...sparring, difficulty: d }), blur(e))}>
                    {difficultyLabels()[d]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="tp-foe" title={t("A dummy on your side too: for heals, shields and what passes through an ally (the range restarts)")}>
            <span className="tp-label">{t("Ally")}</span>
            <div className="tp-seg">
              {([false, true] as const).map((on) => (
                <button key={String(on)} aria-pressed={allyDummy === on} onClick={(e) => (on !== allyDummy && onAllyDummy(on), blur(e))}>
                  {on ? t("Dummy") : t("None")}
                </button>
              ))}
            </div>
          </div>
          <nav className="tp-tabs" role="tablist">
            {[...TABS, { id: "kit" as const, label: tKey("Kit") }, ...(stats.lab ? [{ id: "lab" as const, label: tKey("Lab") }] : [])].map((tb) => (
              <button key={tb.id} role="tab" aria-selected={tab === tb.id} onClick={(e) => (setLayout({ ...layout, tab: tb.id }), blur(e))}>
                {t(tb.label)}
                {tb.id !== "lab" && tabChanged(tb.id) && <i className="tp-dot" aria-label={t("changed")} />}
              </button>
            ))}
          </nav>
          {body}
          <footer className="tp-foot">
            {tab !== "lab" && (
              <button disabled={!tabChanged(tab)} onClick={(e) => (resetTab(tab), blur(e))}>
                {t("Reset tab")}
              </button>
            )}
            <button disabled={!anyChanged} onClick={(e) => (resetAll(), blur(e))}>
              {t("Reset all")}
            </button>
            <button disabled={!anyChanged} onClick={(e) => (copy(), blur(e))} title={t("Copy the changed values as JSON, to write the ones worth keeping into the code")}>
              {copied ? t("Copied") : t("Copy changes")}
            </button>
          </footer>
        </>
      )}
    </aside>
  );
}

/** One slider row: label, track, value (click it to type one), and a reset while it differs from the default. */
function ParamRow({ p, value, changed, champion, onChange, onReset }: { p: Param; value: number; changed: boolean; champion: string; onChange(v: number): void; onReset(): void }) {
  const [typing, setTyping] = useState<string | null>(null);
  const commit = () => {
    if (typing !== null) {
      const v = Number(typing);
      if (Number.isFinite(v)) onChange(Math.max(p.min, Math.min(p.max, v)));
    }
    setTyping(null);
  };
  return (
    <div className={`tp-row${changed ? " changed" : ""}`} title={t(p.hint, p.hintVars)}>
      <span className="tp-label">{t(p.label)}</span>
      <input
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={value}
        aria-label={t(p.label)}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => e.currentTarget.blur()}
        onDoubleClick={onReset}
      />
      {typing === null ? (
        <button className="tp-value" title={t("Click to type a value (the raw number)")} onClick={() => setTyping(String(value))}>
          {p.format(value, champion)}
        </button>
      ) : (
        <input
          className="tp-value"
          type="number"
          autoFocus
          step={p.step}
          value={typing}
          onChange={(e) => setTyping(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setTyping(null);
          }}
        />
      )}
      <button className="tp-reset" aria-label={t("Reset {{what}}", { what: t(p.label) })} title={t("Back to the default")} disabled={!changed} onClick={(e) => (onReset(), e.currentTarget.blur())}>
        ↺
      </button>
    </div>
  );
}

/** One number of the kit: its path, a field to type it in (the arrows step it), and a reset while it differs. */
function KitRow({ f, value, onChange }: { f: KitField; value: number; onChange(v: number): void }) {
  // What is being typed, kept as text while the field has the focus ("0." is no number yet).
  const [draft, setDraft] = useState<string | null>(null);
  const changed = Math.abs(value - f.base) > SAME;
  const hint = `${f.path}${f.sharedWith ? ` (the same number as ${f.sharedWith}'s: a change here changes both)` : ""}\nIn content: ${f.base}`;
  return (
    <div className={`tp-row tp-kitrow${changed ? " changed" : ""}`} title={hint}>
      <span className="tp-label">
        {f.label}
        {f.sharedWith && <em className="tp-shared"> = {f.sharedWith}</em>}
      </span>
      <input
        className="tp-value"
        type="number"
        step={f.step}
        value={draft ?? String(value)}
        aria-label={f.path}
        onFocus={(e) => (setDraft(String(value)), e.currentTarget.select())}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(v)) onChange(v);
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
      />
      <button className="tp-reset" aria-label={`Reset ${f.path}`} title={`Back to ${f.base}`} disabled={!changed} onClick={(e) => (onChange(f.base), setDraft(null), e.currentTarget.blur())}>
        ↺
      </button>
    </div>
  );
}
