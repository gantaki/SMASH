"""Phalena, Solara, Grakk and Trill. Run from the repository root."""
from synthesis import Sound


def takes(name):
    for suffix, factor in [("", 1), ("_2", .96), ("_3", 1.04)]:
        yield name + suffix, factor


# Phalena. A soft rush with individual falling grains. Keep the sleep motif downward.
def dust(name, length, count, start, end):
    s = Sound(name, length).air(0, 900, 5100, length*.27, 1.3, .013)
    for i in range(count):
        k = i / count
        f = (start + k*(end-start)) * s.rng.uniform(.87, 1.12)
        t = k * length * .63
        s.air(t, f*.8, f*2, .012, .89).tone(t, f, f*.95, .032, .42)
    return s


for name, f in takes("moth_dust"):
    dust(name, .32, 11, 1780*f, 690*f).tone(0, 570*f, 240, .06, .42).save()
dust("moth_draw", .39, 9, 540, 1500).air(.02, 300, 1700, .15, 1, .08).save()
dust("moth_touch", .24, 13, 2100, 560).tone(0, 340, 125, .052, .88).save()
dust("pollen", .54, 21, 640, 2300).bell(0, 587.33, .12, .53).bell(.076, 880, .13, .56).save()
dust("lantern", .52, 12, 1210, 840).bell(.023, 1174.66, .14, .67).bell(.124, 880, .1, .57).save()
Sound("wing_snap", .34).air(0, 130, 1320, .078, 1.9).air(.03, 1100, 5900, .065).tone(0, 205, 65, .1).save()
for name, notes in [("lull", [740, 587.33]), ("vigil_sleep", [740, 587.33, 440, 293.66])]:
    s = Sound(name, .3 + .15*len(notes)).air(0, 380, 2950, .14, 1.7)
    for i, f in enumerate(notes):
        at = i*.101 + (.11 if name == "vigil_sleep" else 0)
        s.bell(at, f, .14, .64).tone(at, f*1.03, f*.993, .15, .42, .027)
    s.save()

# Solara. A bright plate plus a warmer fifth. The disc pays in metal, the caster in two low heartbeats.
def sun(name, length, pitch):
    s = Sound(name, length).air(0, 470, 2200, .058, 1.3)
    for ratio, weight in [(1, .62), (1.5, .46), (2.01, .36), (3.55, .2), (5.18, .14)]:
        s.tone(0, pitch*ratio*1.025, pitch*ratio, length*.28, weight)
    return s


for name, f in takes("sun_sweep"):
    sun(name, .33, 250*f).air(0, 220, 1160, .1, 2.2, .012).air(.044, 920, 4500, .053, 1.5).save()
sun("sun_touch", .31, 366).tone(0, 240, 84, .079, 1.4).save()
sun("sun_gather", .52, 196).tone(0, 155, 392, .19, .85, .062).air(.06, 700, 2800, .18, 1, .08).save()
sun("sun_bloom", .44, 294).air(.04, 530, 4650, .12, 1.5, .03).save()
sun("sun_guard", .46, 220).tone(.01, 83, 147, .128, 1.2).bell(.06, 440, .125, .47).save()
sun("sun_heal", .37, 523.25).bell(.062, 783.99, .092, .78).save()
sun("sun_disc", .43, 392).tone(.027, 392, 784, .115, .67).save()
sun("sun_return", .47, 784).tone(.023, 784, 392, .13, .91).bell(.087, 392, .116).save()
sun("disc_cost", .31, 574).tone(.006, 381, 191, .067, 1.13).air(0, 1900, 5800, .027, 1.28).save()
s = Sound("life_cost", .4)
for t, f in [(0, 117), (.115, 91)]:
    s.tone(t, f*1.7, f, .05, 1.2).air(t, 90, 530, .052, 1.4)
s.save()
sun("sun_land", .48, 147).tone(0, 176, 60, .143, 1.28).air(.01, 110, 750, .12, 1.7).save()
sun("sun_flare", .39, 587).air(0, 1100, 7700, .094, 1.7).save()
sun("sun_dawn", .75, 196).tone(0, 74, 98, .23, 1.1).bell(.074, 392, .23).bell(.126, 587.33, .19).save()

# Grakk. Leather creaks in the wind-up, short iron modes sit above the blunt contact.
def iron(name, pitch, tail):
    s = Sound(name, tail).air(0, 400, 4900, .022, 1.9, .0008).tone(0, 210, 70, .078, 1.34)
    for ratio, amp in [(1, .83), (1.46, .61), (2.82, .37), (5.76, .25), (9.3, .14)]:
        s.tone(.002, pitch*ratio, pitch*ratio, tail*.28, amp, .001)
    return s


for name, f in takes("axe_cut"):
    Sound(name, .32).air(0, 160*f, 1240, .086, 2.25).air(.024, 640, 4250*f, .056, 1.4).tone(0, 380*f, 104, .072).save()
s = Sound("strap", .23).air(0, 210, 1050, .09, 1.35)
for i in range(8):
    s.air(.012*i, 510+i*80, 2100, .011, .96).tone(.012*i, 325+i*17, 210+i*14, .016, .62)
s.save()
iron("axe_bite", 182, .34).air(.012, 124, 720, .074, 1.6).save()
iron("shield_drive", 147, .29).air(0, 135, 1320, .093, 2).save()
iron("shield_stop", 302, .39).air(.014, 180, 820, .056, 1.12).save()
iron("shield_punish", 302, .5).bell(.031, 740, .135, .88).save()
iron("standard_plant", 108, .48).air(.025, 95, 510, .111, 1.7).air(.064, 890, 3700, .065).save()
Sound("standard_unfurl", .32).air(0, 200, 1700, .056).air(.05, 440, 2800, .084).save()

# Trill. Pitched decays with a short bow attack. Resolve the same interval up for a friend, down for a foe.
def string(s, t, f, decay, gain=1):
    s.air(t, 1280, 5200, .018, gain)
    for k in range(1, 8):
        freq = f*k*(1+.00021*k*k)
        s.tone(t, freq*1.012, freq, decay/k**.42, gain/k**1.13, .001)
    return s


for i, attack in enumerate([.063, .073, .057]):
    string(Sound("trill_note" + (f"_{i+1}" if i else ""), .28), 0, 440, attack).air(.006, 360, 1690, .038, .64).save()
Sound("bow", .31).air(0, 280, 1600, .094, 1.5).air(.045, 870, 3400, .08, .72, .044).tone(.01, 214, 220, .113, .38).save()
for name, notes in [("tempo_up", [440, 659.25]), ("tempo_down", [440, 293.66]), ("tacet", [330, 220])]:
    s = Sound(name, .29)
    for i, f in enumerate(notes):
        string(s, .046*i, f, .029 if name == "tacet" else .064)
    s.save()
s = Sound("ritardando", .78)
for t, f in [(0, 659.25), (.068, 493.88), (.185, 329.63), (.383, 164.81)]:
    string(s, t, f, .128).tone(t, f, f*.96, .115, .55)
s.save()
s = Sound("fork_ring", .72).air(0, 210, 1360, .063, 1.7)
for f in [440, 443, 880]:
    s.tone(0, f, f, .182, .55)
s.save()
string(Sound("fork_cast", .34), 0, 329.63, .072).air(.015, 570, 2300, .067, 1.45).save()
string(Sound("sforzando", .45), 0, 146.83, .12).tone(0, 180, 65, .1, 1.4).air(.012, 290, 1620, .087, 1.72).save()
