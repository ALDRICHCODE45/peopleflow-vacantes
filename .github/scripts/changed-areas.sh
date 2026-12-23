#!/usr/bin/env bash
# Reads changed paths (one per line) on stdin and prints which areas ci.yml must
# test: backend=…, frontend=…, marketing=… (true or false).
# When unsure it answers true: an unknown path, a CI change or an empty list
# runs everything. Some tests read files of another area; when you add one like
# that, add its path here too.
set -euo pipefail

backend=false frontend=false marketing=false seen=false
all() { backend=true frontend=true marketing=true; }

while IFS= read -r path || [ -n "$path" ]; do
  [ -n "$path" ] || continue
  seen=true
  case "$path" in
    backend/*) backend=true ;;
    frontend/*) frontend=true ;;
    # The app's tests compare its tokens and fonts with the marketing site's.
    marketing/src/styles/* | marketing/src/assets/fonts/*) marketing=true frontend=true ;;
    marketing/*) marketing=true ;;
    docs/contracts/*) backend=true frontend=true ;;
    docs/psychometrics/* | design/screens/*) frontend=true ;;
    .github/workflows/ci.yml | .github/scripts/*) all ;;
    docs/* | design/* | odd/* | infra/* | .github/* | README.md | AGENTS.md | .gitignore) ;;
    *) all ;;
  esac
done
[ "$seen" = true ] || all

echo "backend=$backend"
echo "frontend=$frontend"
echo "marketing=$marketing"
