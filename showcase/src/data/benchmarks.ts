export interface BenchmarkRun {
  id: string;
  name: string;
  env: "Linux tc netem" | "Proxy (macOS)" | "Loopback";
  config: string;
  packets: number;
  expected: number;
  received: number;
  lost: number;
  lossPct: number;
  jitterMs: number;
  late: number;
  reordered: number;
  concealed: number;
  malformed?: number;
  status: "PASS";
  note: string;
}

export const BENCHMARK_RUNS: BenchmarkRun[] = [
  {
    id: "netem-60s",
    name: "Linux tc netem (60 s)",
    env: "Linux tc netem",
    config: "delay 20ms 10ms loss 5% reorder 25% 50% | --delay-ms 120",
    packets: 3000,
    expected: 3000,
    received: 2840,
    lost: 160,
    lossPct: 5.33,
    jitterMs: 9.594,
    late: 0,
    reordered: 55,
    concealed: 160,
    status: "PASS",
    note: "Ubuntu 24.04 (gcc 13.3.0), 59.983s pacing, 960,044 B in == out",
  },
  {
    id: "e1",
    name: "E1: Clean Loopback",
    env: "Loopback",
    config: "5 s (250 pkts) | --delay-ms 80",
    packets: 250,
    expected: 250,
    received: 250,
    lost: 0,
    lossPct: 0.0,
    jitterMs: 2.025,
    late: 0,
    reordered: 0,
    concealed: 0,
    status: "PASS",
    note: "Output WAV byte-for-byte identical (cmp)",
  },
  {
    id: "e2",
    name: "E2: Reordering Recovery",
    env: "Proxy (macOS)",
    config: "delay=20ms jitter=10ms reorder=0.25 | --delay-ms 120",
    packets: 250,
    expected: 250,
    received: 250,
    lost: 0,
    lossPct: 0.0,
    jitterMs: 23.008,
    late: 0,
    reordered: 55,
    concealed: 0,
    status: "PASS",
    note: "All 55 reordered packets recovered; output WAV identical",
  },
  {
    id: "e3",
    name: "E3: 5% Random Loss (60 s)",
    env: "Proxy (macOS)",
    config: "loss=0.05 seed=42 | --delay-ms 80",
    packets: 3000,
    expected: 3000,
    received: 2870,
    lost: 130,
    lossPct: 4.33,
    jitterMs: 1.341,
    late: 0,
    reordered: 0,
    concealed: 130,
    status: "PASS",
    note: "Within +/-1.2% 3-sigma bound; 960,044 B in == out",
  },
  {
    id: "e4",
    name: "E4: Tight Playout Delay",
    env: "Proxy (macOS)",
    config: "delay=20ms jitter=18ms reorder=0.15 | --delay-ms 10",
    packets: 250,
    expected: 250,
    received: 250,
    lost: 0,
    lossPct: 0.0,
    jitterMs: 25.376,
    late: 138,
    reordered: 59,
    concealed: 138,
    status: "PASS",
    note: "Demonstrates late-drop vs delay tradeoff when delay < jitter",
  },
  {
    id: "e5",
    name: "E5: Seq & TS Wraparound",
    env: "Loopback",
    config: "--start-seq 65500 --start-ts 4294960000",
    packets: 250,
    expected: 250,
    received: 250,
    lost: 0,
    lossPct: 0.0,
    jitterMs: 2.041,
    late: 0,
    reordered: 0,
    concealed: 0,
    status: "PASS",
    note: "Zero loss across 16-bit seq and 32-bit timestamp wrap",
  },
  {
    id: "e6",
    name: "E6: Malformed Datagrams",
    env: "Loopback",
    config: "4 invalid datagrams (<12B, V=1, PT=0, odd payload) + 25 valid",
    packets: 25,
    expected: 25,
    received: 25,
    lost: 0,
    lossPct: 0.0,
    jitterMs: 1.601,
    late: 0,
    reordered: 0,
    concealed: 0,
    malformed: 4,
    status: "PASS",
    note: "All 4 invalid packets counted as malformed; zero crash",
  },
];

