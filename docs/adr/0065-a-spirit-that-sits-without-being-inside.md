# ADR 0065: A spirit sits on a champion without being inside it, and a fear can run from a unit

Status: accepted in December 2026 with Efua's first draft (the kit agreed with the owner on 15 December 2026). Beside
[ADR 0031](0031-inside-another-unit.md) (a unit inside another) and [ADR 0036](0036-r-puts-something-on-the-field.md)
(R puts something on the field).

## Context

Efua's Spirit either hangs where it was sent or sits on a fighter: an enemy (weakened), an ally or herself (steadied,
hastened). Two things in her kit had no place in the sim:

- **Sitting on anyone, and being struck off.** The one thing that rode a champion was Chanchu's Tadpole, which is
  `inside` its host (ADR 0031): off the field, never hit by itself, taking its host's damage in the host's place, and
  only on its own side. The Spirit sits on enemies too, must stay a target ("enemies can strike it off"), and must not
  be a shield for an enemy host.
- **A fear that runs from the Spirit.** A status that walks its bearer (`StatusDef.walks`) walked it from or toward
  the champion credited (`StatusState.source`): the Hound's pounce drives its quarry from Borza. Efua's burst goes off
  round her hanging Spirit as well, and whoever is caught there has to run from the Spirit.

## Decision

1. **Sitting is following, not being inside.** The Spirit stays on the field (`inside` stays -1) in a companion mode
   of its own, `sit`, with `target` its host; every tick it is put on its host's back (`sit.behind` metres behind the
   host's middle, turned as the host is). Its other modes are `hang` (at a point) and `rush` (flying for its owner's
   shot). All of it is one module, `packages/sim/src/spirit.ts`, called from `updateCompanion` before anything that
   moves or holds a companion: a spirit is not shoved, dragged or held by a stun, only struck.
2. **Nothing has to let it go.** Because it only follows by position, what takes its host somewhere all at once (a
   blink, a rewind, a fold) needs no line, and what takes its host off the field (death, a swallow, a jar) is one
   test, `onField(host)`: the Spirit then hangs where the host was. Its owner dead, it leaves as every companion does.
   `endMovement` and `takeIn` are not touched.
3. **On the back.** The offset is the rule that makes "struck off" fair without new code in the hit path: a host's own
   shots and blows leave from in front of it, a shot from behind reaches the Spirit first, one from in front reaches
   the host. Where the first thing touched is taken (`hittables`: shots, rolls), a sitting spirit is listed before its
   host, so a fast shot from behind that reaches both in one tick meets the spirit.
4. **A status that walks can name the unit it walks from.** `StatusState.from` (a unit id) beside `source` (the
   champion credited); `ApplyOptions.from` sets it, `HurtOptions.walksFrom` carries it through `applyOnHit`, and
   `drivenWalk` uses that unit while it is on the field, the credited champion otherwise. It is set only by what says
   so (a burst round the hanging Spirit); a companion's own hit (the Hound's) still drives its quarry from its owner.
5. **Content says each link once.** The command is a new kind, `spirit` (`duration`, `sit`, `interval`, `enemy`,
   `ally`, `feed`). The buttons that work with it carry a flag: `ProjectileAbility.companionCharge` (the Spirit flies
   in the shot's place, with the shot's range, speed and on-hit) and `NovaAbility.companionBurst` (a second burst
   round the hanging Spirit; whoever is in both takes the nearer). Both are `COMPANION_LINK_FIELDS`. What keeps it out
   longer is the command's own `feed` (a slot, seconds, a cap), read where a shot lands (`feedSpirit`).
6. **One clock.** `modeTime` is the time it has left out and `CompanionUnit.out` the time it has been out, both from
   the first time it hangs or sits on a summons; sitting, tearing off and hanging again run on it, and `feed` adds to
   it up to the cap.

## Consequences

- A spirit on an ally is 30 health of cover from behind, and a spirit on a veiled or hidden enemy is a unit of her
  side standing on it. Both follow from it being a unit on the field; neither is special-cased.
- The Tadpole and the Spirit can ride the same ally: one is inside, one is on the back (`crossKit.test.ts`).
- The frontal tie is not exact: a shot faster than about 50 m/s from in front can reach the Spirit in the same tick
  as a narrow host and then meets the Spirit. Only Borza's Barbed Bolt is that fast today.
- A burst with a wind-up (a `nova`, a `buff` with a radius) is now a telegraph shown to everyone
  (`telegraph.ts` `GROUND_AREA_KINDS`), with the second circle round the hanging Spirit.
- A new thing that sits on champions of either side should reuse `sit` (or `StatusState.from` for a walk from a
  unit); a thing that shields its host is still a rider (ADR 0031).
