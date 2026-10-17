#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${VIZIO_SSH_KEY:?Set VIZIO_SSH_KEY to your local PEM file path}"
VIZIO_HOST="${VIZIO_HOST:-ubuntu@18.220.202.124}"
if [[ ! "$VIZIO_HOST" =~ ^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$ ]]; then
  echo 'Invalid SSH target.' >&2; exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo 'Commit the release before deploying.' >&2; exit 1
fi
npm test -- --maxWorkers=2
npm run test:server
npm run build
release="$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short HEAD)"
archive="$(mktemp -t vizio-release)"
trap 'rm -f "$archive"' EXIT
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$archive" -C dist . -C .. server/index.js server/package.json shared/assistant-providers.js shared/package.json THIRD_PARTY_NOTICES.md
ssh_opts=(-i "$VIZIO_SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15)
ssh "${ssh_opts[@]}" "$VIZIO_HOST" "mkdir -p /var/www/vizio/releases/$release"
scp "${ssh_opts[@]}" "$archive" "$VIZIO_HOST:/var/www/vizio/releases/$release/build.tar.gz"
ssh "${ssh_opts[@]}" "$VIZIO_HOST" bash -s -- "$release" <<'REMOTE'
set -euo pipefail
release="$1"
# Install the reviewed service once before the first relay-enabled deployment.
test -x /usr/local/bin/node
/usr/local/bin/node -e 'if (Number(process.versions.node.split(".")[0]) < 20) process.exit(1)'
systemctl cat vizio-ai.service >/dev/null
cd "/var/www/vizio/releases/$release"
tar -xzf build.tar.gz
rm build.tar.gz
# Keep fingerprinted chunks reachable for tabs opened on any retained release.
mkdir -p /var/www/vizio/shared/assets
for assets in /var/www/vizio/releases/*/assets; do
  [[ -d "$assets" ]] || continue
  cp -an "$assets/." /var/www/vizio/shared/assets/
done
previous="$(readlink /var/www/vizio/current || true)"
ln -s "/var/www/vizio/releases/$release" /var/www/vizio/next
mv -Tf /var/www/vizio/next /var/www/vizio/current
relay_healthy() {
  for attempt in {1..20}; do
    if curl -fsS --max-time 2 http://127.0.0.1:3001/api/ai/health | /usr/local/bin/node -e 'let s="";process.stdin.on("data",c=>s+=c);process.stdin.on("end",()=>{try{const j=JSON.parse(s);process.exit(j.enabled === true && j.keyConfigured === false ? 0 : 1)}catch{process.exit(1)}})'; then
      return 0
    fi
    sleep 0.25
  done
  return 1
}
if ! sudo -n systemctl restart vizio-ai.service || ! relay_healthy || ! curl -fsS -H 'Host: 18.220.202.124' http://127.0.0.1/ | cmp -s - index.html; then
  if [[ -n "$previous" ]]; then
    ln -s "$previous" /var/www/vizio/next
    mv -Tf /var/www/vizio/next /var/www/vizio/current
  else
    rm /var/www/vizio/current
  fi
  if [[ -n "$previous" && -f "$previous/server/index.js" ]]; then
    sudo -n systemctl restart vizio-ai.service || true
  else
    sudo -n systemctl stop vizio-ai.service || true
  fi
  echo 'Release health check failed.' >&2; exit 1
fi
printf 'Active release: %s\nPrevious release: %s\n' "$release" "$previous"
REMOTE
