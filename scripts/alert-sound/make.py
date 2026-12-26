"""Makes public/sounds/usha-alert.wav, the "new appointment" tune (needs numpy).

A bright bell plays a falling and rising five-note call twice, the second time
ending on the high note. The notes sit between 1 and 3 kHz, where phone speakers are loudest.
The file peaks at half of full scale, so the panel's 200% volume is exactly
full scale: as loud as a file can be without distortion.
"""
import wave
import numpy as np

RATE = 22050
NOTE = {"D6": 1174.7, "F#6": 1480.0, "A6": 1760.0, "B6": 1975.5, "D7": 2349.3, "F#7": 2960.0}
CALL = [("D7", 0.00), ("A6", 0.15), ("F#6", 0.30), ("A6", 0.45), ("B6", 0.64)]
ANSWER = [("D7", 1.20), ("A6", 1.35), ("B6", 1.50), ("D7", 1.65), ("F#7", 1.84)]


def bell(freq, length):
    t = np.arange(int(length * RATE)) / RATE
    # partials of a small metal bell: (ratio, loudness, how fast it fades)
    tone = sum(a * np.sin(2 * np.pi * freq * r * t) * np.exp(-t * d)
               for r, a, d in [(0.5, 0.35, 3.5), (1, 1.0, 4.5), (2.0, 0.45, 7), (2.76, 0.30, 11), (4.07, 0.12, 18)]
               if freq * r < RATE / 2)
    return tone * np.minimum(t / 0.004, 1)


out = np.zeros(int(3.1 * RATE))
for name, at in CALL + ANSWER:
    last = name == "F#7" or at == 0.64
    note = bell(NOTE[name], 1.3 if last else 0.7) * (1.0 if last else 0.85)
    i = int(at * RATE)
    out[i:i + len(note)] += note[:len(out) - i]

out = np.tanh(1.6 * out / np.abs(out).max())  # evens out the peaks: sounds louder at the same peak
out *= np.minimum(np.arange(len(out))[::-1] / (0.08 * RATE), 1)
out *= 0.5 / np.abs(out).max()
with wave.open("public/sounds/usha-alert.wav", "wb") as f:
    f.setnchannels(1); f.setsampwidth(2); f.setframerate(RATE)
    f.writeframes((out * 32767).astype("<i2").tobytes())
print("seconds", len(out) / RATE, "peak", np.abs(out).max(), "loudness (rms, first 2.5 s)", round(float(np.sqrt((out[:int(2.5 * RATE)] ** 2).mean())), 3))
