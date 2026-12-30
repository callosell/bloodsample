#!/bin/bash
# Builds bloodsample.wasm. Needs Blood, and wasi-sdk 35 in WASI_SDK or in .toolchain/wasi-sdk.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
export WASI_SDK="${WASI_SDK:-$PWD/.toolchain/wasi-sdk}"
if [ ! -x "$WASI_SDK/bin/clang" ]; then
  echo "No wasi-sdk at $WASI_SDK. Unpack wasi-sdk 35 there, or set WASI_SDK." >&2
  echo "https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-35" >&2
  exit 1
fi
# BLOOD_CC is set only here: a wasm-only Clang makes `blood test` refuse every test. The object
# cache does not know about the flag in tools/clang, so it stays off.
BLOOD_CC="$PWD/tools/clang" BLOOD_WASM_LD="$WASI_SDK/bin/wasm-ld" BLOOD_OBJ_CACHE=0 \
  blood build bloodsample.root --emit cdylib --target wasm32-unknown-unknown -o bloodsample.wasm
ls -l bloodsample.wasm
