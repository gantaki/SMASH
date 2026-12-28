// The kit in full, in the menu (Tab, or the button by the champion's name): every button with its description, the lines
// that description has no room for (content's `details`), and its EX version under it. In a fight the same rows are the
// sheet held on Tab (game/Hud.ts, abilityText.ts `kitRowHtml`): plain DOM there, and here words that say what they mean.

import { useEffect, useRef } from "react";
import { ABILITY_SLOTS, type Ability, type Champion } from "@smash/content";
import { abilityDescription, abilityDetails, keyLabel } from "../i18n/content.ts";
import { t } from "../i18n/t.ts";
import { abilityCost, abilityFacts, worksWithNames } from "./abilityText.ts";
import { ABILITY_ART } from "./art.ts";
import { ABILITY_ICONS, EX_KEY_LABEL } from "./icons.ts";
import { RichText } from "./RichText.tsx";

function Version({ a, ex }: { a: Ability; ex?: boolean }) {
  const cost = abilityCost(a);
  const facts = abilityFacts(a);
  const details = abilityDetails(a);
  return (
    <>
      {ex && <b className="exm">EX</b>} <b className="ab-name">{a.name}</b>
      {cost && <span className="ab-cost"> · {cost}</span>}
      {facts.length > 0 && <span className="ks-facts"> · {facts.join(" · ")}</span>}
      <p>
        <RichText text={abilityDescription(a)} tips />
      </p>
      {details.length > 0 && (
        <ul className="ks-more">
          {details.map((d) => (
            <li key={d}>
              <RichText text={d} tips />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function KitSheet({ champion, onClose }: { champion: Champion; onClose(): void }) {
  const box = useRef<HTMLElement>(null);
  // Another champion is read from the top.
  useEffect(() => {
    box.current?.scrollTo(0, 0);
  }, [champion.id]);
  return (
    <aside className="menu-sheet kit-sheet" id="kit-sheet" ref={box} aria-label={t("Abilities in detail")}>
      <h4>
        <span>{champion.name}</span>
        <button onClick={onClose}>
          {t("Close")} <kbd>Tab</kbd>
        </button>
      </h4>
      {ABILITY_SLOTS.map((s) => {
        const a = champion.abilities[s];
        if (!a) return null;
        const art = ABILITY_ART[a.icon];
        const links = worksWithNames(champion, s);
        return (
          <div className="ks-row" key={s} style={{ "--c": a.color } as React.CSSProperties}>
            <div className="ks-icon">
              {art ? <img src={art} alt="" draggable={false} /> : <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ABILITY_ICONS[a.icon] ?? "" }} />}
              <kbd>{keyLabel(s)}</kbd>
            </div>
            <div className="ks-base">
              <Version a={a} />
              {links.length > 0 && (
                <p className="ab-links">
                  {t("Works with:")} <span className="rt-term">{links.join(", ")}</span>
                </p>
              )}
              {a.ex && (
                <div className="ks-ex" title={`${a.ex.shiftOnly ? "" : "F / "}${EX_KEY_LABEL} + ${keyLabel(s)}`}>
                  <Version a={a.ex} ex />
                </div>
              )}
            </div>
          </div>
        );
      })}
      {champion.mouth && (
        <div className="ks-row" style={{ "--c": champion.mouth.spit.color } as React.CSSProperties}>
          <div className="ks-icon">
            <img src={ABILITY_ART[champion.mouth.spit.icon]} alt="" draggable={false} />
            <kbd>{keyLabel("primary")}</kbd>
          </div>
          <div className="ks-base">
            <Version a={champion.mouth.spit} />
          </div>
        </div>
      )}
    </aside>
  );
}
