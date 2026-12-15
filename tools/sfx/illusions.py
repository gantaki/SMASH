"""Rosmar, Senba, Tenebra and Jana. Run from the repository root."""
from synthesis import Sound


def takes(name, duration):
    for suffix, ratio in [("", 1), ("_2", .93), ("_3", 1.07)]:
        yield Sound(name + suffix, duration), ratio


# Rosmar. Braided line under load, then slack. Leave the low end for the catch.
def line(name, steps, pitch, gap):
    s = Sound(name, steps*gap + .19)
    for i in range(steps):
        f = pitch*(1 + i/steps)
        s.air(i*gap, 370, 1850, .025, .8).tone(i*gap, f, f*.83, .027, .48)
    return s


for s, r in takes("gaff_sweep", .29):
    s.air(0, 140, 880, .069, 1, .018).air(.048, 720, 3150*r, .046, .42).tone(.05, 190*r, 93, .052, .49).save()
line("rope_draw", 7, 125, .06).save()
line("rope_cast", 5, 280, .026).air(0, 140, 720, .105, 1.5).save()
line("rope_taut", 3, 180, .034).tone(0, 240, 73, .105, 1.6).air(.01, 125, 800, .056).save()
line("coil_throw", 4, 470, .044).air(0, 540, 2800, .08).save()
Sound("coil_bind", .32).air(0, 270, 1080, .065).tone(.01, 165, 80, .079).air(.067, 770, 2200, .05).save()
Sound("gaff_thud", .31).tone(0, 245, 76, .071).air(.003, 240, 1670, .054).air(.045, 1230, 2900, .05, .29).save()
line("anchor_chain", 5, 490, .057).bell(0, 381, .082, .5).bell(.135, 523, .091, .35).save()
Sound("anchor_clang", .59).tone(0, 220, 58, .127).air(0, 260, 1740, .064).bell(.006, 311, .139, .51).bell(.052, 739, .112, .23).save()
Sound("scoop", .31).air(0, 115, 690, .083, 1, .026).air(.041, 310, 1590, .05, .6).save()
Sound("heave_grip", .43).air(0, 155, 1750, .051).tone(0, 210, 69, .105).tone(.061, 88, 165, .09, .54).save()
Sound("heave_toss", .48).tone(0, 99, 205, .065, .55).air(0, 160, 820, .133).air(.052, 650, 2630, .095, .54).save()

# Senba. A ragged edge is many short independent fibres. Smooth the intake, tear on exit.
def paper(name, count, gap, pitch):
    s = Sound(name, count*gap + .19)
    for i in range(count):
        f = pitch*s.rng.uniform(.75, 1.28)
        t = i*gap + gap*s.rng.uniform(0, .25)
        s.air(t, f, f*2.6, .012, s.rng.uniform(.42, 1), .0008)
    return s


for s, r in takes("paper_dart", .245):
    s.air(0, 1400, 4850*r, .025).air(.02, 590, 2200, .052, .78, .012).tone(.031, 1130*r, 481, .034, .19).save()
paper("paper_fold", 9, .016, 930).air(.11, 480, 1280, .045).save()
paper("paper_cut", 5, .009, 1580).tone(.005, 351, 132, .046, .78).save()
paper("paper_crease", 13, .009, 1380).air(.033, 340, 1020, .069).save()
paper("paper_tear", 14, .012, 1020).tone(.01, 301, 78, .088).save()
paper("paper_hop", 4, .035, 1300).tone(.035, 290, 650, .057, .66).save()
paper("crane_wing", 7, .032, 870).air(.045, 290, 2100, .079).save()
paper("crane_open", 9, .036, 1330).bell(.01, 659, .11, .46).bell(.12, 988, .109, .42).save()
Sound("pleat_in", .29).air(0, 650, 2800, .073, 1, .023).tone(.018, 680, 138, .064, .6).save()
paper("pleat_out", 5, .019, 1520).tone(.008, 382, 1050, .05, .51).save()
paper("pleat_return", 12, .018, 1290).tone(.025, 951, 467, .045, .43).tone(.09, 460, 1270, .06, .44).save()
paper("fold_mark", 14, .021, 920).tone(0, 218, 389, .114, .38).save()
paper("fold_crush", 19, .015, 1180).air(.01, 130, 790, .108, 1.4).tone(.012, 240, 56, .135, 1.8).save()

