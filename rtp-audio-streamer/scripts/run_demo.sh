#!/usr/bin/env bash
set -euo pipefail

# Run a 5-second end-to-end demo through the seeded UDP impairment proxy.
make all

IN_WAV="/tmp/rtp_demo_in.wav"
OUT_WAV="/tmp/rtp_demo_out.wav"

python3 scripts/gen_tone.py --out "$IN_WAV" --duration 5.0

python3 scripts/impair_proxy.py \
    --listen-port 5004 \
    --dest-port 5005 \
    --loss 0.05 \
    --delay-ms 20 \
    --jitter-ms 10 \
    --reorder-prob 0.25 \
    --seed 42 &
PROXY_PID=$!

./receiver --port 5005 --out "$OUT_WAV" --delay-ms 100 --stats-interval 1 &
RECV_PID=$!

sleep 0.3
./sender --file "$IN_WAV" --dest 127.0.0.1:5004

wait "$RECV_PID"
kill "$PROXY_PID" 2>/dev/null || true
wait "$PROXY_PID" 2>/dev/null || true

rm -f "$IN_WAV" "$OUT_WAV"
