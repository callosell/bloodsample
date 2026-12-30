#!/bin/bash
# Every test: Blood's own, then the package.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
blood check
blood test
blood lint
tools/test-package.sh
