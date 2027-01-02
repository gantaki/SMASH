import { expect, it } from "vitest";
import { abilityById, immaterialTime, parseRich, playableChampions, rules, STATUSES, type Ability, type Champion } from "./index.ts";

// Each entry follows the numeric claims in the English copy, in reading order. Paths start at
// the specific ability variant, or at its hero for a companion, replacement or another button.
// A repeated number (range = damage, for example) must still match the right field and unit.
const claims: Record<string, string> = {
  "varga.orb": "range:m onHit.damage:damage onHit.healsCaster:health hero.blood.max hero.blood.lasts:s",
  "varga.vein": "range:m time:s heal:health drip:health enemy.onHit.damage:damage enemy.status.0.amount:% enemy.drip:health",
  "varga.possession": "castTime:s range:m enemy.hold:s enemy.onHit.damage:damage ally.time:s ally.status.0.amount:% intoCompanion.time:s out.distance:m",
  "varga.possession.ex": "enemy.hold:s",
  "varga.pact": "target.range:m status.0.duration:s status.0.amount:%",
  "varga.wound": "range:m onHit.damage:damage onHit.status.0.duration:s onHit.status.0.amount:% onHit.knockback.distance:m onHit.knockback.falloff.min:m onHit.knockback.falloff.to:m",
  "varga.bat": "hero.companion.command.maxRange:m hero.companion.command.patrol.time:s hero.companion.command.patrol.radius:m hero.companion.command.bites hero.companion.command.bite.damage:damage hero.companion.command.heal:health",
  "varga.rite": "castTime:s radius:m delay:s onHit.damage:damage spheres.count spheres.radius:m spheres.heal:health",
  "pyra.fireBolt": "castTime:s range:m onHit.damage:damage onHit.prolongs.seconds:s",
  "pyra.fireball": "castTime:s range:m onHit.damage:damage onHit.status.0.amount:damage onHit.status.0.duration:s throughCompanion.count throughCompanion.projectile.onHit.damage:damage kindled.onHit.status.0.amount",
  "pyra.blink": "castTime:s maxRange:m",
  "pyra.blink.ex": "arrival.radius:m arrival.onHit.damage:damage arrival.onHit.knockback.distance:m",
  "pyra.flameShield": "onHit.damage:damage onHit.knockback.distance:m radius:m self.0.amount self.0.duration:s",
  "pyra.firewall": "double.halfLength:m maxRange:m duration:s onTick.status.1.amount:%",
  "pyra.wisp": "hero.companion.command.maxRange:m hero.companion.command.duration:s hero.companion.command.range:m hero.companion.attack.projectile.onHit.damage:damage hero.companion.command.interval:s",
  "pyra.meteor": "castTime:s delay:s maxRange:m onHit.damage:damage onHit.status.0.duration:s radius:m",
  "grakk.cleave": "castTime:s range:m onHit.damage:damage onHit.cutsCooldown.seconds:s onHit.cutsCooldown.byCompanion.seconds:s onHit.cutsCooldown.byCompanion.radius:m",
  "grakk.axeThrow": "castTime:s range:m onHit.damage:damage onHit.status.0.amount:% onHit.status.0.duration:s",
  "grakk.axeThrow.ex": "onHit.knockback.distance:m",
  "grakk.leap": "maxRange:m toCompanion.reach:m landing.onHit.damage:damage landing.radius:m",
  "grakk.shieldWall": "duration:s stores.share:% stores.max stores.duration:s",
  "grakk.shieldBash": "castTime:s onHit.damage:damage onHit.knockback.distance:m onHit.status.0.duration:s",
  "grakk.standard": "hero.companion.command.maxRange:m hero.companion.command.coverTime:s hero.companion.command.aura.radius:m hero.companion.command.aura.status.0.amount:% hero.companion.command.aura.status.1.amount:%",
  "grakk.whirlwind": "duration:s moveMultiplier:% onTick.damage:damage tickInterval:s radius:m",
  "cairn.maul": "castTime:s onHit.damage:damage radius:m charges.every:s empoweredCastTime:s empoweredOnHit.damage:damage empoweredEdgeDamage empoweredRadius:m empoweredOnHit.status.0.duration:s",
  "cairn.faultLine": "castTime:s range:m onHit.damage:damage onHit.status.0.duration:s onHit.knockback.distance:m furrow.duration:s",
  "cairn.ram": "castTime:s minRange:m maxRange:m charge.time:s onHit.damage:damage",
  "cairn.ram.ex": "maxRange:m",
  "cairn.stoneskin": "duration:s self.0.amount",
  "cairn.raiseWall": "castTime:s maxRange:m duration:s hp:health uses cooldown:s",
  "cairn.boulder": "hero.companion.command.minRange:m hero.companion.command.maxRange:m hero.companion.command.charge.time:s hero.companion.command.bounces hero.companion.command.onHit.damage:damage hero.companion.command.onHit.knockback.distance:m hero.companion.command.coverTime:s",
  "cairn.colosseum": "castTime:s radius:m maxRange:m duration:s",
  "lune.moonshard": "burst.count range:m onHit.damage:damage onHit.light.maxStacks onHit.light.duration:s lightStep:m",
  "lune.ebb": "castTime:s range:m onHit.damage:damage onHit.knockback.distance:m lightStep:m",
  "lune.ebb.ex": "castTime:s onHit.knockback.distance:m onHit.light.stacks lightStep:m",
  "lune.moonbeam": "immaterial.skipStart:s frames:s maxRange:m spotlight.radius:m spotlight.duration:s spotlight.tickInterval:s",
  "lune.repulse": "castTime:s delay:s maxRange:m onHit.damage:damage radius:m onHit.knockback.distance:m",
  "lune.moonring": "castTime:s delay:s radius:m maxRange:m leaveZone.duration:s leaveZone.tickInterval:s leaveZone.onTick.damage:damage leaveZone.onTick.light.maxStacks leaveZone.onTick.light.duration:s",
  "lune.moon": "hero.companion.command.maxRange:m hero.companion.command.duration:s hero.companion.command.radius:m hero.companion.command.orbit.maxShots",
  "lune.collapse": "castTime:s radius:m maxRange:m delay:s onHit.damage:damage onHit.knockback.distance:m",
  "gochu.searClaw": "range:m onHit.damage:damage combo.onHit.damage:damage empoweredOnHit.damage:damage empoweredOnHit.status.0.amount:% empoweredOnHit.status.0.duration:s",
  "gochu.tteokbokki": "range:m splash.radius:m onHit.damage:damage onHit.status.0.duration:s onHit.status.0.amount:damage",
  "gochu.scuttle": "minRange:m maxRange:m trail.zone.duration:s trail.zone.tickInterval:s",
  "gochu.brothSteam": "duration:s moveMultiplier:%",
  "gochu.pinchToss": "range:m onHit.damage:damage onHit.knockback.over:m hero.companion.command.toss.distance:m hero.companion.command.toss.onHit.damage:damage hero.companion.command.toss.onHit.status.0.duration:s",
  "gochu.pinchToss.ex": "maxRange:m onHit.damage:damage onHit.knockback.over:m",
  "gochu.kimchiJar": "hero.companion.command.maxRange:m hero.companion.command.coverTime:s hero.companion.command.hide.heal:health hero.companion.command.hide.interval:s",
  "gochu.crabRamen": "castTime:s delay:s maxRange:m onHit.damage:damage radius:m leaveZone.duration:s leaveZone.onTick.damage:damage leaveZone.tickInterval:s",
  "quill.quillSpray": "fan.count range:m onHit.damage:damage",
  "quill.longQuill": "range:m onHit.damage:damage onHit.pin.reach:m onHit.pin.stun:s",
  "quill.tumble": "windup:s maxRange:m guard:% onHit.damage:damage onHit.knockback.distance:m",
  "quill.bristle": "duration:s reduction:%",
  "quill.bristle.ex": "reduction:% retaliate.projectile.onHit.damage:damage retaliate.interval:s retaliate.projectile.onHit.pin.reach:m retaliate.projectile.onHit.pin.stun:s",
  "quill.quillRain": "castTime:s delay:s maxRange:m radius:m onHit.damage:damage onHit.status.0.duration:s",
  "quill.hoglet": "hero.companion.command.maxRange:m hero.companion.command.coverTime:s hero.companion.cover.spikeDamage:damage hero.abilities.ultimate.companionEcho.fan.count",
  "quill.quillburst": "castTime:s fan.count range:m onHit.damage:damage onHit.knockback.distance:m",
  "tally.sixShooter": "magazine.rounds range:m magazine.damage.0:damage magazine.damage.5:damage magazine.reload:s magazine.idle:s magazine.damage.0:damage",
  "tally.sixShooter.ex": "fan.spreadDeg:° onHit.damage:damage onHit.knockback.distance:m onHit.knockback.falloff.min:m onHit.knockback.falloff.to:m",
  "tally.longshot": "castTime:s range:m onHit.damage:damage pierce.count pierce.damageLoss:damage",
  "tally.kickback": "castTime:s cone.range:m cone.onHit.damage:damage cone.onHit.knockback.distance:m distance:m",
  "tally.overwind": "status.0.amount:% spendsMagazine.perRound:s status.0.duration:s",
  "tally.lasso": "range:m onHit.damage:damage onHit.status.0.duration:s onHit.status.0.amount:m onHit.status.0.snap.duration:s",
  "tally.ticker": "hero.companion.command.maxRange:m hero.companion.command.armTime:s hero.companion.command.acquireRadius:m hero.companion.command.fuse:s hero.companion.command.onHit.damage:damage hero.companion.command.radius:m hero.companion.command.onHit.knockback.distance:m",
  "tally.drumfire": "castTime:s burst.count range:m burst.interval:s onHit.damage:damage onHit.status.0.amount:% burst.last.damage:damage burst.last.knockback.distance:m",
  "hush.mothdust": "range:m onHit.damage:damage onHit.wakeDamage:damage",
  "hush.moonpollen": "castTime:s delay:s maxRange:m radius:m cloud.duration:s allies.heal:health allies.status.0.amount allies.status.0.duration:s onHit.status.0.duration:s",
  "hush.moonpollen.ex": "castTime:s delay:s maxRange:m radius:m onHit.damage:damage onHit.knockback.distance:m spendsLight:damage",
  "hush.flit": "castTime:s maxRange:m departure.status.0.duration:s departure.radius:m departure.status.0.amount:m",
  "hush.wingbeat": "self.0.amount radius:m duration:s status.0.amount:% status.0.duration:s",
  "hush.lullaby": "castTime:s delay:s radius:m maxRange:m onHit.status.0.duration:s",
  "hush.lanternMoth": "hero.companion.command.maxRange:m hero.companion.command.duration:s hero.companion.command.radius:m hero.companion.command.light.base hero.companion.command.feed.light hero.companion.command.light.max",
  "hush.vigil": "duration:s radius:m allyTick.0.amount onTick.status.0.amount:% finale.status.0.duration:s",
  "feint.quickFeather": "range:m onHit.damage:damage hero.companion.command.damage:%",
  "feint.pincer": "range:m onHit.damage:damage onHit.knockback.distance:m",
  "feint.switch": "castTime:s maxRange:m image:s",
  "feint.fakeOut": "duration:s step:m veil.duration:s",
  "feint.fakeOut.ex": "cloud.radius:m cloud.status.0.duration:s cloud.status.0.amount:m",
  "feint.lure": "range:m onHit.damage:damage onHit.status.0.duration:s",
  "feint.double": "hero.companion.command.split.time:s hero.companion.command.split.distance:m hero.companion.command.duration:s hero.companion.command.damage:%",
  "feint.hallOfMirrors": "count radius:m maxRange:m duration:s damage:%",
  "gulp.spitball": "range:m onHit.damage:damage onHit.status.0.amount:% onHit.status.0.duration:s",
  "gulp.tongue": "range:m onHit.damage:damage onHit.knockback.distance:m onHit.healsCaster:health hero.mouth.allyHold:s tongue.allyHeal:health hero.mouth.hold:s",
  "gulp.bellyFlop": "maxRange:m landing.radius:m landing.onHit.damage:damage landing.onHit.knockback.distance:m",
  "gulp.bellyFlop.ex": "maxRange:m hitch.radius:m hitch.status.0.amount hitch.status.0.duration:s",
  "gulp.openWide": "duration:s punish.0.duration:s",
  "gulp.bog": "castTime:s delay:s radius:m maxRange:m leaveZone.duration:s onHit.status.0.amount:% leaveZone.sink.after:s leaveZone.sink.status.0.duration:s",
  "gulp.tadpole": "hero.companion.command.duration:s hero.companion.hp:health hero.companion.command.leftoverHeal:% hero.companion.command.bubble.duration:s hero.companion.command.bubble.maxShield",
  "gulp.bigGulp": "range:m hold:s enemyTick:damage tickInterval:s release.knockback.distance:m release.damage:damage allyTick.0.amount",
  "wick.drip": "range:m onHit.damage:damage onHit.feedsDoom.damage:damage onHit.feedsDoom.times",
  "wick.hexCandle": "range:m onHit.damage:damage onHit.status.0.duration:s onHit.status.0.amount:damage onHit.status.0.drain:%",
  "wick.hexCandle.ex": "onHit.knockback.distance:m onHit.status.0.duration:s",
  "wick.melt": "duration:s onRise.damage:damage onRise.status.0.duration:s radius:m",
  "wick.waxSeal": "duration:s punish.fillsDoom.times",
  "wick.jinx": "range:m onHit.damage:damage onHit.status.0.duration:s onHit.status.0.fizzle.cooldown:s onHit.status.0.fizzle.silence:s",
  "wick.votives": "hero.companion.command.maxRange:m hero.companion.command.radius:m hero.companion.command.closeTime:s hero.companion.command.duration:s hero.companion.command.onCross.status.0.duration:s",
  "wick.effigy": "duration:s link:m share:% link:m onLeave.damage:damage onLeave.status.0.duration:s",
  "latch.fang": "range:m castTime:s onHit.damage:damage empoweredCastTime:s empoweredOnHit.damage:damage empoweredOnHit.healsCaster:health",
  "latch.dragline": "range:m tether.perch:s onHit.damage:damage",
  "latch.pounce": "maxRange:m landing.onHit.damage:damage landing.onHit.status.0.amount:% landing.radius:m recast.window:s recast.maxRange:m offWall.reach:m offWall.status.0.duration:s",
  "latch.pounce.ex": "offWall.reach:m landing.onHit.damage:damage landing.onHit.status.0.amount:% landing.onHit.status.0.duration:s",
  "latch.backflip": "duration:s vault.reach:m",
  "latch.silkspray": "castTime:s range:m onHit.damage:damage onHit.status.0.amount:% onHit.status.0.duration:s",
  "latch.stake": "hero.companion.command.maxRange:m hero.companion.command.duration:s hero.companion.command.hp:health",
  "latch.frenzy": "status.0.duration:s status.0.amount:% hero.abilities.primary.frenzyCastTime:s",
  "fold.paperDart": "range:m onHit.damage:damage",
  "fold.crease": "range:m onHit.damage:damage onHit.knockback.distance:m",
  "fold.slip": "castTime:s maxRange:m immaterial.after:s toCompanion.range:m",
  "fold.pleat": "distance:m duration:s blast.onHit.knockback.distance:m blast.radius:m",
  "fold.pleat.ex": "duration:s",
  "fold.paperFrog": "castTime:s delay:s radius:m maxRange:m onHit.status.0.duration:s onHit.status.0.slow:% onHit.status.0.damageTakenBonus:% onHit.status.0.amount:damage",
  "fold.crane": "hero.companion.command.maxRange:m hero.companion.command.duration:s",
  "fold.foldOver": "castTime:s double.halfLength:m maxRange:m depth:m delay:s onHit.damage:damage onHit.status.0.duration:s",
  "trill.note": "range:m onHit.damage:damage onHit.delaysCooldowns:s allyCooldown:s melody.tones melody.within:s",
  "trill.aria": "range:m jump.radius:m onHit.damage:damage onHit.status.0.amount:% allyHeal:health throughAlly.0.amount:% onHit.status.0.duration:s chord.damage",
  "trill.aria.ex": "jump.chain.hits jump.radius:m onHit.damage:damage allyHeal:health jump.chain.damageLoss chord.damage",
  "trill.flutter": "maxRange:m landing.radius:m landing.allies.0.amount:% landing.allies.0.duration:s ringsCompanion:m",
  "trill.flutter.ex": "castTime:s takeoff.onHit.damage:damage takeoff.onHit.knockback.distance:m takeoff.radius:m",
  "trill.allegro": "target.range:m status.0.amount:% status.0.duration:s status.1.amount status.1.duration:s",
  "trill.tacet": "range:m onHit.damage:damage onHit.status.0.amount:% onHit.status.0.duration:s onHit.status.1.amount:% onHit.status.1.duration:s",
  "trill.fork": "hero.companion.command.maxRange:m hero.companion.command.duration:s hero.companion.command.aura.radius:m hero.companion.command.aura.status.0.amount:% hero.companion.command.pulse.onHit.damage:damage hero.companion.command.pulse.onHit.knockback.distance:m hero.companion.command.pulse.radius:m hero.companion.command.pulse.cooldown:s",
  "trill.ritardando": "castTime:s range:m onHit.damage:damage onHit.status.0.amount:% onHit.status.0.duration:s onHit.status.1.amount:% onHit.status.1.duration:s",
  "haul.gaff": "range:m onHit.damage:damage combo.every combo.onHit.damage:damage combo.onHit.status.0.amount:% combo.onHit.status.0.duration:s",
  "haul.harpoon": "range:m onHit.damage:damage onHit.status.0.amount:% throughCompanion.latch:s throughCompanion.onHit.damage:damage throughCompanion.onHit.knockback.distance:m",
  "haul.harpoon.ex": "onHit.knockback.over:m",
  "haul.bellySlide": "minRange:m maxRange:m toCompanion.reach:m shoves.onHit.knockback.distance:m",
  "haul.blubber": "status.0.duration:s status.0.amount:% status.1.amount status.1.duration:s",
  "haul.tangle": "range:m onHit.damage:damage onHit.status.0.duration:s onHit.status.1.amount:%",
  "haul.anchor": "hero.companion.command.windup:s hero.companion.command.maxRange:m hero.companion.command.onHit.damage:damage hero.companion.command.onHit.status.0.duration:s hero.companion.command.onHit.knockback.distance:m hero.companion.command.coverTime:s",
  "haul.heaveHo": "range:m hold:s onHit.knockback.distance:m onHit.damage:damage",
  "borza.bolt": "castTime:s range:m onHit.damage:damage streak.status.0.duration:s streak.within:s",
  "borza.windlass": "charge.time:s charge.damage.min:damage charge.range.min:m onHit.damage:damage range:m charge.full.knockback.distance:m",
  "borza.windlass.ex": "castTime:s range:m onHit.damage:damage onHit.status.0.duration:s onHit.status.0.amount:damage",
  "borza.bound": "maxRange:m takeoffZone.duration:s takeoffZone.radius:m takeoffZone.onTick.damage:damage takeoffZone.onTick.status.0.amount:% takeoffZone.tickInterval:s",
  "borza.giveChase": "status.0.amount:% status.0.duration:s longerNear.duration:s longerNear.range:m",
  "borza.snare": "maxRange:m radius:m castTime:s armTime:s onHit.damage:damage onHit.status.0.duration:s onHit.status.1.duration:s onHit.status.1.amount:damage",
  "borza.hound": "hero.companion.command.maxRange:m hero.companion.command.onHit.damage:damage hero.companion.command.runUp.perMeter:damage hero.companion.command.runUp.max:damage hero.companion.command.onHit.status.0.duration:s hero.companion.attack.damage:damage hero.companion.command.whistle.window:s",
  "borza.runToGround": "maxRange:m castTime:s delay:s radius:m onHit.status.0.duration:s onHit.status.1.duration:s bite:damage biteInterval:s",
  "ferro.disc": "range:m onHit.damage:damage magneticReturn.pause:s magneticReturn.onHit.damage:damage",
  "ferro.polarity": "range:m onHit.damage:damage magneticReturn.pause:s magneticReturn.warning:s magneticReturn.onHit.damage:damage magneticReturn.onHit.knockback.distance:m",
  "ferro.polarity.ex": "onHit.damage:damage range:m magneticReturn.pause:s magneticReturn.onHit.damage:damage",
  "ferro.disassemble": "maxRange:m frames:s castTime:s departure.radius:m departure.status.0.duration:s",
  "ferro.disassemble.ex": "takeoff.radius:m takeoff.onHit.status.0.duration:s takeoff.onHit.knockback.distance:m",
  "ferro.plating": "status.0.amount status.0.duration:s blast.radius:m blast.onHit.knockback.distance:m reinforce.amount reinforce.limit",
  "ferro.flux": "double.halfLength:m maxRange:m duration:s onTick.status.0.amount:% onTick.status.0.duration:s onTick.status.1.duration:s",
  "ferro.core": "hero.companion.command.maxRange:m hero.companion.command.duration:s hero.companion.command.radius:m hero.companion.command.edgeSlow:% hero.companion.command.innerSlow:% hero.companion.command.shieldPerDisc hero.companion.command.shieldDuration:s",
  "ferro.singularity": "fan.count range:m returnDelay:s magneticReturn.onHit.damage:damage magneticReturn.onHit.status.0.duration:s magneticReturn.repeatDamage:damage",
  "solara.spark": "double.halfAngleDeg:° range:m onHit.damage:damage empoweredCastTime:s empoweredOnHit.damage:damage empoweredOnHit.status.0.duration:s",
  "solara.gift": "allies.heal radius:m maxRange:m allies.bloom.time:s allies.bloom.heal allies.bloom.radius:m allies.bloom.shield uses cooldown:s",
  "solara.rise": "maxRange:m through.onHit.damage:damage through.allies.heal",
  "solara.rise.ex": "castTime:s maxRange:m duration:s landing.onHit.damage:damage landing.radius:m landing.onHit.knockback.distance:m",
  "solara.gift.ex": "range:m onHit.damage:damage thrown.lies:s thrown.onHit.damage:damage thrown.onHit.knockback.distance:m",
  "solara.cover": "ward.share:% ward.duration:s target.range:m ward.range:m status.0.amount status.0.duration:s",
  "solara.flare": "castTime:s delay:s maxRange:m onHit.damage:damage radius:m onHit.status.0.duration:s onHit.status.0.amount:m",
  "solara.disc": "hero.companion.command.maxRange:m hero.companion.command.duration:s hero.companion.command.radius:m hero.companion.command.share:% hero.companion.hp:health",
  "solara.dawn": "castTime:s duration:s landing.radius:m landing.heal landing.allies.0.amount landing.allies.0.duration:s landing.onHit.damage:damage landing.onHit.knockback.distance:m",
  "nagi.needle": "range:m onHit.damage:damage needle.distance:m needle.limit needle.duration:s",
  "nagi.baste": "castTime:s delay:s unravel.interval:s maxRange:m unravel.range:m unravel.travel:s onHit.damage:damage unravel.hits unravel.status.amount:% unravel.status.duration:s",
  "nagi.baste.ex": "unravel.extras",
  "nagi.backstitch": "maxRange:m needleStep.range:m needleStep.duration:s needleStep.onHit.damage:damage needleStep.onHit.status.0.amount:% needleStep.onHit.status.0.duration:s",
  "nagi.snare": "status.0.amount status.0.duration:s status.1.amount:% status.1.duration:s",
  "nagi.seam": "castTime:s maxRange:m delay:s radius:m onHit.damage:damage onHit.knockback.distance:m onHit.status.0.duration:s",
  "nagi.spool": "hero.companion.command.maxRange:m hero.companion.hp:health hero.companion.command.coverTime:s hero.abilities.primary.throughCompanion.count hero.abilities.secondary.unravel.returnCompanion.delay:s hero.abilities.secondary.unravel.returnCompanion.damage:damage",
  "nagi.cut": "castTime:s maxRange:m delay:s radius:m onHit.damage:damage onHit.status.0.duration:s plantPins",
  "efua.cowrie": "castTime:s range:m onHit.damage:damage hero.companion.command.feed.seconds:s hero.companion.command.feed.cutCooldown.seconds:s",
  "efua.spiritRush": "castTime:s selfSpiritCastTime:s range:m onHit.damage:damage onHit.knockback.distance:m",
  "efua.shroud": "castTime:s maxRange:m departure.status.0.amount:% departure.status.0.duration:s departure.radius:m swapCompanion.range:m",
  "efua.dread": "castTime:s self.0.amount self.0.duration:s radius:m onHit.status.0.duration:s companionBurst.radius:m hero.companion.command.enemy.fearLonger:%",
  "efua.dread.ex": "radius:m companionBurst.radius:m onHit.status.0.duration:s",
  "efua.maskCircle": "castTime:s maxRange:m delay:s radius:m onHit.damage:damage onHit.status.0.amount:% onHit.status.0.duration:s onHit.status.1.amount:% onHit.status.1.duration:s spiritResonance.energy spiritResonance.cutCooldown:s",
  "efua.spirit": "hero.companion.command.duration:s hero.companion.command.maxRange:m hero.companion.command.sit.duration:s hero.companion.command.ally.status.0.amount:% hero.companion.command.ally.status.1.amount hero.companion.command.sit.reach:m hero.companion.command.enemy.status.0.amount:% hero.companion.command.yank.onHit.damage:damage hero.companion.command.yank.onHit.knockback.distance:m",
  "efua.masquerade": "castTime:s radius:m wave.duration:s onHit.damage:damage onHit.status.0.amount:% onHit.status.0.duration:s onHit.status.1.amount:% onHit.status.1.duration:s onHit.status.2.duration:s wave.falloff.from:m wave.falloff.min:%",
  "gulp.spitOut": "ally.distance:m ally.status.0.amount",
};