# Tenebra. Wet drops, a dry sputter and a small, recurring minor third.
def wick(name, length=.42):
    s = Sound(name, length).air(0, 1570, 5500, .094, .47)
    for _ in range(10):
        s.air(s.rng.uniform(0, length*.52), 880, 3900, .009, s.rng.uniform(.24, .68), .001)
    return s


for s, r in takes("wax_drop", .28):
    s.tone(0, 690*r, 238, .043, .76).air(.01, 630, 2600, .055).tone(.033, 350, 540*r, .042, .36).save()
wick("wax_spat").tone(.006, 315, 95, .084).air(.032, 460, 1730, .039).save()
wick("wick_light").tone(.013, 190, 312, .095, .49).save()
wick("hex_cast").air(0, 220, 1150, .078).bell(.03, 311, .091, .44).save()
wick("hex_lit").bell(.012, 370, .104, .49).bell(.079, 311, .09, .53).save()
wick("hex_feed", .31).tone(.006, 215, 466, .068, .76).save()
wick("hex_warn", .5).bell(.004, 622, .08, .65).bell(.16, 740, .087, .69).save()
wick("hex_fade").air(.017, 570, 3620, .083, 1, .026).save()
wick("hex_burst", .6).tone(0, 242, 63, .14).air(.005, 133, 1140, .119).bell(.025, 311, .11, .36).save()
wick("hex_snuff").air(.002, 260, 1450, .067).tone(.004, 425, 82, .093).save()
wick("seal_stop", .29).tone(0, 156, 82, .068).air(0, 260, 860, .039).save()
wick("seal_cool").tone(.01, 369, 156, .092, .47).save()
wick("wax_rise", .51).air(.003, 230, 1040, .117).tone(.01, 97, 244, .098).save()
wick("wax_crack").air(0, 310, 1810, .037).air(.065, 164, 740, .062).tone(.02, 290, 92, .075).save()
wick("jinx_chime").bell(.006, 466, .091, .69).bell(.066, 440, .081, .54).save()
wick("votives").bell(.004, 466, .101, .52).bell(.075, 622, .084, .48).save()

# Jana. Soft wing beats and short mirror harmonics.
def wing(s, gap, r=1):
    return s.air(0, 320, 1370*r, .052, 1, .011).air(gap, 1080, 4380*r, .047, .64, .013)


for s, r in takes("feather_flick", .29):
    wing(s, .037, r).tone(.021, 712*r, 340, .047, .31).save()
wing(Sound("feather_draw", .31), .085).save()
wing(Sound("feather_hit", .27), .023).tone(.001, 475, 129, .052, 1.3).save()
wing(Sound("feather_pincer", .38), .061).air(.098, 370, 1950, .06).tone(.012, 980, 322, .065, .38).save()
wing(Sound("feather_lure", .42), .067).bell(.03, 880, .091, .47).bell(.111, 1175, .079, .42).save()
wing(Sound("mirror_split", .37), .072).bell(.031, 1175, .072, .46).save()
wing(Sound("mirror_pop", .34), .024).tone(.008, 460, 147, .049, .88).bell(.032, 1397, .065, .36).save()
wing(Sound("mirror_fade", .39), .107).air(.12, 850, 2300, .065, .39).save()
wing(Sound("mirror_hall", .64), .058).bell(0, 587, .148, .55).bell(.075, 880, .124, .43).bell(.14, 1175, .127, .32).save()
