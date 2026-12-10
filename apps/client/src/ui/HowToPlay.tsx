import { useEffect, useRef } from "react";
import { arena, rules, surfaces } from "@smash/content";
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
    text: tKey("put your champion's own thing on the field at the cursor (a companion, a spirit, a totem): {{cost}} energy, a quarter of the bar"),
    vars: { cost: rules.energy.commandCost },
  },
  { keys: ["X"], text: tKey("ultimate: the whole bar, {{max}} energy"), vars: { max: rules.energy.max } },
  { keys: ["Shift"], text: tKey("held with a button that has an EX mark: its EX version, for {{cost}} energy"), vars: { cost: rules.energy.exCost } },
  { keys: ["C"], text: tKey("cancel a wind-up; the cooldown is not spent") },
  { keys: ["Tab"], text: tKey("held: what every button does (with Shift: the EX versions); or rest the pointer on a button") },
  { keys: ["Esc", "P"], text: tKey("pause") },
  { keys: ["Enter"], text: tKey("chat to your team; Shift+Enter: to everyone, Tab switches the channel (a duel has only the chat to everyone)") },
  { keys: ["M"], text: tKey("sound") },
  { keys: ["N"], text: tKey("music") },
];

/** Controls and arena rules: everything the menu used to print on its front page. */
export function HowToPlay({ onClose }: { onClose(): void }) {
  const close = useRef<HTMLButtonElement>(null);
  const sd = arena.suddenDeath;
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
      <div className="panel how" role="dialog" aria-modal="true" aria-labelledby="how-title">
        <div className="how-head">
          <h2 id="how-title">{t("How to play")}</h2>
          <button ref={close} className="pill" onClick={onClose}>
            {t("Close")}
          </button>
        </div>

        <h3>{t("Controls")}</h3>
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

        <h3>{t("Arena")}</h3>
        <ul className="how-rules">
          <li>{t("A 1v1 duel or a 2v2 fight (with bots), first to {{rounds}} rounds. In 2v2 a round goes on while anyone on a team is alive.", { rounds: rules.roundsToWin })}</li>
          <li>
            {t(
              "What R puts on the field (a companion, a spirit, a totem) is not there until it is called: it appears, does its one thing and leaves, and the champion's other buttons play off it while it is out. A round starts with no energy: the first call is earned, by landing hits or holding the dais. Killed, it cannot be called again for {{respawn}} s.",
              { respawn: rules.companion.respawn },
            )}
          </li>
          <li>{t("Every attack has a wind-up: it shows as a strip on the ground, and you can step out of it.")}</li>
          <li>
            {t(
              "Energy comes from landing hits, and from the stone dais in the middle: while only one team stands on it, each of its fighters there charges {{rate}} energy a second. With both teams on it, nobody charges.",
              { rate: rules.energy.center.perSecond },
            )}
          </li>
          <li>
            {t(
              "Away from the middle lie shards, from {{first}} s on: walk over a green one for {{health}} health, a gold one for {{energy}} energy. One comes back {{respawn}} s after it is taken. A green one is left lying by a fighter who is missing less than it gives, a gold one only by a full bar.",
              { first: rules.shards.firstAt, health: rules.shards.health, energy: rules.shards.energy, respawn: rules.shards.respawn },
            )}
          </li>
          <li>
            {t(
              "Damage wears health down for good: a heal brings it back only to {{margin}} above the lowest it has been this round, the faint part of the bar after the health. The orb and the shards are not held back by this.",
              { margin: rules.healCap.margin },
            )}
          </li>
          <li>
            {t(
              "At {{at}} s an orb appears in the middle. Whoever breaks it gets {{heal}} health and {{energy}} energy. Shoves push the orb and hooks pull it: an orb going fast knocks an enemy off their feet.",
              { at: arena.orb.spawnAt, heal: arena.orb.reward.heal, energy: arena.orb.reward.energy },
            )}
          </li>
          <li>{t("From {{at}} s sudden death begins: the safe zone shrinks, and whoever is outside it takes damage.", { at: sd.startAt })}</li>
          <li>
            {t(
              "The Forge: troughs of fire run out from the orb like spokes. Each throws sparks for {{warn}} s, then erupts and burns everyone standing on it. They erupt in turn for the whole match: shove your foe across one into the anvil wall along it.",
              { warn: rules.rifts.cycle.warn },
            )}
          </li>
          <li>
            {t(
              "The Mill Quay: a canal runs along each side of the street, one each way. The water is knee-deep and carries whoever is in it at {{flow}} m/s. Past each canal lies a narrow bank: the shards are there, and a jump pad that throws back over the water onto the orb.",
              { flow: surfaces.canal.flow ?? 0 },
            )}
          </li>
          <li>
            {t(
              "Knocked back into something hard (stone, concrete, the arena wall, a raised wall or a companion lying as cover), a fighter is slammed: stunned for {{stun}} s and hurt for {{damage}}, more only where a kit is built on it (Hystrix's quills and Long Quill). Wood gives: knocked into a barrier or a crate, a fighter is not stunned, only slowed for a moment and hurt for {{bump}}. A light shove does neither: it is only stopped there, and it does not interrupt a wind-up. Where you stand relative to the walls matters as much as your health.",
              { stun: rules.slam.stun, damage: rules.slam.damage, bump: rules.bump.damage },
            )}
          </li>
          <li>
            {t(
              "Stone and concrete never break. Everything wooden does: a barrier is cover until it is chopped or shot down, crates can also be pushed and thrown at the enemy. What breaks is gone until the round ends.",
            )}
          </li>
          <li>
            {t(
              "Fog of war. Behind a concrete wall the enemy can't be seen: they vanish, and a mark stays briefly where they were last seen. Projectiles and strike areas are always visible. Whoever dealt or took damage stays visible for {{reveal}} s. Wooden barriers don't block sight.",
              { reveal: rules.vision.revealTime },
            )}
          </li>
        </ul>

        <p className="keys">
          <a href="/prototype/">{t("Old prototype")}</a>
        </p>
      </div>
    </div>
  );
}
