#!/bin/bash
# Runs a command on Linux in Docker: tools/linux.sh amd64|arm64 [command]. The tests of the package,
# if none is named. The architecture that is not the one of this machine is an emulation: right for
# results, wrong for speed.
set -euo pipefail
cd "$(dirname "$0")/.."
ARCH="${1:?amd64 or arm64}"; shift
# workerd does not start without certificates.
docker build --quiet --platform linux/$ARCH --tag bloodsample-$ARCH - > /dev/null <<'END'
FROM node:26-bookworm-slim
RUN apt-get update && apt-get install --yes ca-certificates && npm install --global bun@1.5.0
END
docker run --rm --platform linux/$ARCH -v "$PWD:/from:ro" -v bloodsample-$ARCH:/root/.bun/install/cache bloodsample-$ARCH bash -c '
  set -euo pipefail
  mkdir /work && cd /from
  tar -c --exclude=./node_modules --exclude=./.toolchain --exclude=./.build --exclude=./.git --exclude=dist . | tar -x -C /work
  cd /work
  bun install --frozen-lockfile --silent
  '"${*:-tools/test-package.sh}"
