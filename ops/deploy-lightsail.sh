#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${VIZIO_SSH_KEY:?Set VIZIO_SSH_KEY to your local PEM file path}"
VIZIO_HOST="${VIZIO_HOST:-ubuntu@13.125.192.196}"
if [[ ! "$VIZIO_HOST" =~ ^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$ ]]; then
  echo 'Invalid SSH target.' >&2; exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo 'Commit the release before deploying.' >&2; exit 1
fi
npm test -- --maxWorkers=2
npm run build
release="$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD)"
archive="$(mktemp -t vizio-release)"
trap 'rm -f "$archive"' EXIT
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$archive" -C dist . -C .. THIRD_PARTY_NOTICES.md
ssh_opts=(-i "$VIZIO_SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15)
ssh "${ssh_opts[@]}" "$VIZIO_HOST" "mkdir -p /var/www/vizio/releases/$release"
scp "${ssh_opts[@]}" "$archive" "$VIZIO_HOST:/var/www/vizio/releases/$release/build.tar.gz"
ssh "${ssh_opts[@]}" "$VIZIO_HOST" bash -s -- "$release" <<'REMOTE'
set -euo pipefail
release="$1"
cd "/var/www/vizio/releases/$release"
tar -xzf build.tar.gz
rm build.tar.gz
# The site opens on the overview and the editor is at /app (nginx tries
# $uri.html). The build keeps the editor as index.html, as the dev server and
# the tests use it, so the release swaps the two here; /welcome still opens the
# overview. The health check below then compares / with the overview.
if [[ -f welcome.html ]]; then
  cat index.html > app.html
  cat welcome.html > index.html
fi
# Keep fingerprinted chunks reachable for tabs opened on any retained release.
mkdir -p /var/www/vizio/shared/assets
for assets in /var/www/vizio/releases/*/assets; do
  [[ -d "$assets" ]] || continue
  # Append-only: an asset already there is never overwritten (-n warns on coreutils 9.4; --update=none, 9.3+, does not).
  cp -a --update=none "$assets/." /var/www/vizio/shared/assets/
done
previous="$(readlink /var/www/vizio/current || true)"
ln -sfn "/var/www/vizio/releases/$release" /var/www/vizio/next
mv -Tf /var/www/vizio/next /var/www/vizio/current
if ! curl -fsS --max-time 20 -H 'Host: 13.125.192.196' http://127.0.0.1/ | cmp -s - index.html; then
  if [[ -n "$previous" ]]; then
    ln -sfn "$previous" /var/www/vizio/next
    mv -Tf /var/www/vizio/next /var/www/vizio/current
  else
    rm /var/www/vizio/current
  fi
  echo 'Release health check failed.' >&2; exit 1
fi
printf 'Active release: %s\nPrevious release: %s\n' "$release" "$previous"
REMOTE
