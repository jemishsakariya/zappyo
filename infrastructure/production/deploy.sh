#!/usr/bin/env bash
# Deploys one release of Zappyo on the server, and rolls back on its own when the release does not come up
# healthy (P8-PL-06, decision 0032, kyp/runbooks.md "Deploy a release" and "Roll back a release").
#
# A release is a folder holding the files of one commit that the server needs (release-files.txt: the
# production Compose file, the proxy configuration, Garage's configuration and this script), and the six
# images built from that commit and tagged with it. The deploy workflow copies the folder to
# /opt/zappyo/releases/<commit>/ and runs that folder's own deploy.sh, so each release is started with the
# Compose file it was built with; a rollback uses the previous release's folder.
#
# Usage (as the deploy user, from the release folder):
#
#   infrastructure/production/deploy.sh deploy   <production|staging> <tag>
#   infrastructure/production/deploy.sh rollback <production|staging>
#   infrastructure/production/deploy.sh status   <production|staging>
#   infrastructure/production/deploy.sh compose  <production|staging> <docker compose arguments…>
#
# `deploy` pulls the images, checks they all exist, runs the optional pre-deploy hook (a backup), runs the
# `migrate` one-off, starts the release with `docker compose up --wait` and checks every service's readiness.
# If any of that fails after the apps were touched, it starts the previous release again and exits 1; the
# state file still names the previous release as current. `rollback` returns to the previous release by
# hand. `compose` runs docker compose for the release that is current, with its tag, for any other task.
#
# Settings (environment variables; the defaults are the server's):
#
#   ZAPPYO_DEPLOY_PROJECT        Compose project       (production: zappyo, staging: zappyo-staging)
#   ZAPPYO_DEPLOY_ENV_FILE       environment file      (/etc/zappyo/<environment>.env)
#   ZAPPYO_DEPLOY_STATE_DIR      state and history     (/var/lib/zappyo/deploy)
#   ZAPPYO_DEPLOY_COMPOSE_FILES  files, from the release folder, separated by spaces (docker-compose.prod.yml)
#   ZAPPYO_DEPLOY_PULL           always | never        (always; never: the images are already on this machine)
#   ZAPPYO_DEPLOY_WAIT_SECONDS   how long a release may take to become healthy (300)
#   ZAPPYO_DEPLOY_PRE_DEPLOY     a command run before the migration, such as a database backup; when it
#                                fails nothing is changed (empty: none). It runs with ZAPPYO_HOOK_PROJECT,
#                                _ENV_FILE, _RELEASE_DIR and _TAG set to the release being deployed
#   ZAPPYO_DEPLOY_PRUNE_IMAGES   true | false: remove this project's images of releases no state names (true)
#   ZAPPYO_DEPLOY_SETTINGS       a file of the settings above, one NAME=value per line, read when it exists
#                                (/etc/zappyo/deploy.env); a variable already set in the environment wins.
#                                Only ZAPPYO_DEPLOY_PRE_DEPLOY, _WAIT_SECONDS and _PRUNE_IMAGES are read
#                                from it: this is how the deploy workflow's runs get the backup command.
#
# Exit codes: 0 deployed (or rolled back by hand); 1 not deployed, and the previous release is running (or
# nothing was changed); 2 the automatic rollback failed too: the site may be down, follow the runbook.

set -Eeuo pipefail

readonly TAG_PATTERN='^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$'
# The images built from our Dockerfiles; every other image in the Compose file is pulled by its version.
# `backup` is never started by `up` (Compose profile `backup`): the backup timer and the pre-deploy command
# run it (decision 0033), so it is pulled, checked and pruned with the others.
readonly RELEASE_SERVICES=(web admin api worker migrate backup)
# What is asked once the containers are healthy: each app's readiness, not only that it runs.
readonly READY_PROBES=(
  'api http://127.0.0.1:4000/health/ready'
  'worker http://127.0.0.1:4002/health/ready'
  'web http://127.0.0.1:3000/internal/health'
  'admin http://127.0.0.1:3001/internal/health'
)
readonly NODE_PROBE='fetch(process.argv[1], { signal: AbortSignal.timeout(5000) }).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))'

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
RELEASE_DIR=$(cd "$SCRIPT_DIR/../.." && pwd)
readonly SCRIPT_DIR RELEASE_DIR

