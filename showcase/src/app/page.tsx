import { ArchitectureAndQA } from "@/components/ArchitectureAndQA";
import { BenchmarksSection } from "@/components/BenchmarksSection";
import { HeroStreamVisual } from "@/components/HeroStreamVisual";
import { JitterBufferSimulator } from "@/components/JitterBufferSimulator";
import { RtpPacketInspector } from "@/components/RtpPacketInspector";

export default function Home() {
  return (
    <div className="min-h-screen bg-[#fafafa] bg-grid-pattern text-zinc-950 relative overflow-x-hidden">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <svg
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
              className="h-7 w-7 shrink-0"
            >
              <rect width="32" height="32" rx="7" fill="#ffffff" />
              <rect x="6.5" y="13" width="2.5" height="6" rx="1.25" fill="#a1a1aa" />
              <rect x="10.75" y="9" width="2.5" height="14" rx="1.25" fill="#18181b" />
              <rect x="15" y="6" width="2.5" height="20" rx="1.25" fill="#ea580c" />
              <rect x="19.25" y="10" width="2.5" height="12" rx="1.25" fill="#18181b" />
              <rect x="23.5" y="13.5" width="2.5" height="5" rx="1.25" fill="#a1a1aa" />
            </svg>
            <span className="font-mono text-sm font-semibold tracking-tight text-zinc-950">
              rtp-audio-streamer
            </span>
            <span className="hidden sm:inline-block rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
              C11 · POSIX · RFC 3550
            </span>
          </div>
          <nav className="flex items-center gap-5 text-xs font-mono text-zinc-600">
            <a href="#packet-inspector" className="hidden sm:inline hover:text-zinc-950 transition">
              Packet Lab
            </a>
            <a href="#jitter-simulator" className="hidden sm:inline hover:text-zinc-950 transition">
              Jitter Sim
            </a>
            <a href="#benchmarks" className="hidden md:inline hover:text-zinc-950 transition">
              Benchmarks
            </a>
            <a href="#architecture" className="hidden md:inline hover:text-zinc-950 transition">
              Architecture
            </a>
            <a href="#quickstart" className="hidden md:inline hover:text-zinc-950 transition">
              Quickstart
            </a>
            <a
              href="https://github.com/riteshdavv/rtp-audio-streamer"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-zinc-950 px-3 py-1.5 text-white hover:bg-zinc-800 transition"
            >
              GitHub ↗
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pb-16 space-y-14 relative">
        {/* Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center pt-6 pb-8 md:pt-10 md:pb-10">
          <div className="lg:col-span-7 space-y-8">
            <div>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-zinc-950 leading-[1.12]">
                Real-Time RTP-over-UDP Audio Streamer in C11
              </h1>
              <p className="mt-5 text-base sm:text-lg text-zinc-600 leading-relaxed">
                A systems-level audio streaming engine built from scratch without third-party
                libraries. Streams 8 kHz 16-bit mono PCM WAV in 20 ms big-endian{" "}
                <code className="font-mono text-zinc-900 bg-zinc-200/70 px-1.5 py-0.5 rounded text-sm">
                  L16
                </code>{" "}
                frames with drift-free{" "}
                <code className="font-mono text-zinc-900 bg-zinc-200/70 px-1.5 py-0.5 rounded text-sm">
                  CLOCK_MONOTONIC
                </code>{" "}
                pacing, a 256-slot jitter buffer, silence loss concealment, and RFC 3550 telemetry.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {[
                { key: "Standard", val: "C11 / POSIX", dot: "bg-zinc-900" },
                { key: "Capture", val: "Wireshark RTP", dot: "bg-emerald-600" },
                { key: "Kernel Netem", val: "3,000 pkts", dot: "bg-orange-600" },
                { key: "Sanitizers", val: "ASan + UBSan", dot: "bg-emerald-600" },
              ].map((item) => (
                <div
                  key={item.key}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-3.5"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
                    <span>{item.key}</span>
                  </div>
                  <div className="mt-1.5 font-mono text-xs font-semibold text-zinc-950">
                    {item.val}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-3.5 pt-1">
              <a
                href="#jitter-simulator"
                className="rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 transition"
              >
                Launch Jitter Buffer Simulator
              </a>
              <a
                href="#packet-inspector"
                className="rounded-xl border border-zinc-300 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-800 hover:border-zinc-400 hover:bg-zinc-50 transition"
              >
                Inspect 332-Byte RTP Packet
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <HeroStreamVisual />
          </div>
        </section>

        {/* Interactive Labs & Measured Sections */}
        <RtpPacketInspector />
        <JitterBufferSimulator />
        <BenchmarksSection />
        <ArchitectureAndQA />
      </main>

      <footer className="border-t border-zinc-200 bg-white py-8 mt-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono text-zinc-500">
          <span>rtp-audio-streamer · Built by Ritesh · MIT License</span>
          <span>C11 · POSIX · -Wall -Wextra -Wpedantic · ASan/UBSan</span>
        </div>
      </footer>
    </div>
  );
}
