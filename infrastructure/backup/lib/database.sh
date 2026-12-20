# shellcheck shell=bash
# The database part: a full `pg_dump` in custom format (never a schema rebuilt from Prisma: the analytics
# partitions are raw SQL, BE-0032), encrypted with age to the public keys in BACKUP_AGE_RECIPIENTS before it
# leaves the server, and its restore into an empty database with the private key, which is never on the
# server (decision 0033).

readonly DUMP_NAME_PATTERN='^zappyo-[0-9]{8}T[0-9]{6}Z\.dump\.age$'
readonly MONTHLY_NAME_PATTERN='^zappyo-[0-9]{4}-[0-9]{2}\.dump\.age$'
readonly DEFAULT_IDENTITY_FILE=/run/secrets/backup-age-identity

RECIPIENT_ARGUMENTS=()

# The dump's name: its UTC time, so names sort by age and the retention can read the day.
dump_name_for_now() {
  printf 'zappyo-%s.dump.age' "$(date -u +%Y%m%dT%H%M%SZ)"
}

# Turn BACKUP_AGE_RECIPIENTS (age public keys, separated by spaces or commas) into age's -r options, and
# encrypt nothing once to prove age accepts every key before the database is dumped.
check_age_recipients() {
  local recipients=()
  IFS=', ' read -r -a recipients <<<"$BACKUP_AGE_RECIPIENTS"
  RECIPIENT_ARGUMENTS=()
  local recipient
  for recipient in "${recipients[@]}"; do
    if [[ -n "$recipient" ]]; then
      RECIPIENT_ARGUMENTS+=(--recipient "$recipient")
    fi
  done
  if ((${#RECIPIENT_ARGUMENTS[@]} == 0)); then
    fail "BACKUP_AGE_RECIPIENTS holds no age public key"
  fi
  if ! age --encrypt "${RECIPIENT_ARGUMENTS[@]}" </dev/null >/dev/null; then
    fail "age refused a key in BACKUP_AGE_RECIPIENTS (expected age1… public keys)"
  fi
}

# Dump, check, encrypt and send the database to the off-server folder under the given name. The plain dump
# is deleted as soon as it is encrypted; the encrypted one when it has been sent.
dump_database_to() {
  local folder="$1" name="$2"
  make_run_work_dir
  local plain="$RUN_WORK_DIR/zappyo.dump"
  local encrypted="$RUN_WORK_DIR/$name"

  log "database: dumping $PGDATABASE"
  pg_dump --format=custom --no-password --file="$plain"
  # A dump that pg_restore cannot list is broken; stop before it replaces a good one.
  pg_restore --list "$plain" >/dev/null
  age --encrypt "${RECIPIENT_ARGUMENTS[@]}" --output "$encrypted" "$plain"
  rm -f -- "$plain"

  run_rclone copyto "$encrypted" "$(offsite_path "$folder/$name")"
  log "database: stored $folder/$name ($(stat -c %s "$encrypted") bytes, encrypted)"
  rm -f -- "$encrypted"
}

# The first dump of each month is also kept as that month's dump (a copy made by the off-server store).
keep_monthly_copy() {
  local daily_name="$1"
  local month="${daily_name:7:4}-${daily_name:11:2}"
  local monthly_name="zappyo-$month.dump.age"
  local listing
  listing=$(run_rclone lsf --files-only "$(offsite_path "$MONTHLY_FOLDER")")
  if [[ $'\n'"$listing"$'\n' == *$'\n'"$monthly_name"$'\n'* ]]; then
    return 0
  fi
  run_rclone copyto "$(offsite_path "$DAILY_FOLDER/$daily_name")" "$(offsite_path "$MONTHLY_FOLDER/$monthly_name")"
  log "database: kept $MONTHLY_FOLDER/$monthly_name"
}

# Every dump as `<folder>/<name>`, oldest first: daily and before-deploy dumps by their time, then monthly.
dump_paths() {
  local folder listing name
  local dated=()
  for folder in "$DAILY_FOLDER" "$BEFORE_DEPLOY_FOLDER"; do
    listing=$(run_rclone lsf --files-only "$(offsite_path "$folder")")
    while IFS= read -r name; do
      if [[ "$name" =~ $DUMP_NAME_PATTERN ]]; then
        dated+=("$name ${folder#database/}/$name")
      fi
    done <<<"$listing"
  done
  listing=$(run_rclone lsf --files-only "$(offsite_path "$MONTHLY_FOLDER")")
  while IFS= read -r name; do
    if [[ "$name" =~ $MONTHLY_NAME_PATTERN ]]; then
      printf 'monthly/%s\n' "$name"
    fi
  done <<<"$listing"
  if ((${#dated[@]} > 0)); then
    printf '%s\n' "${dated[@]}" | sort | cut -d ' ' -f 2
  fi
}

list_dumps() {
  dump_paths
}

# The newest daily or before-deploy dump, as `<folder>/<name>`.
newest_dated_dump() {
  # Read in a plain assignment, so a failed listing stops the command (set -e).
  local listing
  listing=$(dump_paths)
  local paths=()
  mapfile -t paths <<<"$listing"
  local index
  for ((index = ${#paths[@]} - 1; index >= 0; index -= 1)); do
    if [[ -n "${paths[index]}" && "${paths[index]}" != monthly/* ]]; then
      printf '%s\n' "${paths[index]}"
      return 0
    fi
  done
  fail "the off-server store holds no dump under $(offsite_path database)"
}

# Refuse to restore over anything: the target must hold no table at all (a fresh server's database,
# before the migrate step runs).
require_empty_database() {
  local tables
  tables=$(psql --no-password --no-psqlrc --tuples-only --no-align --command \
    "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')")
  if [[ "$tables" != 0 ]]; then
    fail "database $PGDATABASE already holds $tables tables; restore only into an empty database"
  fi
}

restore_database() {
  local selector="$1"
  local identity="${BACKUP_AGE_IDENTITY_FILE:-$DEFAULT_IDENTITY_FILE}"
  if [[ ! -r "$identity" ]]; then
    fail "cannot read the age identity file $identity (BACKUP_AGE_IDENTITY_FILE); mount the private key there"
  fi
  local path="$selector"
  if [[ "$selector" == latest ]]; then
    path=$(newest_dated_dump)
  fi
  if [[ ! "$path" =~ ^(daily|before-deploy|monthly)/zappyo-[0-9TZ-]+\.dump\.age$ ]]; then
    fail "\"$selector\" is not a dump; use latest or a path that \`zappyo-backup list\` prints"
  fi
  require_empty_database

  local started_at
  started_at=$(date -u +%s)
  log "database: restoring $path into $PGDATABASE"
  # One transaction: a dump that fails half-way leaves the database empty, ready for another try.
  # --no-privileges: the dump's grants name the app role (zappyo_app, BE-0044), which a new server does not
  # have yet; the migrate step that follows the restore creates it and grants its rights again.
  run_rclone cat "$(offsite_path "database/$path")" |
    age --decrypt --identity "$identity" |
    pg_restore --dbname="$PGDATABASE" --no-password --no-owner --no-privileges --exit-on-error \
      --single-transaction
  log "database: restored $path in $(($(date -u +%s) - started_at)) s"
}
