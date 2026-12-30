#!/bin/bash
# Speed against Speex: tools/bench.sh [workerd] [node] [bun]. All three, one after the other, if none is named.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -d node_modules ] || bun install --frozen-lockfile
node_modules/.bin/tsc
mkdir -p .build
for engine in ${@:-workerd node bun}; do
  case $engine in
    workerd) tools/bundle.sh bench/worker.ts .build/bench-worker.mjs
             node_modules/.bin/workerd test bench/config.capnp 2>&1 | grep -v -e '\[ TEST \]' -e '\[ PASS \]' ;;
    node) node_modules/.bin/esbuild bench/local.ts --outfile=.build/bench-local.mjs --bundle --minify --format=esm --platform=node --main-fields=module,main --conditions=production --log-level=warning
          node .build/bench-local.mjs ;;
    bun) bun .build/bench-local.mjs ;;
  esac
done
