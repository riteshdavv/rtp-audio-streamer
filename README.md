# rtp-audio-streamer

A C11/POSIX RTP-over-UDP audio streamer and receiver that streams 8 kHz, 16-bit mono PCM WAV audio in 20 ms big-endian `L16` frames (`PT=96`), paces transmission against `CLOCK_MONOTONIC` without cumulative drift, reorders packets in a 256-slot jitter buffer, conceals losses with silence, and reports RFC 3550 packet loss and interarrival jitter statistics.

This repository also includes an interactive Next.js showcase (`showcase/`) with a live RTP packet inspector, a 256-slot jitter buffer simulator, and recorded benchmarks.

## Architecture

```text
  in.wav                                                                      out.wav
    |                                                                            ^
    v                                                                            |
+---------------------------------------+     UDP :5004     +---------------------------------------+
| ./sender                              | ----------------> | ./receiver                            |
|  - wav.c: chunk-walking RIFF reader   |  (tc netem /      |  - rtp.c: validate & ext_seq tracker  |
|  - rtp.c: byte-by-byte pack + L16 swap|   impair_proxy)   |  - stats.c: RFC 3550 loss & jitter    |
|  - time_util.c: CLOCK_MONOTONIC pacer |                   |  - jitter.c: 256-slot ring + poll()   |
+---------------------------------------+                   +---------------------------------------+
```

## Packet Format (332 bytes/packet)

```text
 0                   1                   2                   3
 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|V=2|P|X|  CC=0 |M|    PT=96    |        Sequence Number        |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                           Timestamp                           |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                             SSRC                              |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|          L16 Payload: 160 samples x 2 bytes = 320 B           |
|              (big-endian / network byte order)                |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
```

- **Header (12 bytes):** `V=2`, dynamic `PT=96` (`L16/8000/1`), `M=1` on the final packet, 16-bit sequence number, 8 kHz timestamp (`+160` per 20 ms frame), and 32-bit `SSRC`.
- **Payload (320 bytes):** 160 little-endian WAV samples converted to big-endian `L16` on send and swapped back on receive.

## Key Engineering Decisions

- **Byte-by-byte header packing (`src/rtp.c`):** Avoids struct casting and C bitfields, which are non-portable due to padding, alignment, and compiler-dependent bitfield ordering.
- **Drift-free pacing (`src/time_util.c`, `src/sender.c`):** Advances an absolute `CLOCK_MONOTONIC` deadline (`next += 20 ms`) via `clock_nanosleep(TIMER_ABSTIME)` on Linux (and a monotonic loop on macOS), achieving `59.983 s` over `3,000` packets.
- **Wraparound-safe sequence tracking (`src/rtp.c`):** Maps 16-bit `seq` to 64-bit `ext_seq` via signed delta `(int16_t)(seq - max_seq)` so `65535 -> 0` wrap and cross-boundary reordering work without double-counting cycles, rejecting `> 3000` forward or `> 100` backward jumps per RFC 3550 Appendix A.1.
- **Chunk-walking WAV I/O (`src/wav.c`):** Walks RIFF chunks by ID and size (including odd-byte padding) to locate `fmt ` and `data` instead of assuming a fixed 44-byte header.

## Measured Results

All numbers come from recorded runs in [`rtp-audio-streamer/docs/results.md`](./rtp-audio-streamer/docs/results.md):

| Scenario | Configuration | Expected | Received | Lost | Jitter (ms) | Late | Reordered | Concealed |
|---|---|---|---|---|---|---|---|---|
| Linux `tc netem` (60 s) | `delay 20ms 10ms loss 5% reorder 25% 50%`, `--delay-ms 120` | 3000 | 2840 | 160 (5.33%) | 9.594 | 0 | 55 | 160 |
| E1: Clean loopback | 5 s (250 pkts), `--delay-ms 80` | 250 | 250 | 0 | 2.025 | 0 | 0 | 0 |
| E2: Reordering (proxy) | `delay=20ms`, `jitter=10ms`, `reorder=0.25`, `--delay-ms 120` | 250 | 250 | 0 | 23.008 | 0 | 55 | 0 |
| E4: Tight delay (proxy) | `delay=20ms`, `jitter=18ms`, `reorder=0.15`, `--delay-ms 10` | 250 | 250 | 0 | 25.376 | 138 | 59 | 138 |

- **Wireshark Verified:** Decoded loopback stream as RTP (`V=2`, `PT=96`, incrementing `seq`/`ts`, `SSRC`, `M=1` on final packet).
- **Sanitizers:** Zero compiler warnings (`-std=c11 -Wall -Wextra -Wpedantic`) and zero ASan/UBSan reports on both Linux (`Ubuntu 24.04`, `gcc 13.3.0`) and macOS (`Apple clang 17.0.0`).

## Repository Structure

| Directory | Description |
|---|---|
| [`rtp-audio-streamer/`](./rtp-audio-streamer) | C11/POSIX sender & receiver, unit tests, ASan/UBSan targets, `tc netem` & proxy scripts, and [measured results](./rtp-audio-streamer/docs/results.md). |
| [`showcase/`](./showcase) | Interactive Next.js (TypeScript + Tailwind CSS) showcase app with a byte-by-byte RTP header inspector, jitter buffer simulator, and benchmark dashboard. |

## Quickstart

### C11 Streamer

```bash
cd rtp-audio-streamer
make all
make test
make asan

python3 scripts/gen_tone.py --out tone.wav --duration 10
./receiver --port 5004 --out out.wav --delay-ms 80 --stats-interval 1 &
./sender --file tone.wav --dest 127.0.0.1:5004
```

### Interactive Showcase

```bash
cd showcase
npm install
npm run dev
```

## Intentional Non-Goals

- No RTCP Sender/Receiver Reports or feedback loop
- No NACK/FEC packet retransmission or SRTP encryption
- Raw 8 kHz 16-bit mono PCM (`L16`) only (no Opus/G.711)
- Single SSRC stream; no live audio device playback or congestion control

## License

MIT License (see [`rtp-audio-streamer/LICENSE`](./rtp-audio-streamer/LICENSE)).
