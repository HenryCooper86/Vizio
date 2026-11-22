#!/usr/bin/env bash
# The checks CI's `test` job runs, on this machine: the gate to pass before a
# push to main or a deploy while GitHub Actions is off, and a quicker way to
# know than waiting for it when it is on (rulings R176).
#
#   ops/verify.sh           unit tests, the companion's unit tests, type-check
#                           and build, the browser smoke tests, the deploy
#                           script's tests: what .github/workflows/ci.yml runs
#   ops/verify.sh --quick   unit tests, the companion's unit tests and the type
#                           check only (about a minute)
#
# It does not build the Vizio Lab images: those need Docker and a long while
# (`npm run lab:test`), so run them yourself after a change under lab/.
set -euo pipefail
cd "$(dirname "$0")/.."

quick=0
for arg in "$@"; do
  case "$arg" in
    --quick) quick=1 ;;
    -h | --help)
      sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "verify: unknown option $arg (try --help)" >&2
      exit 2
      ;;
  esac
done

started=$(date +%s)
step() { printf '\n== %s\n' "$1"; }

# The README's floor; an older Node fails in odd places.
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 12) ? 0 : 1)' || {
  echo "verify: Node 22.12 or newer is needed (this is $(node --version))" >&2
  exit 1
}

if [ -n "$(git status --porcelain 2>/dev/null)" ]; then
  echo "verify: note: there are uncommitted changes, so this checks your working tree, not the last commit."
fi

step "Unit tests"
npm test

step "Vizio Lab companion unit tests"
npm run lab:unit

if [ "$quick" = 1 ]; then
  step "Type check"
  npx tsc --noEmit
  printf '\nverify: quick checks passed in %ss (no build, no browser tests).\n' "$(($(date +%s) - started))"
  exit 0
fi

step "Type-check and build"
npm run build

# Playwright would reuse a server already on the port, and so test whatever
# build that server holds instead of the one just made.
if (exec 3<>/dev/tcp/127.0.0.1/4173) 2>/dev/null; then
  echo "verify: something is already listening on 127.0.0.1:4173 (an old 'npm run preview'?). Stop it and run this again." >&2
  exit 1
fi

step "Browser smoke tests"
CI=1 npx playwright test

step "Deploy script tests"
python3 ops/test-release.py

printf '\nverify: all checks passed in %ss.\n' "$(($(date +%s) - started))"
