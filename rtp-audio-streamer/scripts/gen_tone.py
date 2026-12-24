#!/usr/bin/env python3
"""Generate a 16-bit mono 8000 Hz PCM WAV sine wave for testing."""

import argparse
import math
import struct
import wave


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate 8 kHz 16-bit mono PCM WAV tone.")
    parser.add_argument("--out", required=True, help="Output WAV path")
    parser.add_argument("--duration", type=float, default=60.0, help="Duration in seconds (default: 60)")
    parser.add_argument("--freq", type=float, default=440.0, help="Tone frequency in Hz (default: 440)")
    parser.add_argument("--amp", type=float, default=0.5, help="Amplitude 0.0..1.0 (default: 0.5)")
    args = parser.parse_args()

    sample_rate = 8000
    num_samples = int(round(args.duration * sample_rate))
    max_val = int(32767 * max(0.0, min(1.0, args.amp)))

    with wave.open(args.out, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(num_samples):
            sample = int(round(max_val * math.sin(2.0 * math.pi * args.freq * i / sample_rate)))
            frames.extend(struct.pack("<h", sample))
        wf.writeframes(bytes(frames))


if __name__ == "__main__":
    main()
