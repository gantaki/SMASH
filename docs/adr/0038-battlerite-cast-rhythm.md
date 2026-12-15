# ADR 0038: Battlerite's cast rhythm, and no kill cam

Status: accepted, December 2026. Changes [ADR 0020](0020-death-slow-motion.md) (decision 4 and its numbers) and
[ADR 0023](0023-no-input-buffer.md) (decision 5's grace; decision 6 added). Ends the kill cam of
[ADR 0003](0003-webrtc-p2p-prototype.md) (the `kcam` channel, the host holding the match).

[ADR 0066](0066-cast-priority-and-input-queue.md) updates the input queue and cast priority.

## Context

Battlerite's own game data was read in December 2026 (`docs/BATTLERITE_FEEL.md`). Besides the speeds and wind-ups
already brought over, it has a rhythm between abilities that we did not: a moment after every cast in which no other
starts (`PostCastTime`, 0.1–0.25 s, and a 0.2 s `GlobalCooldown`), a short grace on a cooldown for a press (its
queue's `QueueMinCooldown`, 0.1 s), and a far stronger slow motion on a kill than ours. The owner asked for all of
it, and for the kill cam to go: a replay of every round's last blow, with the HUD hidden and the match held for six
seconds online, interrupts a game whose rounds are short.

## Decisions

1. **The moment after a cast is a rule** (`rules.afterCast` in content, set as `recovery` when an ability fires,
   `afterCast` in `abilities.ts`): 0.2 s after an ability, 0.1 s after a basic shot, 0.25 s after a melee basic attack
   (a cone or a smash). An ability with its own `recovery` keeps it. `recovery` already blocks every new ability and
   leaves walking free, and a press made during it waits it out (ADR 0023 decision 2), so nothing else had to change in
   the sim. A separate global cooldown is not added: the same 0.2 s covers it.
2. **A press waits for the ability it was made for.** A press kept while the champion's own action runs remembers the
   ability its button had (`ChampionUnit.buffer[].ability`); if the button is something else by the time it can fire
   (a full mouth's Spit Out in place of the basic attack), it is dropped. The moment after a cast made this visible: a
   basic attack pressed during Chanchu's tongue fired as a spit.
3. **The cooldown grace is Battlerite's 0.1 s** (`rules.pressGrace`, was 0.07 s). Battlerite's other queue rule (a
   press kept only while the cast in progress has 0.25 s or less left) is not taken: ours waits out the whole action,
   which is more forgiving, on purpose (ADR 0023 decision 2).
4. **The kill cam is removed**, offline and online: `game/killcam.ts`, `net/replay.ts`, the host's hold and the
   guest's freeze, the `kcam` channel, the letterbox and its music dip. The round's end is the live game.
5. **A death slows the game as Battlerite's does** (`DEFAULT_FEEL` in `render/feel.ts`): no stop, 8% for 0.8 s and
   0.2 s back; the death that ends the round, 2% for 1.6 s and 0.2 s back. `DeathSlowMo` tells that one apart by the
   phase turning from `fight` to `roundEnd` (or `matchEnd`) when the death is seen: the sim ends the round on the tick
   of the death. It still paces the ticks only (ADR 0020). Online the guest reads it from the host's snapshots, not
   from its prediction (ADR 0020's open consequence, which these numbers would have made bite): a guest a few ticks
   ahead slowing to 8% first would starve the host of its inputs while the host still ran at full speed. So that it
   does not slow late: the host sends a snapshot on the tick of any death (not only of one that ends the round), and
   the guest starts its slow motion half a ping in, the time the host has been slowing for while the snapshot travelled.

## Consequences

- Two abilities can no longer go off in the same tick, nor a basic attack and an ability: combos are 0.1–0.25 s
  slower, and the bots, which press as they please, are held to it too. Win rates may move; a bot batch and the
  cross-kit smoke run are worth running before tuning anything on it.
- Online, nothing is held at a round's end any more: the host and the guest step on through the round-end delay; both
  slow down for the deciding death from the state, as for any other. Peers of the old build are kept apart: the
  P2P rooms' `APP_ID` is `smash-arena-p2p-v4` (an old host would hold the match for a replay the new guest never
  plays, and the sim rules changed anyway), and the lobby's `PROTOCOL_VERSION` is 8.
- At 2% for 1.6 s, the final blow is seen frozen rather than replayed: the ragdoll's flight and the effects play in
  slow motion. If it reads too little without a replay, the slow motion's numbers are on the training range's Death tab.
- A press made during the moment after a cast fires at its end: mashing two buttons plays them one after another, 0.2
  s apart, rather than dropping the second.
