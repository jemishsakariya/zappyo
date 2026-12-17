# shellcheck shell=bash
# Shared parts of zappyo-backup: where things are, log lines, settings checks and the two rclone remotes.
# Sourced by bin/zappyo-backup; defines functions and read-only settings only.

# The marker the worker's check-operations-health reads (OPERATIONS_BACKUP_MARKER_PATH): on a volume the
# worker mounts read-only. Only a daily backup that finished every step writes it.
readonly STATE_DIR="${BACKUP_STATE_DIR:-/var/lib/zappyo-backup}"
readonly MARKER_FILE="$STATE_DIR/last-success"
# A dump waits here while it is checked and encrypted; the plain dump is deleted before anything is sent.
readonly WORK_DIR="${BACKUP_WORK_DIR:-/var/cache/zappyo-backup}"

# The off-server layout, under BACKUP_S3_BUCKET/BACKUP_S3_PREFIX (kyp/deployment.md section 11). Used by
# the other parts, which ShellCheck reads on their own.
# shellcheck disable=SC2034
{
  readonly DAILY_FOLDER=database/daily
  readonly MONTHLY_FOLDER=database/monthly
  readonly BEFORE_DEPLOY_FOLDER=database/before-deploy
  readonly STORAGE_FOLDER=storage
}

RUN_WORK_DIR=''

# One line on standard output, with the time in UTC. Never pass a secret.
log() {
  printf '%s zappyo-backup: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

# Stop the command with exit code 1.
fail() {
  log "error: $*" >&2
  exit 1
}

# Stop when any of the named variables is empty, naming each one (never its value).
require_settings() {
  local missing=()
  local name
  for name in "$@"; do
    if [[ -z "${!name:-}" ]]; then
      missing+=("$name")
    fi
  done
  if ((${#missing[@]} > 0)); then
    fail "missing settings: ${missing[*]} (infrastructure/production/production.env.example)"
  fi
}

require_offsite_settings() {
  require_settings BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_PREFIX BACKUP_S3_ACCESS_KEY_ID \
    BACKUP_S3_SECRET_ACCESS_KEY
}

require_storage_settings() {
  require_settings STORAGE_ENDPOINT STORAGE_ACCESS_KEY_ID STORAGE_SECRET_ACCESS_KEY \
    STORAGE_BUCKET_GAMES STORAGE_BUCKET_MEDIA
}

# rclone reads a remote from RCLONE_CONFIG_<NAME>_<OPTION> variables, so no configuration file holding the
# keys is ever written. `garage` is our own storage; `offsite` is the off-server store, any S3-compatible
# service that keeps each object's metadata (the games need their Content-Type, Content-Encoding,
# Cache-Control and x-amz-meta-* back exactly). Neither key may create buckets, so rclone does not try.
configure_remotes() {
  export RCLONE_CONFIG_OFFSITE_TYPE=s3
  export RCLONE_CONFIG_OFFSITE_PROVIDER="${BACKUP_S3_PROVIDER:-Other}"
  export RCLONE_CONFIG_OFFSITE_ENDPOINT="$BACKUP_S3_ENDPOINT"
  export RCLONE_CONFIG_OFFSITE_REGION="${BACKUP_S3_REGION:-auto}"
  export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
  export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_OFFSITE_FORCE_PATH_STYLE="${BACKUP_S3_FORCE_PATH_STYLE:-true}"
  export RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
  export RCLONE_CONFIG_OFFSITE_ENV_AUTH=false

  export RCLONE_CONFIG_GARAGE_TYPE=s3
  export RCLONE_CONFIG_GARAGE_PROVIDER=Other
  export RCLONE_CONFIG_GARAGE_ENDPOINT="${STORAGE_ENDPOINT:-}"
  export RCLONE_CONFIG_GARAGE_REGION="${STORAGE_REGION:-garage}"
  export RCLONE_CONFIG_GARAGE_ACCESS_KEY_ID="${STORAGE_ACCESS_KEY_ID:-}"
  export RCLONE_CONFIG_GARAGE_SECRET_ACCESS_KEY="${STORAGE_SECRET_ACCESS_KEY:-}"
  export RCLONE_CONFIG_GARAGE_FORCE_PATH_STYLE=true
  export RCLONE_CONFIG_GARAGE_NO_CHECK_BUCKET=true
  export RCLONE_CONFIG_GARAGE_ENV_AUTH=false
}

# The off-server path of a folder of the layout above.
offsite_path() {
  printf 'offsite:%s/%s/%s' "$BACKUP_S3_BUCKET" "$BACKUP_S3_PREFIX" "$1"
}

# rclone with the options every call shares: notices and errors only, plus a one-line summary each minute
# and at the end of a long copy.
run_rclone() {
  rclone --log-level NOTICE --stats 1m --stats-one-line --stats-log-level NOTICE "$@"
}

# A private folder for this run's files, removed when the command ends (remove_work_files).
make_run_work_dir() {
  RUN_WORK_DIR=$(mktemp -d "$WORK_DIR/run.XXXXXX")
}

remove_work_files() {
  if [[ -n "$RUN_WORK_DIR" ]]; then
    rm -rf -- "$RUN_WORK_DIR"
  fi
}

# Replace the marker in one step, so the worker never reads a half-written file.
write_success_marker() {
  local temporary="$MARKER_FILE.tmp"
  date -u +%Y-%m-%dT%H:%M:%SZ >"$temporary"
  chmod 644 "$temporary"
  mv -f -- "$temporary" "$MARKER_FILE"
  log "marker written: $MARKER_FILE"
}
