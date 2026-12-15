"""Combat reference kits. Run from the repo root with NumPy, SciPy and ffmpeg."""
from synthesis import Sound


def grit(s, count, until, bass, treble):
    """Short, irregular fractures. Density and pitch thin out as debris settles."""
    for _ in range(count):
        t = s.rng.uniform(.008, until)
        f = s.rng.uniform(bass, treble)
        level = (.95 - .69 * t / until) * s.rng.uniform(.41, .91)
        s.air(t, f, f*1.9, .009, level, .0006).tone(t, f, f*.64, .013, level*.44)
    return s


def rock(name, pitch, tail):
    s = Sound(name, tail)
    s.air(0, 590, 4650, .029, 1.88, .0008).air(.008, 120, 860, .077, 1.36)
    s.tone(0, pitch*3, pitch, .093, 1.2, .0009).tone(.009, pitch*1.42, pitch*.65, .145, .72)
    for ratio, level in [(2.45, .66), (3.98, .59), (6.28, .41), (9.54, .28)]:
        s.tone(.003, pitch*ratio*1.08, pitch*ratio, .051, level)
    return s


# Krom. Weight lives below the sharp chips. The ring propagates in several waves.
for i, pitch in enumerate([88, 94, 82]):
    name = "maul" + (f"_{i+1}" if i else "")
    grit(rock(name, pitch, .46), 18, .28, 550, 3400).save()
s = rock("maul_charged", 71, .69)
s.air(.042, 140, 1100, .116, 1.2).tone(.042, 265, 76, .18, .91).bell(.04, 326, .142, .37)
grit(s, 36, .48, 390, 3700).save()
s = Sound("maul_lift", .49).air(0, 220, 1240, .22, 1.05, .024).air(.18, 520, 3100, .123, .8, .075)
grit(s.tone(0, 85, 232, .203, .38, .035), 8, .17, 450, 1260).save()
s = rock("rock_wall", 111, .56).air(.038, 390, 1800, .155, 1.48, .043).tone(.046, 97, 285, .126, .68)
grit(s, 35, .39, 600, 3360).save()
s = rock("fault", 95, .61)
for i in range(4):
    s.air(.048*i, 320, 1700+i*730, .045, 1.22).tone(.048*i, 292, 79+i*33, .074, .61)
grit(s, 32, .36, 320, 2800).save()
s = rock("colosseum", 72, .87)
for i in range(5):
    t = .084*i
    s.air(t, 170, 1500, .14, 1.13).tone(t, 168+i*23, 63, .138, .75)
grit(s, 49, .58, 300, 2150).save()
grit(Sound("stone_guard", .44).air(0, 240, 1100, .09).tone(0, 405, 112, .09).bell(.032, 383, .094, .32), 20, .18, 600, 1900).save()

# Pyra. Air intake, ignition, a pressurized body and a spray of embers.
def fire(name, tail, pitch, flame):
    s = Sound(name, tail).air(0, 850, 5800, .026, 1.81, .0008)
    s.air(.005, 130, 1320, flame, 1.93, .006).air(.007, 940, 3700, flame*.77, .95)
    s.tone(.001, pitch*3.8, pitch, flame*.91, .88).tone(.007, pitch*1.81, pitch*.73, flame, .68)
    return grit(s, int(tail*32), tail*.77, 1500, 4100)


s = Sound("ember_draw", .35).air(0, 330, 2130, .137, 1, .034).tone(.014, 223, 530, .13, .38, .045)
grit(s, 6, .22, 1400, 3500).save()
for i, pitch in enumerate([164, 179, 153]):
    fire("ember_bolt"+(f"_{i+1}" if i else ""), .35, pitch, .062).save()
