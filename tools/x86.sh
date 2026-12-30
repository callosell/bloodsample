#!/bin/bash
# Runs a command on x86-64 Linux in Docker: tools/x86.sh [command]. The tests of the package, if none
# is named. On a Mac with an Apple chip this is an emulation: right for results, wrong for speed.
set -euo pipefail
cd "$(dirname "$0")/.."
docker run --rm --platform linux/amd64 -v "$PWD:/from:ro" -v bloodsample-x86:/root/.bun/install/cache node:26-bookworm-slim bash -c '
  set -euo pipefail
  mkdir /work && cd /from
  tar -c --exclude=./node_modules --exclude=./.toolchain --exclude=./.build --exclude=./.git --exclude=dist . | tar -x -C /work
  cd /work
  # workerd does not start without certificates.
  (apt-get update && apt-get install --yes ca-certificates) > /dev/null 2>&1
  npm install --global --silent bun@1.5.0
  bun install --frozen-lockfile --silent
  '"${*:-tools/test-package.sh}"
