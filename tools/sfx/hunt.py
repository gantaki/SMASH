"""Mouth, shell and hound cues. Run from the repository root."""
from synthesis import Sound


def takes(name, duration):
    for suffix, ratio in [("", 1), ("_2", .95), ("_3", 1.055)]:
        yield Sound(name + suffix, duration), ratio


# Chanchu. Short resonant pops below a spray of small bubbles.
def bubbles(s, count, gap, pitch=480):
    for i in range(count):
        f = pitch * s.rng.uniform(.7, 1.45)
        s.tone(i*gap, f*.61, f, .022, .32).air(i*gap, f, f*3, .014, .29)
    return s


for s, r in takes("pond_pop", .27):
    bubbles(s, 4, .026, 650).tone(0, 320*r, 122, .049).air(.018, 710, 2060, .057, .71).save()
bubbles(Sound("pond_hit", .32), 6, .02).air(0, 160, 1240, .072).tone(0, 215, 84, .069, .8).save()
bubbles(Sound("pond_lash", .35), 5, .024).tone(.002, 195, 780, .052, .56).air(.028, 470, 2550, .089).save()
bubbles(Sound("pond_bog", .46), 8, .038, 270).air(0, 140, 790, .104, .86).save()
bubbles(Sound("pond_flop", .54), 11, .025).tone(0, 253, 51, .115, 1.4).air(0, 130, 940, .124).air(.046, 790, 2920, .086, .62).save()
bubbles(Sound("pond_spring", .29), 3, .022).tone(0, 110, 358, .057, .7).air(.018, 265, 1270, .074).save()
bubbles(Sound("pond_tadpole", .34), 5, .034, 825).tone(.015, 560, 840, .041, .45).save()
Sound("gulp_breath", .42).air(0, 230, 890, .114, 1, .04).air(.075, 850, 2400, .077, .48, .03).tone(.03, 108, 188, .112, .29).save()
Sound("gulp_inhale", .38).tone(0, 91, 227, .121).air(.005, 190, 1220, .091).air(.063, 465, 2650, .066, .55).save()
bubbles(Sound("gulp_shot", .25), 3, .033, 880).tone(.009, 690, 213, .052, .76).save()
bubbles(Sound("gulp_chomp", .45), 5, .025, 220).tone(0, 228, 74, .095).tone(.09, 81, 162, .08, .66).air(0, 195, 1050, .073).save()
bubbles(Sound("gulp_carry", .42), 5, .029).bell(.015, 493, .092, .42).bell(.086, 740, .08, .46).save()
bubbles(Sound("gulp_crate", .34), 3, .027).tone(0, 173, 84, .066).air(.01, 400, 1870, .042).tone(.052, 430, 293, .041, .44).save()
bubbles(Sound("gulp_spray", .34), 8, .019, 770).air(.005, 350, 2650, .084).tone(.003, 196, 421, .046, .51).save()
bubbles(Sound("gulp_eject", .47), 7, .027).tone(0, 125, 269, .08, .88).air(.017, 183, 1640, .118).save()
bubbles(Sound("gulp_drop", .26), 3, .023).tone(0, 285, 104, .057).air(.003, 265, 830, .046).save()
Sound("gulp_cough", .39).air(0, 216, 1600, .047).air(.1, 170, 1040, .069).tone(.092, 227, 86, .064, .72).save()

# Atrax. Short, uneven clicks from the plates. A thin overtone follows a taut strand.
def shell(name, f, count=2, gap=.035, length=.35):
    s = Sound(name, length)
    for i in range(count):
        freq = f*s.rng.uniform(.89, 1.12)
        s.air(i*gap, 430, 2800, .019, 1, .001).tone(i*gap, freq, freq*.78, .027, .64)
        s.tone(i*gap, freq*2.36, freq*2, .013, .33)
    return s


for s, r in takes("fang_cut", .24):
    s.air(0, 490, 3500*r, .043, 1, .008).tone(.02, 800*r, 264, .031, .5).air(.034, 310, 1190, .035).save()
