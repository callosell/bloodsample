#!/bin/bash
# Runs a command on x86-64 Linux in Docker: tools/x86.sh [command]. The tests of the package, if none
# is named. On a Mac with an Apple chip this is an emulation: right for results, wrong for speed.
set -euo pipefail
cd "$(dirname "$0")/.."
# workerd does not start without certificates.
docker build --quiet --platform linux/amd64 --tag bloodsample-x86 - > /dev/null <<'END'
FROM node:26-bookworm-slim
RUN apt-get update && apt-get install --yes ca-certificates && npm install --global bun@1.5.0
END
docker run --rm --platform linux/amd64 -v "$PWD:/from:ro" -v bloodsample-x86:/root/.bun/install/cache bloodsample-x86 bash -c '
  set -euo pipefail
  mkdir /work && cd /from
  tar -c --exclude=./node_modules --exclude=./.toolchain --exclude=./.build --exclude=./.git --exclude=dist . | tar -x -C /work
  cd /work
  bun install --frozen-lockfile --silent
  '"${*:-tools/test-package.sh}"
