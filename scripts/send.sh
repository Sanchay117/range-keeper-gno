#!/usr/bin/env bash
# Send test GNOT on Onyx from one local gnokey key to an address.
# Usage: scripts/send.sh <key> <g1address> <amount in GNOT, whole number>
# The key password is read from ~/.gno/range-keeper/password (testnet keys only).
set -euo pipefail

KEY="$1"; TO="$2"; GNOT="$3"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
CHAIN="${CHAIN:-onyx-1}"

"$HOME/.gno/bin/gnokey" maketx send \
  -to "$TO" -send "${GNOT}000000ugnot" \
  -gas-fee 100000ugnot -gas-wanted 2000000 \
  -broadcast -chainid "$CHAIN" -remote "$REMOTE" \
  -insecure-password-stdin "$KEY" < "$HOME/.gno/range-keeper/password"
