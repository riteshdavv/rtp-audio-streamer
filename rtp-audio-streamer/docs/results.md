# Measured Test Results

## Environment (macOS Proxy Run)

- **Host OS (`uname -a`):** `Darwin Riteshs-MacBook.local 24.6.0 Darwin Kernel Version 24.6.0: Mon Jul 14 11:30:34 PDT 2025; root:xnu-11417.140.69~1/RELEASE_ARM64_T8103 arm64`
- **Compiler (`cc --version`):** `Apple clang version 17.0.0 (clang-1700.0.13.5)` (`arm64-apple-darwin24.6.0`)
- **`tc netem` status:** **Completed** (see Linux `tc netem` section below; macOS runs used `scripts/impair_proxy.py`).

---

## End-to-End Suite (`bash scripts/run_e2e.sh`)

Command: `bash scripts/run_e2e.sh`

| Test | Condition | Expected | Received | Lost | Jitter (ms) | Late | Reordered | Concealed | Malformed | Result |
|---|---|---|---|---|---|---|---|---|---|---|
| E1 | Clean loopback (5s, 250 pkts) | 250 | 250 | 0 | 2.025 | 0 | 0 | 0 | 0 | PASS (`cmp` identical) |
| E2 | Reorder (`delay=20ms`, `jitter=10ms`, `reorder=0.25`, `seed=42`, `--delay-ms 120`) | 250 | 250 | 0 | 23.008 | 0 | 55 | 0 | 0 | PASS (`cmp` identical) |
| E3 | 5% loss over 60s (`loss=0.05`, `seed=42`, 3000 pkts) | 3000 | 2870 | 130 (4.33%) | 1.341 | 0 | 0 | 130 | 0 | PASS (`in=960044`, `out=960044` bytes) |
| E4 | Delay variance (`delay=20ms`, `jitter=18ms`, `reorder=0.15`, `seed=7`, `--delay-ms 10`) | 250 | 250 | 0 | 25.376 | 138 | 59 | 138 | 0 | PASS |
| E5 | Seq/TS wrap (`--start-seq 65500 --start-ts 4294960000`) | 250 | 250 | 0 | 2.041 | 0 | 0 | 0 | 0 | PASS (`cmp` identical) |
| E6 | Garbage datagrams (4 invalid + 25 valid) | 25 | 25 | 0 | 1.601 | 0 | 0 | 0 | 4 | PASS |

### Raw Output

```text
=== E1: Clean loopback (5s = 250 packets) ===
sender: packets=250 bytes=83000 duration=4.984s ssrc=0x3cf28562
receiver summary: expected=250 received=250 lost=0 loss_frac=0.0000 jitter_ms=2.025 late=0 dup=0 reordered=0 concealed=0 malformed=0 overflow=0
E1 PASS: output identical to input

=== E2: Reordering within delay window (5s = 250 packets) ===
sender: packets=250 bytes=83000 duration=4.981s ssrc=0x912be938
receiver summary: expected=250 received=250 lost=0 loss_frac=0.0000 jitter_ms=23.008 late=0 dup=0 reordered=55 concealed=0 malformed=0 overflow=0
E2 PASS: output identical despite reordering

=== E3: 5% random loss over 60s (3000 packets) ===
sender: packets=3000 bytes=996000 duration=59.982s ssrc=0xb1268bde
stats: expected=485 received=465 lost=20 loss_frac=0.0412 jitter_ms=2.208 late=0 dup=0 reordered=0 concealed=19 malformed=0 overflow=0
stats: expected=984 received=944 lost=40 loss_frac=0.0401 jitter_ms=5.526 late=0 dup=0 reordered=0 concealed=40 malformed=0 overflow=0
stats: expected=1486 received=1421 lost=65 loss_frac=0.0498 jitter_ms=1.353 late=0 dup=0 reordered=0 concealed=65 malformed=0 overflow=0
stats: expected=1984 received=1900 lost=84 loss_frac=0.0382 jitter_ms=2.028 late=0 dup=0 reordered=0 concealed=84 malformed=0 overflow=0
stats: expected=2485 received=2380 lost=105 loss_frac=0.0419 jitter_ms=1.821 late=0 dup=0 reordered=0 concealed=105 malformed=0 overflow=0
stats: expected=2985 received=2856 lost=129 loss_frac=0.0480 jitter_ms=1.881 late=0 dup=0 reordered=0 concealed=129 malformed=0 overflow=0
receiver summary: expected=3000 received=2870 lost=130 loss_frac=0.0667 jitter_ms=1.341 late=0 dup=0 reordered=0 concealed=130 malformed=0 overflow=0
E3 sizes: in=  960044 out=  960044
E3 loss: 130/3000 (4.33%)
E3 PASS

=== E4: Delay variance & late drops (5s = 250 packets) ===
sender: packets=250 bytes=83000 duration=4.981s ssrc=0x02507279
receiver summary: expected=250 received=250 lost=0 loss_frac=0.0000 jitter_ms=25.376 late=138 dup=0 reordered=59 concealed=138 malformed=0 overflow=0
E4 PASS: jitter_ms=25.376, late=138

=== E5: Sequence wraparound (--start-seq 65500, 5s = 250 packets) ===
sender: packets=250 bytes=83000 duration=4.984s ssrc=0x7eb81788
receiver summary: expected=250 received=250 lost=0 loss_frac=0.0000 jitter_ms=2.041 late=0 dup=0 reordered=0 concealed=0 malformed=0 overflow=0
E5 PASS: zero loss across 16-bit seq and 32-bit ts wraparound

=== E6: Garbage datagrams ===
sender: packets=25 bytes=8300 duration=0.482s ssrc=0x276b60b2
receiver summary: expected=25 received=25 lost=0 loss_frac=0.0000 jitter_ms=1.601 late=0 dup=0 reordered=0 concealed=0 malformed=4 overflow=0
E6 PASS: 4 malformed datagrams counted without crash
```

