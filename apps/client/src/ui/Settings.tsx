// The settings panel, opened by the gear in the main menu's corner and from the pause menu. A tab a section of
// settings/settings.ts, each drawing whatever rows that section lists (a switch, a slider for a level with its speaker
// where it has one, a row of buttons for a choice): a new setting needs no change here. The General tab is headed by
// what is kept by stores of its own: the player's name (net/playerName.ts, only where the menu passes the room) and the
// interface's language (i18n/locale.ts, ADR 0037). The Controls tab lists the keys (Controls.tsx). A change takes
// effect at once, in a running match too.

import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { SECTIONS, SETTINGS, isLevel, settings, type SettingKey, type SettingRow } from "../settings/settings.ts";
import { LANGS, lang, useLang } from "../i18n/locale.ts";
import { t, tKey } from "../i18n/t.ts";
import type { OnlineRoomHandle } from "../net/useOnlineRoom.ts";
import { ControlsList } from "./Controls.tsx";
import { NameField } from "./NameField.tsx";
import { SpeakerIcon } from "./SoundToggle.tsx";

type Tab = (typeof SECTIONS)[number] | "Controls";
const TABS: readonly Tab[] = [...SECTIONS, "Controls"];
const TAB_NAMES: Record<Tab, string> = { General: tKey("General"), Graphics: tKey("Graphics"), Audio: tKey("Audio"), Controls: tKey("Controls") };

const useSetting = (key: SettingKey) => useSyncExternalStore(settings.subscribe, () => settings.get()[key]);

/** A row: the setting's name and one line of what it does, its control on the right. */
function Row({ label, hint, children }: { label: string; hint: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <div>
        <b>{label}</b>
        <p>{hint}</p>
      </div>
      {children}
    </li>
  );
}

/** A yes-or-no setting: a switch, its knob to the right and lit when on. */
function Toggle({ row }: { row: SettingRow }) {
  const on = useSetting(row.key) as boolean;
  const held = settings.overridden(row.key);
  return (
    <Row
      label={t(row.label)}
      hint={
        <>
          {t(row.hint)}
          {held && row.query && <em> {t("Set by this page's address (?{{query}}) for this visit.", { query: row.query })}</em>}
        </>
      }
    >
      <button className="switch" role="switch" aria-checked={on} aria-label={t(row.label)} onClick={() => settings.set(row.key, !on)} />
    </Row>
  );
}

/** A level, 0..1, as a slider in steps of 5%; a speaker before it where the row has a switch (`mute`). */
function Level({ row }: { row: SettingRow }) {
  const value = useSetting(row.key) as number;
  const percent = Math.round(value * 100);
  const mute = row.mute;
  const on = useSyncExternalStore(settings.subscribe, () => (mute ? settings.get()[mute] : true)) as boolean;
  const muteRow = mute && SETTINGS.find((r) => r.key === mute);
  return (
    <Row label={t(row.label)} hint={t(row.hint)}>
      <div className={on ? "level" : "level off"}>
        {muteRow && (
          <button className="speaker" aria-pressed={!on} aria-label={t("Mute")} title={t(muteRow.hint)} onClick={() => settings.set(muteRow.key, !on)}>
            <SpeakerIcon muted={!on} />
          </button>
        )}
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={percent}
          aria-label={t(row.label)}
          aria-valuetext={`${percent}%`}
          onChange={(e) => settings.set(row.key, Number(e.currentTarget.value) / 100)}
        />
        <output>{percent}%</output>
      </div>
    </Row>
  );
}

/** A choice among a few options, as a row of buttons; the one in force is lit. */
function Choice({ label, hint, options, value, onPick }: { label: string; hint: string; options: readonly { value: string; label: string; lang?: string }[]; value: string; onPick(v: string): void }) {
  return (
    <Row label={label} hint={hint}>
      <div className="choice" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} lang={o.lang} className="pill" role="radio" aria-checked={value === o.value} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </Row>
  );
}

function SettingChoice({ row }: { row: SettingRow }) {
  const value = useSetting(row.key) as string;
  const options = row.options!.map((o) => ({ value: o.value, label: t(o.label) }));
  return <Choice label={t(row.label)} hint={t(row.hint)} options={options} value={value} onPick={(v) => settings.set(row.key, v as never)} />;
}

/** The interface's language, each by its own name. The whole interface follows at once. */
function Language() {
  const current = useLang();
  const options = LANGS.map((l) => ({ value: l.id, label: l.name, lang: l.id }));
  return <Choice label={t("Language")} hint={t("Names stay in English.")} options={options} value={current} onPick={(v) => lang.set(v as typeof current)} />;
}

