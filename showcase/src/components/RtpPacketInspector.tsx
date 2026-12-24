"use client";

import { useMemo, useState } from "react";

function toHex(n: number, pad: number): string {
  return (n >>> 0).toString(16).toUpperCase().padStart(pad, "0");
}

function toBin8(n: number): string {
  return (n & 0xff).toString(2).padStart(8, "0");
}

export function RtpPacketInspector() {
  const [marker, setMarker] = useState(false);
  const [seq, setSeq] = useState(65533);
  const [timestamp, setTimestamp] = useState(1000);
  const [ssrc, setSsrc] = useState(0x12345678);
  const [pcmSample, setPcmSample] = useState(4660); // 0x1234
  const [showWireshark, setShowWireshark] = useState(true);
  const [faultMode, setFaultMode] = useState<"valid" | "bad_ver" | "bad_pt" | "odd_len">("valid");

  const version = faultMode === "bad_ver" ? 1 : 2;
  const pt = faultMode === "bad_pt" ? 0 : 96;
  const pktLen = faultMode === "odd_len" ? 331 : 332;

  const bytes = useMemo(() => {
    const b = new Uint8Array(12);
    b[0] = (version & 0x03) << 6; // P=0, X=0, CC=0
    b[1] = ((marker ? 1 : 0) << 7) | (pt & 0x7f);
    b[2] = (seq >> 8) & 0xff;
    b[3] = seq & 0xff;
    b[4] = (timestamp >>> 24) & 0xff;
    b[5] = (timestamp >>> 16) & 0xff;
    b[6] = (timestamp >>> 8) & 0xff;
    b[7] = timestamp & 0xff;
    b[8] = (ssrc >>> 24) & 0xff;
    b[9] = (ssrc >>> 16) & 0xff;
    b[10] = (ssrc >>> 8) & 0xff;
    b[11] = ssrc & 0xff;
    return Array.from(b);
  }, [marker, pt, seq, ssrc, timestamp, version]);

  const cycleFault = () => {
    setFaultMode((m) =>
      m === "valid" ? "bad_ver" : m === "bad_ver" ? "bad_pt" : m === "bad_pt" ? "odd_len" : "valid"
    );
  };

  const clampedSample = Math.max(-32768, Math.min(32767, pcmSample));
  const u16Sample = clampedSample & 0xffff;
  const leLo = u16Sample & 0xff;
  const leHi = (u16Sample >> 8) & 0xff;

  return (
    <section
      id="packet-inspector"
      className="rounded-2xl border border-zinc-200 bg-white p-6 md:p-8"
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between mb-6">
        <div>
          <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-orange-700 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
            Wire Format (src/rtp.c)
          </span>
          <h2 className="text-xl md:text-2xl font-semibold text-zinc-950 mt-1">
            Byte-by-Byte RTP Header &amp; L16 Payload Inspector
          </h2>
          <p className="text-sm text-zinc-600 mt-1">
            Modify header fields or PCM samples to inspect the exact 332-byte UDP datagram layout
            decoded by Wireshark.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSeq((s) => (s + 1) & 0xffff)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-mono font-medium text-zinc-800 hover:border-zinc-900 transition cursor-pointer"
          >
            seq++ (next frame)
          </button>
          <button
            type="button"
            onClick={() => {
              setSeq(65535);
              setTimestamp(0xffffff60);
            }}
            className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-mono font-medium text-orange-800 hover:bg-orange-100 transition cursor-pointer"
          >
            Test Wrap (65535 / 2³²)
          </button>
          <button
            type="button"
            onClick={cycleFault}
            className={`rounded-lg border px-3 py-1.5 text-xs font-mono font-medium transition cursor-pointer ${faultMode === "valid"
              ? "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-900"
              : "border-rose-300 bg-rose-50 text-rose-800"
              }`}
          >
            {faultMode === "valid"
              ? "Test Validation"
              : faultMode === "bad_ver"
                ? "Fault: V=1 (Next)"
                : faultMode === "bad_pt"
                  ? "Fault: PT=0 (Next)"
                  : "Fault: Odd Len (Reset)"}
          </button>
        </div>
      </div>

      {/* Receiver Validation Status Bar */}
      <div
        className={`mb-5 rounded-xl border px-4 py-2.5 font-mono text-xs flex flex-wrap items-center justify-between gap-2 ${faultMode === "valid"
          ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
          : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
      >
        <span>
          <span className="font-semibold">rtp_validate_packet({pktLen} B):</span>{" "}
          {faultMode === "valid"
            ? "ACCEPTED (V=2, PT=96, even payload 320 B)"
            : faultMode === "bad_ver"
              ? "REJECTED (version == 1 != 2) -> malformed++"
              : faultMode === "bad_pt"
                ? "REJECTED (payload_type == 0 != 96) -> malformed++"
                : "REJECTED (payload_len == 319 is odd) -> malformed++"}
        </span>
        <span className="text-[11px] opacity-75">src/rtp.c</span>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        <label className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 flex flex-col justify-between">
          <span className="text-[11px] font-mono uppercase text-zinc-500">Marker Bit (M)</span>
          <div className="mt-2 flex items-center justify-between">
            <span className="font-mono text-sm text-zinc-800">
              {marker ? "1 (Last)" : "0 (Stream)"}
            </span>
            <button
              type="button"
              onClick={() => setMarker((m) => !m)}
              className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium transition cursor-pointer ${marker
                ? "bg-rose-50 text-rose-700 border border-rose-300"
                : "bg-white text-zinc-700 border border-zinc-300 hover:bg-zinc-100"
                }`}
            >
              Toggle M
            </button>
          </div>
        </label>

        <label className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
          <span className="text-[11px] font-mono uppercase text-zinc-500">Sequence (uint16)</span>
          <input
            type="number"
            min={0}
            max={65535}
            value={seq}
            onChange={(e) => setSeq(Math.max(0, Math.min(65535, Number(e.target.value) || 0)))}
            className="mt-1.5 w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1 font-mono text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
          />
        </label>

        <label className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
          <span className="text-[11px] font-mono uppercase text-zinc-500">
            Timestamp (8 kHz)
          </span>
          <div className="mt-1.5 flex gap-1.5">
            <input
              type="number"
              min={0}
              max={4294967295}
              value={timestamp}
              onChange={(e) => setTimestamp((Number(e.target.value) || 0) >>> 0)}
              className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1 font-mono text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setTimestamp((t) => (t + 160) >>> 0)}
              className="shrink-0 rounded-md border border-zinc-300 bg-white px-2 text-xs font-mono text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              title="Advance +160 samples (20 ms)"
            >
              +160
            </button>
          </div>
        </label>

        <label className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
          <span className="text-[11px] font-mono uppercase text-zinc-500">SSRC (uint32)</span>
          <input
            type="text"
            value={`0x${toHex(ssrc, 8)}`}
            onChange={(e) => {
              const parsed = parseInt(e.target.value.replace(/^0x/i, ""), 16);
              if (!Number.isNaN(parsed)) setSsrc(parsed >>> 0);
            }}
            className="mt-1.5 w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1 font-mono text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
          />
        </label>

        <label className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
          <span className="text-[11px] font-mono uppercase text-zinc-500">
            Sample[0] (int16)
          </span>
          <input
            type="number"
            min={-32768}
            max={32767}
            value={pcmSample}
            onChange={(e) => setPcmSample(Number(e.target.value) || 0)}
            className="mt-1.5 w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1 font-mono text-sm text-zinc-950 focus:border-zinc-900 focus:outline-none"
          />
        </label>
      </div>

      {/* RFC 3550 12-byte Grid */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 mb-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-zinc-600 mb-3">
          <span>RFC 3550 Header (12 bytes, network byte order)</span>
          <span className="text-zinc-950 font-semibold break-all">
            Wire Hex: {bytes.map((b) => toHex(b, 2)).join(" ")}
          </span>
        </div>

        {/* 32-bit RFC Ruler */}
        <div className="hidden sm:grid grid-cols-4 gap-2 text-[10px] font-mono text-zinc-400 mb-1.5 px-1">
          <div className="flex justify-between">
            <span>0</span>
            <span>7</span>
          </div>
          <div className="flex justify-between">
            <span>8</span>
            <span>15</span>
          </div>
          <div className="flex justify-between">
            <span>16</span>
            <span>23</span>
          </div>
          <div className="flex justify-between">
            <span>24</span>
            <span>31</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono text-xs">
          <div
            className={`rounded-lg border p-2.5 min-w-0 ${version !== 2 ? "border-rose-300 bg-rose-50" : "border-zinc-200 bg-white"
              }`}
          >
            <div className={`text-[10px] truncate ${version !== 2 ? "text-rose-700 font-medium" : "text-zinc-500"}`}>
              Byte 0 · V={version} P=0 X=0 CC=0
            </div>
            <div className="text-base font-bold text-zinc-950 mt-0.5">0x{toHex(bytes[0], 2)}</div>
            <div className="text-[10px] text-zinc-400 mt-0.5">{toBin8(bytes[0])}</div>
          </div>
          <div
            className={`rounded-lg border p-2.5 min-w-0 ${marker || pt !== 96 ? "border-rose-300 bg-rose-50" : "border-zinc-200 bg-white"
              }`}
          >
            <div
              className={`text-[10px] truncate ${marker || pt !== 96 ? "text-rose-700 font-medium" : "text-zinc-500"
                }`}
            >
              Byte 1 · M={marker ? 1 : 0} PT={pt}
            </div>
            <div className="text-base font-bold text-zinc-950 mt-0.5">0x{toHex(bytes[1], 2)}</div>
            <div className="text-[10px] text-zinc-400 mt-0.5">{toBin8(bytes[1])}</div>
          </div>
          <div className="col-span-2 rounded-lg border border-orange-200 bg-orange-50/50 p-2.5 min-w-0">
            <div className="text-[10px] text-orange-800 font-medium truncate">
              Bytes 2–3 · Sequence Number ({seq})
            </div>
            <div className="text-base font-bold text-zinc-950 mt-0.5">
              0x{toHex(bytes[2], 2)} {toHex(bytes[3], 2)}
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5">
              (seq &gt;&gt; 8) | (seq &amp; 0xFF)
            </div>
          </div>

          <div className="col-span-4 rounded-lg border border-zinc-200 bg-white p-2.5">
            <div className="text-[10px] text-zinc-500">
              Bytes 4–7 · Timestamp ({timestamp} @ 8000 Hz)
            </div>
            <div className="text-base font-bold text-zinc-950 mt-0.5">
              0x{toHex(bytes[4], 2)} {toHex(bytes[5], 2)} {toHex(bytes[6], 2)} {toHex(bytes[7], 2)}
            </div>
          </div>

          <div className="col-span-4 rounded-lg border border-zinc-200 bg-white p-2.5">
            <div className="text-[10px] text-zinc-500">
              Bytes 8–11 · SSRC (0x{toHex(ssrc, 8)})
            </div>
            <div className="text-base font-bold text-zinc-950 mt-0.5">
              0x{toHex(bytes[8], 2)} {toHex(bytes[9], 2)} {toHex(bytes[10], 2)}{" "}
              {toHex(bytes[11], 2)}
            </div>
          </div>
        </div>
      </div>

      {/* Endianness Swap Visualizer */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center rounded-xl border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs mb-4">
        <div>
          <div className="text-zinc-500 text-[11px]">WAV File (Little-Endian PCM)</div>
          <div className="mt-1 flex items-center gap-2">
            <span className="rounded border border-orange-200 bg-orange-50 px-2 py-1 text-orange-800 font-medium">
              0x{toHex(leLo, 2)} (LSB)
            </span>
            <span className="rounded border border-zinc-200 bg-white px-2 py-1 text-zinc-800">
              0x{toHex(leHi, 2)} (MSB)
            </span>
          </div>
        </div>
        <div className="text-center text-zinc-500">
          <span className="inline-block rounded-full border border-zinc-300 bg-white px-3 py-1 text-[11px] text-zinc-800 font-medium">
            rtp_pcm_to_be() ↔ rtp_be_to_pcm()
          </span>
        </div>
        <div className="md:text-right">
          <div className="text-zinc-500 text-[11px]">RTP Wire (RFC 3551 Big-Endian L16)</div>
          <div className="mt-1 flex md:justify-end items-center gap-2">
            <span className="rounded border border-zinc-200 bg-white px-2 py-1 text-zinc-800">
              0x{toHex(leHi, 2)} (MSB)
            </span>
            <span className="rounded border border-orange-200 bg-orange-50 px-2 py-1 text-orange-800 font-medium">
              0x{toHex(leLo, 2)} (LSB)
            </span>
          </div>
        </div>
      </div>

      {/* Collapsible Wireshark Evidence Strip */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowWireshark((s) => !s)}
          className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-mono text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
        >
          <span className="flex items-center gap-2 font-medium">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            Verified in Wireshark (Loopback lo0 · Decode As → RTP · 250/250 packets)
          </span>
          <span className="text-zinc-500">{showWireshark ? "Hide ▲" : "Inspect ▼"}</span>
        </button>
        {showWireshark && (
          <div className="border-t border-zinc-200 bg-zinc-950 p-3.5 font-mono text-[11px] text-zinc-200 overflow-x-auto space-y-1">
            <div className="text-zinc-400">
              # --ssrc 0x12345678 --start-seq 65530 --start-ts 1000 (5s = 250 pkts)
            </div>
            <div>
              95.493387  127.0.0.1 -&gt; 127.0.0.1  RTP  364  PT=DynamicRTP-Type-96, SSRC=0x12345678, Seq=241, Time=40520
            </div>
            <div>
              95.513057  127.0.0.1 -&gt; 127.0.0.1  RTP  364  PT=DynamicRTP-Type-96, SSRC=0x12345678, Seq=242, Time=40680
            </div>
            <div className="text-emerald-400">
              95.530942  127.0.0.1 -&gt; 127.0.0.1  RTP  364  PT=DynamicRTP-Type-96, SSRC=0x12345678, Seq=243, Time=40840, Mark
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