s = Sound("inferno_draw", .756).air(0, 270, 1840, .37, 1.1, .036).tone(0, 129, 317, .35, .49, .051)
s.air(.36, 590, 3500, .26, 1.4, .108).tone(.37, 235, 555, .24, .4, .063)
grit(s, 22, .69, 1400, 3900).save()
fire("inferno", .51, 85, .118).air(.015, 370, 2500, .093, 1.9).save()
fire("flame_front", .612, 147, .102).air(.084, 1100, 5100, .143, 1.35, .055).tone(.047, 139, 294, .147, .56).save()
fire("wisp_call", .44, 230, .062).bell(.012, 554, .126, .78).bell(.075, 831, .1, .57).save()
fire("wisp_split", .355, 175, .068).bell(.003, 831, .086, .74).bell(.046, 1108, .073, .63).save()

# Tala. A rising metallic resonance marks the shot number. The last has a second, dry latch.
for i, mode in enumerate([477, 529, 585, 646, 714, 790]):
    final = i == 5
    s = Sound(f"brass_{i+1}", .398 if final else .287)
    s.air(0, 640, 6500, .016, 2.2, .00045).air(.001, 220, 1530, .042, 1.63, .0006)
    s.tone(0, 613, 108-i*4, .052, 1.2, .0006).tone(.004, 334, 174, .044, .71)
    s.bell(.022, mode, .069, .57).tone(.038, mode*2.67, mode*2.67, .043, .26)
    if final:
        s.tone(.015, 206, 79, .092, .83).air(.109, 1800, 6300, .021, 1.22, .0009).bell(.116, 1278, .059, .46)
    s.save()
s = Sound("drum_ready", .32).air(0, 890, 4400, .021, 1.27).tone(0, 430, 218, .039, .84)
s.air(.055, 1260, 6060, .028, 1.52, .001).bell(.055, 880, .081, .67).tone(.056, 510, 154, .045).save()
Sound("drum_empty", .2).air(0, 1230, 5500, .013, 1.73, .0005).tone(0, 645, 230, .023).bell(.018, 1300, .036, .6).save()
s = Sound("long_draw", .88).air(0, 275, 1900, .21, 1.2).tone(.002, 335, 118, .096)
for i in range(6):
    s.air(.09*i, 1300, 5400, .017, .68).bell(.09*i, 500+52*i, .033, .31)
s.tone(.17, 158, 460, .32, .33, .09).air(.46, 590, 2400, .26, .64, .11).save()
for name, pitch, duration in [("long_report", 83, .54), ("fan_report", 117, .39), ("kickback", 69, .48)]:
    s = Sound(name, duration).air(0, 860, 6100, .021, 2.25, .0005).air(.003, 180, 1540, .067, 1.64)
    s.tone(0, 623, pitch, .092, 1.18, .0006).tone(.009, 246, pitch*1.25, .068, .79)
    s.bell(.02, 438, .092, .38).air(.044, 560, 2690, .057, .87)
    if name == "fan_report":
        for i in range(3):
            s.air(.024*(i+1), 340, 3600, .017, 1.34, .0009).bell(.024*(i+1), 620+85*i, .052, .49)
    s.save()
Sound("brass_hit", .23).air(0, 660, 4700, .021, 1.65).tone(0, 450, 126, .051).air(.01, 175, 1200, .041).save()
Sound("cable_throw", .34).air(0, 630, 3500, .066, 1.37).tone(.004, 852, 310, .08, .4).bell(.021, 691, .064, .32).save()
Sound("cable_catch", .28).air(0, 400, 2100, .044, 1.35).tone(0, 380, 123, .055).bell(.016, 531, .061, .52).save()
Sound("cable_snap", .29).air(0, 1450, 7600, .018, 2, .00045).tone(0, 1230, 245, .054).bell(.008, 1100, .071, .48).save()

# Contact is immediate. A short body impact is shared, with material tails for different surfaces.
grit(rock("wall_contact", 78, .46), 14, .244, 320, 1730).save()
grit(rock("wood_contact", 151, .34), 11, .189, 730, 2800).save()
rock("iron_contact", 91, .53).bell(.003, 371, .174, .72).bell(.016, 656, .109, .43).save()
