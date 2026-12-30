#!/bin/bash
# Bundles one file for workerd: tools/bundle.sh in.ts out.mjs
# esbuild and not Bun: Bun's bundler picks an old build of alawmulaw that is 30 times slower.
exec node_modules/.bin/esbuild "$1" --outfile="$2" --bundle --minify --format=esm --log-level=warning \
  --conditions=workerd,worker,browser,production '--external:*.wasm' '--external:*.wav' '--external:node:*' \
  --external:module --external:fs --external:path --external:url --external:crypto \
  '--define:import.meta.url="file:///bundle.mjs"'
