# ADR 0020: Death slow motion paces the ticks

Status: accepted. Touches [ADR 0003](0003-webrtc-p2p-prototype.md) (host-authoritative P2P, guest prediction).
Decision 4 and the numbers changed in December 2026 by [ADR 0038](0038-battlerite-cast-rhythm.md): the kill cam is
gone, the round's last death has a slow motion of its own, and the numbers are Battlerite's (8% for 1 s; 2% for 1.8 s).

## Context

A champion's death had no weight of its own unless it decided the round, where the kill cam replays it slowed down
(`game/killcam.ts`). In 2v2 the first death of a round went by like any other hit. The owner asked for the moment of a
death to slow the game, in every mode, as Battlerite is remembered to do (not verified). Checked later against the game's data: every kill slows it for 1 s, to about 8% of its speed, back to full in the last 0.2 s; the round's last kill for 1.8 s at about 2%. Ours stays softer by choice (tuned on the range).

A freeze of a few frames can be drawn without the sim: the models stand still while the sim runs on, and catch up. A slow
motion of about a second cannot: the picture would fall most of a second behind the game and then have to fast-forward,
and the players still fighting would be acting on a picture that is not the game.

## Decision

1. **The slow motion paces the ticks, it changes none of them.** `Game.frame` multiplies the time it feeds the fixed-tick
   clock by `DeathSlowMo.scale` (`game/render/feel.ts`): a stop, a hold at a share of full speed, an ease back. The sim
   runs the same ticks with the same inputs; there are only fewer of them a second, so it stays deterministic and the
   kill cam's replay is unaffected.
2. **It is read from the state**: a champion newly dead (`dead` turning true) starts it, whoever's champion it is. It does
   not look at events, so it works the same offline, on the online host (its own ticks) and on the online guest (its
   predicted ticks and the host's snapshots, whichever shows the death first; since ADR 0038 the snapshots only).
   Its length runs on real time: `DeathSlowMo.advance` takes the time the frame really took, not the frame step the
   renderer clamps to 0.05 s, or on slow frames it would last as many frames as at full rate, many times its length.
3. **Online, both sides use the defaults** (`DEFAULT_FEEL`); only the training range's panel changes the numbers, and the
   range is offline. Same numbers and the same tick of death keep the host and the guest slowing down alike.
4. **The kill cam takes over** where the death decides the round; the death slow motion does not run under it, and the
   demo behind the menu has none.

## Consequences

- The round clock, cooldowns and everything else in the sim slow with it: it is the game that slows, for everyone.
- A death the guest predicted but the host did not have costs the guest a moment of slow motion alone; its clock
  (`GuestSession.clockScale`) makes the difference up.
- Since ADR 0038 the guest reads the death from the host's snapshots only (the next point, settled that way). The host
  sends one on the tick of every death, and the guest starts half a ping into the slow motion, where the host is by then.
- Not yet checked with two players online: the guest runs ahead of the host by its prediction lead, so it starts slowing
  a little earlier and sends fewer inputs during that lead, which may drain the host's guest-input queue (it then repeats
  the last input) right at the kill. If a playtest shows corrections there, start the guest's slow motion from the tick
  the host confirms rather than from its own prediction.