say() {
  printf '%s\n' "$*"
}

die() {
  say "deploy: $*" >&2
  exit 1
}

usage() {
  cat >&2 <<'USAGE'
Usage: deploy.sh deploy   <production|staging> <tag>
       deploy.sh rollback <production|staging>
       deploy.sh status   <production|staging>
       deploy.sh compose  <production|staging> <docker compose arguments…>
USAGE
  exit 1
}

# --- Settings -------------------------------------------------------------------------------------------

# Reads the settings file: plain NAME=value lines (no quotes, no shell), blank lines and # comments.
read_settings() {
  local file=${ZAPPYO_DEPLOY_SETTINGS:-/etc/zappyo/deploy.env}
  [[ -f "$file" ]] || return 0
  local line name value number=0
  while IFS= read -r line || [[ -n "$line" ]]; do
    number=$((number + 1))
    [[ "$line" =~ ^[[:space:]]*(#.*)?$ ]] && continue
    [[ "$line" =~ ^(ZAPPYO_DEPLOY_PRE_DEPLOY|ZAPPYO_DEPLOY_WAIT_SECONDS|ZAPPYO_DEPLOY_PRUNE_IMAGES)=(.*)$ ]] ||
      die "$file line $number: only ZAPPYO_DEPLOY_PRE_DEPLOY, _WAIT_SECONDS and _PRUNE_IMAGES may be set there"
    name=${BASH_REMATCH[1]}
    value=${BASH_REMATCH[2]}
    [[ -n "${!name+set}" ]] || export "$name=$value"
  done <"$file"
}

ENVIRONMENT=''
PROJECT=''
ENV_FILE=''
STATE_FILE=''
HISTORY_FILE=''

configure() {
  read_settings
  ENVIRONMENT=$1
  case "$ENVIRONMENT" in
    production) PROJECT=${ZAPPYO_DEPLOY_PROJECT:-zappyo} ;;
    staging) PROJECT=${ZAPPYO_DEPLOY_PROJECT:-zappyo-staging} ;;
    *) die "the environment must be production or staging, not '$ENVIRONMENT'" ;;
  esac
  ENV_FILE=${ZAPPYO_DEPLOY_ENV_FILE:-/etc/zappyo/$ENVIRONMENT.env}
  local state_dir=${ZAPPYO_DEPLOY_STATE_DIR:-/var/lib/zappyo/deploy}
  STATE_FILE="$state_dir/$PROJECT.state"
  HISTORY_FILE="$state_dir/$PROJECT.history"
  [[ -r "$ENV_FILE" ]] || die "cannot read the environment file $ENV_FILE"
  mkdir -p "$state_dir"
  # One deploy, rollback or compose command per project at a time; the lock ends with the process.
  exec 9>"$state_dir/$PROJECT.lock"
  flock --nonblock 9 || die "another deploy of $PROJECT is running (lock $state_dir/$PROJECT.lock)"
  # Shared by every running command of every project: old images are removed only while no other one
  # runs, so a deploy never loses the images it has just pulled (prune_images).
  exec 8>"$state_dir/images.lock"
  flock --shared 8
}

check_tag() {
  [[ "$1" =~ $TAG_PATTERN ]] || die "'$1' is not an image tag (letters, digits, '.', '_' and '-')"
}

# --- State: which release is current, and which ran before it ------------------------------------------

# Prints the value of one key of the state file, or nothing.
state_value() {
  [[ -f "$STATE_FILE" ]] || return 0
  local line
  line=$(grep -E "^$1=" "$STATE_FILE" | tail -n 1 || true)
  printf '%s' "${line#*=}"
}

write_state() {
  local temporary="$STATE_FILE.new"
  {
    printf 'current_tag=%s\n' "$1"
    printf 'current_release=%s\n' "$2"
    printf 'previous_tag=%s\n' "$3"
    printf 'previous_release=%s\n' "$4"
  } >"$temporary"
  mv "$temporary" "$STATE_FILE"
}

record() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >>"$HISTORY_FILE"
  say "$*"
}

# --- Docker Compose for one release ---------------------------------------------------------------------

