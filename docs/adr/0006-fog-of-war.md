# ADR 0006: Fog of war as a pure query in the simulation

Status: accepted. Amended on 2 December 2026: sight has a range (`rules.vision.range`, 19 m), at the owner's request; before, an eye saw as far as its line was clear.

## Context

The arena is now shaped by large concrete walls (ARENAS.md "Obstacles"), and what is behind one should not be seen, as in Battlerite: a wall is a place to break contact, to reset and to ambush from. That needs one rule for "who sees whom" that the bots, the picture and, later, the server all agree on.

## Decisions

1. **Visibility is a pure function of the match state**: `visibleTo(state, team, unit)` in `packages/sim/src/vision.ts`. It is not stored and not computed every tick; whoever needs it asks. It changes nothing in the simulation: hits, damage and targeting do not depend on it.
2. **The rule.** A team sees a unit when any of its eyes (living champions, and companions that are on the field) has a straight line to the unit's centre that crosses no sight-blocking obstacle. Sight is shared by the team and has no range limit.
3. **What blocks sight is a property of the obstacle kind** (`blocksSight`): concrete walls and stone pillars always, walls raised by abilities while `rules.vision.raisedWallsBlock` is on. Wood barriers, crates, the orb and the arena wall do not. A broken or fallen wall stops blocking at once.
4. **A hit reveals both ends.** `hurt` stamps `revealUntil` (round clock + `rules.vision.revealTime`, 1 s) on the target and, unless it is damage over time, on the attacker and the champion credited. This is the only vision data in the state, so it is in snapshots and replays like any other field.
5. **Only units are hidden.** Projectiles, ground telegraphs, hazards and sounds are always shown: every danger stays readable (GAME_DESIGN §3 "Readability rules"). A telegraph can therefore give away that someone is casting behind a wall; that is intended.
6. **Bots obey the same rule** (`bot.ts`): they prefer an enemy they see; against one they do not, they walk round the wall toward where it was last seen and use nothing on it. After `HEARING` (2.5 s) out of sight they learn the enemy's position again, standing in for the sounds a player hears; this is a bot heuristic, not a game rule.
7. **The client draws, it does not decide.** `GameView` hides the models, bars and off-screen arrow of units the viewer's team does not see and leaves a fading mark where an enemy was last seen; `Fog.ts` darkens the floor per pixel from the same eyes and the same obstacles. The fog is lifted behind the menu, in the kill cam and between rounds.

## Consequences

- **Not an anti-cheat yet.** Online, the host still sends the whole state and the guest merely does not draw what is hidden; a modified client sees through walls. Fixing it means filtering snapshots per player on the authority and teaching prediction to live with units that appear and disappear. `visibleTo` is already the function that filter would call.
- A Colosseum is a ring of raised walls, so from outside nobody inside it is seen (and the other way round). In a duel both are inside; in 2v2 it cuts the pair off from their allies' eyes.
- The kill cam replays the true state, so it shows where the hidden enemy really was.
- Adding an arena object means deciding whether it blocks sight, in `blocksSight`.
- A veil (Gochu's Broth Steam, `VeilAbility`) is a second way out of sight, decided in the same place: `veiledFrom` hides a veiled champion from eyes further than its reveal range, even in a straight line of sight and during the damage reveal.
- Traps (`TrapAbility`; it was Hystrix's Spike Trap, and no champion has one right now) are the one hidden *danger*, also decided in `vision.ts`: `trapVisibleTo` shows a trap to everyone while it arms, then only to its own side and to enemy eyes within its reveal range. A companion with `revealRange` (the Owl) makes out veils and traps from further away. The client draws traps through the same rule (`Fx.sync` gets the fog team).
