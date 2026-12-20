#!/usr/bin/env python3
"""Generates original placeholder background loops into public/audio/<music-id>.mp3.

Requires: python3, numpy, scipy, ffmpeg (with libmp3lame). Replace any file with a produced track
of the same name whenever you like: the app only cares about the filename.
Run:  python3 scripts/generate-music.py
"""
import subprocess, sys, tempfile, os
import numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve

SR = 32000
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio")

mf = lambda m: 440.0 * 2 ** ((m - 69) / 12)
t_of = lambda d: np.arange(int(d * SR)) / SR

def env(n, a=0.01, tau=0.5, rel=0.05):
    t = np.arange(n) / SR
    e = np.exp(-t / tau) * np.minimum(1, t / max(a, 1e-4))
    r = int(rel * SR)
    if r and n > r: e[-r:] *= np.linspace(1, 0, r)
    return e

def additive(f, d, harmonics, tau, a=0.005, rel=0.05, inharm=0.0, vib=0.0):
    t = t_of(d); s = np.zeros_like(t)
    for k, amp in harmonics:
        fr = f * k * (1 + inharm * k * k)
        if fr < SR / 2.2:
            ph = 2 * np.pi * fr * t + (vib * np.sin(2 * np.pi * 5.2 * t) if vib else 0)
            s += amp * np.sin(ph)
    return s * env(len(t), a, tau, rel)

bell = lambda f, d: additive(f, d, [(1, 1), (2.76, .5), (5.4, .25), (8.93, .12)], 1.0, a=0.002) 
pluck = lambda f, d: additive(f, d, [(n, 1 / n) for n in range(1, 7)], 0.28, a=0.003, rel=0.03)
piano = lambda f, d: additive(f, d, [(n, 1 / n ** 1.3) for n in range(1, 9)], 1.4, a=0.004, inharm=0.0002)
brass = lambda f, d: additive(f, d, [(n, 1 / n) for n in range(1, 11)], 3.0, a=0.07, rel=0.1, vib=0.15)
def pad(f, d):
    return sum(additive(f * c, d, [(n, 1 / n ** 1.5) for n in range(1, 6)], 50, a=0.6, rel=0.7) for c in (0.997, 1, 1.003)) / 3
def bass(f, d): return additive(f, d, [(1, 1), (2, .3)], 0.6, a=0.01, rel=0.05)
def kick(d=0.25):
    t = t_of(d); f = 45 + 80 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11)
def hat(rng, d=0.06): return np.diff(rng.standard_normal(int(d * SR) + 1)) * np.exp(-t_of(d) * 70)
def shaker(rng, d=0.1): return np.diff(rng.standard_normal(int(d * SR) + 1)) * np.exp(-t_of(d) * 35) * 0.8

INSTR = dict(bell=bell, pluck=pluck, piano=piano, brass=brass, pad=pad)
MAJ, MIN = (0, 4, 7), (0, 3, 7)
MAJ_SC, MIN_SC, PENT = (0, 2, 4, 5, 7, 9, 11), (0, 2, 3, 5, 7, 8, 10), (0, 2, 4, 7, 9)

