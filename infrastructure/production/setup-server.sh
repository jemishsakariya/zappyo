#!/usr/bin/env bash
# Prepares a fresh Ubuntu server (24.04 LTS or later) to run Zappyo's production and staging stacks
# (P8-PL-03, decision 0032, kyp/deployment.md section 1). Safe to run again: every step checks what is
# already there, and a second run changes nothing that the first one set.
#
# What it does:
#   1. installs the base packages and Docker Engine with the Compose plugin from Docker's own apt repository;
#   2. creates the deploy user (SSH key only, in the docker group, no sudo) and, optionally, a person's admin
#      user (SSH key only, sudo);
#   3. hardens SSH: keys only, no root login once an admin user exists, only those two users;
#   4. firewall (ufw): SSH open and rate-limited; 80 and 443 (and staging's 8080 and 8443) only from
#      Cloudflare's ranges, read from infrastructure/proxy/production/cloudflare-ips.conf. Docker publishes
#      ports past ufw's own rules, so the same ranges are enforced in Docker's DOCKER-USER chain as well;
#   5. automatic security updates (unattended-upgrades), time sync (chrony, UTC), journal and log rotation;
#   6. mounts the attached block storage for Garage's data and the worker's temporary folder, and makes the
#      folders Zappyo needs (/etc/zappyo, /opt/zappyo/releases, /var/lib/zappyo/deploy).
#
# Run it as root from a copy of the repository (or of one release, which holds the same files):
#
#   DEPLOY_AUTHORIZED_KEYS=/root/deploy.pub ADMIN_USER=alex ADMIN_AUTHORIZED_KEYS=/root/alex.pub \
#     DATA_DEVICE=/dev/disk/by-id/<the block volume> infrastructure/production/setup-server.sh
#
# Settings (environment variables):
#   DEPLOY_AUTHORIZED_KEYS  required: a file with the deploy key's public line(s) (the CI deploy key)
#   DEPLOY_USER             the deploy user's name (zappyo)
#   ADMIN_USER              optional: a person's account with sudo; without it, root keeps key-only login
#   ADMIN_AUTHORIZED_KEYS   that person's public key file (required with ADMIN_USER)
#   SSH_PORT                SSH's port (22)
#   DATA_DEVICE             optional: the block device for the data; formatted (ext4) only when it holds no
#                           file system yet. Without it the folders live on the root disk
#   DATA_MOUNT              where the block storage is mounted (/mnt/zappyo-blocks)
#   PUBLIC_INTERFACE        the internet-facing network interface (found from the default route)
#   AUTO_REBOOT             true: reboot at AUTO_REBOOT_TIME when an update needs it (false)
#   AUTO_REBOOT_TIME        (04:30, UTC)
#   ZAPPYO_SETUP_IN_CONTAINER  true only in the script's own test (a container has no systemd, firewall or
#                           disks): the steps that need them are skipped and say so
#
# What it does not do (kyp/runbooks.md "Set up a server"): create the server, put the environment files and
# the origin certificate in /etc/zappyo, or the first deploy.

set -Eeuo pipefail

readonly DEPLOY_USER=${DEPLOY_USER:-zappyo}
readonly ADMIN_USER=${ADMIN_USER:-}
readonly SSH_PORT=${SSH_PORT:-22}
readonly DATA_DEVICE=${DATA_DEVICE:-}
readonly DATA_MOUNT=${DATA_MOUNT:-/mnt/zappyo-blocks}
readonly AUTO_REBOOT=${AUTO_REBOOT:-false}
readonly AUTO_REBOOT_TIME=${AUTO_REBOOT_TIME:-04:30}
readonly IN_CONTAINER=${ZAPPYO_SETUP_IN_CONTAINER:-false}
# The `node` user of our images: the worker writes its temporary folder as this id.
readonly APP_UID=1000
readonly BEGIN_MARK='# BEGIN ZAPPYO DOCKER-USER (infrastructure/production/setup-server.sh)'
readonly END_MARK='# END ZAPPYO DOCKER-USER'

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
readonly CLOUDFLARE_IPS="$SCRIPT_DIR/../proxy/production/cloudflare-ips.conf"

step() {
  printf '\n== %s\n' "$*"
}

