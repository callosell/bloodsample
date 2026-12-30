#!/bin/bash
# Builds packages/bloodsample/bloodsample.wasm. Needs Blood, and wasi-sdk 35 in WASI_SDK or in .toolchain/wasi-sdk.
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
# `--emit-header` also keeps every export in the module.
OUT=packages/bloodsample/bloodsample.wasm
mkdir -p .build
BLOOD_CC="$PWD/tools/clang" BLOOD_WASM_LD="$WASI_SDK/bin/wasm-ld" BLOOD_OBJ_CACHE=0 \
  blood build bloodsample --emit cdylib --emit-header .build/bloodsample.h --target wasm32-unknown-unknown -o "$OUT"
# Bun 1.5 can get these wrong on x86. See `Sample` in src/floats.blood.
if "$WASI_SDK/bin/llvm-objdump" -d "$OUT" | grep -qE 'f(32|64)(x[24])?\.p?(min|max)'; then
  echo "The module has a min or max of floats. Clip in integers instead." >&2
  exit 1
fi
ls -l "$OUT"
