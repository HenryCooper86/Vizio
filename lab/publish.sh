#!/usr/bin/env bash
# Build Vizio Lab for amd64 and arm64 and push it to GitHub's registry as
# ghcr.io/henrycooper86/vizio-lab:<version> and :latest, the version taken
# from package.json. The owner's step, like deploying: run it from a clean,
# committed tree after `docker login ghcr.io`. Needs a buildx builder that can
# build both platforms (Docker Desktop's and OrbStack's can).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "publish: the tree has uncommitted changes; commit them first" >&2
  exit 1
fi

IMAGE=ghcr.io/henrycooper86/vizio-lab
VERSION=$(node -p "require('./package.json').version")

docker buildx build \
  --platform linux/amd64,linux/arm64 \
  --file lab/Dockerfile \
  --build-arg "VIZIO_LAB_VERSION=$VERSION" \
  --tag "$IMAGE:$VERSION" \
  --tag "$IMAGE:latest" \
  --push \
  .

echo "published $IMAGE:$VERSION and :latest"