note() {
  printf '   %s\n' "$*"
}

die() {
  printf 'setup-server: %s\n' "$*" >&2
  exit 1
}

skipped_in_container() {
  if [[ "$IN_CONTAINER" == true ]]; then
    note "skipped in the test container: $*"
    return 0
  fi
  return 1
}

# Writes a file only when its content changes; prints whether it did.
write_file() {
  local path=$1 mode=$2 content
  content=$(cat)
  if [[ -f "$path" ]] && [[ "$(cat "$path")" == "$content" ]]; then
    note "unchanged: $path"
    return 1
  fi
  install -d -m 755 "$(dirname "$path")"
  printf '%s\n' "$content" >"$path.zappyo-new"
  chmod "$mode" "$path.zappyo-new"
  mv "$path.zappyo-new" "$path"
  note "written: $path"
  return 0
}

# --- 0. Checks --------------------------------------------------------------------------------------------

preflight() {
  step 'Checks'
  [[ $EUID -eq 0 ]] || die 'run as root'
  # shellcheck source=/dev/null
  . /etc/os-release
  [[ "${ID:-}" == ubuntu ]] || die "this script is for Ubuntu, not ${ID:-an unknown system}"
  local major=${VERSION_ID%%.*}
  ((major >= 24)) || die "Ubuntu 24.04 or later is needed, not $VERSION_ID"
  [[ -n "${DEPLOY_AUTHORIZED_KEYS:-}" && -s "$DEPLOY_AUTHORIZED_KEYS" ]] ||
    die 'DEPLOY_AUTHORIZED_KEYS must name a file with the deploy public key'
  if [[ -n "$ADMIN_USER" ]]; then
    [[ -n "${ADMIN_AUTHORIZED_KEYS:-}" && -s "$ADMIN_AUTHORIZED_KEYS" ]] ||
      die 'ADMIN_AUTHORIZED_KEYS must name a file with the admin public key'
  fi
  [[ "$SSH_PORT" =~ ^[0-9]+$ ]] || die 'SSH_PORT must be a number'
  [[ -r "$CLOUDFLARE_IPS" ]] || die "cannot read Cloudflare's ranges: $CLOUDFLARE_IPS"
  note "Ubuntu $VERSION_ID; deploy user $DEPLOY_USER; data at $DATA_MOUNT"
}

# --- 1. Packages and Docker -------------------------------------------------------------------------------

install_packages() {
  step 'Packages'
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends ca-certificates curl gnupg ufw iptables \
    unattended-upgrades chrony logrotate openssh-server util-linux e2fsprogs sudo iproute2 >/dev/null
  note 'base packages installed'
}

install_docker() {
  step 'Docker Engine (download.docker.com)'
  local codename architecture
  # shellcheck source=/dev/null
  codename=$(. /etc/os-release && printf '%s' "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
  architecture=$(dpkg --print-architecture)
  install -d -m 755 /etc/apt/keyrings
  if [[ ! -s /etc/apt/keyrings/docker.asc ]]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod 644 /etc/apt/keyrings/docker.asc
  fi
  write_file /etc/apt/sources.list.d/docker.sources 644 <<EOF || true
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $codename
Components: stable
Architectures: $architecture
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin \
    docker-compose-plugin >/dev/null
  # Container logs rotate (Compose sets the same per service); containers keep running while the daemon
  # restarts for an update.
  if write_file /etc/docker/daemon.json 644 <<'EOF'; then
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "20m", "max-file": "5" },
  "live-restore": true
}
EOF
    skipped_in_container 'restart Docker' || systemctl restart docker
  fi
  skipped_in_container 'enable Docker' || systemctl enable --now docker >/dev/null
  note "$(docker --version)"
}

# --- 2. Users ---------------------------------------------------------------------------------------------

install_keys() {
  local user=$1 keys=$2 home
  home=$(getent passwd "$user" | cut -d: -f6)
  install -d -m 700 -o "$user" -g "$user" "$home/.ssh"
  install -m 600 -o "$user" -g "$user" "$keys" "$home/.ssh/authorized_keys"
  note "$user: $(grep -c . "$keys") key(s) installed"
}

