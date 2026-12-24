# rtp-audio-streamer

A C11/POSIX RTP-over-UDP audio streamer and receiver that streams 8 kHz, 16-bit mono PCM WAV audio in 20 ms big-endian `L16` frames (`PT=96`), paces transmission against `CLOCK_MONOTONIC` without cumulative drift, reorders packets in a 256-slot jitter buffer, conceals losses with silence, and reports RFC 3550 packet loss and interarrival jitter statistics.

This repository also includes an interactive Next.js showcase (`showcase/`) with a live RTP packet inspector, a 256-slot jitter buffer simulator, and recorded benchmarks.

## Repository Structure

| Directory | Description |
|---|---|
| [`rtp-audio-streamer/`](./rtp-audio-streamer) | C11/POSIX sender & receiver, unit tests, ASan/UBSan targets, `tc netem` & proxy scripts, and [measured results](./rtp-audio-streamer/docs/results.md). See [`rtp-audio-streamer/README.md`](./rtp-audio-streamer/README.md) for full design details. |
| [`showcase/`](./showcase) | Interactive Next.js (TypeScript + Tailwind CSS) showcase app with a byte-by-byte RTP header inspector, jitter buffer simulator, and benchmark dashboard. |

## Quickstart (C11 Streamer)

```bash
cd rtp-audio-streamer
make all
make test
make asan

python3 scripts/gen_tone.py --out tone.wav --duration 10
./receiver --port 5004 --out out.wav --delay-ms 80 --stats-interval 1 &
./sender --file tone.wav --dest 127.0.0.1:5004
```

## Quickstart (Interactive Showcase)

```bash
cd showcase
npm install
npm run dev
```

## Measured Highlights

- **Linux `tc netem` (Ubuntu 24.04, `gcc 13.3.0`, 60 s = 3,000 packets):** `delay 20ms 10ms loss 5% reorder 25% 50%` with `--delay-ms 120` → `5.33%` measured loss (`160/3000` concealed), `55/55` reordered packets recovered (`0` late), `9.594 ms` jitter, `59.983 s` pacing, exact output WAV length (`960,044` bytes).
- **Wireshark Verified:** Decoded loopback stream as RTP (`V=2`, `PT=96`, incrementing `seq`/`ts`, `SSRC`, `M=1` on final packet).
- **Sanitizers:** Zero compiler warnings (`-std=c11 -Wall -Wextra -Wpedantic`) and zero ASan/UBSan reports on both Linux and macOS.

## License

MIT License — see [`rtp-audio-streamer/LICENSE`](./rtp-audio-streamer/LICENSE).
