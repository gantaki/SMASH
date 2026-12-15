"""Deterministic layers shared by the procedural sound banks."""
import subprocess
from pathlib import Path
from zlib import crc32

import numpy as np
from scipy.signal import butter, sosfilt

RATE = 44100
OUT = Path("assets/sfx")


class Sound:
    def __init__(self, name, seconds):
        self.name = name
        self.data = np.zeros(round(seconds * RATE))
        self.rng = np.random.default_rng(crc32(name.encode()))

    def layer(self, start, amplitude, attack, decay, low, high, noise=False):
        dest = self.data[round(start * RATE):]
        t = np.arange(len(dest)) / RATE
        if noise:
            sos = butter(2, (low, high), "bandpass", fs=RATE, output="sos")
            wave = sosfilt(sos, self.rng.standard_normal(len(t)))
            wave /= 2 * wave.std()
        else:
            # A damped body drops to its resonant frequency after the transient.
            tau = decay * .32
            wave = np.sin(2 * np.pi * (high*t + (low-high)*tau*(1-np.exp(-t/tau))))
        dest += amplitude * wave * (1-np.exp(-t/attack)) * np.exp(-t/decay)
        return self

    def air(self, start, low, high, decay, volume=1, attack=.004):
        return self.layer(start, volume, attack, decay, low, high, True)

    def tone(self, start, low, high, decay, volume=1, attack=.002):
        return self.layer(start, volume, attack, decay, low, high)

    def bell(self, start, pitch, decay, volume=1):
        for ratio, level in [(1, 1), (2.003, .36), (3.01, .19), (4.81, .08)]:
            self.tone(start, pitch*ratio, pitch*ratio, decay/ratio**.5, volume*level, .005)
        return self

    def save(self):
        data = self.data
        data[-1323:] *= np.linspace(1, 0, 1323)
        data = np.tanh(data * .18 / np.std(data))
        data *= min(.84 / abs(data).max(), .115 / np.std(data))
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE),
                        "-ac", "1", "-i", "pipe:0", "-map_metadata", "-1", "-c:a", "libmp3lame",
                        "-b:a", "96k", "-y", str(OUT / (self.name + ".mp3"))],
                       input=data.astype("<f4").tobytes(), check=True)
