#!/usr/bin/env bash
# Build the Vizio Lab images for amd64 and arm64 and push them to GitHub's registry, each as
# ghcr.io/henrycooper86/<image>:<version> and :latest, the version taken from package.json.
#
#   ./lab/publish.sh            # every family: vizio-lab, vizio-lab-avr, vizio-lab-esp32, vizio-lab-esp32-qemu, vizio-lab-pico
#   ./lab/publish.sh avr pico   # only these families
#
# The owner's step, like deploying: run it from a clean, committed tree after `docker login ghcr.io`.
#
# A two-platform build needs a buildx builder with the docker-container driver (the default
# `docker` driver of OrbStack and Docker Desktop builds one platform at a time and can't push a
# multi-platform image), so the script makes one, named vizio-lab, the first time.
# `docker buildx rm vizio-lab` removes it.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain)" ]; then
  echo "publish: the tree has uncommitted changes; commit them first" >&2
  exit 1
fi

VERSION=$(node -p "require('./package.json').version")
BUILDER=vizio-lab
FAMILIES=("$@")
[ ${#FAMILIES[@]} -eq 0 ] && FAMILIES=(linux avr esp32 esp32-qemu pico)

if ! docker buildx inspect "$BUILDER" >/dev/null 2>&1; then
  docker buildx create --name "$BUILDER" --driver docker-container
fi

for family in "${FAMILIES[@]}"; do
  case "$family" in
    linux) IMAGE=ghcr.io/henrycooper86/vizio-lab; DOCKERFILE=lab/Dockerfile ;;
    avr | esp32 | esp32-qemu | pico) IMAGE=ghcr.io/henrycooper86/vizio-lab-$family; DOCKERFILE=lab/Dockerfile.$family ;;
    *) echo "publish: unknown family '$family' (linux, avr, esp32, esp32-qemu, pico)" >&2; exit 1 ;;
  esac
  docker buildx build \
    --builder "$BUILDER" \
    --platform linux/amd64,linux/arm64 \
    --file "$DOCKERFILE" \
    --build-arg "VIZIO_LAB_VERSION=$VERSION" \
    --tag "$IMAGE:$VERSION" \
    --tag "$IMAGE:latest" \
    --push \
    .
  echo "published $IMAGE:$VERSION and :latest"
done