create_users() {
  step 'Users'
  getent group docker >/dev/null || groupadd --system docker
  if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
    useradd --create-home --shell /bin/bash "$DEPLOY_USER"
    note "created $DEPLOY_USER"
  fi
  # No password at all: SSH keys only. Membership of `docker` lets it run Compose; it gets no sudo.
  passwd --lock "$DEPLOY_USER" >/dev/null
  usermod --append --groups docker "$DEPLOY_USER"
  install_keys "$DEPLOY_USER" "$DEPLOY_AUTHORIZED_KEYS"

  if [[ -n "$ADMIN_USER" ]]; then
    if ! id "$ADMIN_USER" >/dev/null 2>&1; then
      useradd --create-home --shell /bin/bash "$ADMIN_USER"
      note "created $ADMIN_USER"
    fi
    passwd --lock "$ADMIN_USER" >/dev/null
    usermod --append --groups sudo,docker "$ADMIN_USER"
    install_keys "$ADMIN_USER" "$ADMIN_AUTHORIZED_KEYS"
    # The account has no password to type, so sudo asks for none; it is reached with its SSH key only.
    write_file "/etc/sudoers.d/90-zappyo-$ADMIN_USER" 440 <<EOF || true
$ADMIN_USER ALL=(ALL) NOPASSWD:ALL
EOF
    visudo -cqf "/etc/sudoers.d/90-zappyo-$ADMIN_USER" || die 'the sudoers file is not valid'
  fi
}

# --- 3. SSH -----------------------------------------------------------------------------------------------

harden_ssh() {
  step 'SSH: keys only'
  local root_login=prohibit-password allowed=$DEPLOY_USER
  if [[ -n "$ADMIN_USER" ]]; then
    root_login=no
    allowed="$DEPLOY_USER $ADMIN_USER"
  else
    allowed="$DEPLOY_USER root"
    note 'no ADMIN_USER: root may still sign in, with a key only'
  fi
  # Ubuntu reads /etc/ssh/sshd_config.d/*.conf first and the first value wins, so 10- beats cloud-init's 50-.
  if write_file /etc/ssh/sshd_config.d/10-zappyo.conf 644 <<EOF; then
# Written by infrastructure/production/setup-server.sh (P8-PL-03).
Port $SSH_PORT
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitRootLogin $root_login
PermitEmptyPasswords no
AllowUsers $allowed
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
EOF
    ssh-keygen -A >/dev/null
    install -d -m 755 /run/sshd
    sshd -t || die 'the SSH configuration is not valid; nothing was reloaded'
    if ! skipped_in_container 'reload SSH'; then
      # Ubuntu 24.04 starts SSH from a socket made from sshd_config's Port: regenerate it, then reload.
      systemctl daemon-reload
      if systemctl is-enabled --quiet ssh.socket 2>/dev/null; then
        systemctl restart ssh.socket
      fi
      systemctl try-reload-or-restart ssh
    fi
  fi
}

# --- 4. Firewall ------------------------------------------------------------------------------------------

# Cloudflare's ranges of one family (4 or 6), one per line, from the proxy's list.
cloudflare_ranges() {
  local family=$1
  sed -n 's/^set_real_ip_from[[:space:]]\{1,\}\([^;[:space:]]\{1,\}\);.*/\1/p' "$CLOUDFLARE_IPS" |
    if [[ "$family" == 6 ]]; then grep ':'; else grep -v ':'; fi
}

ipv6_enabled() {
  [[ -r /proc/net/if_inet6 && "$(cat /proc/sys/net/ipv6/conf/all/disable_ipv6 2>/dev/null)" != 1 ]]
}

public_interface() {
  if [[ -n "${PUBLIC_INTERFACE:-}" ]]; then
    printf '%s' "$PUBLIC_INTERFACE"
    return
  fi
  ip -o route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "dev") { print $(i + 1); exit }}'
}

