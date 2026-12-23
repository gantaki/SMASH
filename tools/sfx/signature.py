"""The ultimates' own voices and the weight under heavy blows.

An ultimate's sound is a recorded-like take (ElevenLabs, prompts in assets/sfx/README.md, kept in
art-source/sfx/signature/, git-ignored) laid over a body this script makes: a low drop that starts on the
take's own strike. The rest (blow_low, killing_blow, heartbeat) is made here alone.

Run from the repository root with numpy, scipy and ffmpeg: python tools/sfx/signature.py [id ...]
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

from synthesis import RATE, OUT, Sound

TAKES = Path("art-source/sfx/signature")


def take(name):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(TAKES / f"{name}.mp3"), "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-"],
                         capture_output=True, check=True).stdout
    data = np.frombuffer(raw, "<f4").astype(float)
    # From its first real sound: a cue that starts late is heard as lag.
    first = np.argmax(np.abs(data) > 0.08 * np.abs(data).max())
    data = data[max(0, first - round(0.003 * RATE)):]
    return sosfilt(butter(2, 70, "highpass", fs=RATE, output="sos"), data)


def strike(data):
    """Where the take hits: the start of its loudest 30 ms."""
    w = round(0.03 * RATE)
    power = np.convolve(data ** 2, np.ones(w), "valid")
    return int(np.argmax(power)) / RATE


def master(name, data, seconds, loud=0.15):
    data = data[:round(seconds * RATE)].copy()
    fade = min(len(data) // 3, round(0.25 * RATE))
    data[-fade:] *= np.linspace(1, 0, fade) ** 1.5
    data[:88] *= np.linspace(0, 1, 88)
    # Loudness by the strike, not by the whole file: a long tail must not make the blow quieter. Saturated, so the low
    # body is heard on small speakers too.
    w = round(0.05 * RATE)
    peak_rms = np.sqrt(np.max(np.convolve(data ** 2, np.ones(w) / w, "valid")))
    data = np.tanh(data / peak_rms * 0.42)
    peak_rms = np.sqrt(np.max(np.convolve(data ** 2, np.ones(w) / w, "valid")))
    data *= min(0.89 / np.abs(data).max(), loud * 2 / peak_rms)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "pipe:0", "-map_metadata", "-1",
                    "-c:a", "libmp3lame", "-b:a", "96k", "-y", str(OUT / f"{name}.mp3")], input=data.astype("<f4").tobytes(), check=True)


def layered(name, seconds, low, high, decay, body=0.8, at=None, lead=None, low_cut=70, presence=0, over=None):
    """`low_cut`, `presence`: a take that is nearly all bass is thinned out and lifted above 500 Hz, or a laptop plays nothing of it.
    `over`: a second take laid on top. `lead`: cut the take to start this long before its strike (one that gathers first would lag behind the button)."""
    def make():
        data = take(name)
        if lead is not None:
            data = data[max(0, round((strike(data) - lead) * RATE)):]
        data = sosfilt(butter(2, low_cut, "highpass", fs=RATE, output="sos"), data)
        if presence:
            data = data + presence * sosfilt(butter(2, 500, "highpass", fs=RATE, output="sos"), data)
        if over:
            top = take(over)
            top *= 0.8 * np.abs(data).max() / np.abs(top).max()
            n = min(len(top), len(data))
            data[:n] += top[:n]
        data = np.pad(data, (0, max(0, round(seconds * RATE) - len(data))))
        data /= np.abs(data).max()
        start = strike(data) if at is None else at
        under = Sound(name, len(data) / RATE).tone(start, low, high, decay, body).air(start, 60, 260, decay * 0.5, body * 0.35)
        n = min(len(data), len(under.data))
        master(name, data[:n] + under.data[:n], seconds)
    return make


def blow(name, low, high, decay):
    def make():
        s = Sound(name, 0.34).tone(0, low, high, decay, 1).air(0, 90, 420, 0.035, 0.5, 0.001).air(0, 900, 2600, 0.008, 0.18, 0.0005)
        master(name, s.data, 0.34, 0.13)
    return make


def killing_blow():
    s = Sound("killing_blow", 0.75)
    s.tone(0, 41, 150, 0.24, 1.1).air(0, 120, 700, 0.06, 0.6, 0.001).air(0, 2200, 6500, 0.02, 0.3, 0.0005)
    # A struck plate over it: heard through a team fight, and in no key the music could fight with.
    for ratio, level in [(1, 0.3), (2.76, 0.2), (5.4, 0.1)]:
        s.tone(0.004, 392 * ratio, 392 * ratio, 0.3 / ratio ** 0.5, level, 0.001)
    master("killing_blow", s.data, 0.75)


def heartbeat():
    s = Sound("heartbeat", 0.42)
    s.tone(0, 58, 150, 0.075, 1, 0.005).tone(0.17, 52, 125, 0.09, 0.7, 0.005)
    s.air(0, 60, 180, 0.03, 0.15, 0.004).air(0.17, 60, 160, 0.03, 0.1, 0.004)
    master("heartbeat", s.data, 0.42, 0.11)


BANK = {
    "needlefall": layered("needlefall", 1.1, 44, 150, 0.22, 0.55),
    "masquerade": layered("masquerade", 1.2, 44, 110, 0.22, 0.3, lead=0.05, low_cut=160, presence=4, over="masquerade_wood"),
    "drumfire": layered("drumfire", 0.55, 52, 190, 0.12, 0.5),
    "second_dawn": layered("second_dawn", 1.6, 46, 130, 0.22, 0.3, lead=0.05, low_cut=190, presence=6),
    "frenzy": layered("frenzy", 1.1, 48, 96, 0.35, 0.5, 0),
    "effigy": layered("effigy", 1.2, 42, 120, 0.18, 0.3, lead=0.06, low_cut=170, presence=2),
    "quillburst": layered("quillburst", 0.7, 50, 170, 0.16, 0.6, lead=0.04),
    "ramen_boil": layered("ramen_boil", 1.4, 44, 140, 0.32, 0.8),
    "wolf_pack": layered("wolf_pack", 1.2, 50, 90, 0.4, 0.4, 0),
    "blow_low": blow("blow_low", 46, 165, 0.13),
    "blow_low_2": blow("blow_low_2", 43, 150, 0.145),
    "blow_low_3": blow("blow_low_3", 49, 178, 0.12),
    "killing_blow": killing_blow,
    "heartbeat": heartbeat,
}

if __name__ == "__main__":
    for name in sys.argv[1:] or BANK:
        BANK[name]()
        print(name)
