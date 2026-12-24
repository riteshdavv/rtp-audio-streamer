#!/usr/bin/env bash
set -euo pipefail

# Run E1-E6 end-to-end verification tests using the seeded UDP impairment proxy.
make all

TMP_DIR="/tmp/rtp_e2e_$$"
mkdir -p "$TMP_DIR"
cleanup() {
    rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "=== E1: Clean loopback (5s = 250 packets) ==="
python3 scripts/gen_tone.py --out "$TMP_DIR/e1_in.wav" --duration 5.0
./receiver --port 5010 --out "$TMP_DIR/e1_out.wav" --delay-ms 80 --stats-interval 0 &
RPID=$!
sleep 0.5
./sender --file "$TMP_DIR/e1_in.wav" --dest 127.0.0.1:5010
wait "$RPID"
cmp -s "$TMP_DIR/e1_in.wav" "$TMP_DIR/e1_out.wav"
echo "E1 PASS: output identical to input"

echo ""
echo "=== E2: Reordering within delay window (5s = 250 packets) ==="
python3 scripts/impair_proxy.py --listen-port 5011 --dest-port 5012 \
    --delay-ms 20 --jitter-ms 10 --reorder-prob 0.25 --seed 42 &
PROXY_PID=$!
./receiver --port 5012 --out "$TMP_DIR/e2_out.wav" --delay-ms 120 --stats-interval 0 > "$TMP_DIR/e2_recv.log" &
RPID=$!
sleep 0.3
./sender --file "$TMP_DIR/e1_in.wav" --dest 127.0.0.1:5011
wait "$RPID"
kill "$PROXY_PID" 2>/dev/null || true
wait "$PROXY_PID" 2>/dev/null || true
cat "$TMP_DIR/e2_recv.log"
cmp -s "$TMP_DIR/e1_in.wav" "$TMP_DIR/e2_out.wav"
grep -qE "reordered=[1-9]" "$TMP_DIR/e2_recv.log"
echo "E2 PASS: output identical despite reordering"

echo ""
echo "=== E3: 5% random loss over 60s (3000 packets) ==="
python3 scripts/gen_tone.py --out "$TMP_DIR/e3_in.wav" --duration 60.0
python3 scripts/impair_proxy.py --listen-port 5013 --dest-port 5014 \
    --loss 0.05 --seed 42 &
PROXY_PID=$!
./receiver --port 5014 --out "$TMP_DIR/e3_out.wav" --delay-ms 80 --stats-interval 10 > "$TMP_DIR/e3_recv.log" &
RPID=$!
sleep 0.3
./sender --file "$TMP_DIR/e3_in.wav" --dest 127.0.0.1:5013
wait "$RPID"
kill "$PROXY_PID" 2>/dev/null || true
wait "$PROXY_PID" 2>/dev/null || true
cat "$TMP_DIR/e3_recv.log"
IN_SIZE=$(wc -c < "$TMP_DIR/e3_in.wav")
OUT_SIZE=$(wc -c < "$TMP_DIR/e3_out.wav")
echo "E3 sizes: in=$IN_SIZE out=$OUT_SIZE"
test "$IN_SIZE" -eq "$OUT_SIZE"
python3 -c '
import re, sys
txt = open(sys.argv[1]).read()
m = re.search(r"receiver summary: expected=(\d+) received=(\d+) lost=(-?\d+)", txt)
assert m, "summary not found"
exp, rec, lost = int(m.group(1)), int(m.group(2)), int(m.group(3))
pct = 100.0 * lost / exp
print(f"E3 loss: {lost}/{exp} ({pct:.2f}%)")
assert 3.8 <= pct <= 6.2, f"loss {pct:.2f}% outside [3.8%, 6.2%]"
' "$TMP_DIR/e3_recv.log"
echo "E3 PASS"

echo ""
echo "=== E4: Delay variance & late drops (5s = 250 packets) ==="
python3 scripts/impair_proxy.py --listen-port 5015 --dest-port 5016 \
    --delay-ms 20 --jitter-ms 18 --reorder-prob 0.15 --seed 7 &
PROXY_PID=$!
./receiver --port 5016 --out "$TMP_DIR/e4_out.wav" --delay-ms 10 --stats-interval 0 > "$TMP_DIR/e4_recv.log" &
RPID=$!
sleep 0.3
./sender --file "$TMP_DIR/e1_in.wav" --dest 127.0.0.1:5015
wait "$RPID"
kill "$PROXY_PID" 2>/dev/null || true
wait "$PROXY_PID" 2>/dev/null || true
cat "$TMP_DIR/e4_recv.log"
python3 -c '
import re, sys
txt = open(sys.argv[1]).read()
m = re.search(r"jitter_ms=([0-9.]+) late=(\d+)", txt)
assert m
jit, late = float(m.group(1)), int(m.group(2))
assert jit > 1.0, f"expected jitter > 1.0 ms, got {jit}"
assert late > 0, f"expected late > 0 with 10ms delay-ms, got {late}"
print(f"E4 PASS: jitter_ms={jit:.3f}, late={late}")
' "$TMP_DIR/e4_recv.log"

echo ""
echo "=== E5: Sequence wraparound (--start-seq 65500, 5s = 250 packets) ==="
./receiver --port 5017 --out "$TMP_DIR/e5_out.wav" --delay-ms 80 --stats-interval 0 > "$TMP_DIR/e5_recv.log" &
RPID=$!
sleep 0.5
./sender --file "$TMP_DIR/e1_in.wav" --dest 127.0.0.1:5017 --start-seq 65500 --start-ts 4294960000
wait "$RPID"
cat "$TMP_DIR/e5_recv.log"
cmp -s "$TMP_DIR/e1_in.wav" "$TMP_DIR/e5_out.wav"
grep -q "lost=0" "$TMP_DIR/e5_recv.log"
echo "E5 PASS: zero loss across 16-bit seq and 32-bit ts wraparound"

echo ""
echo "=== E6: Garbage datagrams ==="
python3 scripts/gen_tone.py --out "$TMP_DIR/e6_in.wav" --duration 0.5
./receiver --port 5018 --out "$TMP_DIR/e6_out.wav" --delay-ms 80 --stats-interval 0 > "$TMP_DIR/e6_recv.log" &
RPID=$!
sleep 0.5
python3 -c '
import socket
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
dest = ("127.0.0.1", 5018)
s.sendto(b"short", dest)                  # < 12 bytes
s.sendto(b"\x40\x60" + b"\x00" * 10, dest) # version=1
s.sendto(b"\x80\x00" + b"\x00" * 10, dest) # PT=0
s.sendto(b"\x80\x60" + b"\x00" * 11, dest) # odd payload (1 byte)
s.close()
'
./sender --file "$TMP_DIR/e6_in.wav" --dest 127.0.0.1:5018
wait "$RPID"
cat "$TMP_DIR/e6_recv.log"
grep -q "malformed=4" "$TMP_DIR/e6_recv.log"
echo "E6 PASS: 4 malformed datagrams counted without crash"
