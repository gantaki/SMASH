import { useState } from "react";
import { defaultTuning, getChampion, rules, surfaces, type SurfaceKind, type Tuning } from "@smash/content";
import type { TrainingCommand } from "@smash/sim";
import type { TrainingStats } from "../game/Game.ts";

interface Props {
  champion: string;
  stats: TrainingStats;
  onCommand(cmd: TrainingCommand): void;
  onTuning(t: Partial<Tuning>): void;
}

interface Slider {
  key: keyof Tuning;
  label: string;
  min: number;
  max: number;
  step: number;
  format(v: number, champion: string): string;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const ms = (v: number) => `${Math.round(v * 1000)} ms`;

const SLIDERS: Slider[] = [
  { key: "moveSpeed", label: "Run speed", min: 0.6, max: 1.5, step: 0.02, format: (v, c) => `${(getChampion(c).stats.moveSpeed * v).toFixed(1)} m/s` },
  { key: "accelTime", label: "Acceleration", min: 0, max: 0.3, step: 0.01, format: ms },
  { key: "decelTime", label: "Deceleration", min: 0, max: 0.3, step: 0.01, format: ms },
  { key: "projectileSpeed", label: "Projectile speed", min: 0.4, max: 1.8, step: 0.02, format: pct },
  { key: "castTime", label: "Wind-up time", min: 0, max: 2, step: 0.05, format: pct },
  { key: "cooldown", label: "Cooldown", min: 0, max: 1.5, step: 0.05, format: pct },
];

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
  felt: "#3f7a58",
};
const LAB_OBJECTS = [
  { name: "Bumpers", color: "#ff5fa8", text: `Touch one and it kicks you ${rules.bumper.kick} m away; a fighter thrown into it bounces ${rules.bumper.bounce} m instead of a wall slam.` },
  { name: "Spikes", color: "#9aa0a8", text: `A slam into spikes: +${rules.spikes.slamDamage} damage on top of the wall slam.` },
  { name: "Powder barrels", color: "#c0392b", text: `Break one and the fuse burns for ${rules.barrel.fuse} s, then a blast: ${rules.barrel.onHit.damage} damage and a shove, to everyone near.` },
  { name: "Portal", color: "#9b74ef", text: "In through one ring, out of the other. Projectiles and crates too." },
  { name: "Jump pads", color: "#3f9fd8", text: "Throw you to the blue circle." },
  { name: "Rift", color: "#ff5a1f", text: `Glows for ${rules.rifts.cycle.warn} s, then erupts: ${rules.rifts.damage} damage every ${rules.rifts.tickInterval} s to whoever stands on it.` },
];

/** Practice range controls: dummy, sudden death, and live feel tuning (multipliers applied on top of content data). */
export function TrainingPanel({ champion, stats, onCommand, onTuning }: Props) {
  const [tuning, setTuning] = useState<Tuning>({ ...defaultTuning });
  const set = (key: keyof Tuning, value: number) => {
    setTuning({ ...tuning, [key]: value });
    onTuning({ [key]: value });
  };
  const reset = () => {
    setTuning({ ...defaultTuning });
    onTuning({ ...defaultTuning });
  };
  return (
    <aside className="training">
      <h3>Range</h3>
      <div className="dps">
        <div>
          <b>{stats.dps.toFixed(1)}</b>
          <span>dmg/s</span>
        </div>
        <div>
          <b>{Math.round(stats.lastHit)}</b>
          <span>last hit</span>
        </div>
        <div>
          <b>{Math.round(stats.total)}</b>
          <span>total</span>
        </div>
      </div>
      <div className="cmds">
        <button onClick={() => onCommand({ t: "resetCooldowns" })}>
          <kbd>1</kbd> Reset cooldowns
        </button>
        <button onClick={() => onCommand({ t: "fillEnergy" })}>
          <kbd>2</kbd> Full energy
        </button>
        <button aria-pressed={stats.dummyMoves} onClick={() => onCommand({ t: "toggleDummyMove" })}>
          <kbd>3</kbd> Dummy walks
        </button>
        <button aria-pressed={stats.suddenDeath} onClick={() => onCommand({ t: "toggleSuddenDeath" })}>
          <kbd>4</kbd> Sudden death zone
        </button>
        <button onClick={() => onCommand({ t: "resetArena" })}>
          <kbd>5</kbd> Reset arena
        </button>
        <button aria-pressed={stats.lab} onClick={() => onCommand({ t: "toggleLab" })}>
          <kbd>6</kbd> Mechanics lab
        </button>
      </div>
      {stats.lab && (
        <details className="lab" open>
          <summary>What is where on the range</summary>
          <ul>
            {LAB_SURFACES.map((k) => (
              <li key={k}>
                <i style={{ background: SWATCH[k] }} />
                <span>
                  <b>{surfaces[k].name}.</b> {surfaces[k].description}
                </span>
              </li>
            ))}
            {LAB_OBJECTS.map((o) => (
              <li key={o.name}>
                <i style={{ background: o.color }} />
                <span>
                  <b>{o.name}.</b> {o.text}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <h3>Feel</h3>
      {SLIDERS.map((s) => (
        <label key={s.key} className="tune">
          <span>
            {s.label} <b>{s.format(tuning[s.key], champion)}</b>
          </span>
          <input type="range" min={s.min} max={s.max} step={s.step} value={tuning[s.key]} onChange={(e) => set(s.key, Number(e.target.value))} />
        </label>
      ))}
      <button className="reset" onClick={reset}>
        Restore defaults
      </button>
      <p className="note">The sliders change this practice session only. Values worth keeping go into packages/content.</p>
    </aside>
  );
}