# compose <release folder> <tag> <arguments…>: the shell's ZAPPYO_IMAGE_TAG wins over the environment file.
compose() {
  local release=$1 tag=$2
  shift 2
  local files=() file
  for file in ${ZAPPYO_DEPLOY_COMPOSE_FILES:-docker-compose.prod.yml}; do
    files+=(--file "$release/$file")
  done
  ZAPPYO_IMAGE_TAG="$tag" docker compose --project-name "$PROJECT" --project-directory "$release" \
    "${files[@]}" --env-file "$ENV_FILE" "$@"
}

# The six release images of a tag, one per line (repository:tag).
release_images() {
  local release=$1 tag=$2 image
  while IFS= read -r image; do
    [[ "$image" == *":$tag" ]] && printf '%s\n' "$image"
  done < <(compose "$release" "$tag" config --images "${RELEASE_SERVICES[@]}")
}

check_images() {
  local release=$1 tag=$2 count=0 image
  while IFS= read -r image; do
    docker image inspect "$image" >/dev/null 2>&1 || die "the image $image is not on this machine"
    count=$((count + 1))
  done < <(release_images "$release" "$tag")
  [[ $count -eq ${#RELEASE_SERVICES[@]} ]] ||
    die "found $count of the ${#RELEASE_SERVICES[@]} release images for $tag"
}

# Every service healthy (`up --wait`), then each app ready, within ZAPPYO_DEPLOY_WAIT_SECONDS.
start_release() {
  local release=$1 tag=$2
  local wait=${ZAPPYO_DEPLOY_WAIT_SECONDS:-300}
  say "Starting $tag (waiting up to ${wait}s for health checks)…"
  compose "$release" "$tag" up --detach --wait --wait-timeout "$wait" --remove-orphans || return 1
  local deadline=$((SECONDS + wait)) probe service url
  for probe in "${READY_PROBES[@]}"; do
    service=${probe%% *}
    url=${probe#* }
    until compose "$release" "$tag" exec -T "$service" node -e "$NODE_PROBE" "$url" >/dev/null 2>&1; do
      if ((SECONDS >= deadline)); then
        say "$service is not ready: $url"
        return 1
      fi
      sleep 3
    done
  done
  compose "$release" "$tag" exec -T proxy wget -q -O /dev/null http://127.0.0.1:8081/__zappyo/health ||
    {
      say 'the proxy is not ready'
      return 1
    }
  say "$tag is up and ready."
}

# Removes this project's release images whose tag no state file names any more (staging and production share
# images, so every project's state counts). Images of other repositories are never touched.
prune_images() {
  [[ "${ZAPPYO_DEPLOY_PRUNE_IMAGES:-true}" == true ]] || return 0
  if ! flock --exclusive --nonblock 8; then
    say 'Another deploy is running; old images are left for the next deploy to remove.'
    return 0
  fi
  local release=$1 tag=$2 keep=' ' state_file image repository other
  for state_file in "$(dirname "$STATE_FILE")"/*.state; do
    [[ -f "$state_file" ]] || continue
    keep+="$(grep -E '^(current|previous)_tag=' "$state_file" | cut -d= -f2 | tr '\n' ' ')"
  done
  while IFS= read -r image; do
    repository=${image%:"$tag"}
    while IFS= read -r other; do
      [[ -n "$other" && "$keep" != *" ${other##*:} "* ]] || continue
      docker image rm "$other" >/dev/null && say "Removed the old image $other."
    done < <(docker image ls --format '{{.Repository}}:{{.Tag}}' "$repository")
  done < <(release_images "$release" "$tag")
}

# --- Commands -------------------------------------------------------------------------------------------

deploy() {
  local tag=$1
  check_tag "$tag"
  local current_tag current_release previous_tag previous_release
  current_tag=$(state_value current_tag)
  current_release=$(state_value current_release)
  previous_tag=$(state_value previous_tag)
  previous_release=$(state_value previous_release)
  say "Deploying $tag to $PROJECT from $RELEASE_DIR (now running: ${current_tag:-nothing})."

  if [[ "${ZAPPYO_DEPLOY_PULL:-always}" == always ]]; then
    compose "$RELEASE_DIR" "$tag" --profile backup pull --quiet ||
      die "the images of $tag could not be pulled; nothing changed"
  fi
  check_images "$RELEASE_DIR" "$tag"

  if [[ -n "${ZAPPYO_DEPLOY_PRE_DEPLOY:-}" ]]; then
    say 'Running the pre-deploy command…'
    # The command learns which project, environment file, release folder and tag it runs for, so a
    # backup can use the release's own Compose file (kyp/runbooks.md, "Restore a backup").
    ZAPPYO_HOOK_PROJECT="$PROJECT" ZAPPYO_HOOK_ENV_FILE="$ENV_FILE" ZAPPYO_HOOK_RELEASE_DIR="$RELEASE_DIR" \
      ZAPPYO_HOOK_TAG="$tag" bash -c "$ZAPPYO_DEPLOY_PRE_DEPLOY" ||
      die "the pre-deploy command failed; nothing changed"
  fi

  say 'Running the migrations (the migrate one-off)…'
  if ! compose "$RELEASE_DIR" "$tag" run --rm -T migrate; then
    record "deploy $tag: the migrate step failed; ${current_tag:-nothing} keeps running"
    exit 1
  fi

  if start_release "$RELEASE_DIR" "$tag"; then
    if [[ "$current_tag" == "$tag" && "$current_release" == "$RELEASE_DIR" ]]; then
      write_state "$tag" "$RELEASE_DIR" "$previous_tag" "$previous_release"
    else
      write_state "$tag" "$RELEASE_DIR" "$current_tag" "$current_release"
    fi
    record "deploy $tag: done (previous: ${current_tag:-none})"
    prune_images "$RELEASE_DIR" "$tag"
    return 0
  fi

  compose "$RELEASE_DIR" "$tag" ps --all || true
  compose "$RELEASE_DIR" "$tag" logs --tail 30 || true
  if [[ -z "$current_tag" ]]; then
    record "deploy $tag: failed, and there is no earlier release to go back to"
    exit 1
  fi
  say "Rolling back to $current_tag…"
  if [[ -d "$current_release" ]] && start_release "$current_release" "$current_tag"; then
    record "deploy $tag: failed; rolled back to $current_tag"
    exit 1
  fi
  record "deploy $tag: failed, and the rollback to $current_tag failed too"
  exit 2
}

rollback() {
  local current_tag current_release previous_tag previous_release
  current_tag=$(state_value current_tag)
  current_release=$(state_value current_release)
  previous_tag=$(state_value previous_tag)
  previous_release=$(state_value previous_release)
  [[ -n "$previous_tag" ]] || die "there is no earlier release of $PROJECT to go back to"
  check_tag "$previous_tag"
  [[ -d "$previous_release" ]] || die "the folder of $previous_tag is gone: $previous_release"
  check_images "$previous_release" "$previous_tag"
  say "Rolling $PROJECT back from $current_tag to $previous_tag."
  if start_release "$previous_release" "$previous_tag"; then
    write_state "$previous_tag" "$previous_release" "$current_tag" "$current_release"
    record "rollback to $previous_tag: done (from $current_tag)"
    return 0
  fi
  say "Starting $current_tag again…"
  if start_release "$current_release" "$current_tag"; then
    record "rollback to $previous_tag: failed; $current_tag runs again"
    exit 1
  fi
  record "rollback to $previous_tag: failed, and $current_tag did not start again"
  exit 2
}

status() {
  if [[ ! -f "$STATE_FILE" ]]; then
    say "$PROJECT: nothing deployed yet."
    return 0
  fi
  cat "$STATE_FILE"
  compose "$(state_value current_release)" "$(state_value current_tag)" ps --all
}

compose_current() {
  local current_tag
  current_tag=$(state_value current_tag)
  [[ -n "$current_tag" ]] || die "$PROJECT has no current release yet"
  compose "$(state_value current_release)" "$current_tag" "$@"
}

main() {
  [[ $# -ge 2 ]] || usage
  local command=$1
  configure "$2"
  shift 2
  case "$command" in
    deploy)
      [[ $# -eq 1 ]] || usage
      deploy "$1"
      ;;
    rollback)
      [[ $# -eq 0 ]] || usage
      rollback
      ;;
    status)
      [[ $# -eq 0 ]] || usage
      status
      ;;
    compose) compose_current "$@" ;;
    *) usage ;;
  esac
}

main "$@"
