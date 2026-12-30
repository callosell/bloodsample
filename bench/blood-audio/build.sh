#!/bin/bash
# Builds bench/blood-audio.wasm, as tools/build.sh does for the package.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH" WASI_SDK="${WASI_SDK:-$PWD/../../.toolchain/wasi-sdk}"
BLOOD_CC="$PWD/../../tools/clang" BLOOD_WASM_LD="$WASI_SDK/bin/wasm-ld" BLOOD_OBJ_CACHE=0 \
  blood build blood_audio --emit cdylib --emit-header ../../.build/blood-audio.h --target wasm32-unknown-unknown -o ../blood-audio.wasm
