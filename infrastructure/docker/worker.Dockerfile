# syntax=docker/dockerfile:1
# The worker (BullMQ) image (kyp/deployment.md section 3). Build from the repository root:
#   docker build -f infrastructure/docker/worker.Dockerfile -t zappyo-worker .
# Configuration comes only from environment variables at run time; nothing environment-specific is built in.

ARG NODE_IMAGE=node:24-alpine

FROM ${NODE_IMAGE} AS base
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
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi \
 && pnpm --filter "@zappyo/worker" deploy --prod --legacy --prefer-offline --ignore-scripts /out \
 && rm -rf /out/src /out/test /out/tsconfig*.json /out/vitest*.ts /out/eslint.config.js

FROM ${NODE_IMAGE} AS runtime
# The image's commit (`--build-arg SENTRY_RELEASE=<commit>`): every error report names its release
# (decision 0031 section 5). Empty when not given, which the app reads as "not set".
ARG SENTRY_RELEASE=""
ENV SENTRY_RELEASE=${SENTRY_RELEASE}
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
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
