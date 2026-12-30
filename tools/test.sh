#!/bin/bash
# Every test: Blood's own, then the package against Speex in Node, Bun and workerd.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
[ -d node_modules ] || bun install --frozen-lockfile
blood check
blood test
blood lint
node_modules/.bin/tsc -p packages/bloodsample
node_modules/.bin/tsc -p tests

# These three share nothing, so they run side by side.
mkdir -p .build
node --test tests/*.test.ts > .build/node.log 2>&1 & node=$!
bun test ./tests > .build/bun.log 2>&1 & bun=$!
{ tools/bundle.sh tests/workerd/worker.ts .build/test-worker.mjs &&
  node_modules/.bin/workerd test tests/workerd/config.capnp; } > .build/workerd.log 2>&1 & workerd=$!
failed=0
for name in node bun workerd; do
  if wait "${!name}"; then echo "ok: $name"; else failed=1; echo "FAILED: $name"; cat ".build/$name.log"; fi
done
exit $failed
