"use client";

import { useEffect, useRef, useState } from "react";

interface FlyingPacket {
  id: number;
  seq: number;
  ts: number;
  progress: number;
  reordered: boolean;
}

export function HeroStreamVisual() {
  const [phase, setPhase] = useState(0);
  const [packets, setPackets] = useState<FlyingPacket[]>([]);
  const [liveSeq, setLiveSeq] = useState(65532);
  const [liveTs, setLiveTs] = useState(4294966880);
  const [paused, setPaused] = useState(false);
  const [wrapFlash, setWrapFlash] = useState(false);
  const [rxSlots, setRxSlots] = useState<number[]>([65528, 65529, 65530, 65531, 65532]);

  const stateRef = useRef({
    phase: 0,
    seq: 65532,
    ts: 4294966880,
    nextId: 1,
    lastSpawn: 0,
    lastFrame: 0,
    wrapUntil: 0,
    packets: [] as FlyingPacket[],
  });

  useEffect(() => {
    if (paused) return;
    let rafId = 0;

    const tick = (now: number) => {
      const s = stateRef.current;
      if (s.lastFrame === 0) {
        s.lastFrame = now;
        s.lastSpawn = now - 500;
      }
      const dt = Math.min(50, now - s.lastFrame);
      s.lastFrame = now;

      s.phase += dt * 0.0065;

      if (now - s.lastSpawn >= 650) {
        s.lastSpawn = now;
        const prevSeq = s.seq;
        s.seq = (s.seq + 1) & 0xffff;
        if (prevSeq === 65535 && s.seq === 0) {
          s.wrapUntil = now + 1800;
        }
        s.ts = (s.ts + 160) >>> 0;
        const isReordered = s.seq % 7 === 0;
        s.packets.push({
          id: s.nextId++,
          seq: s.seq,
          ts: s.ts,
          progress: 0,
          reordered: isReordered,
        });
        setLiveSeq(s.seq);
        setLiveTs(s.ts);
      }
      setWrapFlash(now < s.wrapUntil);

      const speed = 0.00042;
      const arrived: number[] = [];
      const nextPackets: FlyingPacket[] = [];
      for (const p of s.packets) {
        const nextProg = p.progress + dt * (p.reordered ? speed * 0.78 : speed);
        if (nextProg >= 1.0) {
          arrived.push(p.seq);
        } else {
          nextPackets.push({ ...p, progress: nextProg });
        }
      }
      s.packets = nextPackets;

      if (arrived.length > 0) {
        setRxSlots((prev) => [...prev, ...arrived].slice(-5));
      }

      setPhase(s.phase);
      setPackets(s.packets);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [paused]);

  const wavePoints = Array.from({ length: 81 }, (_, i) => {
    const x = i * 4;
    const y = 48 + Math.sin(i * 0.32 - phase) * 30;
    return `${x},${y.toFixed(1)}`;
  }).join(" ");

  const sliceOffset = ((phase * 18) % 80 + 80) % 80;
  const sliceLines = [0, 80, 160, 240, 320]
    .map((base) => base - sliceOffset)
    .filter((x) => x > 4 && x < 316);

  const sampleY = 48 + Math.sin(80 * 0.32 - phase) * 30;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 space-y-5 shadow-xs min-w-0">
      <div className="flex items-center justify-between text-[11px] font-mono">
        <span className="inline-flex items-center gap-1.5 text-zinc-900 font-medium">
          <span
            className={`h-2 w-2 rounded-full ${
              paused ? "bg-zinc-400" : "bg-emerald-600 animate-pulse"
            }`}
          />
          {paused ? "Paused" : "Live Stream Pipeline"}
        </span>
        <div className="flex items-center gap-2">
          <span className="text-zinc-500">127.0.0.1:5004</span>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] text-zinc-700 hover:border-zinc-400 cursor-pointer"
          >
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      </div>

      {/* Stage 1: Live Oscilloscope */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
        <div className="flex justify-between text-[10px] font-mono text-zinc-500 mb-2">
          <span>1. Input PCM (8 kHz · 16-bit mono)</span>
          <span className="text-orange-700 font-medium">20 ms = 160 samples</span>
        </div>
        <svg viewBox="0 0 320 96" className="w-full h-24 overflow-hidden">
          {[24, 48, 72].map((y) => (
            <line key={y} x1={0} y1={y} x2={320} y2={y} stroke="#e4e4e7" strokeWidth={1} />
          ))}
          {sliceLines.map((x, idx) => (
            <line
              key={idx}
              x1={x}
              y1={4}
              x2={x}
              y2={92}
              stroke="#d4d4d8"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          ))}
          <text x={2} y={14} fontSize={8} fill="#a1a1aa" fontFamily="monospace">
            +32767
          </text>
          <text x={2} y={90} fontSize={8} fill="#a1a1aa" fontFamily="monospace">
            -32768
          </text>
          <polyline
            fill="none"
            stroke="#ea580c"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={wavePoints}
          />
          <line
            x1={318}
            y1={6}
            x2={318}
            y2={90}
            stroke="#18181b"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
          <circle cx={318} cy={sampleY} r={4} fill="#ea580c" stroke="#ffffff" strokeWidth={1.5} />
        </svg>
      </div>

      {/* Stage 2: Live UDP Packet Flight Track */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 overflow-hidden relative">
        <div className="flex justify-between items-center gap-2 text-[10px] font-mono text-zinc-400 mb-2.5 h-5 whitespace-nowrap">
          <span className="flex items-center gap-2">
            <span>2. UDP Flight (332 B / pkt)</span>
            <span
              className={`rounded bg-orange-500/20 border border-orange-400/50 px-1.5 py-0.5 text-[9px] text-orange-300 transition-opacity ${
                wrapFlash ? "opacity-100" : "opacity-0"
              }`}
            >
              WRAP 65535→0
            </span>
          </span>
          <span className="text-zinc-300 tabular-nums">
            seq={liveSeq} · ts={liveTs}
          </span>
        </div>
        <div className="relative h-12 flex items-center overflow-hidden">
          <div className="absolute inset-x-0 top-1/2 h-px bg-zinc-800" />
          <span className="relative z-10 text-[9px] font-mono text-zinc-400 bg-zinc-950 pr-2">
            TX
          </span>
          <div className="relative flex-1 h-full overflow-hidden">
            {packets.map((p) => (
              <div
                key={p.id}
                style={{ left: `${p.progress * 100}%` }}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10px] font-medium whitespace-nowrap ${
                  p.reordered
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                    : "border-zinc-600 bg-zinc-900 text-zinc-100"
                }`}
              >
                <span>{p.seq}</span>
                {p.reordered && <span className="text-[8px] text-amber-300">REO</span>}
              </div>
            ))}
          </div>
          <span className="relative z-10 text-[9px] font-mono text-zinc-400 bg-zinc-950 pl-2">
            RX
          </span>
        </div>
      </div>

      {/* Stage 3: Receiver Jitter Buffer Queue */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
        <div className="flex justify-between text-[10px] font-mono text-zinc-500 mb-2">
          <span>3. Receiver Ring Buffer (256 slots)</span>
          <span className="text-emerald-700 font-medium">Ordered Playout</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5 font-mono text-[10px]">
          {rxSlots.map((s, idx) => (
            <div
              key={`${s}-${idx}`}
              className={`rounded border px-1.5 py-1.5 text-center tabular-nums ${
                idx === rxSlots.length - 1
                  ? "border-orange-300 bg-orange-50 text-orange-900 font-semibold"
                  : "border-zinc-200 bg-white text-zinc-700"
              }`}
            >
              {s}
            </div>
          ))}
        </div>
      </div>

      {/* 3-cell Spec Bar */}
      <div className="grid grid-cols-3 gap-2 text-center font-mono">
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-2.5">
          <div className="text-[10px] text-zinc-500">Rate</div>
          <div className="text-xs font-semibold text-zinc-950 mt-0.5">50 pkt/s</div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-2.5">
          <div className="text-[10px] text-zinc-500">Payload</div>
          <div className="text-xs font-semibold text-zinc-950 mt-0.5">PT=96 L16</div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-2.5">
          <div className="text-[10px] text-zinc-500">Bitrate</div>
          <div className="text-xs font-semibold text-zinc-950 mt-0.5">132.8 kbps</div>
        </div>
      </div>
    </div>
  );
}
