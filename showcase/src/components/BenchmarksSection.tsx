"use client";

import { useState } from "react";
import { BENCHMARK_RUNS, type BenchmarkRun } from "@/data/benchmarks";

type FilterType = "All" | BenchmarkRun["env"];

export function BenchmarksSection() {
  const [filter, setFilter] = useState<FilterType>("All");
  const [showRawLog, setShowRawLog] = useState(false);

  const rows =
    filter === "All" ? BENCHMARK_RUNS : BENCHMARK_RUNS.filter((r) => r.env === filter);

  return (
    <section
      id="benchmarks"
      className="rounded-2xl border border-zinc-200 bg-white p-6 md:p-8 min-w-0"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between mb-6">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-orange-700 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
            Verified Evidence · docs/results.md
          </span>
          <h2 className="text-xl md:text-2xl font-semibold text-zinc-950 mt-1">
            Measured Linux{" "}
            <code className="text-zinc-900 bg-zinc-100 px-1.5 py-0.5 rounded font-mono">
              tc netem
            </code>{" "}
            &amp; E1–E6 Benchmarks
          </h2>
          <p className="text-sm text-zinc-600 mt-1">
            Recorded runs on Ubuntu 24.04 (<code className="font-mono">gcc 13.3.0</code>) and
            macOS (<code className="font-mono">Apple clang 17.0.0</code>), plus Wireshark RTP
            decode.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 shrink-0">
          {(["All", "Linux tc netem", "Proxy (macOS)", "Loopback"] as FilterType[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-xs font-mono font-medium transition cursor-pointer ${
                filter === f
                  ? "bg-zinc-950 text-white border border-zinc-950"
                  : "bg-zinc-50 text-zinc-600 border border-zinc-200 hover:text-zinc-950"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Headline Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 min-w-0">
          <div className="text-xs font-mono text-zinc-500 font-medium">
            Linux tc netem (3,000 pkts)
          </div>
          <div className="text-2xl font-mono font-bold text-zinc-950 mt-1 tabular-nums">
            5.33% loss
          </div>
          <div className="text-xs text-zinc-600 mt-1">
            Configured 5% · 160/3000 concealed · 59.983s pacing
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 min-w-0">
          <div className="text-xs font-mono text-zinc-500 font-medium">Reordering Recovery</div>
          <div className="text-2xl font-mono font-bold text-zinc-950 mt-1 tabular-nums">
            55 / 55 recovered
          </div>
          <div className="text-xs text-zinc-600 mt-1">
            0 late drops at 120 ms delay under 25% netem reorder
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 min-w-0">
          <div className="text-xs font-mono text-zinc-500 font-medium">RFC 3550 Jitter (netem)</div>
          <div className="text-2xl font-mono font-bold text-orange-700 mt-1 tabular-nums">
            9.594 ms
          </div>
          <div className="text-xs text-zinc-600 mt-1">
            Matches unit-tested IIR formula J += (|D| - J) / 16
          </div>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 min-w-0">
          <div className="text-xs font-mono text-zinc-500 font-medium">Sanitizers &amp; Wireshark</div>
          <div className="text-2xl font-mono font-bold text-emerald-700 mt-1">0 warnings / 0 UB</div>
          <div className="text-xs text-zinc-600 mt-1">
            ASan + UBSan clean on Linux &amp; macOS; RTP PT=96 decoded
          </div>
        </div>
      </div>

      {/* Visual Comparison Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 min-w-0">
          <div className="flex flex-wrap justify-between gap-2 text-xs font-mono text-zinc-700 mb-3">
            <span className="font-semibold">5% Loss Target vs. Measured (3,000 pkts)</span>
            <span className="text-zinc-500">3σ bound: 3.8%–6.2%</span>
          </div>
          <div className="space-y-2.5 text-xs font-mono">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-zinc-700">Linux tc netem (160/3000)</span>
                <span className="text-zinc-950 font-semibold tabular-nums">5.33%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-200 relative overflow-hidden">
                <div className="h-full bg-orange-600 rounded-full" style={{ width: "66.6%" }} />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-zinc-950"
                  style={{ left: "62.5%" }}
                  title="5.00% target"
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-zinc-700">Proxy E3 (130/3000)</span>
                <span className="text-zinc-950 font-semibold tabular-nums">4.33%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-200 relative overflow-hidden">
                <div className="h-full bg-zinc-600 rounded-full" style={{ width: "54.1%" }} />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-zinc-950"
                  style={{ left: "62.5%" }}
                  title="5.00% target"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 min-w-0">
          <div className="flex flex-wrap justify-between gap-2 text-xs font-mono text-zinc-700 mb-3">
            <span className="font-semibold">Playout Delay vs. Late Drops (250 pkts)</span>
            <span className="text-zinc-500">Reordered traffic</span>
          </div>
          <div className="space-y-2.5 text-xs font-mono">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-zinc-700">E2 (--delay-ms 120 · 55 reordered)</span>
                <span className="text-emerald-700 font-semibold tabular-nums">0 late (0%)</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: "2%" }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-zinc-700">E4 (--delay-ms 10 · 59 reordered)</span>
                <span className="text-rose-700 font-semibold tabular-nums">138 late (55.2%)</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-zinc-200 overflow-hidden">
                <div className="h-full bg-rose-600 rounded-full" style={{ width: "55.2%" }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scenario Cards Grid (clean, zero horizontal overflow) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {rows.map((r) => (
          <div
            key={r.id}
            className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 min-w-0 flex flex-col justify-between gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-sm font-semibold text-zinc-950">{r.name}</div>
                <div className="font-mono text-[11px] text-zinc-500 mt-0.5 break-words">
                  {r.config}
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                  r.env === "Linux tc netem"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : r.env === "Proxy (macOS)"
                      ? "bg-amber-50 text-amber-800 border border-amber-200"
                      : "bg-zinc-100 text-zinc-800 border border-zinc-200"
                }`}
              >
                {r.env}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2 rounded-lg border border-zinc-200 bg-white p-2.5 font-mono text-center">
              <div>
                <div className="text-[9px] uppercase text-zinc-400">Rx/Exp</div>
                <div className="text-xs font-semibold text-zinc-950 tabular-nums">
                  {r.received}/{r.expected}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-zinc-400">Lost</div>
                <div
                  className={`text-xs font-semibold tabular-nums ${
                    r.lost > 0 ? "text-rose-700" : "text-zinc-950"
                  }`}
                >
                  {r.lost > 0 ? `${r.lossPct.toFixed(1)}%` : "0"}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-zinc-400">Jitter</div>
                <div className="text-xs font-semibold text-orange-700 tabular-nums">
                  {r.jitterMs.toFixed(2)}ms
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-zinc-400">Reord</div>
                <div
                  className={`text-xs font-semibold tabular-nums ${
                    r.reordered > 0 ? "text-amber-700" : "text-zinc-950"
                  }`}
                >
                  {r.reordered}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-zinc-400">Late</div>
                <div
                  className={`text-xs font-semibold tabular-nums ${
                    r.late > 0 ? "text-rose-700" : "text-zinc-950"
                  }`}
                >
                  {r.late}
                </div>
              </div>
            </div>

            <div className="text-xs text-zinc-600">{r.note}</div>
          </div>
        ))}
      </div>

      {/* Collapsible Raw Linux tc netem Log */}
      <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRawLog((s) => !s)}
          className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-mono text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
        >
          <span className="font-medium">
            Raw Linux <code className="text-zinc-950 font-semibold">tc netem</code> Output (Ubuntu
            24.04 · 3,000 packets)
          </span>
          <span className="text-zinc-500">{showRawLog ? "Hide ▲" : "View Log ▼"}</span>
        </button>
        {showRawLog && (
          <pre className="border-t border-zinc-200 bg-zinc-950 p-4 text-[11px] font-mono text-zinc-200 overflow-x-auto">
{`$ tc qdisc add dev lo root netem delay 20ms 10ms loss 5% reorder 25% 50%
sender: packets=3000 bytes=996000 duration=59.983s ssrc=0x71c64d29
stats: expected=475 received=455 lost=20 loss_frac=0.0421 jitter_ms=6.191 late=0 dup=0 reordered=8 concealed=19 malformed=0 overflow=0
stats: expected=975 received=930 lost=45 loss_frac=0.0500 jitter_ms=7.753 late=0 dup=0 reordered=18 concealed=44 malformed=0 overflow=0
stats: expected=1474 received=1402 lost=72 loss_frac=0.0541 jitter_ms=6.922 late=0 dup=0 reordered=22 concealed=72 malformed=0 overflow=0
stats: expected=1975 received=1870 lost=105 loss_frac=0.0659 jitter_ms=7.332 late=0 dup=0 reordered=30 concealed=103 malformed=0 overflow=0
stats: expected=2475 received=2344 lost=131 loss_frac=0.0520 jitter_ms=7.702 late=0 dup=0 reordered=41 concealed=130 malformed=0 overflow=0
stats: expected=2975 received=2816 lost=159 loss_frac=0.0560 jitter_ms=6.616 late=0 dup=0 reordered=54 concealed=159 malformed=0 overflow=0
receiver summary: expected=3000 received=2840 lost=160 loss_frac=0.0400 jitter_ms=9.594 late=0 dup=0 reordered=55 concealed=160 malformed=0 overflow=0
 960044 /tmp/netem_in.wav
 960044 /tmp/netem_out.wav`}
          </pre>
        )}
      </div>
    </section>
  );
}