def render(cfg):
    rng = np.random.default_rng(cfg["seed"])
    beat = 60 / cfg["bpm"]; bar = 4 * beat
    total = cfg["bars"] * bar
    buf = np.zeros(int((total + 3.0) * SR))  # +3s tail for reverb, folded back to loop seamlessly
    def put(sig, t0, g=1.0):
        i = int(t0 * SR); j = min(len(buf), i + len(sig))
        if i < len(buf): buf[i:j] += g * sig[: j - i]
    prog = cfg["prog"]
    for b in range(cfg["bars"]):
        root, qual = prog[b % len(prog)]
        tones = [root + x for x in (MAJ if qual == "M" else MIN)]
        scale = [root + x for x in cfg["scale"]]
        t0 = b * bar
        # harmony
        for tone in tones:
            put(INSTR[cfg["harmony"]](mf(tone + 12 * cfg.get("harm_oct", 0)), bar * cfg.get("harm_len", 1)), t0, cfg["harm_g"] / 3)
        # bass
        for pos in cfg["bass_pos"]:
            put(bass(mf(root - 24), beat * 0.9), t0 + pos * beat, cfg["bass_g"])
        # melody
        for step in range(8):
            if rng.random() > cfg["density"]: continue
            on_strong = step % 2 == 0
            pool = [x + 12 for x in tones] if on_strong else [x + 12 for x in scale]
            m = int(rng.choice(pool)) + (12 if rng.random() < 0.25 else 0)
            put(INSTR[cfg["lead"]](mf(m), beat * cfg.get("note_len", 1.2)), t0 + step * beat / 2 + (cfg.get("swing", 0) if step % 2 else 0), cfg["lead_g"])
        # rhythm
        for pos in cfg.get("kicks", []): put(kick(), t0 + pos * beat, 0.9)
        for k in range(8 if cfg.get("hats") else 0):
            if rng.random() < cfg.get("hat_p", 0.8): put(hat(rng), t0 + k * beat / 2, 0.12)
        for k in range(8 if cfg.get("sleigh") else 0): put(shaker(rng), t0 + k * beat / 2, 0.10)
    # reverb
    n = int(cfg.get("reverb", 1.4) * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 3.2); ir[0] = 0
    wet = fftconvolve(buf, ir)[: len(buf)]
    buf = buf + cfg.get("wet", 0.18) * wet / (np.abs(wet).max() + 1e-9) * np.abs(buf).max()
    # fold tail onto the start so the loop has no seam
    L = int(total * SR); out = buf[:L].copy(); tail = buf[L:]; out[: len(tail)] += tail[: L]
    out -= out.mean()
    return out / (np.abs(out).max() + 1e-9) * 0.85

C, A, F, G, D, E = 60, 57, 53, 55, 62, 64
TRACKS = {
  "christmas-instrumental": dict(seed=1, bpm=112, bars=16, prog=[(C,"M"),(A,"m"),(F,"M"),(G,"M")], scale=MAJ_SC, lead="bell", harmony="piano", harm_g=.55, bass_g=.5, bass_pos=(0,2), lead_g=.7, density=.7, sleigh=True, reverb=1.6, wet=.22),
  "afrobeat-instrumental": dict(seed=2, bpm=104, bars=16, prog=[(A,"m"),(F,"M"),(C,"M"),(G,"M")], scale=PENT, lead="pluck", harmony="pluck", harm_g=.35, bass_g=.7, bass_pos=(0,1.5,2.5,3.25), lead_g=.8, density=.65, note_len=.5, kicks=(0,1.5,2.5), hats=True, swing=.03, reverb=.7, wet=.1),
  "soft-piano": dict(seed=3, bpm=72, bars=12, prog=[(C,"M"),(A,"m"),(F,"M"),(G,"M")], scale=PENT, lead="piano", harmony="piano", harm_g=.5, bass_g=.4, bass_pos=(0,), lead_g=.55, density=.4, note_len=2.2, reverb=2.0, wet=.3),
  "festive-orchestra": dict(seed=4, bpm=96, bars=16, prog=[(C,"M"),(F,"M"),(G,"M"),(C,"M")], scale=MAJ_SC, lead="brass", harmony="pad", harm_g=.9, harm_oct=0, bass_g=.6, bass_pos=(0,2), lead_g=.45, density=.5, note_len=1.6, kicks=(0,), reverb=2.2, wet=.3),
  "calm-emotional": dict(seed=5, bpm=60, bars=12, prog=[(A,"m"),(F,"M"),(C,"M"),(E-12+12,"m")], scale=MIN_SC, lead="piano", harmony="pad", harm_g=.9, bass_g=.35, bass_pos=(0,), lead_g=.45, density=.3, note_len=3, reverb=2.6, wet=.35),
}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, cfg in TRACKS.items():
        sig = render(cfg)
        with tempfile.TemporaryDirectory() as d:
            wav = os.path.join(d, "t.wav"); wavfile.write(wav, SR, (sig * 32767).astype(np.int16))
            dest = os.path.join(OUT, f"{name}.mp3")
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "80k", "-ac", "1", dest], check=True)
        print(f"wrote {name}.mp3  {len(sig)/SR:.1f}s  {os.path.getsize(dest)//1024} KB")
