# shellcheck shell=bash
# The storage part: the games and media buckets copied to the off-server store with rclone. The quarantine
# bucket is never copied (unchecked uploads, cleaned by its own retention; kyp/deployment.md section 11).
#
# `current/` is an exact copy of the bucket. A file the copy deletes or replaces moves to
# `deleted/YYYY-MM-DD/` (UTC day of the run) and stays there 30 days (retention.sh). `--metadata` keeps each
# object's Content-Type, Content-Encoding, Cache-Control and x-amz-meta-* values: the proxy serves the games
# with them, so a copy without them would restore games that do not load.

readonly RCLONE_COPY_OPTIONS=(--metadata --fast-list --checkers 8 --transfers 4)

# Bucket name for each copy, from the apps' own settings.
bucket_of() {
  case "$1" in
    games) printf '%s' "$STORAGE_BUCKET_GAMES" ;;
    media) printf '%s' "$STORAGE_BUCKET_MEDIA" ;;
    *) fail "unknown bucket copy \"$1\"" ;;
  esac
}

copy_bucket_offsite() {
  local copy="$1"
  local bucket
  bucket=$(bucket_of "$copy")
  local day
  day=$(date -u +%Y-%m-%d)
  log "storage: copying bucket $bucket to $STORAGE_FOLDER/$copy/current"
  run_rclone sync "garage:$bucket" "$(offsite_path "$STORAGE_FOLDER/$copy/current")" \
    --backup-dir "$(offsite_path "$STORAGE_FOLDER/$copy/deleted/$day")" "${RCLONE_COPY_OPTIONS[@]}"
}

copy_buckets_offsite() {
  copy_bucket_offsite games
  copy_bucket_offsite media
}

# Copy the off-server `current/` back into Garage. It only adds and overwrites; it never deletes a file in
# the bucket, so it is safe to run again after an interruption.
restore_bucket() {
  local copy="$1"
  local bucket
  bucket=$(bucket_of "$copy")
  log "storage: restoring $STORAGE_FOLDER/$copy/current into bucket $bucket"
  run_rclone copy "$(offsite_path "$STORAGE_FOLDER/$copy/current")" "garage:$bucket" "${RCLONE_COPY_OPTIONS[@]}"
}

restore_buckets() {
  local started_at
  started_at=$(date -u +%s)
  restore_bucket games
  restore_bucket media
  log "storage: restored in $(($(date -u +%s) - started_at)) s"
}
