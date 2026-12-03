import { useEffect, useRef } from "react";
import { arena, rules, surfaces } from "@smash/content";

const CONTROLS: readonly { keys: readonly string[]; text: string }[] = [
  { keys: ["WASD"], text: "move" },
  { keys: ["Mouse"], text: "aim" },
  { keys: ["LMB", "RMB"], text: "basic attack (can be held) and the signature skill" },
  { keys: ["Space", "Q"], text: "mobility and defence" },
  { keys: ["E"], text: "control: holds, moves or shuts down the enemy" },
  { keys: ["R", "Wheel"], text: `put your champion's own thing on the field at the cursor (a companion, a spirit, a totem): ${rules.energy.commandCost} energy, a quarter of the bar` },
  { keys: ["X"], text: `ultimate: the whole bar, ${rules.energy.max} energy` },
  { keys: ["Shift"], text: `held with a button that has an EX mark: its EX version, for ${rules.energy.exCost} energy` },
  { keys: ["C"], text: "cancel a wind-up; the cooldown is not spent" },
  { keys: ["Tab"], text: "held: what every button does (with Shift: the EX versions); or rest the pointer on a button" },
  { keys: ["Esc", "P"], text: "pause" },
  { keys: ["Enter"], text: "chat: Shift+Enter for your team only, Tab switches the channel" },
  { keys: ["M"], text: "sound" },
  { keys: ["N"], text: "music" },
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
          <h2 id="how-title">How to play</h2>
          <button ref={close} className="pill" onClick={onClose}>
            Close
          </button>
        </div>

        <h3>Controls</h3>
        <dl className="controls">
          {CONTROLS.map((c) => (
            <div key={c.text}>
              <dt>
                {c.keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </dt>
              <dd>{c.text}</dd>
            </div>
          ))}
        </dl>

        <h3>Arena</h3>
        <ul className="how-rules">
          <li>A 1v1 duel or a 2v2 fight (with bots), first to {rules.roundsToWin} rounds. In 2v2 a round goes on while anyone on a team is alive.</li>
          <li>
            What R puts on the field (a companion, a spirit, a totem) is not there until it is called: it appears, does its one thing
            and leaves, and the champion's other buttons play off it while it is out. A round starts with {rules.energy.start}{" "}
            energy, enough for one. Killed, it cannot be called again for {rules.companion.respawn} s.
          </li>
          <li>Every attack has a wind-up: it shows as a strip on the ground, and you can step out of it.</li>
          <li>
            Energy comes from landing hits, and from the stone dais in the middle: the team that stands on it alone charges{" "}
            {rules.energy.center.perSecond} energy a second, shared between its fighters there. With both teams on it, nobody charges.
          </li>
          <li>
            Away from the middle lie shards, from {rules.shards.firstAt} s on: walk over a green one for {rules.shards.health} health,
            a gold one for {rules.shards.energy} energy. One comes back {rules.shards.respawn} s after it is taken, and is left lying
            by a fighter who is missing less than it gives.
          </li>
          <li>
            Damage wears health down for good: a heal brings it back only to {rules.healCap.margin} above the lowest it has been this
            round. The orb and the shards are not held back by this.
          </li>
          <li>
            At {arena.orb.spawnAt} s an orb appears in the middle. Whoever breaks it gets {arena.orb.reward.heal} health and{" "}
            {arena.orb.reward.energy} energy. Shoves push the orb and hooks pull it: an orb going fast knocks an enemy off their feet.
          </li>
          <li>
            From {sd.startAt} s sudden death begins: the safe zone shrinks, and whoever is outside it takes damage.
          </li>
          <li>
            The Forge: troughs of fire run out from the orb like spokes. Each throws sparks for {rules.rifts.cycle.warn} s, then erupts and
            burns everyone standing on it. They erupt in turn for the whole match: shove your foe across one into the anvil wall along it.
          </li>
          <li>
            The Mill Quay: a canal runs along each side of the street, one each way. The water is knee-deep and carries whoever is in it
            at {surfaces.canal.flow} m/s. A wall and a stone guardian stand between each gate and the middle; the shards lie behind the walls.
          </li>
          <li>
            Knocked back into something hard (stone, concrete, the arena wall, a raised wall or a companion lying as cover), a fighter is slammed: stunned for{" "}
            {rules.slam.stun} s and hurt for {rules.slam.damage}, more only where a kit is built on it (Quill's quills and Long Quill). Wood gives: knocked into a
            barrier or a crate, a fighter is not stunned, only slowed for a moment and hurt for {rules.bump.damage}. Where you stand relative to the walls matters as
            much as your health.
          </li>
          <li>
            Stone and concrete never break. Everything wooden does: a barrier is cover until it is chopped or shot down, crates can
            also be pushed and thrown at the enemy. What breaks is gone until the round ends.
          </li>
          <li>
            Fog of war. Behind a concrete wall the enemy can't be seen: they vanish, and a mark stays briefly where they were last seen.
            Projectiles and strike areas are always visible. Whoever dealt or took damage stays visible for {rules.vision.revealTime} s.
            Wooden barriers don't block sight.
          </li>
        </ul>

        <p className="keys">
          <a href="/prototype/">Old prototype</a>
        </p>
      </div>
    </div>
  );
}
