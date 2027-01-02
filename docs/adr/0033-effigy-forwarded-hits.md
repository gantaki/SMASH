# ADR 0033: An effigy is a unit of the companion kind, and a hit can be forwarded

Status: accepted (a first draft with Tenebra, December 2026; no playtest yet)

## Context

Tenebra's ultimate raises an **effigy** of an enemy champion: a wax doll that stands in front of her for a few seconds. What her side does to the doll is done to the victim where it stands (a share of the damage, every status, every shove or pull as the same displacement); the victim's side breaks the doll by hitting it, without hurting the victim. Nothing in the sim was a target for both teams, and nothing passed a hit on to somebody else.

What the doll has to be, from the kit:

- **hit by every ability of both teams**, with the hit's whole `OnHit` and its source known at that moment (a status and a shove have to be forwarded, not only a number);
- **solid** ("like a crate that cannot be moved"): bodies walk round it, a body thrown into it is slammed, a shot stops on it;
- **not a champion** (the dais, the round's end, the heal cap, a bot's choice of enemy), and **not its owner's companion** (the Snuffer, now her Votives, is still hers to send while the doll stands, and breaking the doll is not a companion's death).

Three shapes were weighed.

1. **An obstacle of a new kind.** Solid, breakable and timed for free (a raised wall is all three). But `damageObstacle(o, damage)` is called from about fifteen places with a number and nothing else: no `OnHit`, no source, no team. Forwarding would mean a new parameter at every one of them, in every ability kind.
2. **A list of its own in `MatchState`** (like `wells` or `firewalls`). Then it is nothing the abilities loop over: every kind would need a second loop, and solidity, slams, shots and the fog would each need a line for it.
3. **A unit.** Every ability already walks `hittables(team)` and calls `applyOnHit(target, onHit, source, …)`: the one place where the whole hit and its source are in hand. A companion lying as cover (`mode: "cover"`) is already solid to walking, to shoves (a slam) and to forecasts (`shoveOutcome`, `wallBehind`).

## Decision

