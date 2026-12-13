#!/usr/bin/env bash
# Deploys a source archive read from stdin: git archive --format=tar.gz <commit> | ssh deploy@vm /opt/qore/deploy.sh
# Installed on the VM as /opt/qore/deploy.sh.
set -euo pipefail

ROOT=/opt/qore
TAG=$(date -u +%Y%m%d%H%M%S)
RELEASE="$ROOT/releases/$TAG"

exec 9>"$ROOT/deploy.lock"
flock -w 900 9 || { echo 'Another deploy is still running' >&2; exit 1; }

mkdir -p "$RELEASE"
tar -xz --no-same-owner -C "$RELEASE"

compose() { # <tag> <compose args...>
    local tag=$1
    shift
    IMAGE_TAG=$tag docker compose -f "$ROOT/releases/$tag/deploy/docker-compose.yml" "$@"
}

PREVIOUS=$(cat "$ROOT/current" 2>/dev/null || true)

# A failed build stops here: the running version is not touched.
docker build -t "qore:$TAG" -f "$RELEASE/deploy/Dockerfile" "$RELEASE"

if ! compose "$TAG" up -d --remove-orphans --wait --wait-timeout 120; then
    echo 'New version is unhealthy' >&2
    compose "$TAG" logs --tail 50 api >&2 || true
    if [ -n "$PREVIOUS" ]; then
        echo "Rolling back to $PREVIOUS" >&2
        compose "$PREVIOUS" up -d --remove-orphans --wait --wait-timeout 120
    fi
    exit 1
fi

echo "$TAG" >"$ROOT/current"

# Keep the new and the previous version for rollback.
for dir in "$ROOT"/releases/*/; do
    old=$(basename "$dir")
    if [ "$old" != "$TAG" ] && [ "$old" != "$PREVIOUS" ]; then
        rm -rf "$dir"
        docker image rm "qore:$old" >/dev/null 2>&1 || true
    fi
done
docker image prune -f >/dev/null
docker builder prune -f --keep-storage 5GB >/dev/null 2>&1 || true

echo "Deployed $TAG"
