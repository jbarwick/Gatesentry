#!/usr/bin/env bash
# Publish the GateSentry image to Docker Hub org eitssg.
# Login is the user jbarwick (a member of that org). This is not the NAS path.
# The NAS image is published with ./release.sh and installed with ./deploy.sh.
#
# Version is GATESENTRY_VERSION in main.go.
# Tags: eitssg/gatesentry:<ver> and eitssg/gatesentry:latest
#
# Prerequisite: ./build.sh (bin/gatesentrybin) and a local Docker daemon.
#
# Usage:
#   ./publish-docker.sh
#   ./publish-docker.sh --no-latest
#   ./publish-docker.sh --dry-run
#
# Environment:
#   DOCKERHUB_USERNAME   default jbarwick
#   DOCKERHUB_TOKEN      Docker Hub personal access token
#   DOCKERHUB_PASSWORD   used when DOCKERHUB_TOKEN is unset

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

ORG="eitssg"
IMAGE_NAME="gatesentry"
README_FILE="${ROOT}/docs/DOCKERHUB_README_V2.md"
PUSH_LATEST=true
DRY_RUN=false

usage() {
    sed -n '2,19p' "$0" | sed 's/^# \?//'
}

version_from_source() {
    grep -E 'GATESENTRY_VERSION[[:space:]]*=' main.go \
        | head -1 \
        | sed -n 's/.*"\([^"]*\)".*/\1/p'
}

run() {
    if [[ "$DRY_RUN" == true ]]; then
        echo "[dry-run] $*"
    else
        "$@"
    fi
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --no-latest) PUSH_LATEST=false; shift ;;
        --dry-run) DRY_RUN=true; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
    esac
done

VERSION="$(version_from_source)"
if [[ -z "$VERSION" ]]; then
    echo "error: could not read GATESENTRY_VERSION from main.go" >&2
    exit 1
fi

if [[ ! -x bin/gatesentrybin ]]; then
    echo "error: bin/gatesentrybin missing — run ./build.sh first" >&2
    exit 1
fi

HUB_USER="${DOCKERHUB_USERNAME:-jbarwick}"
HUB_PASS="${DOCKERHUB_TOKEN:-${DOCKERHUB_PASSWORD:-}}"
if [[ -z "$HUB_PASS" ]]; then
    echo "error: set DOCKERHUB_TOKEN or DOCKERHUB_PASSWORD" >&2
    echo "  login user is ${HUB_USER}; the image is ${ORG}/${IMAGE_NAME}" >&2
    exit 1
fi

REPO="${ORG}/${IMAGE_NAME}"

echo "Publish ${VERSION} to Docker Hub"
echo "  User:  ${HUB_USER}"
echo "  Image: ${REPO}:${VERSION}"
echo ""

echo "── Packaging image ───────────────────────────────────────────"
run docker build -t "${IMAGE_NAME}:${VERSION}" -t "${REPO}:${VERSION}" .

if [[ "$PUSH_LATEST" == true ]]; then
    run docker tag "${REPO}:${VERSION}" "${REPO}:latest"
fi

echo "── Logging in to Docker Hub ──────────────────────────────────"
if [[ "$DRY_RUN" == true ]]; then
    echo "[dry-run] docker login -u ${HUB_USER} --password-stdin"
else
    printf '%s\n' "$HUB_PASS" | docker login -u "$HUB_USER" --password-stdin
fi

echo "── Pushing ───────────────────────────────────────────────────"
run docker push "${REPO}:${VERSION}"
if [[ "$PUSH_LATEST" == true ]]; then
    run docker push "${REPO}:latest"
fi

if [[ -f "$README_FILE" ]]; then
    echo "── Updating Docker Hub description ───────────────────────────"
    if [[ "$DRY_RUN" == true ]]; then
        echo "[dry-run] PATCH https://hub.docker.com/v2/repositories/${REPO}/"
    else
        HUB_TOKEN=$(curl --noproxy '*' -s -X POST \
            "https://hub.docker.com/v2/users/login/" \
            -H "Content-Type: application/json" \
            -d "{\"username\":\"${HUB_USER}\",\"password\":\"${HUB_PASS}\"}" \
            | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))" 2>/dev/null || true)
        if [[ -z "$HUB_TOKEN" ]]; then
            echo "  image push succeeded; Docker Hub API login did not, so the description was not updated"
        else
            PAYLOAD=$(python3 -c "
import json, sys
full = open(sys.argv[1], encoding='utf-8').read()
print(json.dumps({
    'description': 'DNS filter and HTTPS proxy for a home network.',
    'full_description': full
}))
" "$README_FILE")
            HTTP_CODE=$(curl --noproxy '*' -s -o /dev/null -w "%{http_code}" \
                -X PATCH \
                "https://hub.docker.com/v2/repositories/${REPO}/" \
                -H "Authorization: JWT ${HUB_TOKEN}" \
                -H "Content-Type: application/json" \
                -d "$PAYLOAD")
            if [[ "$HTTP_CODE" == "200" ]]; then
                echo "  description updated from docs/DOCKERHUB_README_V2.md"
            else
                echo "  image push succeeded; description update returned HTTP ${HTTP_CODE}"
                echo "  https://hub.docker.com/r/${REPO}"
            fi
        fi
    fi
fi

echo ""
echo "Pushed ${REPO}:${VERSION}"
if [[ "$PUSH_LATEST" == true ]]; then
    echo "Pushed ${REPO}:latest"
fi
echo "Pull: docker pull ${REPO}:${VERSION}"
