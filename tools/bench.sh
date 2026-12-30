#!/bin/bash
# Speed against Speex and alawmulaw: SET=phone tools/bench.sh [workerd] [node] [bun]. All three,
# one after the other, if none is named. SET is phone, for the phone rates and the codecs, other, for
# the other ratios, or libraries, for other resamplers.
set -euo pipefail
cd "$(dirname "$0")/.."
export SET="${SET:-phone}"
[ -d node_modules ] || bun install --frozen-lockfile
node_modules/.bin/tsc -p packages/bloodsample
mkdir -p .build
for engine in ${@:-workerd node bun}; do
  case $engine in
    workerd) tools/bundle.sh bench/worker.ts .build/bench-worker.mjs
             node_modules/.bin/workerd test bench/config.capnp 2>&1 | grep -v -e '\[ TEST \]' -e '\[ PASS \]' ;;
    node) node_modules/.bin/esbuild bench/local.ts --outfile=.build/bench-local.mjs --bundle --minify --format=esm --platform=node --main-fields=module,main --conditions=production --log-level=warning
          node .build/bench-local.mjs "$SET" ;;
    bun) bun .build/bench-local.mjs "$SET" ;;
  esac
done
