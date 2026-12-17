# shellcheck shell=bash
# Retention (kyp/deployment.md section 11): 30 days of daily and before-deploy dumps, the 12 newest monthly
# dumps, and 30 days of the files the bucket copy replaced or deleted. Every rule reads the date from the
# name rclone lists, never from the stored time, and leaves alone any name it does not recognise.

readonly DAILY_DUMP_DAYS=30
readonly MONTHLY_DUMP_COUNT=12
readonly DELETED_FILES_DAYS=30
readonly SECONDS_PER_DAY=86400

# YYYYMMDD of the day that many days before today (UTC). Names dated before it are expired.
cutoff_day() {
  local days="$1"
  date -u -d "@$(($(date -u +%s) - days * SECONDS_PER_DAY))" +%Y%m%d
}

# Reads dump names (zappyo-YYYYMMDDTHHMMSSZ.dump.age), one per line, and prints those dated before the
# cutoff of the given number of days.
dump_names_older_than() {
  local cutoff
  cutoff=$(cutoff_day "$1")
  local name
  while IFS= read -r name; do
    if [[ "$name" =~ ^zappyo-([0-9]{8})T[0-9]{6}Z\.dump\.age$ ]] && [[ "${BASH_REMATCH[1]}" < "$cutoff" ]]; then
      printf '%s\n' "$name"
    fi
  done
}

# Reads folder names (YYYY-MM-DD/, as `rclone lsf --dirs-only` prints them) and prints those dated before
# the cutoff of the given number of days.
folder_names_older_than() {
  local cutoff
  cutoff=$(cutoff_day "$1")
  local name
  while IFS= read -r name; do
    if [[ "$name" =~ ^([0-9]{4})-([0-9]{2})-([0-9]{2})/?$ ]] &&
      [[ "${BASH_REMATCH[1]}${BASH_REMATCH[2]}${BASH_REMATCH[3]}" < "$cutoff" ]]; then
      printf '%s\n' "$name"
    fi
  done
}

# Reads monthly dump names (zappyo-YYYY-MM.dump.age) and prints all but the newest `count`.
monthly_names_beyond() {
  local count="$1"
  local monthly=()
  local name
  while IFS= read -r name; do
    if [[ "$name" =~ ^zappyo-[0-9]{4}-[0-9]{2}\.dump\.age$ ]]; then
      monthly+=("$name")
    fi
  done
  if ((${#monthly[@]} <= count)); then
    return 0
  fi
  local sorted=()
  mapfile -t sorted < <(printf '%s\n' "${monthly[@]}" | sort)
  printf '%s\n' "${sorted[@]:0:${#sorted[@]}-count}"
}

# Each rule lists a folder first and only then picks names from the listing (in a separate step, not a
# pipe), so a failed listing stops the run (set -e) instead of looking like an empty folder.
prune_dated_dumps() {
  local folder="$1" days="$2"
  local listing
  listing=$(run_rclone lsf --files-only "$(offsite_path "$folder")")
  local expired=()
  mapfile -t expired < <(dump_names_older_than "$days" <<<"$listing")
  local name
  for name in "${expired[@]}"; do
    run_rclone deletefile "$(offsite_path "$folder/$name")"
    log "retention: deleted $folder/$name"
  done
}

prune_monthly_dumps() {
  local listing
  listing=$(run_rclone lsf --files-only "$(offsite_path "$MONTHLY_FOLDER")")
  local expired=()
  mapfile -t expired < <(monthly_names_beyond "$MONTHLY_DUMP_COUNT" <<<"$listing")
  local name
  for name in "${expired[@]}"; do
    run_rclone deletefile "$(offsite_path "$MONTHLY_FOLDER/$name")"
    log "retention: deleted $MONTHLY_FOLDER/$name"
  done
}

prune_deleted_files() {
  local copy="$1"
  local folder="$STORAGE_FOLDER/$copy/deleted"
  local listing
  listing=$(run_rclone lsf --dirs-only "$(offsite_path "$folder")")
  local expired=()
  mapfile -t expired < <(folder_names_older_than "$DELETED_FILES_DAYS" <<<"$listing")
  local name
  for name in "${expired[@]}"; do
    run_rclone purge "$(offsite_path "$folder/${name%/}")"
    log "retention: deleted $folder/${name%/}"
  done
}

apply_retention() {
  prune_dated_dumps "$DAILY_FOLDER" "$DAILY_DUMP_DAYS"
  prune_dated_dumps "$BEFORE_DEPLOY_FOLDER" "$DAILY_DUMP_DAYS"
  prune_monthly_dumps
  prune_deleted_files games
  prune_deleted_files media
}
