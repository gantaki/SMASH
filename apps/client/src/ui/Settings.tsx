// The settings panel, opened by the gear in the main menu's corner and from the pause menu: a tab a section of
// settings/settings.ts, each drawing whatever rows that section lists (a switch, a slider for a level, a row of
// buttons for a choice): a new setting needs no change here. The interface's language, kept by its own store
// (i18n/locale.ts, ADR 0037), heads the Interface tab. A change takes effect at once, in a running match too.

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { SECTIONS, SETTINGS, isLevel, settings, type SettingRow } from "../settings/settings.ts";
import { LANGS, lang, useLang } from "../i18n/locale.ts";
import { t, tKey } from "../i18n/t.ts";

type Section = SettingRow["section"];
const SECTION_NAMES: Record<Section, string> = { Audio: tKey("Audio"), Graphics: tKey("Graphics"), Interface: tKey("Interface") };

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

/** The interface's language: a row of buttons, each language by its own name. The whole interface follows at once. */
function Language() {
  const current = useLang();
  return (
    <li>
      <div>
        <b>{t("Language")}</b>
        <p>{t("The interface and the champions' texts. Names stay in English.")}</p>
      </div>
      <div className="choice" role="radiogroup" aria-label={t("Language")}>
        {LANGS.map((l) => (
          <button key={l.id} lang={l.id} className="pill" role="radio" aria-checked={current === l.id} onClick={() => lang.set(l.id)}>
            {l.name}
          </button>
        ))}
      </div>
    </li>
  );
}

export function SettingsPanel({ onClose }: { onClose(): void }) {
  const [section, setSection] = useState<Section>(SECTIONS[0]);
  const id = useId();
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
        <div className="settings-tabs" role="tablist" aria-label={t("Settings")}>
          {SECTIONS.map((s) => (
            <button key={s} id={`${id}-tab-${s}`} role="tab" aria-selected={s === section} aria-controls={`${id}-panel`} onClick={() => setSection(s)}>
              {t(SECTION_NAMES[s])}
            </button>
          ))}
        </div>
        <ul className="settings-rows" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${section}`}>
          {section === "Interface" && <Language />}
          {SETTINGS.filter((r) => r.section === section).map((row) => (row.options ? <Choice key={row.key} row={row} /> : isLevel(row) ? <Level key={row.key} row={row} /> : <Toggle key={row.key} row={row} />))}
        </ul>
        <p className="settings-note">{t("Kept in this browser. They change only how the game looks and sounds on this machine, never the fight.")}</p>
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
