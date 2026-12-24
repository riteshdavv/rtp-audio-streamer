#!/usr/bin/env python3
"""
Deterministic, seeded UDP impairment proxy for testing RTP loss, delay, and reordering.
Not part of the C codebase; used as a portable test tool when tc netem is unavailable.
"""

import argparse
import heapq
import random
import socket
import threading
import time


def main() -> None:
    parser = argparse.ArgumentParser(description="Seeded UDP impairment proxy")
    parser.add_argument("--listen-port", type=int, required=True)
    parser.add_argument("--dest-host", default="127.0.0.1")
    parser.add_argument("--dest-port", type=int, required=True)
    parser.add_argument("--loss", type=float, default=0.0, help="Packet drop probability [0..1]")
    parser.add_argument("--delay-ms", type=float, default=0.0, help="Base delay in ms")
    parser.add_argument("--jitter-ms", type=float, default=0.0, help="Uniform +/- jitter in ms")
    parser.add_argument("--reorder-prob", type=float, default=0.0,
                        help="Probability of holding a packet an extra 30-50 ms to force reordering")
    parser.add_argument("--seed", type=int, default=42, help="PRNG seed")
    args = parser.parse_args()

    rng = random.Random(args.seed)
    rx_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    rx_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    rx_sock.bind(("127.0.0.1", args.listen_port))

    tx_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    dest = (args.dest_host, args.dest_port)

    heap: list[tuple[float, int, bytes]] = []
    cond = threading.Condition()
    stop_flag = False
    counter = 0

    def sender_loop() -> None:
        while True:
            with cond:
                while not heap and not stop_flag:
                    cond.wait()
                if stop_flag and not heap:
                    return
                due, _, payload = heap[0]
                now = time.monotonic()
                if due > now:
                    cond.wait(timeout=due - now)
                    continue
                heapq.heappop(heap)
            tx_sock.sendto(payload, dest)

    t = threading.Thread(target=sender_loop, daemon=True)
    t.start()

    try:
        while True:
            data, _ = rx_sock.recvfrom(4096)
            if args.loss > 0.0 and rng.random() < args.loss:
                continue

            delay = args.delay_ms
            if args.jitter_ms > 0.0:
                delay += rng.uniform(-args.jitter_ms, args.jitter_ms)
            if args.reorder_prob > 0.0 and rng.random() < args.reorder_prob:
                delay += rng.uniform(30.0, 50.0)
            if delay < 0.0:
                delay = 0.0

            if delay == 0.0 and args.reorder_prob == 0.0 and args.jitter_ms == 0.0:
                tx_sock.sendto(data, dest)
            else:
                due = time.monotonic() + (delay / 1000.0)
                with cond:
                    counter += 1
                    heapq.heappush(heap, (due, counter, data))
                    cond.notify()
    except KeyboardInterrupt:
        pass
    finally:
        with cond:
            stop_flag = True
            cond.notify_all()
        t.join(timeout=1.0)
        rx_sock.close()
        tx_sock.close()


if __name__ == "__main__":
    main()
