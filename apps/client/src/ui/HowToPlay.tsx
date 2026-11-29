import { useEffect, useRef } from "react";
import { arena, rules } from "@smash/content";

const CONTROLS: readonly { keys: readonly string[]; text: string }[] = [
  { keys: ["WASD"], text: "move" },
  { keys: ["Mouse"], text: "aim" },
  { keys: ["LMB", "RMB", "Space", "Q", "E"], text: "abilities; LMB can be held" },
  { keys: ["R", "Wheel"], text: `summon the companion to the cursor: ${rules.energy.commandCost} energy, a quarter of the bar` },
  { keys: ["X"], text: `ultimate: the whole bar, ${rules.energy.max} energy` },
  { keys: ["C"], text: "cancel a wind-up; the cooldown is not spent" },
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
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
            A companion is not on the field until it is summoned: it appears beside its owner, carries out the command and leaves. A
            killed one cannot be summoned for {rules.companion.respawn} s.
          </li>
          <li>Every attack has a wind-up: it shows as a strip on the ground, and you can step out of it.</li>
          <li>
            At {arena.orb.spawnAt} s an orb appears in the middle. Whoever breaks it gets {arena.orb.reward.heal} health and{" "}
            {arena.orb.reward.energy} energy. Shoves push the orb and hooks pull it: an orb going fast knocks an enemy off their feet.
          </li>
          <li>
            Glass Hall: the glass floor cracks under blows and slowly underfoot, and a shove slides further on it. The stone ring and
            the grates hold. A broken resonator on a flank shatters the glass around it.
          </li>
          <li>
            From {sd.startAt} s the arena collapses: the safe zone shrinks and rifts split the floor. They glow before they erupt and
            burn everyone standing on the crack.
          </li>
          <li>Knocked back into a wall or an obstacle, a fighter is stunned.</li>
          <li>Crates can be pushed, pulled and thrown at the enemy. They break under blows and are gone until the round ends.</li>
          <li>
            The arena breaks. Whatever strikes the ground (blasts, landings) breaks floor tiles: a cracked tile still holds, a broken
            one shakes for {arena.floor.crumbleTime} s and drops. Whatever flies above the ground (projectiles, weapon swings) breaks only
            walls, barriers and the rim.
          </li>
          <li>
            Fog of war. Behind a concrete wall the enemy can't be seen: they vanish, and a mark stays briefly where they were last seen.
            Projectiles and strike areas are always visible. Whoever dealt or took damage stays visible for {rules.vision.revealTime} s.
            Wooden barriers don't block sight.
          </li>
          <li>
            Under the arena is the abyss. Step into a hole, leap into one or fly out past a broken rim, and the round is lost. A
            knockback or a harpoon can send the enemy there.
          </li>
        </ul>

        <p className="keys">
          <a href="/prototype/">Old prototype</a>
        </p>
      </div>
    </div>
  );
}
