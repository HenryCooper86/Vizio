#!/usr/bin/env bash
# Build Vizio Lab for amd64 and arm64 and push it to GitHub's registry as
# ghcr.io/henrycooper86/vizio-lab:<version> and :latest, the version taken
# from package.json. The owner's step, like deploying: run it from a clean,
# committed tree after `docker login ghcr.io`.
#
# A two-platform build needs a buildx builder with the docker-container
# driver (the default `docker` driver of OrbStack and Docker Desktop builds one
# platform at a time and can't push a multi-platform image), so the script
# makes one, named vizio-lab, the first time. `docker buildx rm vizio-lab`
# removes it.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "publish: the tree has uncommitted changes; commit them first" >&2
  exit 1
fi

IMAGE=ghcr.io/henrycooper86/vizio-lab
VERSION=$(node -p "require('./package.json').version")
BUILDER=vizio-lab

if ! docker buildx inspect "$BUILDER" >/dev/null 2>&1; then
  docker buildx create --name "$BUILDER" --driver docker-container
fi

docker buildx build \
  --builder "$BUILDER" \
  --platform linux/amd64,linux/arm64 \
  --file lab/Dockerfile \
  --build-arg "VIZIO_LAB_VERSION=$VERSION" \
  --tag "$IMAGE:$VERSION" \
  --tag "$IMAGE:latest" \
  --push \
  .

echo "published $IMAGE:$VERSION and :latest"