## Demo Run (`make demo`)

Command: `make demo` (5 s, `loss=0.05`, `delay=20ms`, `jitter=10ms`, `reorder=0.25`, `seed=42`, `--delay-ms 100`)

```text
sender: packets=250 bytes=83000 duration=4.984s ssrc=0xc10a374a
receiver summary: expected=250 received=241 lost=9 loss_frac=0.0000 jitter_ms=19.593 late=0 dup=0 reordered=50 concealed=9 malformed=0 overflow=0
```

---

## Wireshark Verification (macOS Loopback `lo0`)

- **Tool:** Wireshark (`Decode As -> RTP` on `udp.port == 5004`)
- **Command:** `./sender --file /tmp/ws_test.wav --dest 127.0.0.1:5004 --ssrc 0x12345678 --start-seq 65530 --start-ts 1000` (5 s = 250 packets)
- **Observed:** `Displayed: 250`, protocol `RTP`, `PT=DynamicRTP-Type-96`, `SSRC=0x12345678`, `Seq` incrementing by `1` across `65535 -> 0` wrap to `243`, `Timestamp` incrementing by `160` (`... 40680, 40840`), `Mark` set on the final packet (`Seq=243`), 332-byte RTP payload (`364` bytes on `lo0` wire).

---

## Linux Environment (`ubuntu:24.04` Docker with `--cap-add=NET_ADMIN`)

- **Host OS (`uname -a`):** `Linux 693c574ae6c5 7.0.14-linuxkit #1 SMP PREEMPT Fri Oct 30 13:45:20 UTC 2026 aarch64 aarch64 aarch64 GNU/Linux`
- **Compiler (`cc --version`):** `cc (Ubuntu 13.3.0-6ubuntu2~24.04.2) 13.3.0`
- **Build, Unit Tests & Sanitizers (`make clean && make all && make test && make asan`):**
  - Zero compiler warnings (`-std=c11 -Wall -Wextra -Wpedantic`).
  - `test_rtp`, `test_wav`, `test_stats`, `test_jitter`: all passed.
  - `ASan + UBSan` (`build/asan/test_*`): all passed, zero reports.
- **`tc netem` run (60 s = 3,000 packets):**
  - Command: `tc qdisc add dev lo root netem delay 20ms 10ms loss 5% reorder 25% 50%`, `./receiver --port 5004 --out /tmp/netem_out.wav --delay-ms 120 --stats-interval 10`, `./sender --file /tmp/netem_in.wav --dest 127.0.0.1:5004`, followed by `tc qdisc del dev lo root`.
  - Result: `expected=3000 received=2840 lost=160 (5.33%) jitter_ms=9.594 late=0 reordered=55 concealed=160 malformed=0 overflow=0`; output WAV size `960044` bytes == input WAV size `960044` bytes.

```text
sender: packets=3000 bytes=996000 duration=59.983s ssrc=0x71c64d29
stats: expected=475 received=455 lost=20 loss_frac=0.0421 jitter_ms=6.191 late=0 dup=0 reordered=8 concealed=19 malformed=0 overflow=0
stats: expected=975 received=930 lost=45 loss_frac=0.0500 jitter_ms=7.753 late=0 dup=0 reordered=18 concealed=44 malformed=0 overflow=0
stats: expected=1474 received=1402 lost=72 loss_frac=0.0541 jitter_ms=6.922 late=0 dup=0 reordered=22 concealed=72 malformed=0 overflow=0
stats: expected=1975 received=1870 lost=105 loss_frac=0.0659 jitter_ms=7.332 late=0 dup=0 reordered=30 concealed=103 malformed=0 overflow=0
stats: expected=2475 received=2344 lost=131 loss_frac=0.0520 jitter_ms=7.702 late=0 dup=0 reordered=41 concealed=130 malformed=0 overflow=0
stats: expected=2975 received=2816 lost=159 loss_frac=0.0560 jitter_ms=6.616 late=0 dup=0 reordered=54 concealed=159 malformed=0 overflow=0
receiver summary: expected=3000 received=2840 lost=160 loss_frac=0.0400 jitter_ms=9.594 late=0 dup=0 reordered=55 concealed=160 malformed=0 overflow=0
 960044 /tmp/netem_in.wav
 960044 /tmp/netem_out.wav
1920088 total
```
