#!/usr/bin/env bash
# Takes a bare Ubuntu 24.04 droplet to a running VCS CRM host
# (docs/04-infrastructure.md §3 and §8, ADR-0036). Idempotent: safe to re-run
# after a change, and secrets are generated only on the first run.
#
#   scp -r deploy root@<droplet-ip>:/root/
#   ssh root@<droplet-ip> 'DOMAIN=crm.example.com ACME_EMAIL=you@example.com \
#       DEPLOY_PUBKEY="ssh-ed25519 AAAA… github-actions" bash /root/deploy/provision.sh'
#
# The app itself arrives later, from CI (deploy/crm-deploy.sh).
set -euo pipefail

: "${DOMAIN:?Set DOMAIN, e.g. crm.example.com (its A record must point here)}"
: "${ACME_EMAIL:?Set ACME_EMAIL, used for TLS certificate notices}"
DEPLOY_PUBKEY="${DEPLOY_PUBKEY:-}"
HERE="$(cd "$(dirname "$0")" && pwd)"
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
grep -q 'VERSION_ID="24.04"' /etc/os-release || echo "⚠ Not Ubuntu 24.04 — continuing, but this script is only tested there."

step() { printf '\n== %s\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive

step "1. Base packages, firewall, automatic security updates"
apt-get update -q
apt-get install -yq ca-certificates curl gnupg ufw fail2ban unattended-upgrades rclone gpg postgresql-16 postgresql-contrib
timedatectl set-timezone UTC   # storage is UTC; the app shows Asia/Bangkok itself
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
dpkg-reconfigure -f noninteractive unattended-upgrades
systemctl enable --now fail2ban >/dev/null
# Password logins only once a key is in place, so this can never lock us out.
if [ -s /root/.ssh/authorized_keys ]; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/10-crm.conf
  systemctl reload ssh
fi

step "2. Swap (2 GB, swappiness 10)"
if ! swapon --show | grep -q /swapfile; then
  [ -f /swapfile ] || { fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; }
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
echo 'vm.swappiness=10' > /etc/sysctl.d/90-crm.conf
sysctl -q -p /etc/sysctl.d/90-crm.conf

step "3. PostgreSQL 16, small and localhost-only"
# /etc/crm is group-owned by crm, so the user has to exist first.
id crm >/dev/null 2>&1 || useradd --system --home /srv/crm --shell /usr/sbin/nologin crm
cat > /etc/postgresql/16/main/conf.d/crm.conf <<'EOF'
# 1 GB droplet shared with Node (docs/04-infrastructure.md §3: ~200 MB budget).
listen_addresses = 'localhost'
max_connections = 20
shared_buffers = 128MB
effective_cache_size = 384MB
work_mem = 4MB
maintenance_work_mem = 64MB
EOF
systemctl restart postgresql
mkdir -p /etc/crm && chmod 750 /etc/crm
if [ ! -f /etc/crm/db-password ]; then
  openssl rand -hex 24 > /etc/crm/db-password
  chmod 600 /etc/crm/db-password
fi
DB_PASS="$(cat /etc/crm/db-password)"
sudo -u postgres psql -qtAc "SELECT 1 FROM pg_roles WHERE rolname='crm'" | grep -q 1 \
  || sudo -u postgres psql -qc "CREATE ROLE crm LOGIN PASSWORD '${DB_PASS}'"
sudo -u postgres psql -qtAc "SELECT 1 FROM pg_database WHERE datname='crm'" | grep -q 1 \
  || sudo -u postgres createdb -O crm crm
sudo -u postgres psql -qd crm -c 'CREATE EXTENSION IF NOT EXISTS pg_trgm'

step "4. Node.js 22"
if ! node -v 2>/dev/null | grep -q '^v22\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -yq nodejs
fi

step "5. Caddy (automatic TLS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q && apt-get install -yq caddy
fi
cat > /etc/caddy/Caddyfile <<EOF
{
	email ${ACME_EMAIL}
}

${DOMAIN} {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000; includeSubDomains"
	# Uploads are capped at 10 MB by /api/upload; leave room for the form.
	request_body {
		max_size 12MB
	}
	reverse_proxy 127.0.0.1:3000
}
EOF
systemctl reload caddy || systemctl restart caddy

step "6. Users, folders, environment"
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
mkdir -p /srv/crm/releases /srv/crm/media /var/log/crm /var/backups/crm
chown crm:crm /srv/crm /srv/crm/releases /srv/crm/media /var/log/crm
chown root:crm /etc/crm
chmod 700 /var/backups/crm
if [ -n "$DEPLOY_PUBKEY" ]; then
  install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
  grep -qF "$DEPLOY_PUBKEY" /home/deploy/.ssh/authorized_keys 2>/dev/null || echo "$DEPLOY_PUBKEY" >> /home/deploy/.ssh/authorized_keys
  chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys
fi
# CI may run exactly one command as root: the deploy script.
echo 'deploy ALL=(root) NOPASSWD: /usr/local/bin/crm-deploy' > /etc/sudoers.d/crm-deploy
chmod 440 /etc/sudoers.d/crm-deploy

if [ ! -f /etc/crm/crm.env ]; then
  cat > /etc/crm/crm.env <<EOF
# Runtime environment for the CRM (read by systemd, crm-admin and crm-deploy).
# Generated once by provision.sh; edit by hand, then: systemctl restart crm
NODE_ENV=production
HOSTNAME=127.0.0.1
PORT=3000
NODE_OPTIONS=--max-old-space-size=384
DATABASE_URL=postgres://crm:${DB_PASS}@localhost:5432/crm
BETTER_AUTH_URL=https://${DOMAIN}
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
CRON_SECRET=$(openssl rand -hex 32)
MEDIA_ROOT=/srv/crm/media
# Fill these in once the PDF service is deployed (open item H1 / M5.9).
PDF_SERVICE_URL=
PDF_SERVICE_SECRET=
# NEXT_SERVER_ACTIONS_ENCRYPTION_KEY is NOT set here: Next.js embeds it at
# build time, so it lives in the GitHub secret of the same name.
EOF
fi
chown root:crm /etc/crm/crm.env && chmod 640 /etc/crm/crm.env

step "7. systemd service"
cat > /etc/systemd/system/crm.service <<'EOF'
[Unit]
Description=VCS CRM (Next.js standalone)
After=network.target postgresql.service
Requires=postgresql.service

[Service]
User=crm
Group=crm
WorkingDirectory=/srv/crm/current
EnvironmentFile=/etc/crm/crm.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
MemoryMax=700M
NoNewPrivileges=true
ProtectSystem=strict
# .next/cache lives inside the release folder.
ReadWritePaths=/srv/crm /var/log/crm
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable crm >/dev/null
# Started by the first deploy; until then /srv/crm/current does not exist.

step "8. Helper commands, cron, backups"
install -m 755 "$HERE/crm-deploy.sh" /usr/local/bin/crm-deploy
install -m 755 "$HERE/crm-admin.sh" /usr/local/bin/crm-admin
install -m 755 "$HERE/crm-backup.sh" /usr/local/bin/crm-backup
[ -f /etc/crm/backup.env ] || install -m 600 "$HERE/backup.env.example" /etc/crm/backup.env
# Server clock is UTC: 18:15 / 19:30 UTC = 01:15 / 02:30 Bangkok.
cat > /etc/cron.d/crm <<'EOF'
SHELL=/bin/bash
15 18 * * * crm . /etc/crm/crm.env && curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/followups >> /var/log/crm/cron.log 2>&1
30 19 * * * root /usr/local/bin/crm-backup >> /var/log/crm/backup.log 2>&1
EOF
chmod 644 /etc/cron.d/crm
cat > /etc/logrotate.d/crm <<'EOF'
/var/log/crm/*.log {
	weekly
	rotate 8
	compress
	missingok
	notifempty
}
EOF

step "Done"
cat <<EOF
Host is ready. Next:
  1. Fill /etc/crm/backup.env (GPG key, rclone remote, ping URL) — see RUNBOOK.md §1.
  2. Fill PDF_SERVICE_URL / PDF_SERVICE_SECRET in /etc/crm/crm.env once the PDF service is up.
  3. Push to the 'release' branch: CI builds and deploys.
  4. First time only: crm-admin seed, set the real quotation counter, crm-admin create-manager "Name" email.
EOF
