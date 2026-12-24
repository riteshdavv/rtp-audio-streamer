#!/usr/bin/env bash
set -euo pipefail

# Linux only: add simulated delay, jitter, loss, and reordering on loopback (lo).
# Requires root / CAP_NET_ADMIN and the sch_netem kernel module.
# ALWAYS run scripts/netem_off.sh afterwards.

sudo tc qdisc add dev lo root netem delay 20ms 10ms loss 5% reorder 25% 50%
echo "netem enabled on lo. Run scripts/netem_off.sh when done."
