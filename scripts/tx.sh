#!/usr/bin/env bash
# Sign and broadcast one realm call on Onyx with a local gnokey key.
# Usage: scripts/tx.sh <key> <pkgpath> <func> [--send 1000ugnot] [--gas 50000000] [args...]
# The key password is read from ~/.gno/range-keeper/password (testnet keys only).
set -euo pipefail

KEY="$1"; PKG="$2"; FUNC="$3"; shift 3
SEND=""
GAS="${GAS:-50000000}"
ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --send) SEND="$2"; shift 2 ;;
    --gas) GAS="$2"; shift 2 ;;
    *) ARGS+=(-args "$1"); shift ;;
  esac
done

REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
CHAIN="${CHAIN:-onyx-1}"
FEE=$(( GAS / 1000 + 1 ))ugnot

SEND_FLAG=()
[[ -n "$SEND" ]] && SEND_FLAG=(-send "$SEND")

"$HOME/.gno/bin/gnokey" maketx call \
  -pkgpath "$PKG" -func "$FUNC" ${ARGS[@]+"${ARGS[@]}"} ${SEND_FLAG[@]+"${SEND_FLAG[@]}"} \
  -gas-fee "$FEE" -gas-wanted "$GAS" \
  -broadcast -chainid "$CHAIN" -remote "$REMOTE" \
  -insecure-password-stdin "$KEY" < "$HOME/.gno/range-keeper/password"
