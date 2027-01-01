// The keys of a fight, the settings panel's Controls tab: each key with what it does, the numbers from the rules.

import { rules } from "@smash/content";
import { t, tKey, type Vars } from "../i18n/t.ts";

/** A key's name as the interface writes it, for the keys that have one in the language in force. */
const KEY_NAMES: Readonly<Record<string, string>> = { Mouse: tKey("Mouse"), LMB: tKey("LMB"), RMB: tKey("RMB"), Space: tKey("Space"), Wheel: tKey("Wheel") };

/** Each line's text with the {{numbers}} it names (from the rules, filled in where it is drawn). */
const CONTROLS: readonly { keys: readonly string[]; text: string; vars?: Vars }[] = [
  { keys: ["WASD"], text: tKey("move") },
  { keys: ["Mouse"], text: tKey("aim") },
  { keys: ["LMB", "RMB"], text: tKey("basic attack (can be held) and the signature skill") },
  { keys: ["Space", "Q"], text: tKey("mobility and defence") },
  { keys: ["E"], text: tKey("control: holds, moves or shuts down the enemy") },
  {
    keys: ["R", "Wheel"],
    text: tKey("summon a companion, spirit or totem at the cursor for {{cost}} energy"),
    vars: { cost: rules.energy.commandCost },
  },
  { keys: ["X"], text: tKey("ultimate: the whole bar, {{max}} energy"), vars: { max: rules.energy.max } },
  { keys: ["F"], text: tKey("cast the EX directly, for {{cost}} energy"), vars: { cost: rules.energy.exCost } },
  { keys: ["Shift"], text: tKey("hold with a marked ability to cast its EX for {{cost}} or {{dear}} energy"), vars: { cost: rules.energy.exCost, dear: rules.energy.dearExCost } },
  { keys: ["C"], text: tKey("cancel a wind-up; the cooldown is not spent") },
  { keys: ["Tab"], text: tKey("hold for the match score and heal caps") },
  { keys: ["Alt"], text: tKey("hold with the pointer on an ability to read its details") },
  { keys: ["Esc", "P"], text: tKey("pause") },
  { keys: ["Enter"], text: tKey("chat to your team; Shift+Enter: to everyone, Tab switches the channel (a duel has only the chat to everyone)") },
  { keys: ["M"], text: tKey("sound on or off, the music too") },
  { keys: ["N"], text: tKey("music on or off") },
];

export function ControlsList() {
  return (
    <dl className="controls">
      {CONTROLS.map((c) => (
        <div key={c.text}>
          <dt>
            {c.keys.map((k) => (
              <kbd key={k}>{KEY_NAMES[k] ? t(KEY_NAMES[k]) : k}</kbd>
            ))}
          </dt>
          <dd>{t(c.text, c.vars)}</dd>
        </div>
      ))}
    </dl>
  );
}
