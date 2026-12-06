// The settings panel, opened from the main menu and from the pause menu. It draws whatever rows settings/settings.ts
// lists (a switch, a slider for a level, a row of buttons for a choice): a new setting needs no change here. A change takes effect at once, in a running match too.

import { useEffect, useRef, useSyncExternalStore } from "react";
import { SETTINGS, isLevel, settings, type SettingRow } from "../settings/settings.ts";
import { t, tKey } from "../i18n/t.ts";

const SECTIONS = [...new Set(SETTINGS.map((r) => r.section))];
const SECTION_NAMES: Record<SettingRow["section"], string> = { Graphics: tKey("Graphics"), Audio: tKey("Audio"), Network: tKey("Network") };

function Toggle({ row }: { row: SettingRow }) {
  const on = useSyncExternalStore(settings.subscribe, () => settings.get()[row.key]) as boolean;
  const held = settings.overridden(row.key);
  return (
    <li>
      <div>
        <b>{t(row.label)}</b>
        <p>
          {t(row.hint)}
          {held && row.query && <em> {t("Set by this page's address (?{{query}}) for this visit.", { query: row.query })}</em>}
        </p>
      </div>
      <button className="pill" role="switch" aria-checked={on} aria-label={t(row.label)} onClick={() => settings.set(row.key, !on)}>
        {on ? t("On") : t("Off")}
      </button>
    </li>
  );
}

/** A level, 0..1, as a slider in steps of 5%. */
function Level({ row }: { row: SettingRow }) {
  const value = useSyncExternalStore(settings.subscribe, () => settings.get()[row.key]) as number;
  const percent = Math.round(value * 100);
  return (
    <li>
      <div>
        <b>{t(row.label)}</b>
        <p>{t(row.hint)}</p>
      </div>
      <label className="level">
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
      </label>
    </li>
  );
}

/** A choice among a few options, as a row of buttons; the one in force is lit. */
function Choice({ row }: { row: SettingRow }) {
  const value = useSyncExternalStore(settings.subscribe, () => settings.get()[row.key]);
  return (
    <li>
      <div>
        <b>{t(row.label)}</b>
        <p>{t(row.hint)}</p>
      </div>
      <div className="choice" role="radiogroup" aria-label={t(row.label)}>
        {row.options!.map((o) => (
          <button key={o.value} className="pill" role="radio" aria-checked={value === o.value} onClick={() => settings.set(row.key, o.value as never)}>
            {t(o.label)}
          </button>
        ))}
      </div>
    </li>
  );
}

export function SettingsPanel({ onClose }: { onClose(): void }) {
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

  return (
    <div className="screen" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel how settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="how-head">
          <h2 id="settings-title">{t("Settings")}</h2>
          <button ref={close} className="pill" onClick={onClose}>
            {t("Close")}
          </button>
        </div>
        {SECTIONS.map((section) => (
          <section key={section}>
            <h3>{t(SECTION_NAMES[section])}</h3>
            <ul className="settings-rows">
              {SETTINGS.filter((r) => r.section === section).map((row) => (row.options ? <Choice key={row.key} row={row} /> : isLevel(row) ? <Level key={row.key} row={row} /> : <Toggle key={row.key} row={row} />))}
            </ul>
          </section>
        ))}
        <p className="settings-note">{t("Kept in this browser. They change only how the game looks and sounds on this machine, never the fight.")}</p>
      </div>
    </div>
  );
}

/** The gear that opens the panel: a pill in the menu's toolbar, a plain button in the pause menu. */
export function SettingsButton({ className = "pill", onClick }: { className?: string; onClick(): void }) {
  return (
    <button className={className} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
      </svg>
      {t("Settings")}
    </button>
  );
}
