// The language switch in the main menu's toolbar (ADR 0037): one pill with a segment a language, the one in force
// lit. The whole interface follows at once, the menu included; a fight started after it is drawn in it.

import { LANGS, lang, useLang } from "../i18n/locale.ts";
import { t } from "../i18n/t.ts";

export function LangPicker() {
  const current = useLang();
  return (
    <div className="pill lang-pick" role="group" aria-label={t("Language")}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
      </svg>
      {LANGS.map((l) => (
        <button key={l.id} lang={l.id} aria-pressed={current === l.id} title={l.name} onClick={() => lang.set(l.id)}>
          {l.short}
        </button>
      ))}
    </div>
  );
}
