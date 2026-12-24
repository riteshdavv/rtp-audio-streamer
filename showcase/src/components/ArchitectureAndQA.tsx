"use client";

import { useState } from "react";
import { PIPELINE_STAGES } from "@/data/benchmarks";

const CLI_TABS = [
  {
    id: "quickstart",
    label: "Build & Stream",
    cmd: `make all
python3 scripts/gen_tone.py --out tone.wav --duration 10
./receiver --port 5004 --out out.wav --delay-ms 80 --stats-interval 1 &
./sender --file tone.wav --dest 127.0.0.1:5004`,
  },
  {
    id: "tests",
    label: "Unit & Sanitizers",
    cmd: `make test    # test_rtp, test_wav, test_stats, test_jitter
make asan    # AddressSanitizer + UndefinedBehaviorSanitizer
make demo    # 5s demo through seeded UDP impairment proxy`,
  },
  {
    id: "netem",
    label: "Linux tc netem",
    cmd: `sudo ./scripts/netem_on.sh
./receiver --port 5004 --out out.wav --delay-ms 120 --stats-interval 10 &
./sender --file tone_60s.wav --dest 127.0.0.1:5004
sudo ./scripts/netem_off.sh`,
  },
];

export function ArchitectureAndQA() {
  const [selectedStageId, setSelectedStageId] = useState(PIPELINE_STAGES[0].id);
  const [activeTab, setActiveTab] = useState(CLI_TABS[0].id);
  const [copied, setCopied] = useState(false);

  const stage =
    PIPELINE_STAGES.find((s) => s.id === selectedStageId) ?? PIPELINE_STAGES[0];
  const currentTab = CLI_TABS.find((t) => t.id === activeTab) ?? CLI_TABS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentTab.cmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable in insecure context
    }
  };

  return (
    <div className="space-y-8">
      {/* Architecture Pipeline */}
      <section
        id="architecture"
        className="rounded-2xl border border-zinc-200 bg-white p-6 md:p-8"
      >
        <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-orange-700 font-medium">
          <span className="h-1.5 w-1.5 rounded-full bg-orange-600" />
          C11 / POSIX Architecture
        </span>
        <h2 className="text-xl md:text-2xl font-semibold text-zinc-950 mt-1">
          End-to-End Streaming Pipeline
        </h2>
        <p className="text-sm text-zinc-600 mt-1 mb-6">
          Click any stage to inspect the C module, systems invariant, and implementation snippet.
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4 items-stretch mb-5">
          {/* Sender Process */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs font-mono">
              <span className="font-semibold text-zinc-950">./sender Process</span>
              <span className="text-zinc-500 truncate">CLOCK_MONOTONIC</span>
            </div>
            {PIPELINE_STAGES.slice(0, 3).map((st) => {
              const active = st.id === stage.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStageId(st.id)}
                  className={`w-full text-left rounded-lg border p-3 transition cursor-pointer ${
                    active
                      ? "border-orange-600 bg-white ring-1 ring-orange-600/20"
                      : "border-zinc-200 bg-white hover:border-zinc-300"
                  }`}
                >
                  <div className="text-[11px] font-mono text-orange-700 font-medium">{st.file}</div>
                  <div className="text-sm font-semibold text-zinc-950">{st.title}</div>
                  <div className="text-xs text-zinc-600 mt-0.5">{st.summary}</div>
                </button>
              );
            })}
          </div>

          {/* UDP Network Bridge */}
          <div className="flex lg:flex-col items-center justify-center gap-2 py-2 px-1">
            <div className="h-px w-8 lg:h-12 lg:w-px bg-zinc-300" />
            <div className="rounded-lg bg-zinc-950 px-3 py-2.5 text-center font-mono text-[10px] text-white font-medium whitespace-nowrap">
              <div>UDP :5004</div>
              <div className="text-[9px] text-zinc-400 mt-0.5">tc netem</div>
            </div>
            <div className="h-px w-8 lg:h-12 lg:w-px bg-zinc-300" />
          </div>

          {/* Receiver Process */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs font-mono">
              <span className="font-semibold text-zinc-950">./receiver Process</span>
              <span className="text-zinc-500 truncate">poll() + 256-slot ring</span>
            </div>
            {PIPELINE_STAGES.slice(3, 6).map((st) => {
              const active = st.id === stage.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStageId(st.id)}
                  className={`w-full text-left rounded-lg border p-3 transition cursor-pointer ${
                    active
                      ? "border-orange-600 bg-white ring-1 ring-orange-600/20"
                      : "border-zinc-200 bg-white hover:border-zinc-300"
                  }`}
                >
                  <div className="text-[11px] font-mono text-orange-700 font-medium">{st.file}</div>
                  <div className="text-sm font-semibold text-zinc-950">{st.title}</div>
                  <div className="text-xs text-zinc-600 mt-0.5">{st.summary}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="font-mono text-sm font-semibold text-zinc-950">{stage.title}</h3>
            <span className="rounded border border-zinc-300 bg-white px-2 py-0.5 text-[11px] font-mono text-zinc-700">
              {stage.file}
            </span>
          </div>
          <p className="text-sm text-zinc-700 mb-3">{stage.detail}</p>
          <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 text-xs font-mono text-zinc-100">
            <code>{stage.codeSnippet}</code>
          </pre>
        </div>
      </section>

      {/* CLI Quickstart + Engineering Scope */}
      <section id="quickstart" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-zinc-200 bg-white p-6 md:p-8 flex flex-col justify-between">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-orange-700 font-medium">
              Run Locally
            </span>
            <h2 className="text-xl font-semibold text-zinc-950 mt-1 mb-4">
              Build, Test &amp; <code className="font-mono">tc netem</code> Quickstart
            </h2>

            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap gap-1.5">
                {CLI_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-mono font-medium transition cursor-pointer ${
                      activeTab === tab.id
                        ? "bg-zinc-950 text-white"
                        : "border border-zinc-200 bg-zinc-50 text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-mono text-zinc-700 hover:border-zinc-900 transition cursor-pointer"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>

            <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-xs font-mono text-zinc-100 leading-relaxed">
              <code>{currentTab.cmd}</code>
            </pre>
          </div>

          <div className="mt-4 flex flex-wrap gap-4 text-xs font-mono text-zinc-500">
            <span>Compiler: -std=c11 -Wall -Wextra -Wpedantic</span>
            <span>Deps: Zero third-party C libraries</span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 md:p-8 flex flex-col justify-between">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-zinc-500 font-medium">
              Engineering Scope
            </span>
            <h2 className="text-xl font-semibold text-zinc-950 mt-1 mb-3">
              Intentional Non-Goals
            </h2>
            <ul className="space-y-2 text-sm text-zinc-700">
              <li className="flex gap-2">
                <span className="text-zinc-400 font-mono font-bold">×</span>
                <span>No RTCP Sender/Receiver Reports or feedback loop</span>
              </li>
              <li className="flex gap-2">
                <span className="text-zinc-400 font-mono font-bold">×</span>
                <span>No NACK/FEC retransmission or SRTP encryption</span>
              </li>
              <li className="flex gap-2">
                <span className="text-zinc-400 font-mono font-bold">×</span>
                <span>Raw 8 kHz 16-bit mono PCM (L16) only (no Opus/G.711)</span>
              </li>
              <li className="flex gap-2">
                <span className="text-zinc-400 font-mono font-bold">×</span>
                <span>Single SSRC stream; no live audio device playback</span>
              </li>
            </ul>
          </div>

          <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <div className="text-xs font-mono text-orange-700 uppercase font-medium">
              Next Extensions
            </div>
            <p className="text-xs text-zinc-700 mt-1">
              Add RTCP Receiver Reports on port+1 to feed loss/jitter back to the sender, and
              adaptive jitter delay based on measured RFC 3550 <code className="font-mono">J</code>.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
