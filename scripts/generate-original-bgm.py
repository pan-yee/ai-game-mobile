"""Compose and encode the original 60-second lobby score with Python and FFmpeg."""
from array import array
from math import cos, exp, pi, sin, sqrt
from pathlib import Path
from random import Random
import struct
import subprocess
from tempfile import TemporaryDirectory
import wave

RATE = 44100
FRAMES = RATE * 60
TAU = 2 * pi
BEAT = .625
NOTES = (0, 3, 5, 7, 10)
ROOT = Path(__file__).resolve().parents[1]

# Each phrase has its own low pedal progression and flute call/answer.
PEDALS = ((0, 3, 2, 4, 1, 0), (1, 4, 3, 2, 4, 3),
          (2, 0, 3, 4, 2, 1), (4, 3, 1, 2, 4, 0))
MELODIES = (
    ((1, 2, 1.4), (2.5, 3, .8), (3.5, 4, 2.2), (7, 3, 1.3), (9, 2, 1.1),
     (11, 1, 2), (15, 2, .85), (16, 4, 1.6), (19, 3, 1.2), (21, 0, 2.2)),
    ((.5, 4, 1.5), (2.2, 5, .7), (3.2, 6, 2.1), (6, 4, 1.6), (9, 3, 1.1),
     (11, 5, 2.2), (15, 3, 1.2), (17, 2, .9), (18, 1, 1.5), (21, 3, 2.25)),
    ((1, 0, 2.35), (4, 1, 1.25), (5.5, 2, 2), (9, 5, 1.4), (11, 4, 1.2),
     (13, 3, 1.5), (16, 2, 2.3), (20, 1, 1.65)),
    ((.75, 5, 1.5), (3, 4, 1.5), (5.4, 3, 1.4), (8, 6, 2),
     (11, 5, .8), (12, 4, 1.6), (15, 3, 1.4), (17, 2, 1.4), (19, 1, 1.2), (21, 0, 2.6)),
)


