// What the menu's panels over the page (settings, profile, everyone's mastery) do alike: the close button takes the focus
// and gives it back when the panel goes, and Escape closes the panel.

import { useEffect, useRef, type RefObject } from "react";

/** Returns the ref of the panel's close button. */
export function useDialog(onClose: () => void): RefObject<HTMLButtonElement | null> {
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
  return close;
}
