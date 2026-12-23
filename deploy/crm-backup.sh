#!/usr/bin/env bash
# Nightly offsite backup (docs/04-infrastructure.md §4, layer 2): database
# dump plus the media folder, GPG-encrypted, copied to object storage.
# A silent failure is the dangerous case, so every run pings a dead-man
# switch: the ping service alerts when a success ping does NOT arrive.
set -euo pipefail
. /etc/crm/backup.env
: "${BACKUP_GPG_RECIPIENT:?Fill /etc/crm/backup.env first (RUNBOOK.md §1)}"
: "${BACKUP_REMOTE:?Fill /etc/crm/backup.env first (RUNBOOK.md §1)}"

ping() { [ -n "${BACKUP_PING_URL:-}" ] && curl -fsS -m 10 --retry 3 "$BACKUP_PING_URL$1" >/dev/null || true; }
trap 'ping /fail' ERR

TS=$(date -u +%Y%m%dT%H%M%SZ)
DST=/var/backups/crm/$TS
mkdir -p "$DST"

sudo -u postgres pg_dump -Fc crm > "$DST/crm.dump"
tar -czf "$DST/media.tar.gz" -C /srv/crm media
# Personal data (PDPA): nothing leaves the machine unencrypted.
for f in crm.dump media.tar.gz; do
  gpg --batch --yes --trust-model always --encrypt -r "$BACKUP_GPG_RECIPIENT" -o "$DST/$f.gpg" "$DST/$f"
  rm -f "$DST/$f"
done

rclone copy "$DST" "$BACKUP_REMOTE/$TS/"
find /var/backups/crm -mindepth 1 -maxdepth 1 -type d -mtime +7 -exec rm -rf {} +
echo "$(date -u +%FT%TZ) backup $TS ok"
ping ""