def pitch(degree, octave):
    return 440 * 2 ** ((50 + 12 * octave + 12 * (degree // 5) + NOTES[degree % 5] - 69) / 12)


def voice(kind, hz, duration, rng):
    phases = [rng.random() * TAU for _ in range(6)]
    for frame in range(round(duration * RATE)):
        t = frame / RATE
        end = min(1., (duration - t) * (7 if kind == 'flute' else 24))
        if kind == 'drum':
            p = TAU * hz * (t + .035 * (1 - exp(-25 * t)))
            sample = min(1., t * 450) * (
                .88 * sin(p) * exp(-6 * t) + .22 * sin(p * 1.56) * exp(-15 * t)
                + .16 * rng.uniform(-1, 1) * exp(-65 * t))
        elif kind == 'pluck':
            p = TAU * hz * t
            sample = min(1., t * 250) * sum(
                sin(p * harmonic * (1 + .00023 * harmonic ** 2) + phase)
                * exp(-(1.75 + harmonic * .76) * t) / harmonic ** 1.12
                for harmonic, phase in enumerate(phases, 1))
        elif kind == 'bell':
            p = TAU * hz * t
            sample = min(1., t * 280) * (
                .73 * sin(p) * exp(-1.05 * t) + .46 * sin(2.38 * p) * exp(-2.4 * t)
                + .19 * sin(3.69 * p) * exp(-3.6 * t) + .10 * sin(5.21 * p) * exp(-6 * t))
        else:
            attack = min(1., t * 11)
            p = TAU * hz * (t - .0009 * (1 - exp(-24 * t))) + .39 * attack * sin(TAU * 5.1 * t)
            breath = rng.uniform(-1, 1) * (.046 + .083 * exp(-10 * t))
            sample = attack * (sin(p) + .26 * sin(2 * p + .2) + .12 * sin(3 * p) + breath)
            sample *= .80 + .20 * sin(pi * t / duration)
        yield sample * end


def render():
    rng = Random(450221)
    left = array('d', [0]) * FRAMES
    right = array('d', [0]) * FRAMES

    def add(kind, beat, hz, duration, level, pan):
        start = round((beat * BEAT + .045) * RATE)
        direct_left = level * sqrt((1 - pan) / 2)
        direct_right = level * sqrt((1 + pan) / 2)
        delays = (round(.089 * RATE), round(.137 * RATE))
        # Overlap instrument releases and cross-channel room reflections at the loop seam.
        for i, sample in enumerate(voice(kind, hz, duration, rng), start):
            left[i % FRAMES] += sample * direct_left
            right[i % FRAMES] += sample * direct_right
            left[(i + delays[0]) % FRAMES] += sample * direct_right * .17
            right[(i + delays[1]) % FRAMES] += sample * direct_left * .14

    for phrase, (pedals, melody) in enumerate(zip(PEDALS, MELODIES)):
        start = phrase * 24
        add('bell', start, pitch(pedals[0], -1), 3.8, .29, -.16)
        add('bell', start + 12, pitch(pedals[3], -1), 3.3, .14, .25)
        for bar, pedal in enumerate(pedals):
            beat = start + bar * 4
            add('drum', beat, 48, .98, .47, -.06)
            add('drum', beat + 2, 51, .84, .33, .06)
            for offset, hz, gain, pan in ((1.5, 76, .16, -.28), (3.25, 88, .18, .30)):
                add('drum', beat + offset, hz + bar % 3 * 5, .65, gain, pan)
            if bar % 2 or phrase == 2:
                add('drum', beat + 3.65, 104, .47, .12, -.22)
            pattern = (0, 2, 4, 5, 2, 4) if bar % 2 == 0 else (0, 4, 3, 7, 5, 2)
            for i, degree in enumerate(pattern):
                add('pluck', beat + (0, .53, 1., 1.77, 2.5, 3.1)[i], pitch(pedal + degree, 0),
                    1.55, (.20 if i == 0 else .115) * (.87 + .24 * rng.random()), -.56 + i * .21)
            add('pluck', beat + .04, pitch(pedal, -1), 2.1, .22, -.24)
        for beat, degree, beats in melody:
            pan = -.24 if beat < 12 else .27
            add('flute', start + beat, pitch(degree, 1), beats * BEAT, .24, pan)
            if phrase in (1, 3) and beats > 1.5:
                add('flute', start + beat + .13, pitch(degree, 0), beats * BEAT * .9, .066, -pan)

    # Taper the last 40 ms into the first 40 ms of the periodic overlap.
    # Both sides converge to the same level and slope at the splice.
    fade = round(.04 * RATE)
    for channel in (left, right):
        seam = (channel[-1] + channel[0]) / 2
        for i in range(fade):
            weight = .5 - .5 * cos(pi * i / fade)
            channel[i] = seam * (1 - weight) + channel[i] * weight
            channel[-1 - i] = seam * (1 - weight) + channel[-1 - i] * weight
    return left, right


def main():
    left, right = render()
    peak = max(max(left), -min(left), max(right), -min(right))
    gain = 32767 * 10 ** (-1.5 / 20) / peak
    with TemporaryDirectory(prefix='zhanguo-bgm-') as work:
        source = Path(work) / 'score.wav'
        with wave.open(str(source), 'wb') as pcm:
            pcm.setparams((2, 2, RATE, FRAMES, 'NONE', ''))
            for start in range(0, FRAMES, RATE):
                pcm.writeframes(b''.join(struct.pack('<hh', round(l * gain), round(r * gain))
                                         for l, r in zip(left[start:start + RATE], right[start:start + RATE])))
        output = ROOT / 'public/assets/bgm-warring-states.mp3'
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source),
                        '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '64k',
                        '-write_xing', '1', '-id3v2_version', '0', '-flags:a', '+bitexact',
                        str(output)], check=True)
        print('{} {} bytes'.format(output.name, output.stat().st_size))


if __name__ == '__main__':
    main()