# The DOCKER-USER block for ufw's after.rules: traffic from the internet to a container passes only from
# Cloudflare (only the proxy publishes ports), plus the answers to connections the containers opened.
docker_user_block() {
  local family=$1 interface=$2 range
  printf '%s\n*filter\n:DOCKER-USER - [0:0]\n' "$BEGIN_MARK"
  printf -- '-A DOCKER-USER -i %s -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN\n' "$interface"
  while IFS= read -r range; do
    printf -- '-A DOCKER-USER -i %s -s %s -j RETURN\n' "$interface" "$range"
  done < <(cloudflare_ranges "$family")
  printf -- '-A DOCKER-USER -i %s -j DROP\n' "$interface"
  printf -- '-A DOCKER-USER -j RETURN\nCOMMIT\n%s\n' "$END_MARK"
}

# Replaces our block at the end of one of ufw's after.rules files.
write_after_rules() {
  local file=$1 block=$2 kept
  [[ -f "$file" ]] || die "ufw's $file is missing"
  kept=$(sed "/^${BEGIN_MARK//\//\\/}\$/,/^${END_MARK}\$/d" "$file")
  printf '%s\n%s\n' "$kept" "$block" | write_file "$file" 640
}

configure_firewall() {
  step "Firewall: SSH, and the web ports from Cloudflare only"
  local interface changed=false range
  interface=$(public_interface)
  [[ -n "$interface" ]] || die 'cannot find the public network interface; set PUBLIC_INTERFACE'
  note "public interface: $interface"
  write_after_rules /etc/ufw/after.rules "$(docker_user_block 4 "$interface")" && changed=true
  write_after_rules /etc/ufw/after6.rules "$(docker_user_block 6 "$interface")" && changed=true

  if skipped_in_container 'ufw rules and enabling ufw (needs the kernel firewall)'; then
    return 0
  fi
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw limit "$SSH_PORT/tcp" comment 'SSH' >/dev/null
  # For the host itself; containers are covered by DOCKER-USER above. 8080 and 8443 are staging's.
  local families=4
  if ipv6_enabled; then
    families='4 6'
  else
    note 'IPv6 is off on this machine: only the IPv4 rules are added'
  fi
  local family
  for family in $families; do
    while IFS= read -r range; do
      ufw allow proto tcp from "$range" to any port 80,443,8080,8443 comment 'Cloudflare' >/dev/null
    done < <(cloudflare_ranges "$family")
  done
  ufw --force enable >/dev/null
  if [[ "$changed" == true ]]; then
    ufw reload >/dev/null
  fi
  note "$(ufw status | head -n 1)"
}

# --- 5. Updates, time, logs -------------------------------------------------------------------------------

configure_updates() {
  step 'Automatic security updates'
  write_file /etc/apt/apt.conf.d/20auto-upgrades 644 <<'EOF' || true
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
  # Ubuntu's 50unattended-upgrades already limits the updates to the security pockets.
  write_file /etc/apt/apt.conf.d/52zappyo-unattended-upgrades 644 <<EOF || true
// Written by infrastructure/production/setup-server.sh (P8-PL-03).
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "$AUTO_REBOOT";
Unattended-Upgrade::Automatic-Reboot-Time "$AUTO_REBOOT_TIME";
EOF
  skipped_in_container 'enable the update timers' ||
    systemctl enable --now unattended-upgrades apt-daily.timer apt-daily-upgrade.timer >/dev/null
}

configure_time() {
  step 'Time: UTC, synchronised by chrony'
  ln -sf /usr/share/zoneinfo/UTC /etc/localtime
  printf 'Etc/UTC\n' >/etc/timezone
  skipped_in_container 'start chrony' || systemctl enable --now chrony >/dev/null
}

