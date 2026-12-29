"""Trill's tune (Note) and the chord that plays it (Aria, Arpeggio). Run from the repository root with NumPy, SciPy and ffmpeg.

One key, A major. A hit in a row plucks the next tone: do, mi, sol, then on round the same chord (which tone a hit
plays: apps/client/src/audio/tune.ts). Aria is one low bowed voice; every tone it holds adds its own voice over it, so
with all three it is the whole chord. Arpeggio plays the same voices one a landing. No pitch variance in the manifest."""
from synthesis import Sound

TONES = [440, 554.37, 659.25, 880, 739.99]


def pluck(name, f):
    # A string let go: the short scrape of the nail, then harmonics that die the faster the higher they are.
    s = Sound(name, .62).air(0, 1500, 5600, .012, .5, .001)
    for k in range(1, 9):
        s.tone(0, f*k*(1+.00018*k*k), f*k*(1+.00018*k*k), .2/k**.62, .95/k**1.25, .0015)
    # A clear octave over it, so the tone cuts through a fight.
    return s.bell(.004, f*2, .11, .3)


def bow(name, f, length, attack):
    # A bowed voice: it swells, and two strings a hair apart keep it alive.
    s = Sound(name, length).air(0, 1100, 4200, .05, .16, .012)
    for detune, level in [(1, 1), (1.0035, .55)]:
        for k in range(1, 9):
            s.tone(0, f*k*detune, f*k*detune, .26/k**.35, level*.8/k**1.1, attack)
    return s


for i, f in enumerate(TONES):
    pluck(f"trill_tone_{i+1}", f).save()
# A note that hit nobody: the palm laid on the strings.
Sound("trill_mute", .2).tone(0, 236, 158, .032, 1).tone(0, 341, 207, .021, .5).air(0, 260, 1300, .026, .9).save()
bow("aria", 220, .8, .012).air(.01, 500, 3000, .09, .4).save()
for i, f in enumerate(TONES[:3]):
    bow(f"aria_voice_{i+1}", f, .85, .009).bell(0, f*2, .16, .22).save()