// These statuses are named directly in the data. Some are preconditions (ifOn), not effects.
const statuses: Record<string, string> = {
  "varga.possession": "ally.status.0.id:guard",
  "varga.pact": "status.0.id:pact",
  "varga.wound": "onHit.status.0.id:wound",
  "pyra.fireBolt": "onHit.prolongs.id:burn kindled.onHit.prolongs.id:burn kindled.onHit.status.0.id:burn",
  "pyra.fireball": "onHit.status.0.id:burn kindled.onHit.status.0.id:burn throughCompanion.projectile.onHit.status.0.id:burn throughCompanion.projectile.kindled.onHit.status.0.id:burn",
  "pyra.flameShield": "self.0.id:shield",
  "pyra.firewall": "onTick.status.0.id:burn onTick.status.1.id:slow",
  "pyra.meteor": "onHit.status.0.id:stun",
  "grakk.axeThrow": "onHit.status.0.id:slow",
  "grakk.shieldBash": "onHit.status.0.ifOn:slow onHit.status.0.id:stun",
  "grakk.standard": "hero.companion.command.aura.status.0.id:guard hero.companion.command.aura.status.1.id:haste",
  "cairn.maul": "empoweredOnHit.status.0.id:root",
  "cairn.faultLine": "onHit.status.0.id:stun",
  "cairn.stoneskin": "self.1.id:unstoppable self.0.id:shield",
  "gochu.searClaw": "empoweredOnHit.status.0.id:slow",
  "gochu.tteokbokki": "onHit.status.0.id:burn",
  "gochu.scuttle": "trail.zone.onTick.status.0.id:slow trail.zone.onTick.status.1.id:burn",
  "gochu.brothSteam": "kind:veil",
  "gochu.pinchToss": "hero.companion.command.toss.onHit.status.0.id:stun",
  "gochu.crabRamen": "onHit.status.0.id:burn leaveZone.onTick.status.1.id:burn leaveZone.onTick.status.0.id:slow",
  "quill.bristle": "kind:bristle",
  "quill.quillRain": "onHit.status.0.id:root",
  "tally.overwind": "status.0.id:haste",
  "tally.lasso": "onHit.status.0.id:tied onHit.status.0.snap.id:root",
  "tally.drumfire": "onHit.status.0.id:slow",
  "hush.moonpollen": "allies.status.0.id:regen onHit.status.0.id:blind",
  "hush.flit": "departure.status.0.id:blind",
  "hush.wingbeat": "self.0.id:shield status.0.id:weaken",
  "hush.lullaby": "onHit.status.0.id:sleep",
  "hush.vigil": "allyTick.0.id:regen onTick.status.0.id:slow finale.status.0.id:sleep",
  "feint.fakeOut.ex": "cloud.status.0.id:blind",
  "feint.lure": "onHit.status.0.id:lure",
  "gulp.spitball": "onHit.status.0.id:slow",
  "gulp.bellyFlop.ex": "hitch.status.0.id:shield",
  "gulp.openWide": "punish.0.id:root",
  "gulp.bog": "onHit.status.0.id:slow leaveZone.onTick.status.0.id:slow onHit.status.1.id:ground leaveZone.onTick.status.1.id:ground leaveZone.sink.status.0.id:root",
  "gulp.bigGulp": "allyTick.0.id:regen",
  "wick.hexCandle": "onHit.status.0.id:doom",
  "wick.hexCandle.ex": "onHit.status.0.id:doom",
  "wick.melt": "onRise.status.0.id:root",
  "wick.jinx": "onHit.status.0.id:jinx",
  "wick.votives": "hero.companion.command.onCross.status.0.id:stun",
  "latch.pounce": "landing.onHit.status.0.id:slow offWall.status.0.id:stun",
  "latch.pounce.ex": "landing.onHit.status.0.id:slow",
  "latch.backflip": "kind:counter",
  "latch.silkspray": "onHit.status.0.id:slow",
  "fold.paperFrog": "onHit.status.0.id:frog",
  "fold.foldOver": "onHit.status.0.id:stun",
  "trill.aria": "onHit.status.0.id:lento throughAlly.0.id:tempo",
  "trill.flutter": "landing.allies.0.id:haste",
  "trill.allegro": "status.0.id:haste status.1.id:shield",
  "trill.tacet": "onHit.status.0.id:slow onHit.status.1.id:lento",
  "trill.fork": "hero.companion.command.aura.status.0.id:tempo",
  "trill.ritardando": "onHit.status.0.id:lento onHit.status.1.id:slow",
  "haul.gaff": "combo.onHit.status.0.id:slow",
  "haul.harpoon": "onHit.status.0.id:slow",
  "haul.blubber": "status.0.id:guard status.1.id:regen",
  "haul.tangle": "onHit.status.0.id:ground onHit.status.1.id:slow",
  "haul.anchor": "hero.companion.command.onHit.status.0.id:stun",
  "borza.bolt": "streak.status.0.id:prey",
  "borza.windlass.ex": "onHit.status.0.id:bleed",
  "borza.bound": "takeoffZone.onTick.status.0.id:slow",
  "borza.giveChase": "status.0.id:haste",
  "borza.snare": "onHit.status.0.id:root onHit.status.1.id:bleed",
  "borza.hound": "hero.companion.command.onHit.status.0.id:fear",
  "borza.runToGround": "onHit.status.0.id:fear onHit.status.1.id:prey onHit.status.2.id:maul",
  "ferro.disassemble": "departure.status.0.id:magnet",
  "ferro.disassemble.ex": "takeoff.onHit.status.0.id:magnet arrival.onHit.status.0.id:magnet",
  "ferro.plating": "status.0.id:shield",
  "ferro.flux": "onTick.status.0.id:slow onTick.status.1.id:magnet",
  "ferro.singularity": "magneticReturn.onHit.status.0.id:root",
  "solara.cover": "status.0.id:shield",
  "solara.flare": "onHit.status.0.id:blind",
  "solara.dawn": "landing.allies.0.id:shield",
  "nagi.baste": "unravel.status.id:weaken",
  "nagi.backstitch": "needleStep.onHit.status.0.id:slow",
  "nagi.snare": "status.0.id:shield status.1.id:haste",
  "nagi.seam": "onHit.status.0.id:silence",
  "nagi.cut": "onHit.status.0.id:root",
  "efua.shroud": "departure.status.0.id:slow",
  "efua.dread": "self.0.id:shield onHit.status.0.id:fear",
  "efua.dread.ex": "onHit.status.0.id:fear",
  "efua.maskCircle": "onHit.status.0.id:slow onHit.status.1.id:lento",
  "efua.spirit": "hero.companion.command.ally.status.0.id:haste hero.companion.command.ally.status.1.id:surge hero.companion.command.enemy.status.0.id:weaken",
  "efua.masquerade": "onHit.status.0.id:slow onHit.status.1.id:lento onHit.status.2.id:silence",
  "gulp.spitOut": "ally.status.0.id:shield",
};

