#!/usr/bin/env bash
# Run: bash .github/scripts/changed-areas.test.sh
set -euo pipefail
cd "$(dirname "$0")"
failed=0
# expect "<backend> <frontend> <marketing>" <changed path>...
expect() {
  local want=$1 got; shift
  got=$(printf '%s\n' "$@" | bash ./changed-areas.sh | cut -d= -f2 | paste -sd' ')
  [ "$got" = "$want" ] || { echo "FAIL [$*]: want $want, got $got" >&2; failed=1; }
}
expect "true false false" backend/cmd/api/main.go
expect "false true false" frontend/src/app/page.tsx odd/tasks/ui-audit-fixes.md
expect "false false true" marketing/src/pages/index.astro
expect "true true false" backend/go.mod frontend/package.json
expect "false true true" marketing/src/styles/tokens.css
expect "false true true" marketing/src/assets/fonts/geist.woff2
expect "true true false" docs/contracts/audit-log-v1.md
expect "false true false" docs/psychometrics/consent-notice-v1.md
expect "false true false" design/screens/assets/base.css
expect "false false false" docs/aws/README.md design/system.md infra/README.md README.md .github/workflows/e2e.yml
expect "true true true" .github/workflows/ci.yml
expect "true true true" .github/scripts/changed-areas.sh
expect "true true true" something-new/file.txt
expect "true true true" ""
# `pnpm test` runs "${RUN_TESTS:-} vitest": that variable set to "true" in CI passes without running a test.
if grep -nE '^ *RUN_TESTS:' ../workflows/*.yml; then
  echo "FAIL: RUN_TESTS is the test scripts' command prefix; use another name" >&2; failed=1
fi
[ "$failed" = 0 ] && echo "changed-areas: ok"
exit "$failed"
