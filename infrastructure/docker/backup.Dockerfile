# syntax=docker/dockerfile:1
# The backup image (P8-PL-07, kyp/decisions/0033-backups-from-one-container.md): `pg_dump`,
# encrypted with age to the owner's public key, and an rclone copy of the games and media buckets, both to
# the off-server store. Build from the repository root:
#   docker build -f infrastructure/docker/backup.Dockerfile -t zappyo-backup .
# Commands: `backup` (the default, the daily run), `database`, `list`, `restore-database`, `restore-storage`
# (infrastructure/backup/bin/zappyo-backup). Configuration comes only from environment variables at run time.
#
# It starts from the same PostgreSQL image as the database, so `pg_dump` and `pg_restore` are exactly the
# server's version and, on the server, the base layers are already there. age and rclone are built here from
# their released source with a current Go: the official release binaries of age v1.4.0 and rclone v1.76.1
# were built with Go 1.27.0 and an older golang.org/x/net, which the image scan (Trivy) reports as HIGH
# (crypto/x509, net/http, x/net). The module downloads are checked by Go against its checksum database, and
# GOTOOLCHAIN=local keeps the Go of the image. To move to a new release, change the versions below; rclone's
# x/net is raised to the version named here until rclone's own release carries it.

FROM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS tools
ARG AGE_VERSION=v1.4.0
ARG RCLONE_VERSION=v1.76.1
ARG X_NET_VERSION=v0.65.0
ENV CGO_ENABLED=0 \
    GOFLAGS=-trimpath \
    GOTOOLCHAIN=local
RUN GOBIN=/tools go install -ldflags=-s \
      "filippo.io/age/cmd/age@${AGE_VERSION}" "filippo.io/age/cmd/age-keygen@${AGE_VERSION}"
RUN go mod download "github.com/rclone/rclone@${RCLONE_VERSION}" \
 && cp -R "$(go env GOMODCACHE)/github.com/rclone/rclone@${RCLONE_VERSION}" /src \
 && chmod -R u+w /src \
 && cd /src \
 && go get "golang.org/x/net@${X_NET_VERSION}" \
 && go build -ldflags "-s -X github.com/rclone/rclone/fs.Version=${RCLONE_VERSION}" -o /tools/rclone . \
 && rm -rf /src "$(go env GOMODCACHE)" "$(go env GOCACHE)"

FROM postgres:18-alpine@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5 AS runtime
# Only the client tools are used: the server's entrypoint and gosu (which only the entrypoint needs) go, so
# nothing here can start a database or switch user. `apk upgrade` takes the fixes Alpine has published since
# the pinned base image was built (decision 0037).
RUN apk upgrade --no-cache \
 && rm -f /usr/local/bin/docker-entrypoint.sh /usr/local/bin/docker-ensure-initdb.sh \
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