export interface PipelineStage {
  id: string;
  title: string;
  file: string;
  summary: string;
  detail: string;
  codeSnippet: string;
}

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: "wav-read",
    title: "1. Chunk-Walking WAV Reader",
    file: "src/wav.c",
    summary: "Walks RIFF chunks by ID & size instead of assuming a 44-byte header.",
    detail:
      "Handles arbitrary chunk ordering, extra fmt bytes, odd-size 1-byte RIFF padding, and trailing metadata chunks. Rejects non-PCM, stereo, or non-8000Hz files.",
    codeSnippet: `uint32_t pad = chunk_size & 1U;
if (memcmp(chunk_hdr, "fmt ", 4) == 0) { /* validate PCM 1ch 8000Hz 16-bit */ }
else if (memcmp(chunk_hdr, "data", 4) == 0) { /* record data_offset & bytes */ }`,
  },
  {
    id: "rtp-pack",
    title: "2. Byte-by-Byte RTP & L16 Swap",
    file: "src/rtp.c",
    summary: "12-byte network header + 320-byte big-endian L16 payload (332 B total).",
    detail:
      "Packs and parses with explicit bit shifts and masks (never struct casting or C bitfields), avoiding alignment and compiler-specific bitfield order bugs.",
    codeSnippet: `buf[0] = (uint8_t)(((hdr->version & 0x03U) << 6) | (hdr->csrc_count & 0x0FU));
buf[1] = (uint8_t)(((hdr->marker & 0x01U) << 7) | (hdr->payload_type & 0x7FU));
buf[2] = (uint8_t)((hdr->seq >> 8) & 0xFFU); buf[3] = (uint8_t)(hdr->seq & 0xFFU);`,
  },
  {
    id: "pacing",
    title: "3. Drift-Free Monotonic Pacer",
    file: "src/time_util.c / src/sender.c",
    summary: "Absolute CLOCK_MONOTONIC deadline (+20 ms/frame) via clock_nanosleep.",
    detail:
      "Uses TIMER_ABSTIME on Linux (and a CLOCK_MONOTONIC remaining-time loop on macOS), retrying on EINTR. Over 3,000 packets (60 s), total runtime was 59.983 s.",
    codeSnippet: `timespec_add_ms(&next_deadline, RTP_FRAME_MS);
sleep_until(&next_deadline); // clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, ...)`,
  },
  {
    id: "seq-stats",
    title: "4. Wraparound & RFC 3550 Stats",
    file: "src/rtp.c / src/stats.c",
    summary: "Signed 16-bit delta tracking + arrival-order interarrival jitter.",
    detail:
      "Computes delta = (int16_t)(seq - max_seq) so 65535 -> 0 wrap and cross-boundary reordering work without double-counting cycles. Rejects >3000 forward / >100 backward jumps.",
    codeSnippet: `int16_t delta = (int16_t)(seq - tracker->max_seq);
if (delta > 3000 || delta < -100) { tracker->bad_seq++; return -1; }
jitter += (fabs(d_r - d_s) - jitter) / 16.0;`,
  },
  {
    id: "jitter-buf",
    title: "5. 256-Slot Ring Buffer & poll()",
    file: "src/jitter.c / src/receiver.c",
    summary: "Reorders out-of-order frames, drops late/dup, conceals gaps with silence.",
    detail:
      "poll() sleeps until the next 20 ms playout tick. On tick, jb_pop() emits buffered PCM or 160 zero samples (concealed++). Pre-playout shifts handle packet 0 arriving after packet 1.",
    codeSnippet: `size_t idx = (size_t)((uint64_t)ext_seq & 255U);
if (ext_seq < jb->next_play_seq) return JB_LATE;
if (ext_seq >= jb->next_play_seq + 256) return JB_OVERFLOW;`,
  },
  {
    id: "wav-write",
    title: "6. Little-Endian WAV Finalizer",
    file: "src/wav.c",
    summary: "Swaps L16 back to host PCM and patches RIFF/data sizes on close.",
    detail:
      "Writes a 44-byte placeholder header, streams decoded and concealed 160-sample frames, and seeks back to offsets 4 and 40 to write final chunk sizes.",
    codeSnippet: `fseek(writer->fp, 4L, SEEK_SET);  write_le32(size_buf, 36U + writer->data_bytes);
fseek(writer->fp, 40L, SEEK_SET); write_le32(size_buf, writer->data_bytes);`,
  },
];

export const INTERVIEW_QA = [
  {
    q: "Why does RTP use UDP instead of TCP for live audio?",
    a: "TCP guarantees reliable, in-order delivery via retransmissions and head-of-line blocking, which stalls the entire stream waiting for a single lost packet. Real-time audio prefers dropping or concealing a 20 ms gap over delaying subsequent frames.",
  },
  {
    q: "Why didn't you cast a packed struct with bitfields onto the UDP buffer?",
    a: "C bitfield bit-ordering (MSB-first vs LSB-first) is implementation-defined, and casting a struct pointer onto a byte buffer risks unaligned-access faults and strict-aliasing UB. Byte-by-byte shifts and masks are 100% portable.",
  },
  {
    q: "How do you handle a 16-bit sequence wrap (65535 -> 0) when packet 0 arrives before 65535?",
    a: "Using signed 16-bit delta: delta = (int16_t)(seq - max_seq). When max_seq is 0 and 65535 arrives, unsigned subtraction wraps to 65535, which as int16_t is -1. Since delta <= 0, max_seq stays 0 and ext_seq = ext_max - 1, avoiding a double cycle increment.",
  },
  {
    q: "How does the RFC 3550 jitter formula work, and why divide by 16?",
    a: "D = (R_j - R_i) - (S_j - S_i) cancels constant propagation delay and measures transit-time variation in timestamp units. J += (|D| - J) / 16 is an IIR low-pass filter that smooths spikes and can be implemented in integer math with >> 4.",
  },
  {
    q: "What does a larger --delay-ms buy you, and what does it cost?",
    a: "More playout delay gives jittered or reordered packets more time to arrive before their tick, reducing late drops and silence concealment at the cost of higher mouth-to-ear latency.",
  },
];
