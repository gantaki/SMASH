import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STATUSES, parseRich, type StatusCategory, type StatusId } from "@smash/content";
import { statusDescription } from "../i18n/content.ts";
import { mechanicTerm } from "./abilityText.ts";
import { t, tKey } from "../i18n/t.ts";

/**
 * An ability description in the markup of packages/content/src/rich.ts: values stand out by their tone (damage, time,
 * healing), a status is drawn as the tag a unit gets over its health bar, a term is set in the ink colour. With `tips`
 * (the menu, where the pointer is free) a status says what it does in a popup while the pointer or the focus is on it.
 */
export function RichText({ text, tips }: { text: string; tips?: boolean }) {
  return (
    <>
      {parseRich(text).map((s, i) => {
        switch (s.kind) {
          case "text":
            return <Fragment key={i}>{s.text}</Fragment>;
          case "value":
            return (
              <span key={i} className={`rt-value ${s.tone}`}>
                {s.text}
              </span>
            );
          case "status":
            return tips ? (
              <StatusWord key={i} color={STATUSES[s.status].color} status={s.status} text={s.text} />
            ) : (
              <span key={i} className="rt-status" style={{ "--sc": STATUSES[s.status].color } as React.CSSProperties}>
                {s.text}
              </span>
            );
          case "term": {
            const term = mechanicTerm(s.text);
            if (tips && term) return <StatusWord key={i} text={s.text} {...term} />;
            return (
              <span key={i} className="rt-term" style={term && { "--sc": term.color } as React.CSSProperties}>
                {s.text}
              </span>
            );
          }
        }
      })}
    </>
  );
}

const CATEGORY_LABELS: Record<StatusCategory, string> = { control: tKey("Control"), debuff: tKey("Debuff"), buff: tKey("Buff"), stance: tKey("Stance") };

/** A status in a description that says what it does: hovered or focused, its popup stands over it. */
interface WordProps {
  text: string;
  color: string;
  status?: StatusId;
  description?: string;
}

function StatusWord({ status, text, description, color }: WordProps) {
  const word = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<DOMRect | null>(null);
  const id = useId();
  const open = () => setAt(word.current?.getBoundingClientRect() ?? null);
  const close = () => setAt(null);
  return (
    <>
      <span
        ref={word}
        className={status ? "rt-status has-tip" : "rt-term has-tip"}
        style={{ "--sc": color } as React.CSSProperties}
        tabIndex={0}
        aria-describedby={at ? id : undefined}
        onPointerEnter={open}
        onPointerLeave={close}
        onFocus={open}
        onBlur={close}
        onKeyDown={(e) => e.key === "Escape" && close()}
      >
        {text}
      </span>
      {at && createPortal(<StatusTip color={color} description={description} id={id} status={status} text={text} at={at} onGone={close} />, document.body)}
    </>
  );
}

/** How far the popup keeps from the window's edge and from its word, in px. */
const TIP_MARGIN = 12;
const TIP_GAP = 10;

/**
 * The popup of a status: its tag in its colour, what kind of status it is, and what it does in a line. It stands over
 * its word, under it where there is no room above, and never leaves the window; its tip points at the word either way.
 */
function StatusTip({ id, status, text, at, onGone, description, color }: WordProps & { id: string; at: DOMRect; onGone(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; below: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const centre = at.left + at.width / 2;
    const left = Math.max(TIP_MARGIN, Math.min(centre - width / 2, window.innerWidth - width - TIP_MARGIN));
    const below = at.top - TIP_GAP - height < TIP_MARGIN;
    setPlace({ left, top: below ? at.bottom + TIP_GAP : at.top - TIP_GAP - height, below });
  }, [at]);
  // What the word stands in may scroll or the window change under the popup: it goes rather than point at nothing.
  useEffect(() => {
    window.addEventListener("scroll", onGone, true);
    window.addEventListener("resize", onGone);
    return () => {
      window.removeEventListener("scroll", onGone, true);
      window.removeEventListener("resize", onGone);
    };
  }, [onGone]);
  const def = status && STATUSES[status];
  return (
    <div
      ref={box}
      id={id}
      role="tooltip"
      className={place?.below ? "status-tip below" : "status-tip"}
      style={{ "--sc": color, "--tip-x": `${at.left + at.width / 2 - (place?.left ?? 0)}px`, left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? "visible" : "hidden" } as React.CSSProperties}
    >
      <div className="status-tip-head">
        <b className="rt-status">{text}</b>
        {def && <span>{t(CATEGORY_LABELS[def.category])}</span>}
      </div>
      <p>{status ? statusDescription(status) : description}</p>
    </div>
  );
}
