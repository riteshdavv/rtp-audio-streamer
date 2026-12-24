"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SimPreset {
  name: string;
  delayMs: number;
  lossPct: number;
  jitterMs: number;
  reorderPct: number;
}

const PRESETS: SimPreset[] = [
  { name: "E1: Clean", delayMs: 80, lossPct: 0, jitterMs: 2, reorderPct: 0 },
  { name: "E2: Reorder (120ms)", delayMs: 120, lossPct: 0, jitterMs: 10, reorderPct: 25 },
  { name: "E3: 5% Loss", delayMs: 80, lossPct: 5, jitterMs: 2, reorderPct: 0 },
  { name: "E4: Tight Delay (10ms)", delayMs: 10, lossPct: 0, jitterMs: 18, reorderPct: 20 },
  { name: "Linux tc netem", delayMs: 120, lossPct: 5, jitterMs: 10, reorderPct: 25 },
];

type SlotState = "empty" | "buffered" | "reordered" | "played" | "concealed";

interface SimStats {
  sent: number;
  expected: number;
  received: number;
  lost: number;
  jitterMs: number;
  reordered: number;
  late: number;
  concealed: number;
}

const WINDOW_SLOTS = 24;

export function JitterBufferSimulator() {
  const [delayMs, setDelayMs] = useState(120);
  const [lossPct, setLossPct] = useState(5);
  const [jitterMs, setJitterMs] = useState(10);
  const [reorderPct, setReorderPct] = useState(25);
  const [running, setRunning] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);

  const [nextPlaySeq, setNextPlaySeq] = useState(0);
  const [slotStates, setSlotStates] = useState<Map<number, SlotState>>(() => new Map());
  const [playedWave, setPlayedWave] = useState<boolean[]>([]);
  const [jitterHistory, setJitterHistory] = useState<number[]>([]);
  const [stats, setStats] = useState<SimStats>({
    sent: 0,
    expected: 0,
    received: 0,
    lost: 0,
    jitterMs: 0,
    reordered: 0,
    late: 0,
    concealed: 0,
  });
  const [eventLog, setEventLog] = useState<string[]>([
    "Ready. Press Start Simulation (or pick a preset) to stream 20 ms RTP frames.",
  ]);

  const simRef = useRef({
    tickCount: 0,
    sendSeq: 0,
    playSeq: 0,
    startedPlayout: false,
    playoutStartTick: 0,
    baseSeq: -1,
    maxSeq: -1,
    received: 0,
    hasPrevArrival: false,
    prevArrivalUnits: 0,
    prevRtpTs: 0,
    jitterUnits: 0,
    reordered: 0,
    late: 0,
    concealed: 0,
    buffer: new Map<number, SlotState>(),
    inFlight: [] as { seq: number; arriveAtMs: number; isReordered: boolean }[],
    simTimeMs: 0,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioPhaseRef = useRef(0);

  const play20msSlice = useCallback(
    (concealed: boolean) => {
      if (!audioEnabled) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContext({ sampleRate: 8000 });
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      const buf = ctx.createBuffer(1, 160, 8000);
      const ch = buf.getChannelData(0);
      if (!concealed) {
        const freq = 440;
        for (let i = 0; i < 160; i++) {
          ch[i] = 0.15 * Math.sin((2 * Math.PI * freq * audioPhaseRef.current) / 8000);
          audioPhaseRef.current++;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start();
    },
    [audioEnabled]
  );

  const resetSim = useCallback(() => {
    setRunning(false);
    simRef.current = {
      tickCount: 0,
      sendSeq: 0,
      playSeq: 0,
      startedPlayout: false,
      playoutStartTick: 0,
      baseSeq: -1,
      maxSeq: -1,
      received: 0,
      hasPrevArrival: false,
      prevArrivalUnits: 0,
      prevRtpTs: 0,
      jitterUnits: 0,
      reordered: 0,
      late: 0,
      concealed: 0,
      buffer: new Map(),
      inFlight: [],
      simTimeMs: 0,
    };
    setNextPlaySeq(0);
    setSlotStates(new Map());
    setPlayedWave([]);
    setJitterHistory([]);
    setStats({
      sent: 0,
      expected: 0,
      received: 0,
      lost: 0,
      jitterMs: 0,
      reordered: 0,
      late: 0,
      concealed: 0,
    });
    setEventLog(["Simulation reset."]);
  }, []);

  const stepSim = useCallback(() => {
    const s = simRef.current;
    const logs: string[] = [];
    s.simTimeMs += 20;

    const seq = s.sendSeq++;
    const dropped = Math.random() * 100 < lossPct;
    if (!dropped) {
      const j = (Math.random() * 2 - 1) * jitterMs;
      const isReordered = Math.random() * 100 < reorderPct;
      const extraReorder = isReordered ? 30 + Math.random() * 25 : 0;
      const netDelay = Math.max(0, 20 + j + extraReorder);
      s.inFlight.push({
        seq,
        arriveAtMs: s.simTimeMs + netDelay,
        isReordered,
      });
    } else {
      logs.push(`pkt ${seq}: dropped in network`);
    }

    const remaining: typeof s.inFlight = [];
    const arriving: typeof s.inFlight = [];
    for (const pkt of s.inFlight) {
      if (pkt.arriveAtMs <= s.simTimeMs) arriving.push(pkt);
      else remaining.push(pkt);
    }
    s.inFlight = remaining;

    for (const pkt of arriving) {
      if (s.baseSeq === -1) {
        s.baseSeq = pkt.seq;
        s.maxSeq = pkt.seq;
        s.playSeq = pkt.seq;
        s.playoutStartTick = s.simTimeMs + delayMs;
      } else {
        if (pkt.seq < s.maxSeq) {
          s.reordered++;
        } else if (pkt.seq > s.maxSeq) {
          s.maxSeq = pkt.seq;
        }
        if (!s.startedPlayout && pkt.seq < s.baseSeq) {
          s.baseSeq = pkt.seq;
          s.playSeq = pkt.seq;
        }
      }
      s.received++;

      const rNow = (pkt.arriveAtMs / 1000) * 8000;
      const rtpTs = pkt.seq * 160;
      if (!s.hasPrevArrival) {
        s.hasPrevArrival = true;
        s.prevArrivalUnits = rNow;
        s.prevRtpTs = rtpTs;
      } else {
        const dR = rNow - s.prevArrivalUnits;
        const dS = rtpTs - s.prevRtpTs;
        const d = Math.abs(dR - dS);
        s.jitterUnits += (d - s.jitterUnits) / 16;
        s.prevArrivalUnits = rNow;
        s.prevRtpTs = rtpTs;
      }

      if (pkt.seq < s.playSeq) {
        s.late++;
        logs.push(`pkt ${pkt.seq}: LATE (arrived after tick ${s.playSeq})`);
      } else if (pkt.seq < s.playSeq + 256) {
        s.buffer.set(pkt.seq, pkt.isReordered ? "reordered" : "buffered");
      }
    }

    let playedThisTick: boolean | null = null;
    if (s.baseSeq !== -1 && s.simTimeMs >= s.playoutStartTick) {
      s.startedPlayout = true;
      const cur = s.playSeq;
      const present = s.buffer.has(cur);
      if (present) {
        s.buffer.set(cur, "played");
        play20msSlice(false);
        playedThisTick = true;
      } else {
        s.buffer.set(cur, "concealed");
        s.concealed++;
        play20msSlice(true);
        playedThisTick = false;
        logs.push(`tick ${cur}: GAP -> concealed with 160 zero samples`);
      }
      s.playSeq++;
    }

    for (const key of s.buffer.keys()) {
      if (key < s.playSeq - 6) {
        s.buffer.delete(key);
      }
    }

    const currentJitterMs = (s.jitterUnits / 8000) * 1000;
    const expected = s.baseSeq === -1 ? 0 : s.maxSeq - s.baseSeq + 1;
    setNextPlaySeq(s.playSeq);
    setSlotStates(new Map(s.buffer));
    if (playedThisTick !== null) {
      setPlayedWave((prev) => [...prev.slice(-23), playedThisTick]);
    }
    setJitterHistory((prev) => [...prev.slice(-39), currentJitterMs]);
    setStats({
      sent: s.sendSeq,
      expected,
      received: s.received,
      lost: expected - s.received,
      jitterMs: currentJitterMs,
      reordered: s.reordered,
      late: s.late,
      concealed: s.concealed,
    });
    if (logs.length > 0) {
      setEventLog((prev) => [...logs, ...prev].slice(0, 6));
    }
  }, [delayMs, jitterMs, lossPct, play20msSlice, reorderPct]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(stepSim, 60);
    return () => clearInterval(id);
  }, [running, stepSim]);

  const applyPreset = (p: SimPreset) => {
    resetSim();
    setDelayMs(p.delayMs);
    setLossPct(p.lossPct);
    setJitterMs(p.jitterMs);
    setReorderPct(p.reorderPct);
    setEventLog([`Loaded preset "${p.name}". Press Start Simulation.`]);
  };

  const windowStart = Math.max(0, nextPlaySeq - 4);
  const slots = Array.from({ length: WINDOW_SLOTS }, (_, i) => windowStart + i);

  return (
    <section
      id="jitter-simulator"
      className="rounded-2xl border border-zinc-200 bg-white p-6 md:p-8"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between mb-6">
        <div>
          <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-orange-700 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
            Jitter Buffer &amp; RFC 3550 Stats (src/jitter.c, src/stats.c)
          </span>
          <h2 className="text-xl md:text-2xl font-semibold text-zinc-950 mt-1">
            256-Slot Ring Buffer &amp; Playout Clock Simulator
          </h2>
          <p className="text-sm text-zinc-600 mt-1">
            Tune playout delay vs. network loss, jitter, and reordering to watch how the ring
            buffer recovers out-of-order frames and conceals gaps.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            className={`rounded-lg px-4 py-2 text-xs font-mono font-semibold transition cursor-pointer ${
              running
                ? "bg-amber-50 text-amber-800 border border-amber-300"
                : "bg-zinc-950 text-white hover:bg-zinc-800"
            }`}
          >
            {running ? "Pause" : "Start Simulation"}
          </button>
          <button
            type="button"
            onClick={stepSim}
            disabled={running}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-zinc-700 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
          >
            Step +20ms
          </button>
          <button
            type="button"
            onClick={resetSim}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-mono text-zinc-600 hover:bg-zinc-50 cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => setAudioEnabled((a) => !a)}
            className={`rounded-lg border px-3 py-2 text-xs font-mono font-medium transition cursor-pointer ${
              audioEnabled
                ? "border-orange-300 bg-orange-50 text-orange-800"
                : "border-zinc-300 bg-white text-zinc-600 hover:text-zinc-950"
            }`}
          >
            {audioEnabled ? "Audio: 440 Hz ON" : "Audio: OFF"}
          </button>
        </div>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <span className="text-xs font-mono text-zinc-500 mr-1">Presets:</span>
        {PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => applyPreset(p)}
            className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-mono text-zinc-700 hover:border-zinc-900 hover:text-zinc-950 transition cursor-pointer"
          >
            {p.name}
          </button>
        ))}
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
          <div className="flex justify-between text-xs font-mono mb-2">
            <span className="text-zinc-600">--delay-ms</span>
            <span className="text-orange-700 font-semibold">{delayMs} ms</span>
          </div>
          <input
            type="range"
            min={10}
            max={200}
            step={5}
            value={delayMs}
            onChange={(e) => setDelayMs(Number(e.target.value))}
            className="w-full accent-orange-600"
          />
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
          <div className="flex justify-between text-xs font-mono mb-2">
            <span className="text-zinc-600">Packet Loss</span>
            <span className="text-zinc-950 font-semibold">{lossPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={20}
            step={1}
            value={lossPct}
            onChange={(e) => setLossPct(Number(e.target.value))}
            className="w-full accent-zinc-900"
          />
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
          <div className="flex justify-between text-xs font-mono mb-2">
            <span className="text-zinc-600">Jitter (+/-)</span>
            <span className="text-zinc-950 font-semibold">{jitterMs} ms</span>
          </div>
          <input
            type="range"
            min={0}
            max={40}
            step={1}
            value={jitterMs}
            onChange={(e) => setJitterMs(Number(e.target.value))}
            className="w-full accent-zinc-900"
          />
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
          <div className="flex justify-between text-xs font-mono mb-2">
            <span className="text-zinc-600">Reorder Prob</span>
            <span className="text-zinc-950 font-semibold">{reorderPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={40}
            step={5}
            value={reorderPct}
            onChange={(e) => setReorderPct(Number(e.target.value))}
            className="w-full accent-zinc-900"
          />
        </div>
      </div>

      {/* Ring Buffer Strip */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 mb-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono mb-3">
          <span className="text-zinc-700">
            Ring Buffer Window (ext_seq % 256) ·{" "}
            <span className="text-zinc-950 font-semibold">next_play_seq = {nextPlaySeq}</span>
          </span>
          <div className="flex flex-wrap gap-3 text-[11px]">
            <span className="flex items-center gap-1.5 text-zinc-700">
              <span className="h-2 w-2 rounded-sm bg-emerald-600" /> Buffered
            </span>
            <span className="flex items-center gap-1.5 text-zinc-700">
              <span className="h-2 w-2 rounded-sm bg-amber-500" /> Reordered
            </span>
            <span className="flex items-center gap-1.5 text-zinc-700">
              <span className="h-2 w-2 rounded-sm bg-zinc-900" /> Played
            </span>
            <span className="flex items-center gap-1.5 text-zinc-700">
              <span className="h-2 w-2 rounded-sm bg-rose-600" /> Concealed (0s)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-12 gap-1.5">
          {slots.map((seq) => {
            const st = slotStates.get(seq) ?? "empty";
            const isNext = seq === nextPlaySeq;
            const colorMap: Record<SlotState, string> = {
              empty: "border-zinc-200 bg-white text-zinc-400",
              buffered: "border-emerald-300 bg-emerald-50 text-emerald-900",
              reordered: "border-amber-300 bg-amber-50 text-amber-900",
              played: "border-zinc-300 bg-zinc-200/70 text-zinc-900",
              concealed: "border-rose-300 bg-rose-50 text-rose-900",
            };
            return (
              <div
                key={seq}
                className={`rounded border p-1.5 text-center font-mono text-[10px] transition ${
                  colorMap[st]
                } ${isNext ? "ring-2 ring-orange-600 ring-offset-1 ring-offset-zinc-50" : ""}`}
              >
                <div>{seq}</div>
                <div className="text-[9px] opacity-80 font-medium">
                  {st === "empty"
                    ? "·"
                    : st === "buffered"
                      ? "OK"
                      : st === "reordered"
                        ? "REO"
                        : st === "played"
                          ? "PLY"
                          : "000"}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Output Audio Waveform + Jitter Sparkline */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
          <div className="flex justify-between text-[11px] font-mono text-zinc-600 mb-2">
            <span>Output WAV Playout Waveform (20 ms frames)</span>
            <span className="text-zinc-500">Orange = Audio · Red flat = Concealed 0s</span>
          </div>
          <svg viewBox="0 0 480 56" className="w-full h-14 bg-white rounded border border-zinc-200">
            <line x1={0} y1={28} x2={480} y2={28} stroke="#e4e4e7" strokeWidth={1} />
            {playedWave.map((ok, idx) => {
              const x0 = idx * 20;
              if (!ok) {
                return (
                  <line
                    key={idx}
                    x1={x0}
                    y1={28}
                    x2={x0 + 20}
                    y2={28}
                    stroke="#be123c"
                    strokeWidth={2.5}
                  />
                );
              }
              const pts = Array.from({ length: 9 }, (_, j) => {
                const px = x0 + j * 2.5;
                const py = 28 + Math.sin((j / 8) * Math.PI * 2) * 18;
                return `${px.toFixed(1)},${py.toFixed(1)}`;
              }).join(" ");
              return (
                <polyline
                  key={idx}
                  fill="none"
                  stroke="#ea580c"
                  strokeWidth={1.75}
                  points={pts}
                />
              );
            })}
          </svg>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5">
          <div className="flex justify-between text-[11px] font-mono text-zinc-600 mb-2">
            <span>RFC 3550 Interarrival Jitter (ms)</span>
            <span className="text-zinc-950 font-semibold">J = {stats.jitterMs.toFixed(2)} ms</span>
          </div>
          <svg viewBox="0 0 400 56" className="w-full h-14 bg-white rounded border border-zinc-200">
            <line x1={0} y1={28} x2={400} y2={28} stroke="#f4f4f5" strokeWidth={1} />
            {jitterHistory.length > 1 && (
              <polyline
                fill="none"
                stroke="#18181b"
                strokeWidth={2}
                strokeLinejoin="round"
                points={jitterHistory
                  .map((v, i) => {
                    const maxJ = Math.max(25, ...jitterHistory);
                    const x = (i / 39) * 392 + 4;
                    const y = 50 - (v / maxJ) * 42;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ")}
              />
            )}
          </svg>
        </div>
      </div>

      {/* Live RFC 3550 Stats + Event Log */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: "expected", val: stats.expected, cls: "text-zinc-950" },
            { label: "received", val: stats.received, cls: "text-zinc-950" },
            { label: "lost", val: stats.lost, cls: stats.lost > 0 ? "text-rose-700" : "text-zinc-950" },
            { label: "jitter_ms", val: stats.jitterMs.toFixed(2), cls: "text-orange-700" },
            { label: "reordered", val: stats.reordered, cls: stats.reordered > 0 ? "text-amber-700" : "text-zinc-950" },
            { label: "late", val: stats.late, cls: stats.late > 0 ? "text-rose-700" : "text-zinc-950" },
            { label: "concealed", val: stats.concealed, cls: stats.concealed > 0 ? "text-rose-700" : "text-zinc-950" },
            { label: "sent", val: stats.sent, cls: "text-zinc-700" },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2"
            >
              <div className="text-[10px] font-mono uppercase text-zinc-500">{item.label}</div>
              <div className={`text-lg font-mono font-semibold ${item.cls}`}>{item.val}</div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-zinc-200 bg-zinc-950 p-3 font-mono text-[11px] min-w-0 overflow-hidden">
          <div className="text-zinc-400 uppercase text-[10px] mb-1.5">Playout Event Log</div>
          <div className="space-y-1 text-zinc-200">
            {eventLog.map((line, i) => (
              <div key={i} className="truncate">
                {line}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