1. **An effigy is a `CompanionUnit` with `def: "effigy"`** (`EFFIGY`, `isEffigy` in `state.ts`), a second unit its champion owns beside its companion. `createMatch` makes one for every champion whose kit has an `EffigyAbility`, off the field (`dead`) until it is raised, exactly as companions wait to be summoned; so `state.units` has the same units for the whole match and snapshots carry it with no change to the protocol. `companionOf(owner)` is still the companion: the effigy is found with `effigyOf(state, owner)`.
2. **While it stands it is `cover`**: `modeTime` the seconds it has left, `target` the champion it stands for. That is what makes it solid (geometry, slams, forecasts) without a line of new collision code. `updateCompanion` hands it to its own few lines before anything a companion does (no statuses, no movement, no leaving with a `companionLeave`): it ends with its time, its victim's death or its owner's, and says so with an `effigy` event.
3. **`hittables(team)` includes the team's own effigy.** It was "the other team's units and the orb"; an effigy is the one thing a team can strike on its own side.
4. **`hurt` and `applyOnHit` turn a hit on an effigy into what it means** (`hurtEffigy`, `hitEffigy` in `combat.ts`), by whose side struck:
   - **its owner's side**: the hit lands on the victim (a body its side threw slamming into the wax is not a hit: it goes nowhere), as the same blow from the same side: the ability's `share` of the damage, the statuses, and the shove or pull from the hit's origin moved by the offset between doll and victim, so the displacement is the one the doll would have been given. A throw over the thrower (`knockback.over`) becomes the flight the doll would have made. The result (hit or not: a parry, an invulnerable victim) is the victim's;
   - **anybody else** (the victim's side, a rift, a crate nobody threw): only the damage, to the doll's own health. No status takes on it (`canReceive`), nothing moves it (`movable`), and at no health it is gone, with none of what a companion's death costs or gives.
5. **Three things a status spec may carry for its one status**, kept on the `StatusState` it puts on (so they are in snapshots): `throws` (a `doom` that also throws its bearer when it goes off, away from where its source stands then), `fed` (how often `OnHit.feedsDoom` has fed it) and `fizzle` (what a `jinx` costs). They are data on the ability that puts the status on, not rows of `STATUSES`, because two kits could light candles of different size; the status's row still says what the status is.
6. **A jinx is spent in `tryCast`**, at the one point where an ability would start (after every reason it could not): the ability is lost, its button goes on the jinx's cooldown, the champion is silenced. A wind-up already running never passes that point again, which is the rule ("a wind-up already running is not touched") without a line for it.

## Not done, and why

- **Not everything her side does is forwarded.** What goes through `hittables` and `applyOnHit` is: every ability, a companion's shot, a mine's blast. A companion that rolls over its enemies, a zone and a firewall look at enemy units only and pass the doll by. A charge's carry (the knock after its hit) is not part of its `OnHit` and stays with the doll, which does not move.
- **A tug's limit** (`knockback.toward` stops against whoever dealt it) is measured from the victim to the real thrower, not from the doll.
- **The doll is an eye of its team** like any unit on the field (`vision.ts` `watchers`): it stands 2.5 m from Tenebra and sees what she sees. Left as it is rather than adding a rule to the fog for a unit that lives four seconds.
- **The lab's portals, bumpers and conveyors** treat it as a companion. No arena has them.
- **Other kits' new mechanics** (a swallow, a hook that carries, a heal on a companion) do not know it: `isEffigy(unit)` is the test to add where a mechanic must leave it alone.

## Consequences

- Code that walks `state.units` for companions meets one more of them while it stands, in `cover`: bots take it for something to slam an enemy into (it is), `moveForced` slams a body into it; the slam's structure damage breaks wax when the victim's side threw the body, and is dropped when the owner's side did.
- A hit on a team's own unit is possible for the first time. Anything written as "for every target: enemy" keeps working, because the effigy never reaches the code behind `applyOnHit`; anything that reads `target.team` before calling it would be wrong for an effigy.
- The client draws it as a companion with its own model (`CompanionView` kind `effigy`), a health bar like a companion's, and a thread to its victim that is not drawn into the fog.

## Amended: the victim is whoever stands near the wax (December 2026)

The owner's call, to take the strength out of the ultimate: the doll no longer names its victim once, when it rises.
It stands for **the nearest enemy champion within `link` meters of it (6) that its side sees**, and looks again every
tick (`effigyTakes` in `companions.ts`): a victim that walks further off is let go, one that walks back in is taken
again, a nearer enemy takes its place, and a victim's death leaves it standing for nobody rather than ending it. A
veil does not loosen the hold on a victim already taken (`visibleTo` with `throughVeil`), the fog does: out of sight
or in tall grass, the victim is let go. Each change is an `effigy` event of phase `link` (victim -1: nobody).

While it stands for nobody it carries nothing: `hittables` leaves it out for its own side, so her shots fly through
it; it is still solid, still breakable by the other side. It rises `distance` in front of her toward her aim, and the
press is refused when nobody would be taken there (`effigyVictim`). The thread and a faint ring of its link are drawn
round it. Not done: the doll does not tell a Double from the champion; it holds only champions.

## Amended: one victim, held to the end, and a price for leaving (January 2027)

The owner's call, in place of the amendment above: letting go of whoever walked 6 m off made the ultimate something to
stroll out of. The doll takes **one** enemy champion, the nearest within `link` as it rises (`effigyTakes`, asked once),
and holds that one until it ends, whether her side sees them or not. While it stands the victim has the statuses in
`EffigyAbility.holds` (`ground`), put back every tick if something takes them off. A victim found on the ground outside
`link`, however they got there, takes `onLeave` (16 damage, a 1 s stun; not an attack, so no stance answers it) and the
doll is gone: an `effigy` event of phase `snap`, in place of `link`. One in the air is asked where it lands, one inside
another unit where it is let out.

Every way it ends goes through `endEffigy` (`combat.ts`), which takes the hold off the victim. Broken, out of time, or
with its owner or its victim dead, it lets go and `onLeave` does not land. It always stands for somebody now, so
`hittables` no longer asks whether it does.
