// In-match text chat, bottom left. Enter opens it to your team, Shift+Enter to everyone; with no team-mate (a duel, the
// range) both open it to everyone. Tab switches the channel, Enter sends, Esc closes. Closed, it shows the last few messages for a few seconds; open, the whole log.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { CHAT_MAX_LENGTH, createChatLimiter, sanitizeChatText, type ChatChannel } from "@smash/protocol";
import { CHAT_SHOW_MS, recentChatLines, type ChatLine } from "./chatLog.ts";
import { t, tKey } from "../i18n/t.ts";

const CHANNEL_LABEL: Record<ChatChannel, string> = { all: tKey("All"), team: tKey("Team") };
/** How often the closed chat re-checks which lines have aged out (ms). */
const TICK_MS = 250;

/** Enter opens the chat only from the game itself, not while a button or a field has focus. */
const focusIsFree = (): boolean => {
  const a = document.activeElement;
  return !a || a === document.body || a instanceof HTMLCanvasElement;
};

export function Chat({
  lines,
  enabled,
  teamFirst,
  onSend,
}: {
  lines: readonly ChatLine[];
  enabled: boolean;
  /** Whether Enter opens the team channel (there is a team-mate); otherwise it opens the channel to everyone, as Shift+Enter does. */
  teamFirst: boolean;
  onSend(channel: ChatChannel, text: string): void;
}) {
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<ChatChannel>("team");
  const [draft, setDraft] = useState("");
  const [now, setNow] = useState(() => performance.now());
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  // The same flood guard the other side applies: a message it would drop is not sent, and stays in the field.
  const limiter = useRef(createChatLimiter());

  useEffect(() => {
    if (!enabled) {
      setOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (open || e.repeat || e.isComposing || e.defaultPrevented) return;
      if (e.code !== "Enter" && e.code !== "NumpadEnter") return;
      if (!focusIsFree()) return;
      e.preventDefault();
      setChannel(teamFirst && !e.shiftKey ? "team" : "all");
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, open, teamFirst]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  // Closed: re-render while any line is still on screen, so lines fade and drop off on time.
  const newest = lines.at(-1)?.at ?? -Infinity;
  useEffect(() => {
    setNow(performance.now());
    if (open || performance.now() - newest >= CHAT_SHOW_MS) return;
    const timer = window.setInterval(() => {
      const t = performance.now();
      setNow(t);
      if (t - newest >= CHAT_SHOW_MS) window.clearInterval(timer);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [open, newest]);

  // Open: keep the newest line in view.
  useLayoutEffect(() => {
    if (open && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, lines]);

  const close = () => {
    setDraft("");
    setOpen(false);
    input.current?.blur();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    // Enter that confirms an IME composition (Chinese, Japanese...) is not a send.
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const text = sanitizeChatText(draft);
      if (text) {
        if (!limiter.current.take(performance.now())) return;
        onSend(channel, text);
      }
      close();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      e.preventDefault();
      setChannel((c) => (c === "all" ? "team" : "all"));
    }
  };

  const shown = open ? lines.map((line) => ({ line, fading: false })) : recentChatLines(lines, now);
  if (!enabled && shown.length === 0) return null;

  return (
    <div className={open ? "chat open" : "chat"}>
      <div ref={log} className="chat-log" role="log" aria-live="polite">
        {shown.map(({ line, fading }) => (
          <div key={line.id} className={`chat-line ${line.channel}${fading ? " fading" : ""}`}>
            <span className="chat-ch">[{t(CHANNEL_LABEL[line.channel])}]</span> <b className={line.side}>{line.from}:</b> {line.text}
          </div>
        ))}
      </div>
      {open && (
        <div className={`chat-input ${channel}`}>
          <button
            type="button"
            className="chat-ch"
            title={t("Switch channel (Tab)")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setChannel((c) => (c === "all" ? "team" : "all"))}
          >
            [{t(CHANNEL_LABEL[channel])}]
          </button>
          <input
            ref={input}
            value={draft}
            placeholder={t("Message… (Tab: channel, Esc: close)")}
            aria-label={t("Chat message")}
            // The limit counts characters (an emoji is one), which maxLength does not.
            onChange={(e) => setDraft([...e.target.value].slice(0, CHAT_MAX_LENGTH).join(""))}
            onKeyDown={onKeyDown}
            // Clicking away is closing: the draft goes too, so a later Enter cannot resend it by surprise.
            onBlur={() => {
              setDraft("");
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}
