import { Fragment } from "react";
import { STATUSES, parseRich } from "@smash/content";

/**
 * An ability description in the markup of packages/content/src/rich.ts: values stand out by their tone (damage, time,
 * healing), a status is drawn as the tag a unit gets over its health bar, a term is set in the ink colour.
 */
export function RichText({ text }: { text: string }) {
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
            return (
              <span key={i} className="rt-status" style={{ "--sc": STATUSES[s.status].color } as React.CSSProperties}>
                {s.text}
              </span>
            );
          case "term":
            return (
              <span key={i} className="rt-term">
                {s.text}
              </span>
            );
        }
      })}
    </>
  );
}
