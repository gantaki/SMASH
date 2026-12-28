// A refused press (the sim's pressDenied event), as the viewer sees it: the button's icon beside the champion's bar
// and the seconds left on it, or a word for why. The four audible reasons have distinct cues.

import type { Ability } from "@smash/content";
import type { DenyReason } from "@smash/sim";
import { ABILITY_ART } from "../../ui/art.ts";
import { ABILITY_ICONS } from "../../ui/icons.ts";

const DENIAL_SOUNDS = {
  cooldown: "denied",
  energy: "energy_short",
  blocked: "blocked",
  reload: "drum_empty",
} as const satisfies Record<Exclude<DenyReason, "busy">, string>;

export function denialSound(reason: keyof typeof DENIAL_SOUNDS): string {
  return DENIAL_SOUNDS[reason];
}

/** The button's icon as the HUD draws it: its drawn art, or its line icon while it has none. */
export function denialIcon(a: Ability): string {
  const art = ABILITY_ART[a.icon];
  return art ? `<img src="${art}" alt="" draggable="false">` : `<svg viewBox="0 0 24 24">${ABILITY_ICONS[a.icon] ?? ""}</svg>`;
}

/**
 * What is written beside the icon. A cooldown: the seconds left, rounded up, so it never reads 0 while the button is
 * not ready (tenths under 10 s, whole seconds above). A short bar, an empty drum: the word. A status that forbids the
 * button (a stun, a silence): nothing, its tag over the bar already says it.
 */
export function denialText(reason: Exclude<DenyReason, "busy">, time: number): string {
  switch (reason) {
    case "cooldown": {
      // Rounded first, so 9.95 s reads 10 like 10 s does, not 10.0.
      const tenths = Math.ceil(time * 10 - 1e-6) / 10 || 0.1;
      return tenths >= 10 ? String(Math.ceil(tenths)) : tenths.toFixed(1);
    }
    case "energy":
      return "energy";
    case "reload":
      return "reload";
    case "blocked":
      return "";
  }
}
