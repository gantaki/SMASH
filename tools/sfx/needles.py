"""Dry spines, resonating glass, kitchen sounds and silk. Run from the repository root."""
from synthesis import Sound


def takes(stem):
    for suffix, pitch in [("", 1), ("_2", .95), ("_3", 1.06)]:
        yield stem+suffix, pitch


def rattle(name, length, n, pitch):
    """Uneven collisions of hollow spines. Shorter, higher modes at the tip."""
    s = Sound(name, length).air(0, 400, 2900, length*.16, 1.1)
    for i in range(n):
        t = (i+s.rng.uniform(0, .55))*length*.54/n
        f = pitch*s.rng.uniform(.72, 1.48)
        s.tone(t, f*1.41, f, .021, .82, .0008).air(t, f, 4*f, .012, 1.26, .0005)
    return s


for name, pitch in takes("spine_fan"):
    rattle(name, .24, 8, 840*pitch).air(0, 620, 5400, .056, 1.36).tone(0, 365, 109, .046).save()
rattle("spine_draw", .31, 9, 490).air(.03, 420, 1300, .13, 1, .06).save()
rattle("spine_hit", .21, 5, 560).tone(0, 224, 83, .052, 1.8).save()
rattle("spine_pin", .4, 11, 980).tone(0, 390, 74, .105, 1.41).tone(.023, 373, 330, .09, .8).save()
rattle("spine_rain", .49, 30, 853).air(.04, 113, 560, .112, 1.5).save()
rattle("spine_roll", .37, 16, 371).tone(0, 190, 94, .094).save()
rattle("spine_burst", .52, 24, 1010).air(0, 290, 2300, .104, 2).tone(0, 225, 61, .142, 1.5).save()
rattle("spine_long", .36, 4, 730).tone(0, 1290, 214, .072, .8).air(0, 540, 3500, .112, 1.7).save()
rattle("hoglet", .29, 5, 462).tone(.017, 186, 511, .071, .87).tone(.1, 440, 215, .068, .77).save()
for index, f in enumerate([330, 392, 494, 587, 784], 1):
    s = rattle("barb_"+str(index), .19, 3, f).tone(0, f*1.21, f, .049, 1.24)
    if index == 5:
        s.tone(.048, 981, 938, .034, 1.04)
    s.save()

# Lune. Thin inharmonic overtones. A second, slightly flat resonance beats under the glass.
def glass(name, length, f):
    s = Sound(name, length).air(0, 1200, 5500, .027, .94, .001)
    for ratio, level in [(1, .7), (.992, .35), (2.69, .23), (4.14, .16), (6.18, .08)]:
        s.tone(0, f*ratio*1.006, f*ratio, .29*length/ratio**.43, level)
    return s


for i, f in enumerate([587.33, 739.99, 880], 1):
    glass("shard_"+str(i), .224, f).tone(0, 680, 195, .04, .77).air(0, 680, 2800, .043, 1.3).save()
for i, f in enumerate([392, 587.33, 784], 1):
    glass("moonlight_"+str(i), .29, f).bell(.029, f*1.5, .058, .47).save()
glass("moon_draw", .35, 294).air(0, 730, 3000, .134, 1.71, .04).save()
glass("moon_mark", .36, 440).tone(.01, 218, 440, .14, .68).save()
glass("moon_push", .39, 220).air(0, 270, 1800, .103, 1.84).tone(0, 245, 62, .12, 1.31).save()
glass("moon_ebb", .45, 330).tone(0, 723, 160, .126, .94).air(.022, 395, 2290, .11, 1.7).save()
glass("moon_well", .62, 293.66).tone(.037, 132, 220, .17, .9).bell(.091, 587.33, .145, .62).save()
glass("moon_collapse", .68, 196).tone(0, 330, 48, .19, 1.44).air(.027, 140, 2600, .13, 1.72).save()

# Gochu. Two parts of a shell click together. Steam surrounds short, upward bubble glides.
def shell(name, f, delay):
    s = Sound(name, .26)
    for t, k in [(0, 1), (delay, .73)]:
        s.air(t, 520, 4210, .024, 1.3, .0007).tone(t, f*k*1.6, f*k, .047, 1.1, .0006)
        s.tone(t, f*k*2.72, f*k*2.66, .029, .73)
    return s


def simmer(name, length, n):
    s = Sound(name, length).air(0, 1200, 6100, length*.31, 1.04)
    for i in range(n):
        t = length*.73*(i+s.rng.uniform(0, .69))/n
        f = s.rng.uniform(170, 520)
        s.tone(t, f, f*1.79, .021, .9).air(t, 530, 1910, .023, .9)
    return s


for name, pitch in takes("claw"):
    shell(name, pitch*349, .031).air(.004, 160, 1270, .071, 1.64).save()
shell("claw_grab", 245, .057).tone(.03, 144, 351, .078, .82).save()
shell("claw_catch", 188, .015).tone(0, 183, 80, .068, 1.5).save()
simmer("sizzle", .28, 6).tone(0, 205, 120, .052, .98).save()
simmer("broth_cast", .41, 9).air(.03, 310, 1700, .125, 1.74, .03).save()
simmer("boil", .68, 26).air(.008, 80, 610, .169, 1.76).tone(0, 183, 72, .13, 1.41).save()
simmer("brine", .44, 11).air(0, 1300, 5100, .03, 1.9).tone(0, 880, 776, .065, .94).save()
shell("jar_lid", 503, .042).bell(.018, 716, .057, .56).save()
simmer("jar_land", .29, 5).tone(0, 265, 103, .061, 1.34).tone(0, 616, 582, .047, .76).save()

# Zari. Porcelain clicks and the short scrape of silk. A return needle reverses the direction of the sweep.
def silk(name, length, a, b):
    s = Sound(name, length).air(0, 2200, 6900, .19*length, .92)
    for k, gain in [(1, .72), (1.975, .38), (3.44, .21)]:
        s.tone(0, a*k, b*k, length*.22, gain)
    return s


for name, pitch in takes("porcelain"):
    silk(name, .24, 880*pitch, 392*pitch).tone(0, 1840, 1790, .043, .61).air(0, 445, 1950, .048, 1.18).save()
silk("silk_wind", .39, 260, 518).air(.017, 530, 2700, .15, 1.45, .05).save()
silk("silk_out", .163, 954, 435).air(.005, 540, 3100, .038, 1.16).save()
silk("silk_back", .18, 435, 954).air(.005, 960, 4100, .04, 1.1).save()
silk("silk_step", .31, 392, 822).air(0, 850, 4400, .071, 1.58).save()
silk("silk_second", .33, 588, 493).bell(.04, 739.99, .087, .79).save()
silk("silk_pin", .214, 1502, 1210).tone(0, 456, 278, .034, 1.1).save()
silk("silk_close", .32, 1080, 276).tone(.018, 223, 85, .074, .98).save()
silk("silk_pull", .57, 1080, 220).air(.013, 380, 2160, .13, 1.47).tone(.03, 166, 67, .148, 1.21).bell(.044, 392, .15, .61).save()
