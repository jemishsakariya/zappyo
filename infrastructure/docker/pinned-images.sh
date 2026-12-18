#!/bin/sh
# Prints, once each, the outside images named by tag and digest in the given files: by default the Dockerfiles
# and the production Compose files (P8-PL-14, decision 0037). CI pulls this list ahead of a build, as Docker
# Hub limits anonymous pulls; scripts/src/docker/pinned-images.test.ts checks every outside image is pinned.
set -eu
cd "$(dirname "$0")/../.."
if [ "$#" -eq 0 ]; then
  set -- infrastructure/docker/*.Dockerfile docker-compose.prod.yml infrastructure/production/check/*.yml \
    infrastructure/backup/check/*.yml
fi
grep -hoE '[a-z0-9][a-z0-9._/-]*:[A-Za-z0-9._-]+@sha256:[0-9a-f]{64}' "$@" | LC_ALL=C sort -u