configure_logs() {
  step 'Logs: journal size and the deploy history'
  if write_file /etc/systemd/journald.conf.d/10-zappyo.conf 644 <<'EOF'; then
[Journal]
SystemMaxUse=1G
MaxRetentionSec=1month
EOF
    skipped_in_container 'restart journald' || systemctl restart systemd-journald
  fi
  write_file /etc/logrotate.d/zappyo 644 <<EOF || true
/var/lib/zappyo/deploy/*.history {
    monthly
    rotate 24
    compress
    missingok
    notifempty
    create 0640 $DEPLOY_USER $DEPLOY_USER
}
EOF
}

# --- 6. Storage and folders -------------------------------------------------------------------------------

mount_data() {
  step "Block storage at $DATA_MOUNT"
  install -d -m 755 "$DATA_MOUNT"
  if [[ -z "$DATA_DEVICE" ]]; then
    note 'no DATA_DEVICE: the data folders live on the root disk'
  elif skipped_in_container "format and mount $DATA_DEVICE"; then
    :
  else
    [[ -b "$DATA_DEVICE" ]] || die "$DATA_DEVICE is not a block device"
    if [[ -z "$(blkid -o value -s TYPE "$DATA_DEVICE" || true)" ]]; then
      note "formatting $DATA_DEVICE (it held no file system)"
      mkfs.ext4 -q -L zappyo-data "$DATA_DEVICE"
    fi
    local uuid line
    uuid=$(blkid -o value -s UUID "$DATA_DEVICE")
    line="UUID=$uuid $DATA_MOUNT ext4 defaults,nofail,noatime,x-systemd.device-timeout=30 0 2"
    if ! grep -qxF "$line" /etc/fstab; then
      awk -v mount="$DATA_MOUNT" '$2 != mount' /etc/fstab >/etc/fstab.zappyo-new
      printf '%s\n' "$line" >>/etc/fstab.zappyo-new
      mv /etc/fstab.zappyo-new /etc/fstab
      note 'fstab entry written'
    fi
    mountpoint -q "$DATA_MOUNT" || mount "$DATA_MOUNT"
    note "$(df -h "$DATA_MOUNT" | tail -n 1)"
  fi
  local prefix
  for prefix in "$DATA_MOUNT" "$DATA_MOUNT/staging"; do
    # Garage runs as root in its container; the worker as uid 1000 (the `node` user).
    install -d -m 700 -o root -g root "$prefix/garage-data"
    install -d -m 700 -o "$APP_UID" -g "$APP_UID" "$prefix/worker-temp"
  done
  note "GARAGE_DATA=$DATA_MOUNT/garage-data and WORKER_TEMP_DATA=$DATA_MOUNT/worker-temp (staging: $DATA_MOUNT/staging/…)"
}

make_folders() {
  step 'Zappyo folders'
  # The environment files hold the secrets: root writes them, the deploy user (which runs Compose) reads them.
  install -d -m 750 -o root -g "$DEPLOY_USER" /etc/zappyo
  local environment file
  for environment in production staging; do
    install -d -m 755 -o root -g root "/etc/zappyo/tls/$environment"
    file="/etc/zappyo/$environment.env"
    if [[ -f "$file" ]]; then
      chown "root:$DEPLOY_USER" "$file"
      chmod 640 "$file"
    fi
    # The key is the proxy's alone (its master process reads it as root); the worker (uid 1000) reads the
    # certificate's expiry date, so the certificate is world-readable (it is public anyway).
    if [[ -f "/etc/zappyo/tls/$environment/origin.key" ]]; then
      chown root:root "/etc/zappyo/tls/$environment/origin.key"
      chmod 600 "/etc/zappyo/tls/$environment/origin.key"
    fi
    if [[ -f "/etc/zappyo/tls/$environment/origin.pem" ]]; then
      chown root:root "/etc/zappyo/tls/$environment/origin.pem"
      chmod 644 "/etc/zappyo/tls/$environment/origin.pem"
    fi
  done
  install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /opt/zappyo /opt/zappyo/releases
  install -d -m 750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /var/lib/zappyo /var/lib/zappyo/deploy
  note '/etc/zappyo (root, read by the deploy user), /opt/zappyo/releases, /var/lib/zappyo/deploy'
}

summary() {
  step 'Done. Still to do by hand (kyp/runbooks.md "Set up a server"):'
  note '- put production.env and staging.env in /etc/zappyo (from production.env.example), then run this again'
  note '- put each origin certificate in /etc/zappyo/tls/<environment>/ (origin.pem, origin.key), then run this again'
  note '- from another machine: a port scan shows only SSH open, and 80/443 only answer through Cloudflare'
  note '- deploy: the Deploy workflow, or infrastructure/production/deploy.sh as the deploy user'
}

main() {
  preflight
  install_packages
  install_docker
  create_users
  harden_ssh
  configure_firewall
  configure_updates
  configure_time
  configure_logs
  mount_data
  make_folders
  summary
}

# Sourcing the file (its test does) defines the steps without running them.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