function read(hero: Champion, a: Ability, path: string): unknown {
  const keys = path.split(".");
  let value: unknown = a;
  if (keys[0] === "hero") {
    value = hero;
    keys.shift();
  }
  for (const key of keys) {
    if (typeof value !== "object" || value === null || !Object.hasOwn(value, key)) {
      throw new Error(`${a.id}: missing ${path}`);
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function amount(hero: Champion, a: Ability, path: string): number {
  const number = (key: string) => {
    const n = read(hero, a, key);
    if (typeof n !== "number") throw new Error(`${a.id}: expected a number at ${key}`);
    return n;
  };
  if (path.startsWith("double.")) return 2 * number(path.slice(7));
  switch (path) {
    case "frames": return immaterialTime(a, hero.companion);
    case "lightStep": return rules.displacement.lightPerStack;
    case "biteInterval": return STATUSES.maul.tickInterval!;
    case "bite": return number("onHit.status.2.amount") * STATUSES.maul.tickInterval!;
    case "returnDelay": return number("magneticReturn.pause") + number("magneticReturn.warning");
    default: return number(path);
  }
}

for (const hero of playableChampions) {
  const variants = Object.values(hero.abilities).flatMap(a => a.ex ? [a, a.ex] : [a]);
  if (hero.mouth) variants.push(hero.mouth.spit);
  for (const a of variants) {
    it(`${a.id}: each quoted value matches its mechanic and unit`, () => {
      const spec = claims[a.id];
      expect(spec, "Map every new ability and EX to its described fields").toBeDefined();
      const paths = spec ? spec.split(" ") : [];
      const segments = parseRich(a.description);
      const values = segments.flatMap(s => s.kind === "value" && s.number !== null ? [s] : []);
      expect(values.map(s => s.text)).toHaveLength(paths.length);
      paths.forEach((entry, i) => {
        const [path, unit = ""] = entry.split(":");
        const value = values[i]!;
        const label = `${a.id}: ${value.text} vs ${path}`;
        expect(value.text.replace(/^[+−-]?[0-9.]+ */, ""), label).toBe(unit);
        expect(value.number, label).toBeCloseTo(amount(hero, a, path!), 6);
      });
      const tags = segments.flatMap(s => s.kind === "status" ? [s.status] : []);
      for (const entry of statuses[a.id]?.split(" ") ?? []) {
        const [path, id] = entry.split(":");
        expect(read(hero, a, path!), entry).toBe(id);
        expect(tags, entry).toContain(id);
      }
    });
  }
}

// Conditions that can reverse the advice while leaving every displayed number unchanged.
it.each([
  ["grakk.axeThrow.ex", "pulls", { onHit: { knockback: { toward: true } } }],
  ["grakk.whirlwind", "*Unstoppable*", { unstoppable: true }],
  ["cairn.ram.ex", "*Unstoppable*", { unstoppable: true }],
  ["gochu.searClaw", "twice", { combo: { every: 3 } }],
  ["hush.flit", "both ends", { departure: { atArrival: true } }],
  ["gulp.tongue", "pulled", { onHit: { knockback: { toward: true } } }],
  ["latch.pounce.ex", "both leaps", { recast: { blow: true }, offWall: { always: true, status: [] } }],
  ["haul.harpoon.ex", "full circle", { throughCompanion: { sweep: 360 } }],
  ["borza.bolt", "third hit", { streak: { hits: 3 } }],
  ["borza.giveChase", "[prey]", { longerNear: { on: "prey" } }],
  ["ferro.flux", "First contact", { once: true }],
  ["fold.pleat.ex", "fly back", { returns: true }],
] as const)("%s: the kit still supports the described condition %s", (id, phrase, config) => {
  const a = abilityById(id)!;
  expect(a.description).toContain(phrase);
  expect(a).toMatchObject(config);
});

it("the EX harpoon drops the slow and base Pounce has no second landing blow", () => {
  expect(abilityById("haul.harpoon.ex")).not.toHaveProperty("onHit.status");
  expect(abilityById("latch.pounce")).not.toHaveProperty("recast.blow", true);
});
