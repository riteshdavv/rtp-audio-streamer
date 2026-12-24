# rtp-audio-streamer

A C11/POSIX RTP-over-UDP audio streamer and receiver that streams 8 kHz, 16-bit mono PCM WAV audio in 20 ms frames (`L16`, dynamic payload type 96), paces transmission against `CLOCK_MONOTONIC` without cumulative drift, reorders out-of-order packets in a 256-slot jitter buffer, conceals losses with silence, and reports RFC 3550 packet loss and interarrival jitter statistics.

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
|                                                               |
|          L16 Payload: 160 samples x 2 bytes = 320 B           |
|              (big-endian / network byte order)                |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
```

- **Header (12 bytes):** Packed and parsed byte-by-byte (no struct casting or bitfields). `M=1` marks the final packet of the stream.
- **Payload (320 bytes):** 20 ms frame (160 samples at 8000 Hz), converted from little-endian WAV PCM to big-endian L16 on send and back on receive.

## Build and Run (4 Commands)

```bash
make all
python3 scripts/gen_tone.py --out tone.wav --duration 10
./receiver --port 5004 --out out.wav --delay-ms 80 --stats-interval 1 &
./sender --file tone.wav --dest 127.0.0.1:5004
```

## Design

### Playout Clock & Jitter Buffer

```text
Arrival:   pkt 0 (t0)   pkt 2        pkt 1 (reordered)
              |            |            |
              v            v            v
          +-----------------------------------+
          | 256-slot ring buffer (ext_seq&255)|
          +-----------------------------------+
              |
              +--- wait initial --delay-ms (e.g. 80 ms) ---> playout_start
                                                                |
Ticks (every 20 ms):                                         tick 0  tick 1  tick 2 ...
                                                            (pop 0) (pop 1) (pop 2)
```

- **256-slot ring buffer (`5.12 s` at 20 ms/frame):** Power-of-2 size enables fast bitmask indexing (`ext_seq & 255`) while absorbing bursty reordering without overflow (`ext_seq >= next_play_seq + 256`).
- **Wraparound & outliers:** 16-bit sequence numbers map to 64-bit `ext_seq` via signed 16-bit delta (`(int16_t)(seq - max_seq)`), handling `65535 -> 0` wrap and cross-boundary reordering; jumps `> 3000` forward or `< -100` backward are rejected as `bad_seq` per RFC 3550 Appendix A.1.
- **Delay vs. late-drop tradeoff:** Increasing `--delay-ms` gives reordered/jittered packets more time to arrive before their playout tick (fewer `late` drops and `concealed` silence frames) at the cost of higher end-to-end latency.

## Measured Results

Tested under both Linux `tc netem` (`Ubuntu 24.04`, `gcc 13.3.0`) and a seeded UDP impairment proxy (`scripts/impair_proxy.py` on macOS). See [docs/results.md](docs/results.md) for full raw outputs.

| Scenario | Configuration | Expected | Received | Lost | Jitter (ms) | Late | Reordered | Concealed |
|---|---|---|---|---|---|---|---|---|
| Linux `tc netem` (60 s) | `delay 20ms 10ms loss 5% reorder 25% 50%`, `--delay-ms 120` | 3000 | 2840 | 160 (5.33%) | 9.594 | 0 | 55 | 160 |
| E1: Clean loopback | 5 s (250 pkts), `--delay-ms 80` | 250 | 250 | 0 | 2.025 | 0 | 0 | 0 |
| E2: Reordering (proxy) | `delay=20ms`, `jitter=10ms`, `reorder=0.25`, `--delay-ms 120` | 250 | 250 | 0 | 23.008 | 0 | 55 | 0 |
| E3: 5% loss (proxy, 60 s) | 3000 pkts, `loss=0.05`, `seed=42`, `--delay-ms 80` | 3000 | 2870 | 130 (4.33%) | 1.341 | 0 | 0 | 130 |
| E4: Tight delay (proxy) | `delay=20ms`, `jitter=18ms`, `reorder=0.15`, `--delay-ms 10` | 250 | 250 | 0 | 25.376 | 138 | 59 | 138 |
| E5: Seq/TS wrap | `--start-seq 65500 --start-ts 4294960000` | 250 | 250 | 0 | 2.041 | 0 | 0 | 0 |
| E6: Malformed pkts | 4 invalid datagrams + 25 valid pkts | 25 | 25 | 0 | 1.601 | 0 | 0 | 0 (`malformed=4`) |

## Testing

```bash
make test                # Unit tests: RTP header/wrap, WAV chunks, RFC 3550 stats, jitter buffer
make asan                # AddressSanitizer + UndefinedBehaviorSanitizer unit tests
make demo                # 5 s demo through the seeded UDP impairment proxy
bash scripts/run_e2e.sh  # Full E1-E6 end-to-end suite via the seeded UDP impairment proxy
./scripts/netem_on.sh    # Linux only: enable tc netem on lo (always run netem_off.sh afterwards)
./scripts/netem_off.sh   # Linux only: remove tc netem from lo
```

## Limitations & Next Steps

**Limitations (intentional non-goals):**
- No RTCP Sender/Receiver Reports or feedback loop.
- No packet retransmission (NACK/FEC) or SRTP encryption.
- Raw 16-bit mono 8000 Hz PCM (`L16`) only; no compressed codecs (Opus/G.711).
- Single SSRC stream at a time; no live audio device playback or congestion control.

**Next steps:**
- Add RTCP Receiver Reports to feed loss/jitter back to the sender.
- Implement adaptive jitter buffer delay based on measured `J` instead of a fixed `--delay-ms`.
