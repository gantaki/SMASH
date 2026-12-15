"""Render Ferro locally with FFmpeg (Flite, Rubber Band, LAME), NumPy and SciPy."""
from pathlib import Path
import json
import subprocess
import sys

import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parents[2]
SFX = ROOT / "assets/sfx"
VOICE = ROOT / "assets/voice/ferro"
RATE = 44100


def run(*args, data=None):
    return subprocess.run(args, cwd=ROOT, input=data, stdout=subprocess.PIPE, check=True).stdout


def band(x, low, high):
    return signal.sosfilt(signal.butter(2, [low, high], btype="bandpass", fs=RATE, output="sos"), x)


def save(path, x, target=.14):
    # Short attacks, enough headroom for simultaneous armour and disc sounds.
    x = band(x, 42, 14500)
    x *= np.minimum(1, np.arange(len(x))[::-1] / (.012 * RATE))
    x = np.tanh(x * target / np.sqrt(np.mean(x*x))) * .87
    run("ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
        "-c:a", "libmp3lame", "-b:a", "128k", str(path), data=x.astype("<f4").tobytes())


def speak(text):
    # Retain the consonants. The two detuned images of the vowels beat against
    # a fixed carrier, as though one mind speaks through several pieces of iron.
    raw = run("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "flite=voice=rms:text=" + text,
              "-af", "rubberband=pitch=0.86:tempo=1.06:formant=shifted", "-ar", str(RATE), "-f", "f32le", "-")
    x = np.frombuffer(raw, "<f4").astype(float)
    audible = np.flatnonzero(abs(x) > abs(x).max() * .037)
    x = x[max(0, audible[0]-750):audible[-1]+800]
    x /= np.sqrt(np.mean(x*x))
    x = np.tanh(x * .42) + .18 * band(x, 1700, 6900)
    t = np.arange(len(x)) / RATE
    z = signal.hilbert(band(x, 100, 3200))
    y = x + .28 * (z * np.exp(2j*np.pi*31*t)).real + .23 * (z * np.exp(-2j*np.pi*37*t)).real
    y = np.pad(y, (0, int(.077*RATE)))
    for delay, gain in [(.012, .16), (.027, -.12), (.057, .078)]:
        i = round(delay*RATE)
        y[i:i+len(x)] += gain * x
    return y


def voices():
    pack = json.loads(run("node", "--input-type=module", "-e",
        'import {ferroVoice} from "./apps/client/src/audio/voice/packs/ferro.ts"; console.log(JSON.stringify(ferroVoice))'))
    VOICE.mkdir(exist_ok=True)
    spec = pack["tts"]
    records = {}
    for event, lines in pack["lines"].items():
        for i, text in enumerate(lines, 1):
            name = f"{event}_{i}"
            file = VOICE / (name + ".mp3")
            save(file, speak(text), .19)
            seconds = float(run("ffprobe", "-v", "error", "-show_entries", "format=duration",
                                "-of", "csv=p=0", str(file)))
            records[name] = dict(text=text, voiceId=spec["voiceId"], model=spec["model"], seconds=seconds)
            print(name, seconds, text)
    sidecar = dict(voice=spec["voice"], lines=records)
    (VOICE/"lines.json").write_text(json.dumps(sidecar, indent=2, ensure_ascii=False)+"\n")


class Sound:
    """One-shot synthesis. Frequencies in Hz, envelopes in seconds."""

    def __init__(self, seconds, seed):
        self.t = np.arange(round(seconds * RATE)) / RATE
        self.x = np.zeros_like(self.t)
        self.rng = np.random.default_rng(seed)

    def env(self, at, attack, decay):
        t = (self.t - at).clip(0)
        return (1 - np.exp(-t / attack)) * np.exp(-t / decay)

    def sweep(self, at, f0, f1, duration, level, attack=.005, flutter=0):
        t = (self.t - at).clip(0)
        f = f1 + (f0-f1) * np.exp(-t*3/duration)
        phase = 2*np.pi*np.cumsum(f)/RATE
        self.x += level * self.env(at, attack, duration*.4) * np.sin(phase + flutter*np.sin(phase*.51))

    def air(self, at, low, high, attack, decay, level, spin=0):
        noise = band(self.rng.normal(size=len(self.t)), low, high)
        pulse = 1 if not spin else .65 + .35*np.cos(2*np.pi*spin*self.t)
        self.x += level * noise/noise.std() * self.env(at, attack, decay) * pulse

    def metal(self, at, f, decay, level=1):
        # Inharmonic modes of a struck plate. The high modes damp faster.
        for ratio, amp in [(1, 1), (1.49, .65), (2.68, .35), (4.17, .22), (6.81, .14)]:
            phase = 2*np.pi*f*ratio*(self.t-at)
            self.x += level*amp*np.sin(phase)*self.env(at, .001, decay/ratio**.48)
        self.air(at, 1100, 9400, .0006, .009, level*.92)

    def thump(self, at=0, level=1):
        self.sweep(at, 295, 61, .138, level*2, .001)
        self.air(at, 82, 560, .001, .053, level)

    def write(self, name):
        save(SFX/f"ferro_{name}.mp3", self.x, .136)