function SettingRows({ rows }: { rows: readonly SettingRow[] }) {
  return rows.map((row) => (row.options ? <SettingChoice key={row.key} row={row} /> : isLevel(row) ? <Level key={row.key} row={row} /> : <Toggle key={row.key} row={row} />));
}

/** A tab's settings back to their defaults; quiet while they are. The language and the name are not settings. */
function Defaults({ keys }: { keys: readonly SettingKey[] }) {
  const atDefaults = useSyncExternalStore(settings.subscribe, () => settings.atDefaults(keys));
  return (
    <button className="pill defaults" disabled={atDefaults} onClick={() => settings.reset(keys)}>
      {t("Defaults")}
    </button>
  );
}

export function SettingsPanel({ online, onClose }: { online?: OnlineRoomHandle; onClose(): void }) {
  const [tab, setTab] = useState<Tab>(TABS[0]!);
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const close = useRef<HTMLButtonElement>(null);
  // The parent passes a new callback on every render; the effect below must run once per opening, not once per render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();
    // Captured and stopped: under the pause menu, the game's own Escape would resume the match as well.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus();
    };
  }, []);

  // The tabs as one stop of the Tab key: the arrows (and Home, End) go from tab to tab and open it.
  const onTabKey = (e: ReactKeyboardEvent) => {
    const at = TABS.indexOf(tab);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + TABS.length) % TABS.length;
    setTab(TABS[next]!);
    tabs.current[next]?.focus();
  };

  const rows = tab === "Controls" ? [] : SETTINGS.filter((r) => r.section === tab && !r.inRow);
  const keys = rows.flatMap((r) => (r.mute ? [r.key, r.mute] : [r.key]));

  return (
    <div className="screen" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel how settings" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}>
        <div className="how-head">
          <h2 id={`${id}-title`}>{t("Settings")}</h2>
          <button ref={close} className="pill" onClick={onClose}>
            {t("Close")}
          </button>
        </div>
        <div className="settings-tabs" role="tablist" aria-label={t("Settings")} onKeyDown={onTabKey}>
          {TABS.map((s, i) => (
            <button
              key={s}
              ref={(el) => void (tabs.current[i] = el)}
              id={`${id}-tab-${s}`}
              role="tab"
              aria-selected={s === tab}
              aria-controls={`${id}-panel`}
              tabIndex={s === tab ? 0 : -1}
              onClick={() => setTab(s)}
            >
              {t(TAB_NAMES[s])}
            </button>
          ))}
        </div>
        <div className="settings-page" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`}>
          {tab === "Controls" ? (
            <ControlsList />
          ) : (
            <ul className="settings-rows">
              {tab === "General" && online && (
                <Row label={t("Name")} hint={t("As other players see it.")}>
                  <NameField online={online} />
                </Row>
              )}
              {tab === "General" && <Language />}
              <SettingRows rows={rows} />
            </ul>
          )}
        </div>
        <div className="settings-foot">
          <p className="settings-note">{t("Kept in this browser. They change only how the game looks and sounds on this machine, never the fight.")}</p>
          {keys.length > 0 && <Defaults keys={keys} />}
        </div>
      </div>
    </div>
  );
}

/** A gear: eight teeth round a ring, a hole in the middle. Drawn once here, in a 24-unit box, stroked like every icon. */
const GEAR = (() => {
  const teeth = 8;
  const [outer, inner, half] = [10, 7.6, Math.PI / teeth / 2.2];
  const at = (r: number, a: number) => `${(12 + r * Math.sin(a)).toFixed(2)} ${(12 - r * Math.cos(a)).toFixed(2)}`;
  const points: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    points.push(at(inner, a - half * 1.6), at(outer, a - half), at(outer, a + half), at(inner, a + half * 1.6));
  }
  return `M${points.join("L")}Z`;
})();

/**
 * The gear that opens the panel: a round icon in the main menu's corner (`bare`, its name in the tooltip), a plain
 * button with its name in the pause menu.
 */
export function SettingsButton({ className = "pill", bare = false, onClick }: { className?: string; bare?: boolean; onClick(): void }) {
  return (
    <button className={bare ? `${className} icon` : className} aria-label={bare ? t("Settings") : undefined} title={bare ? t("Settings") : undefined} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={GEAR} />
        <circle cx="12" cy="12" r="3" />
      </svg>
      {!bare && t("Settings")}
    </button>
  );
}
