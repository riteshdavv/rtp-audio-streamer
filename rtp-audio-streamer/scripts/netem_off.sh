#!/usr/bin/env bash
set -euo pipefail

# Linux only: remove tc netem qdisc from loopback (lo).
sudo tc qdisc del dev lo root
echo "netem removed from lo."
