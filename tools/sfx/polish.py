"""Original, dry one-shots. Run from the repository root with NumPy, SciPy and ffmpeg."""
from synthesis import Sound


# Wings, light and magic. Leave a short gap between half-second pulses.
Sound("vigil_pulse", .44).air(0, 700, 3800, .091, .55, .014).bell(0, 523.25, .15).bell(.051, 784, .105, .48).save()
Sound("flit", .32).air(0, 980, 6200, .04).air(.053, 460, 2800, .076).tone(.018, 510, 1050, .065, .36).save()
Sound("flight", .54).air(0, 180, 1900, .12).air(.07, 1200, 5900, .105, .62, .041).bell(.052, 659, .128, .3).save()
s = Sound("ember_step", .37).tone(0, 265, 71, .08).air(0, 180, 2900, .08, 1.6)
for i in range(13):
    s.air(s.rng.uniform(.03, .24), 1800, 7100, .009, .55, .0005)
s.save()
Sound("switch", .23).air(0, 400, 2300, .047).air(.06, 1500, 5300, .023).tone(.013, 830, 280, .046, .52).save()

# Metal, steam, paper and a ratchet accelerating into a lock.
Sound("brace", .42).tone(0, 260, 92, .073).air(0, 400, 5400, .033, 2).bell(.009, 427, .109, .55).bell(.016, 693, .084, .32).save()
s = Sound("scuttle", .36)
for i in range(5):
    s.air(.055*i, 730, 4800, .018).tone(.055*i, 490, 208+i*23, .021, .82)
s.save()
Sound("steam", .51).air(0, 250, 1800, .084).air(.011, 2100, 7600, .13, .68, .028).tone(0, 143, 360, .056, .38).save()
s = Sound("overwind", .43)
for i, t in enumerate([0, .067, .119, .159, .19, .214]):
    s.air(t, 1300, 5200, .012, 1.4, .001).bell(t, 720+i*96, .021)
s.tone(.23, 365, 152, .045, .84).air(.23, 300, 1700, .045).save()
Sound("paper_slip", .29).air(0, 430, 3200, .051).air(.035, 2400, 6900, .042).air(.084, 860, 4100, .045).save()
Sound("pleat", .27).air(0, 1600, 5300, .029).air(.066, 700, 6400, .019, 1.6, .001).tone(.066, 750, 206, .046).save()

# Elastic and liquid bodies.
Sound("gulp_open", .34).tone(0, 96, 271, .084).tone(.06, 155, 387, .054, .59).air(.01, 280, 900, .074).save()
Sound("wax_seal", .33).tone(0, 410, 132, .046).air(0, 440, 4200, .039).bell(.045, 932, .07, .41).save()
s = Sound("melt", .43).air(0, 570, 3800, .09, .63).tone(0, 301, 86, .095)
for i in range(6):
    s.tone(.046*i, 360+i*90, 590+i*105, .026, .33)
s.save()
Sound("belly_slide", .52).tone(0, 183, 65, .092).air(0, 150, 1250, .097, 1.6).air(.046, 1300, 4900, .132, .65).save()
Sound("blubber", .38).tone(0, 250, 83, .102).tone(.072, 98, 187, .08, .65).air(0, 180, 1500, .049, 1.3).save()

# Trill uses one tuning. Zari has a pluck, a tightening thread and a short snap.
Sound("flutter", .37).air(0, 630, 2950, .064).air(.06, 860, 5400, .063).bell(.042, 880, .068, .48).save()
Sound("allegro", .49).bell(0, 440, .11).bell(.046, 659.25, .11).bell(.092, 880, .132, .71).air(0, 770, 4100, .055).save()
Sound("aria", .45).bell(0, 329.63, .14).bell(.032, 493.88, .13).air(0, 500, 3100, .086).save()
Sound("pluck", .27).tone(0, 460, 390, .059).tone(0, 1260, 1175, .038, .41).air(0, 2100, 6900, .024, 1.45).save()
Sound("thread_pull", .34).tone(0, 244, 690, .091, .41).air(0, 650, 3500, .069).air(.044, 2400, 6200, .047, .71).save()
Sound("thread_snap", .25).air(0, 1600, 7400, .019, 1.8, .001).tone(0, 670, 187, .046).air(.024, 430, 2300, .03, 1.45).save()
