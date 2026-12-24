#!/usr/bin/env bash
# Builds the image and deploys it to Docker Swarm. Run on a manager node:
#   SITE=sloboda.example.com ./deploy/deploy.sh
# Settings:
#   SITE       your domain, or :80 for plain HTTP without a certificate
#   REGISTRY   for several nodes: where to push the image, for example ghcr.io/you
#   PLATFORM   build for another architecture, for example linux/amd64
#   STACK      name of the stack, sloboda by default
set -euo pipefail
cd "$(dirname "$0")/.."

: "${SITE:?set SITE to your domain, for example SITE=sloboda.example.com}"
STACK=${STACK:-sloboda}
[ "$(docker info --format '{{.Swarm.ControlAvailable}}')" = true ] || { echo "This machine is not a Swarm manager. Start with: docker swarm init" >&2; exit 1; }

version=$(sed -n 's/.*"version": "\([0-9][^"]*\)".*/\1/p' package.json | head -1)
# every commit gets its own tag, so Swarm always notices an update
TAG=$version-$(git rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M%S)
[ -z "$(git status --porcelain 2>/dev/null)" ] || TAG=$TAG-$(date +%H%M%S)
IMAGE=${REGISTRY:+$REGISTRY/}sloboda
CADDYFILE_HASH=$( (sha256sum deploy/Caddyfile 2>/dev/null || shasum -a 256 deploy/Caddyfile) | cut -c1-12)
export SITE TAG IMAGE CADDYFILE_HASH

docker build ${PLATFORM:+--platform "$PLATFORM"} -t "$IMAGE:$TAG" .
if [ -n "${REGISTRY:-}" ]; then docker push "$IMAGE:$TAG"; resolve=always; else resolve=never; fi

# the game and the certificates stay on one labelled node, next to their volumes
if [ -z "$(docker node ls --filter node.label=sloboda=true -q)" ]; then
  docker node update --label-add sloboda=true "$(docker info --format '{{.Swarm.NodeID}}')" >/dev/null
  echo "This node will hold the rooms and certificates (label sloboda=true)."
fi

docker stack deploy --with-registry-auth --resolve-image "$resolve" --prune -c deploy/stack.yml "$STACK"
echo "Deployed $IMAGE:$TAG. Watch the update with: docker service ps ${STACK}_game"
