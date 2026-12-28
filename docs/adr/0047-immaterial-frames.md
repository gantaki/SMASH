# ADR 0047: Immaterial frames

Status: accepted (6 December 2026, the owner's call: "we make the game for Battlerite's players"). Amended by
[ADR 0067](0067-in-the-air-out-of-reach.md): a jump is out of reach all the way and has no frames of its own.

## Context

Battlerite gives nearly every Space button a moment of being immaterial: in the air of a leap, gone in a blink, turned
into something else on a dash. A shot flies through, a blast misses, a delayed blow (Phantom Cut, Time Bomb) that goes
off then is outlived. Its players time their escapes against what is coming, and expect to.

We had decided the other way (`BATTLERITE_REFERENCE.md` §7, "What we do not take"): our dodge was getting out of the
way, so that a blink would not be a free dodge through any shot. In the game, a leaping champion was off the ground
(no zone, no rift) but every shot, blow and blast still reached it; only a real invulnerability (a brace, Tenebra's
Melt) outlived a doom, and nothing said so on the screen.

## Decision

1. **Immaterial frames, as Battlerite has them.** For part of a way out its champion is not there to be hit: a shot
   flies through it (and goes on to whoever stands behind), a blow, a blast or a ground strike misses it, nothing
   hurts it (a burn's tick, a zone, a doom going off), and no debuff, control, shove, pull or catch takes hold. Its own
   side's help still lands.
2. **The take-off and the landing can be hit.** The frames are cut from a phase of the ability, less a moment at each
   end (`ImmaterialSpec`: `phase`, `skipStart`, `skipEnd`), so a shot aimed where a leap comes down still punishes
   it, and a blink can be stopped in its first moment. The phase is the way itself (`travel`: a leap's arc, a dash, a
   slide) or, for a way that takes no time, its wind-up (`windup`: a blink, a switch), over which the champion fades
   out.
3. **Who gets them** is the rule of Battlerite's model, written down: a leap (high in the air), a blink or a switch
   (gone) and a dash that only gets away. A move whose body is the blow keeps its body (Krom's Ram, which carries
   whom it catches; Hystrix's Tumble, which rolls into an enemy and has its guard; Rosmar's Belly Slide, which shoves;
   Atrax's Ricochet, which flies through enemies), and so does a long one with rules of its own (Lune's Flight,
   Tenebra's Smoke, which the owner made a wisp that can be hit on 4 December 2026). At the start: Grakk's Leap,
   Chanchu's Belly Flop, Atrax's Pounce (both leaps), Trill's Flutter, Pyra's Blink, Phalena's Flit, Senba's Slip,
   Jana's Switch, Gochu's Side Scuttle and Tala's Kickback (the slide back).
4. **Data, not a status.** `immaterial` is an optional field on the kinds that move a champion (blink, switch, leap,
   dash, scurry, recoil; `IMMATERIAL_PHASES` in content). The sim reads the frames off the action the champion is in
   the middle of (`immaterialPhase`, `isImmaterial` in `packages/sim/src/immaterial.ts`): they begin and end with that
   action, whatever ends it, and snapshots carry them for free. A jump pad's leap, an ally's throw and a counter's
   vault are no ability of the champion's own and have none.
5. **Two places say what they do.** `isInvulnerable` counts an immaterial champion (so `hurt`, `canReceive`,
   `isUnstoppable` and `movable` follow), and `hittables` leaves it out, so a shot is not spent on it. Code that looks
   for something to hit goes through `hittables`; code that hurts goes through `hurt`.
6. **It is said and shown.** A description says `*Immaterial*` (Russian `*бесплотен*`, `*бесплотна*`), held by
   `content.test.ts` both ways. The model fades out over a blink's wind-up and is see-through on a dash, for both
   sides (`VeilLook` `gone`, `ghost`: the veil's program, already warmed); a leap needs nothing, it is up in the air.
   A doom that goes off on an invulnerable or immaterial bearer is reported (`doomBurst.outlived`) and drawn as a
   candle going out.

## Consequences

- A skill shot can be dodged by timing as well as by walking, and every Space button is a defensive tool. Kits that
  lived on a slow, readable target (the leapers after their jump) are harder to punish: a balance pass after playing,
  not before. A bot batch would show only a strong skew (rule 6: run on request).
- Shots that go through a leaper can hit an ally behind it: a leap is no longer a shield for a teammate.
- A new way out decides its frames when it is made (`MECHANICS.md` "Immaterial frames"); `content.test.ts` refuses
  a leap, a blink or a switch without them.
- `BATTLERITE_REFERENCE.md` §7 no longer lists immaterial frames among what we do not take.
- 6 December 2026: Tenebra's Smoke gave way to her Melt on Space (Battlerite's Burrow). Its 1.2 s under the floor is too
  long for frames by this ADR's own measure (a moment, 0.5 s at most), so it is an invulnerability (IMMUNE), as the
  Melt was on Q, and a shot that reaches the puddle is spent on it.
- 8 December 2026, the owner's call: Senba's Slip is immaterial from the press, through its whole 0.3 s wind-up, and
  0.3 s after she arrives (`ImmaterialSpec.after`, held on the champion as `reappear`; any other ability started in
  that time ends it). 0.6 s in all, past this ADR's half second and without the first moment that can be hit:
  `content.test.ts` lists it as an exception. Still shown on the model (faded out, then see-through), not as a status.