shell("fang_hit", 332).tone(.002, 212, 93, .061).save()
shell("fang_heavy", 247, 3, .029).air(.018, 225, 1390, .089).tone(.019, 234, 72, .095).save()
shell("web_draw", 530, 5, .053, .42).tone(.008, 251, 512, .104, .34).save()
shell("web_fly", 617).air(0, 860, 3900, .075).tone(.008, 670, 173, .074, .49).save()
shell("web_taut", 350).tone(0, 451, 204, .081, .7).tone(.015, 910, 417, .064, .33).save()
shell("web_hang", 755, 3, .026).tone(.014, 466, 690, .067, .42).save()
shell("web_land", 237, 3, .023).tone(0, 209, 76, .068).air(.012, 110, 710, .069).save()
shell("web_vault", 430).air(.005, 190, 1190, .089).air(.087, 980, 3710, .057, .59).save()
shell("web_spray", 690, 4, .027).air(0, 1120, 3980, .093).save()
shell("web_plant", 312, 3, .016).tone(0, 184, 64, .102).air(.023, 122, 830, .078).save()
shell("web_retract", 710, 3, .042).tone(.012, 203, 676, .071, .55).save()
shell("web_frenzy", 214, 8, .044, .64).air(0, 135, 580, .137).tone(0, 106, 163, .157).tone(.146, 210, 76, .145, .78).save()

# Borza. Wood body, dry leather transients, a rising call followed by a shorter redirect.
def wood(s, pitch=310):
    return s.air(0, 230, 1950, .026, 1, .001).tone(0, pitch, pitch*.79, .038, .64).tone(.008, pitch*1.61, pitch*1.5, .026, .46)


for s, r in takes("hunt_bolt", .27):
    wood(s, 341*r).tone(.008, 717*r, 267, .044, .5).air(.012, 710, 2600, .069, .73).save()
wood(Sound("hunt_hit", .26), 204).tone(.004, 210, 96, .058).save()
wood(Sound("hunt_draw", .31), 438).air(.018, 520, 1460, .067, .75, .017).save()
s = Sound("hunt_tension", 1.2)
for i in range(9):
    t = .166*i - .005*i*i
    s.tone(t, 220 + 39*i, 156 + 39*i, .037, .49).air(t, 560, 1720, .029, .64)
s.air(0, 180, 750, .65, .27, .054).save()
wood(Sound("hunt_loose", .34), 282).air(.006, 365, 1690, .094).tone(.009, 711, 138, .072, .66).save()
wood(Sound("hunt_full", .44), 247).tone(0, 268, 76, .095).air(.006, 340, 2700, .121).tone(.022, 967, 221, .081, .55).save()
wood(Sound("hunt_barb", .32), 412).air(.015, 1390, 3850, .07).tone(.003, 856, 294, .058, .39).save()
wood(Sound("hunt_bound", .33), 264).air(.012, 180, 1340, .092).air(.064, 1190, 3470, .057, .51).save()
wood(Sound("hunt_chase", .36), 292).air(.044, 195, 1280, .087).tone(.044, 292, 465, .071, .44).save()
wood(Sound("hunt_set", .28), 510).air(.051, 780, 2440, .033).save()
wood(Sound("hunt_snap", .31), 328).air(.003, 730, 3870, .044).tone(.013, 182, 81, .066).save()
Sound("hunt_bleed", .19).air(0, 500, 1880, .037).tone(.005, 306, 148, .036, .54).save()
Sound("hunt_whistle", .38).tone(0, 927, 1430, .095, .72, .012).air(0, 1400, 4700, .097, .36).save()
Sound("hunt_redirect", .36).tone(0, 1397, 1110, .063, .74, .008).tone(.104, 1175, 1520, .057, .73, .007).air(0, 1380, 4160, .093, .38).save()
wood(Sound("hunt_pounce", .37), 176).air(.007, 136, 790, .1).tone(.018, 216, 81, .087).save()
Sound("hunt_mark", .39).bell(0, 523, .094, .54).bell(.068, 784, .084, .54).air(.002, 360, 1470, .065).save()
Sound("hunt_horn", .59).bell(0, 261, .168, .73).tone(0, 247, 263, .159, .6).air(0, 220, 1090, .094, .57).save()
wood(Sound("hunt_pack", .51), 191).tone(0, 225, 65, .111).air(0, 180, 1250, .113).bell(.064, 392, .131, .48).save()
