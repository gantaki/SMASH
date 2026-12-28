# ADR 0067: In the air, out of reach

Status: accepted (28 December 2026, the owner's call). Amends [ADR 0047](0047-immaterial-frames.md).

## Context

ADR 0047 gave a leap immaterial frames as data on the ability, less 0.05–0.1 s at each end. A jump was a dodge only where
somebody had written it down, and the player could not see where:

- Krom's Fault Line jumped by a mechanism of its own (`airborneCast`): ground strikes missed him, shots, blows and a
  burn's ticks did not, with the model metres up.
- Atrax's vault out of a counter, a jump pad and an ally thrown by Chanchu had no frames at all.
- In a leap the model is over a metre up by the time its frames began, and still was when they ended: a champion
  plainly in the air was hit.

The blinks had 0.1–0.15 s, too short to dodge anything on purpose. And three different things were easily mixed up:
immune, immaterial, in the air.

## Decision

1. **Three words, two rules.**
   - **Immune** (the `invulnerable` status: Tenebra's Melt; Krom's Stoneskin is not, it is unstoppable with a shield):
     it stands there. A shot hits it and is spent, and does nothing. It
     has a tag over the head.
   - **Airborne**: in a jump. There is nobody there to hit: a shot flies on, a blow, a blast and a ground strike miss, a
     burn's tick and a doom do nothing, no control takes hold. No tag: the height says it.
   - **Immaterial**: gone, for a moment of a teleport or of a dash that gets away. The same rule as airborne, shown by
     fading out.
2. **Airborne is read off the jump, from the take-off to the landing** (`isJumping` in `state.ts`), not off data on the
   ability: a leap, a jump back, a vault, a jump pad, an ally's throw, a jump during a cast. A new jump has it without
   being told. `immaterial` is gone from the leap and the recoil.
3. **Not a jump**: a champion an enemy throws or lifts (that is control), one up on a perch and one floating (only what is
   on the ground misses those; they can be shot).
4. **What is out of reach is committed.** A wind-up has paid nothing yet (ADR 0066), so one called off with C, or
   switched for another button, in the air or while gone, would be a dodge for free. From there it goes through.
5. **A teleport is gone for 0.2–0.3 s.** The blinks with a 0.2 s wind-up get 0.1 s after the arrival (`after`): 0.25 s.
   Jana's Switch gets a wind-up of 0.25 s instead (0.2 s gone), and Hall of Mirrors the last 0.2 s of its own: frames
   after the arrival would show which of the copies is her. Senba's Slip (0.6 s) and Lune's Moonbeam (0.7 s) stay the
   owner's exceptions.
6. **Senba's Crane (R) has none**: it takes no time, so there is no moment to be gone in, and her Slip is the longest.
7. **It is said**: `*Airborne*` (Russian `*в воздухе*`) in the description of every ability that jumps
   (`flightTime` in content), `*Immaterial*` where there are frames. `content.test.ts` holds both.

## Consequences

- Every leap is a longer dodge: 0.4–0.55 s instead of 0.24–0.35 s. A leaper is punished where it lands, after it has
  landed, not on the way down.
- Krom is out of reach for 0.64 s, and his Fault Line can be interrupted only in its first 0.16 s. If that is too much
  with its stun, raise the cooldown (9 s); do not bring back hits in the air.
- Jana's Switch comes 0.1 s later than it did.
- A blink into a fight no longer eats a blow in its first 0.1 s, but using any other button there ends the frames.