def disc_variants():
    # Match the falling pitch of the outgoing disc. Returns always rise.
    for i, r in [(2, .955), (3, 1.046)]:
        s = Sound(.35, 120+i)
        s.sweep(0, 1120*r, 172*r, .29, .75, .008, .47)
        s.air(0, 520, 4900, .022, .082, .68, 32*r)
        s.metal(0, 521*r, .055, .45)
        s.write(f"disc_{i}")


def effects():
    disc_variants()
    for i, name in enumerate(["disc", "return", "heavy", "fan", "collapse"]):
        s = Sound([.35, .32, .52, .68, .75][i], i)
        inward = name in ("return", "collapse")
        count = [1, 1, 3, 5, 5][i]
        for j in range(count):
            at = j*.023
            scale = (1+.11*j) * (.63 if i >= 2 else 1)
            f, g = (240, 1320) if inward else (1120, 172)
            s.sweep(at, f*scale, g*scale, .29, .75, .008, .47)
            s.air(at, 520, 4900, .022, .082, .68, 32+3*j)
            s.metal(at, (825 if inward else 521)*scale, .055, .45)
        if i >= 2:
            s.thump(0 if not inward else .135)
            s.sweep(.025, 142, 50, .48, 1, flutter=1.1)
        s.write(name)

    for i, name in enumerate(["hit", "slam", "catch", "armor"]):
        s = Sound([.24, .44, .28, .49][i], 10+i)
        s.thump(level=[.52, 1.5, .33, .7][i])
        s.metal(0, [436, 182, 694, 252][i], .091)
        if name == "armor":
            for j in range(4):
                s.metal(.039+j*.047, 332+j*58, .06, .82)
            s.thump(.19)
        elif name == "catch":
            s.metal(.052, 1040, .056, .64)
        elif name == "slam":
            s.air(.007, 180, 2850, .002, .083, .62)
            s.metal(.021, 267, .14)
        s.write(name)

    for i, name in enumerate(["wind", "split", "charge"]):
        length = [.70, .35, .55][i]
        s = Sound(length, 20+i)
        for k in range(3):
            s.sweep(k*.024, 82+k*53, 510+250*i+150*k, length, .5, .1, 1.32)
        s.air(0, 320, 3570, .12, .42, .35, 19)
        s.x = s.x[::-1].copy() if name == "split" else s.x*(.2+s.t/length)**2
        s.write(name)

    for i, name in enumerate(["blink", "echo", "core", "recall"]):
        s = Sound([.39, .75, .68, .56][i], 30+i)
        freqs = [196, 294, 392, 588]
        if name in ("blink", "recall"):
            freqs.reverse()
        for j, f in enumerate(freqs):
            s.metal(j*.027, f, .113, .61)
            if name == "echo":
                s.metal(.24+j*.04, f*1.5, .12, .26)
        s.air(0, 170, 3200, .027, .075, .72)
        s.sweep(0, freqs[0], freqs[-1]*.5, .44, 1.3, flutter=.55)
        if name in ("core", "recall"):
            s.thump(.065)
            s.sweep(0, 73, 98, .53, 1.45, .035, .87)
        s.write(name)

    s = Sound(.91, 40)
    for at in [0, .061]:
        s.metal(at, 278, .081)
        s.thump(at, .53)
    for f in [98, 103, 196]:
        s.sweep(.06, f*2, f, .8, .61, .03, 1.43)
    s.air(.046, 960, 7960, .02, .24, .5, 47)
    s.write("flux")

    s = Sound(.27, 41)
    s.metal(0, 740, .051)
    s.metal(.098, 1108, .061)
    s.write("lock")


if __name__ == "__main__":
    if "sfx" not in sys.argv:
        voices()
    if "voice" not in sys.argv:
        effects()
