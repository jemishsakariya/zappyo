# syntax=docker/dockerfile:1
# The migrate image (decision 0031 section 3, BE-0036): the one-off setup step of every deploy. It prepares
# Garage storage, applies the database migrations with the Prisma CLI and loads the reference data, then
# exits. Compose starts the API and the worker only after it succeeded. Build from the repository root:
#   docker build -f infrastructure/docker/migrate.Dockerfile -t zappyo-migrate .
# Run: `setup` (the default) or `first-admin` (invites SEED_ADMIN_EMAIL once). It holds no demo data and
# no demo seed (decision 0024). Configuration comes only from environment variables at run time.

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TURBO_TELEMETRY_DISABLED=1 \
    NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

# Install with the lockfile and build the package and the internal packages it uses. Install scripts are
# off; only Prisma runs its own, which downloads the schema engine `prisma migrate deploy` needs. Behind a
# network that re-signs TLS, pass its certificate as a build secret (`--secret id=extra_ca,src=ca.crt`): it
# is used for the downloads only and is not stored in the image.
FROM base AS build
COPY . .
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi \
 && pnpm install --frozen-lockfile --ignore-scripts --filter "@zappyo/migrate..." \
 && pnpm rebuild prisma @prisma/engines \
 && pnpm exec turbo run build --filter "@zappyo/migrate"
# A self-contained folder: the compiled entry, its production dependencies (the Prisma CLI among them), the
# schema, the migrations and the Prisma configuration from packages/database, and the schema engine.
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi \
 && pnpm --filter "@zappyo/migrate" deploy --prod --legacy --prefer-offline --ignore-scripts /out \
 && rm -rf /out/src /out/tsconfig*.json /out/vitest*.ts /out/eslint.config.js \
 && mkdir -p /out/prisma /out/engines \
 && cp packages/database/prisma.config.ts /out/prisma.config.ts \
 && cp packages/database/prisma/schema.prisma /out/prisma/schema.prisma \
 && cp -r packages/database/prisma/migrations /out/prisma/migrations \
 && cp node_modules/.pnpm/@prisma+engines@*/node_modules/@prisma/engines/schema-engine-linux-musl-* \
       /out/engines/schema-engine

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS runtime
# npm, npx, Corepack and Yarn come with the Node image but nothing here runs them: removing them keeps their
# own dependencies, and those dependencies' advisories, out of the image (the Trivy scan, kyp/deployment.md
# section 3). `apk upgrade` takes the fixes Alpine has published since the pinned base image was built, so a
# fixed package (busybox, for example) does not wait for a new Node image (decision 0037).
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production \
    PRISMA_SCHEMA_ENGINE_BINARY=/app/engines/schema-engine \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    CHECKPOINT_DISABLE=1
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
ENTRYPOINT ["node", "dist/main.js"]
CMD ["setup"]
