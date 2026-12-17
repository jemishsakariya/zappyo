# syntax=docker/dockerfile:1
# The backup image (P8-PL-07, kyp/decisions/0033-backups-from-one-container.md): `pg_dump`,
# encrypted with age to the owner's public key, and an rclone copy of the games and media buckets, both to
# the off-server store. Build from the repository root:
#   docker build -f infrastructure/docker/backup.Dockerfile -t zappyo-backup .
# Commands: `backup` (the default, the daily run), `database`, `list`, `restore-database`, `restore-storage`
# (infrastructure/backup/bin/zappyo-backup). Configuration comes only from environment variables at run time.
#
# It starts from the same PostgreSQL image as the database, so `pg_dump` and `pg_restore` are exactly the
# server's version and, on the server, the base layers are already there. age and rclone are the official
# release builds, downloaded by BuildKit and checked against the SHA-256 written here: a changed file fails
# the build. To move to a new release, change the version and both checksums (from the release's own
# SHA256SUMS for rclone; age publishes none, so hash the downloaded archive).

ARG POSTGRES_IMAGE=postgres:18-alpine
ARG TARGETARCH

FROM ${POSTGRES_IMAGE} AS downloads-amd64
ADD --checksum=sha256:76e009a1d5d9325eeec3f9e0f6140c48f7b06a8cc66cec4d8ce8f1024ffa6c31 \
    https://github.com/rclone/rclone/releases/download/v1.76.1/rclone-v1.76.1-linux-amd64.zip /downloads/rclone.zip
ADD --checksum=sha256:63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd \
    https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz /downloads/age.tar.gz

FROM ${POSTGRES_IMAGE} AS downloads-arm64
ADD --checksum=sha256:3eef4b7ed3f71f9d8c37ab63939caafb35f61441819bb91c53b4ce5c1181c698 \
    https://github.com/rclone/rclone/releases/download/v1.76.1/rclone-v1.76.1-linux-arm64.zip /downloads/rclone.zip
ADD --checksum=sha256:2d6f8a8c3eb30f365103993601a71fce71e57eeccf6a4c43c42192f899eab436 \
    https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-arm64.tar.gz /downloads/age.tar.gz

FROM downloads-${TARGETARCH} AS tools
RUN mkdir /tools \
 && unzip -j -q /downloads/rclone.zip '*/rclone' -d /tools \
 && tar -xzf /downloads/age.tar.gz -C /tools --no-same-owner --strip-components=1 age/age age/age-keygen

FROM ${POSTGRES_IMAGE} AS runtime
# Only the client tools are used: the server's entrypoint and gosu (which only the entrypoint needs) go, so
# nothing here can start a database or switch user.
RUN rm -f /usr/local/bin/docker-entrypoint.sh /usr/local/bin/docker-ensure-initdb.sh \
      /usr/local/bin/docker-enforce-initdb.sh /usr/local/bin/gosu \
 && mkdir -p /usr/local/lib/zappyo-backup /var/lib/zappyo-backup /var/cache/zappyo-backup \
 && chown postgres:postgres /var/lib/zappyo-backup /var/cache/zappyo-backup \
 && chmod 755 /var/lib/zappyo-backup \
 && chmod 700 /var/cache/zappyo-backup
COPY --from=tools --chmod=755 /tools/rclone /tools/age /tools/age-keygen /usr/local/bin/
COPY --chmod=755 infrastructure/backup/bin/zappyo-backup /usr/local/bin/zappyo-backup
COPY --chmod=644 infrastructure/backup/lib/*.sh /usr/local/lib/zappyo-backup/
# rclone reads its remotes from RCLONE_CONFIG_* variables (set by the script), never from a file; HOME is
# the writable tmpfs, so nothing is written to the read-only root file system.
ENV HOME=/tmp \
    RCLONE_CONFIG=/dev/null
# The PostgreSQL image's own unprivileged user (uid 70). The state volume (the marker) and the work volume
# (a dump while it is being encrypted) take this ownership the first time they are mounted.
USER postgres
WORKDIR /var/cache/zappyo-backup
ENTRYPOINT ["zappyo-backup"]
CMD ["backup"]
