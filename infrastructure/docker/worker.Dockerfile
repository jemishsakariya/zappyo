# syntax=docker/dockerfile:1
# The worker (BullMQ) image (kyp/deployment.md section 3). Build from the repository root:
#   docker build -f infrastructure/docker/worker.Dockerfile -t zappyo-worker .
# Configuration comes only from environment variables at run time; nothing environment-specific is built in.

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TURBO_TELEMETRY_DISABLED=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

# Install with the lockfile and build the app and the internal packages it uses. Install scripts are off
# (the Git hooks need a Git clone); only the packages that must build something run theirs. Behind a network that
# re-signs TLS, pass its certificate as a build secret (`--secret id=extra_ca,src=ca.crt`): it is used for
# the downloads only and is not stored in the image.
FROM base AS build
COPY . .
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi \
 && pnpm install --frozen-lockfile --ignore-scripts --filter "@zappyo/worker..." \
 && pnpm rebuild argon2 prisma @prisma/engines \
 && pnpm exec turbo run build --filter "@zappyo/worker"
# A self-contained folder: the app's compiled output and its production dependencies only. No install
# scripts: argon2 loads its prebuilt binary at run time and Prisma (with the pg adapter) needs no engine.
# The Prisma CLI and TypeScript, which @prisma/client names as optional peers, are pruned: migrations run
# from the migrate image (decision 0031 section 3, scripts/src/docker/prune-node-modules.ts).
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi \
 && pnpm --filter "@zappyo/worker" deploy --prod --legacy --prefer-offline --ignore-scripts /out \
 && rm -rf /out/src /out/test /out/tsconfig*.json /out/vitest*.ts /out/eslint.config.js \
 && node scripts/src/docker/prune-node-modules.ts /out

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS runtime
# npm, npx, Corepack and Yarn come with the Node image but nothing here runs them: removing them keeps their
# own dependencies, and those dependencies' advisories, out of the image (the Trivy scan, kyp/deployment.md
# section 3). `apk upgrade` takes the fixes Alpine has published since the pinned base image was built, so a
# fixed package (busybox, for example) does not wait for a new Node image (decision 0037).
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

# The image's commit (`--build-arg SENTRY_RELEASE=<commit>`): every error report names its release
# (decision 0031 section 5). Empty when not given, which the app reads as "not set".
ARG SENTRY_RELEASE=""
ENV SENTRY_RELEASE=${SENTRY_RELEASE}
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Where builds are extracted (WORKER_TEMP_DIR in docker-compose.prod.yml). Made here and owned by node, so a
# fresh volume mounted on it starts writable while the rest of the file system is read-only.
RUN install -d -o node -g node /var/lib/zappyo-worker
USER node
# The status server answers inside the container network only; the proxy never forwards to it.
ENV WORKER_STATUS_HOST=0.0.0.0 \
    WORKER_STATUS_PORT=4002 \
    TMPDIR=/tmp
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${WORKER_STATUS_PORT}/health/live" || exit 1
# A stop lets running jobs finish (WORKER_SHUTDOWN_TIMEOUT_MS); give Compose a longer stop_grace_period.
STOPSIGNAL SIGTERM
CMD ["node", "dist/main.js"]
