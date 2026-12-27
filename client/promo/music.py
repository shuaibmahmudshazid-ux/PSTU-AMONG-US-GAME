"""Writes the promo's music and sounds, everything calculated here: no samples, so no copyright. Usage: python music.py out.wav"""
import sys, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
R, LEN = 48000, 58.0
N = int(R * LEN); rng = np.random.default_rng(7)
dry, wet, duck = np.zeros((N, 2)), np.zeros((N, 2)), np.ones(N)
T = lambda d: np.arange(int(d * R)) / R
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
def flt(x, f, kind='low', o=2): return sosfilt(butter(o, np.array(f) / (R / 2), kind, output='sos'), x)
def put(x, t, g=1.0, pan=0.0, rev=0.0, bus=None):
    i = int(t * R); x = x[:max(0, N - i)]
    if not len(x): return
    s = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * g * 1.414 if x.ndim == 1 else x * g
    (dry if bus is None else bus)[i:i + len(s)] += s
    if rev: wet[i:i + len(s)] += s * rev
noise = lambda d: rng.standard_normal(int(d * R))
def env(d, a, r): t = T(d); return np.minimum(1, t / a) * np.minimum(1, (d - t) / r)
def saw(f, d, det=0.006, n=5):
    t = T(d); return sum(2 * (((f * (1 + det * (k - n // 2) / n * 2)) * t + rng.random()) % 1) - 1 for k in range(n)) / n
music = np.zeros((N, 2))  # everything that ducks under the kick

# ---- instruments
def kick(t, g=0.9):
    x = T(0.42); put(np.tanh(2.2 * np.sin(2 * np.pi * (46 * x + 9.5 * (1 - np.exp(-x * 26)))) * np.exp(-x * 8.5)) + 0.25 * noise(0.42) * np.exp(-x * 300), t, g)
    i = int(t * R); m = min(N, i + int(0.3 * R)); duck[i:m] = np.minimum(duck[i:m], 0.3 + 0.7 * (np.arange(m - i) / (0.3 * R)) ** 0.8)
def clap(t, g=0.5):
    x = T(0.3); e = sum(np.where(x > o, np.exp(-(x - o) * (90 if o < 0.02 else 17)), 0) for o in (0, 0.011, 0.022)); put(flt(noise(0.3), [900, 7500], 'band') * e, t, g, 0, 0.3)
def hat(t, g=0.12, d=0.05, pan=0.2): put(flt(noise(d * 4), 7500, 'high') * np.exp(-T(d * 4) / d), t, g, pan)
def boom(t, g=1.0, d=2.6):
    x = T(d); put(np.tanh(1.8 * np.sin(2 * np.pi * (31 * x + 7 * (1 - np.exp(-x * 7)))) * np.exp(-x * 1.7)) + flt(noise(d), 1500) * np.exp(-x * 5) * 0.9, t, g, 0, 0.35)
def crash(t, g=0.25): put(flt(noise(2.4), 4200, 'high') * np.exp(-T(2.4) * 2.2), t, g, -0.2, 0.4)
def riser(t0, t1, g=0.3):
    d = t1 - t0; x = T(d) / d; n = noise(d); y = np.zeros_like(n)
    for a, b, lo in ((0, .4, 500), (.3, .75, 1500), (.6, 1.01, 4000)): y += flt(n, [lo, lo * 2.6], 'band') * np.clip(1 - abs((x - (a + b) / 2) / ((b - a) / 1.7)), 0, 1)
    put((y + 0.35 * np.sin(2 * np.pi * np.cumsum(180 * 2 ** (x * 2.2)) / R)) * x ** 2.2, t0, g, 0, 0.25)
def whoosh(t, g=0.3, d=0.5): x = T(d) / d; put(flt(noise(d), [500, 5200], 'band') * np.sin(np.pi * x) ** 3, t - d * 0.6, g, 0, 0.3)
def pluck(n, t, g=0.2, pan=0.0, d=1.1, b=2600): # soft plucked string
    x = T(d); f = hz(n); y = sum(np.sin(2 * np.pi * f * k * x * (1 + 0.0004 * k * k)) * np.exp(-x * (2.8 + k * 2.4)) / k for k in range(1, 9) if f * k < b * 4); put(y * np.minimum(1, x / 0.003), t, g, pan, 0.5, music)
def pad(notes, t, d, g=0.1, cut=1400, a=0.5, r=0.7):
    for n in notes:
        for p in (-0.6, 0.6): put(flt(saw(hz(n), d), cut) * env(d, a, r), t, g / 2, p, 0.5, music)
def bass(n, t, d, g=0.4, cut=520): x = T(d); put(np.tanh(1.6 * (flt(saw(hz(n), d, 0.003, 3), cut) + 0.8 * np.sin(2 * np.pi * hz(n) * x))) * env(d, 0.005, 0.04), t, g, 0, 0, music)
def stab(notes, t, d=0.4, g=0.2, cut=3200):
    for n in notes:
        for p in (-0.5, 0.5): put(flt(saw(hz(n), d, 0.01), cut) * np.exp(-T(d) * 6) * env(d, 0.004, 0.05), t, g / 2, p, 0.45, music)
def tone(f, t, d, g, k=8, pan=0, rev=.2): x = T(d); put(np.sin(2 * np.pi * f * x) * np.exp(-x * k) * np.minimum(1, x / .002), t, g, pan, rev)
def heart(t, g=0.8):
    for o, a in ((0, 1), (0.24, 0.7)): x = T(0.3); put(np.sin(2 * np.pi * (48 * x + 2 * (1 - np.exp(-x * 30)))) * np.exp(-x * 13), t + o, g * a, 0, 0.15)
def drone(t, d, n=38, g=0.22):
    x = T(d); y = flt(saw(hz(n), d, 0.012), 260) + 0.5 * flt(saw(hz(n + 1), d, 0.01), 420) * (0.5 + 0.5 * np.sin(x * 2.1)); put(y * env(d, 0.25, 0.15), t, g, 0, 0.4)
def choir(notes, t, d, g=0.1, a=0.4): # voices without words
    for n in notes:
        x = T(d); f = hz(n) * (1 + 0.005 * np.sin(2 * np.pi * 5.1 * x + n)); p = (np.cumsum(f) / R) % 1; s = 2 * p - 1
        y = flt(s, [600, 900], 'band') + 0.7 * flt(s, [1000, 1350], 'band') + 0.2 * flt(s, [2500, 3100], 'band'); put(y * env(d, a, 0.5), t, g, (n % 5 - 2) / 3, 0.9, music)

DM, BB, F, C = [50, 57, 62, 65], [46, 58, 62, 65], [53, 57, 60, 65], [48, 55, 60, 64]
ROOT = {id(DM): 38, id(BB): 34, id(F): 41, id(C): 36}

# ---- 0-8 the campus we know: warm, birds
pad(F, 0, 2.2, .1, 900, 1.4); pad(C, 2, 2.2, .1, 1000); pad(BB, 4, 2.2, .11, 1200); pad(F, 6, 2.0, .11, 1300, .4, .1)
for bar, notes in enumerate(([77, 72, 69, 72], [76, 72, 67, 72], [74, 70, 65, 70], [77, 72, 69, 65])):
    for i in range(8):
        if bar or i > 1: pluck(notes[i % 4] + (12 if i == 5 else 0), bar * 2 + i * .25, .15 if i % 4 else .22, .4 * (-1) ** i)
for i, n in ((0, 81), (1.5, 79), (2, 76), (4, 77), (5.5, 74), (6, 72)): pluck(n, i + .01, .2, 0, 1.8)
for t in (.7, 1.0, 2.9, 3.05, 3.2, 5.1, 5.25): # birds
    x = T(.11); put(np.sin(2 * np.pi * (3300 + rng.random() * 900 + 700 * np.sin(x * 55)) * x) * np.sin(np.pi * x / .11), t, .035, rng.uniform(-.8, .8), 1)
# ---- 8-12 something is wrong
boom(8, .8, 2); drone(8, 3.78, 38, .3)
for t in (8.0, 9.0, 10.0, 10.75): heart(t)
for n in (74, 75): x = T(2.7); put(np.sin(2 * np.pi * hz(n) * x) * (x / 2.7) ** 1.5 * env(2.7, .3, .02), 9.05, .07, (n - 74.5), .7)
riser(9.6, 11.0, .22); stab([50, 51, 56, 62, 63], 11, 1.0, .5, 5000); boom(11, .7, .78); whoosh(12, .5, .35)
# ---- beats
def groove(t0, bars, chords, full=True, lead=True):
    for b in range(bars):
        c = chords[b % len(chords)]; t = t0 + b * 2; root = ROOT[id(c)]
        for i in range(4):
            kick(t + i * .5)
            if i % 2: clap(t + i * .5, .42)
        for i in range(16):
            hat(t + i * .125, .13 if i % 4 == 2 else .055, .09 if i % 4 == 2 else .03, .3 * (-1) ** i)
            if i % 4: bass(root + (12 if i % 8 == 7 else 0), t + i * .125, .115, .42, 480 + 90 * (i % 4))
            if lead: pluck(c[[0, 2, 3, 1, 2, 3, 0, 3][i % 8]] + 12 + (12 if i % 16 in (3, 11) else 0), t + i * .125, .13, .5 * (-1) ** i, .5, 3600)
        pad(c, t, 2.05, .13 if full else .07, 2300, .02, .05)
        if full:
            for i in (0, .375, .75, 1.25, 1.625): stab([n + 12 for n in c[1:]], t + i, .35, .13)
boom(12, 1.1, 2); crash(12); stab([38, 50, 57, 62, 65, 69], 12, 1.6, .55, 4500); choir([62, 65, 69], 12, 2, .3, .05); riser(13.1, 14, .22)
groove(14, 4, [DM, BB, F, C]); crash(14, .18); crash(16, .15)
for i in range(5): tone(hz(74 + [0, 3, 5, 7, 12][i]), 16.5 + i * .5, .7, .2); whoosh(16.5 + i * .5, .1, .25)
for i in range(4): tone(hz(81 + i * 2), 20.36 + i * .36, .35, .16); tone(hz(88 + i), 20.40 + i * .36, .3, .08)
# ---- 22-26 followed, killed
boom(22, .5, 1.6); drone(22, 2.5, 37, .32); riser(22.8, 24.5, .3)
for i in range(5): t = 22.05 + i * .42; x = T(.07); put(flt(noise(.07), [300, 1600], 'band') * np.exp(-x * 70), t, .55, -.4, .5); put(flt(noise(.07), [200, 900], 'band') * np.exp(-x * 60), t + .19, .5, .3, .4)
for t in (22, 22.7, 23.3, 23.8, 24.2): heart(t, .75)
x = T(.5); put(flt(noise(.5), 3000, 'high') * np.exp(-x * 14) + .5 * (np.sin(2 * np.pi * 3170 * x) + np.sin(2 * np.pi * 4720 * x)) * np.exp(-x * 9), 24.48, .32, 0, .6)
boom(24.52, 1.25, 1.5); stab([38, 44, 50, 51], 24.52, 1.1, .5, 2600)
t = T(1.2); put(np.sin(2 * np.pi * 5100 * t) * np.exp(-t * 2.2), 24.7, .03, 0, .3)
# ---- 26-30 found, button
drone(26, 3.0, 38, .25); heart(26.1, .6); boom(26.95, .8, 1.2); stab([50, 53, 56, 62, 68], 26.95, 1.0, .5, 4500)
for i in range(8): hat(28 + i * .125, .06 + i * .012, .03); bass(38, 28 + i * .125, .1, .25 + i * .03)
riser(27.9, 29, .25); x = T(.12); put(flt(noise(.12), 1800) * np.exp(-x * 50), 29, .8); boom(29, .9, 1.2)
for i in range(4): # siren
    x = T(.25); f = hz(81 if i % 2 else 76); put(np.tanh(3 * np.sin(2 * np.pi * f * x)) * env(.25, .005, .02), 29 + i * .25, .13, 0, .5)
# ---- 30-34 the clock and the votes
pad(DM, 30, 2.5, .12, 700, .1, .05); drone(30, 2.5, 38, .14)
for i in range(10): tone(2300 if i % 2 else 1700, 30 + i * .25, .06, .16, 60, .3 * (-1) ** i, .25)
for i in range(4): bass(38, 30.05 + i * .5, .35, .3); pluck([62, 65, 69, 70][i], 30 + i * .5, .2, 0, .8); tone(hz(86), 30.75 + i * .5, .25, .2, 14); tone(hz(93), 30.8 + i * .5, .2, .1, 16)
riser(31.6, 32.5, .2); boom(32.5, 1.1, 1.5); stab([46, 53, 58, 61, 65], 32.5, 1.4, .45, 2200); choir([58, 61, 65], 32.5, 1.45, .3, .05)
# ---- 34-38 voices near and far
groove(34, 2, [F, C], False)
for i in range(22): # two people babbling, one of them walking away
    t0 = 34.1 + i * .165; d = .12; x = T(d); f0 = (215 if i // 3 % 2 else 150) * (1 + .12 * np.sin(i * 2.1)); s = 2 * ((f0 * x) % 1) - 1; v = 500 + 350 * np.sin(i * 1.7) ** 2
    put((flt(s, [v * .8, v * 1.25], 'band') + .6 * flt(s, [v * 2.4, v * 3.1], 'band')) * np.sin(np.pi * x / d), t0, .3 * (1 - i / 26) ** 1.3, -.5 if i // 3 % 2 else .5, .1 + i * .02)
# ---- 38-42 whom to trust
drone(38, 3.78, 38, .24); choir([62, 65, 69], 38, 3.0, .26, .8); pad(DM, 38, 3.0, .08, 700, .6, .1)
for t in (38, 39, 39.75, 40.4): heart(t, .8)
for i, n in enumerate((74, 77, 76, 69)): pluck(n, 38.5 + i * .5, .17, 0, 2)
riser(39.6, 41, .28); stab([50, 51, 56, 62, 63], 41, .75, .5, 5000); boom(41, .8, .78); whoosh(42, .5, .35)
# ---- 42-52 everything
groove(42, 5, [DM, BB, F, C, BB]); crash(42, .3); crash(48, .22)
for i in range(6): boom(42 + i, .45, .9); whoosh(42 + i, .16, .3)
for i, n in enumerate((74, 77, 81, 79, 77, 76, 74, 72, 74, 77)): stab([n, n + 12], 42 + i, .9, .13, 5000)
choir([62, 65, 69, 74], 42, 6, .2, .1); choir([58, 62, 65, 70], 50, 2, .2, .2); riser(50.5, 52, .3)
for i in range(12): clap(51 + i * (1 / 12), .08 + i * .02)
# ---- 52-58 the end
boom(52, 1.2, 4); crash(52, .32); stab([38, 50, 57, 62, 65, 69], 52, 2.4, .55, 4500); choir([62, 65, 69, 74], 52, 5.6, .3, .05); pad(DM, 52, 5.8, .13, 1800, .02, 3)
for i, n in enumerate((81, 77, 74, 69, 74, 77, 81, 86)): pluck(n, 52.9 + i * .3, .2, .4 * (-1) ** i, 2)
heart(55.4, .7); heart(56.4, .5)

dry += music * duck[:, None]
d = 2.6; x = T(d); ir = np.stack([flt(noise(d), [250, 6500], 'band') * np.exp(-x * 3.1) for _ in 'lr'], 1); ir[:int(.012 * R)] = 0; ir /= np.sqrt((ir ** 2).sum(0))
rv = np.stack([fftconvolve(wet[:, k], ir[:, k])[:N] for k in (0, 1)], 1)
gate = np.interp(np.arange(N) / R, [0, 7.9, 8], [1.5, 1.5, 1]) # real silence before the two big hits
for t in (12.0, 42.0): i = int((t - .2) * R); gate[i:int(t * R)] = .12
mix = (dry + rv * .55) * gate[:, None]
mix = np.stack([flt(mix[:, k], 28, 'high') for k in (0, 1)], 1); mix *= np.minimum(1, (LEN - np.arange(N) / R) / 1.2)[:, None]
mix = np.tanh(mix / np.percentile(abs(mix), 99.7) * .95)
wavfile.write(sys.argv[1], R, (mix * .89 * 32767).astype(np.int16))
print('rms per 2 s, dB:', ' '.join(f'{20 * np.log10(np.sqrt((mix[i:i + 2 * R] ** 2).mean()) + 1e-9):.0f}' for i in range(0, N, 2 * R)))
