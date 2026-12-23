#!/usr/bin/env bash
# Installs one CI build on the droplet (docs/03-tech-stack.md §10). Run by CI
# over SSH as `sudo crm-deploy <tarball>`; also the manual rollback tool:
#
#   crm-deploy /tmp/crm-<sha>.tar.gz     install, migrate, switch, restart
#   crm-deploy --rollback                switch back to the previous release
#   crm-deploy --list                    show releases, * = current
#
# A release that fails its health check is switched back automatically.
# Migrations are forward-only: a rollback restores code, never the schema.
set -euo pipefail

ROOT=/srv/crm
KEEP=5
ENV_FILE=/etc/crm/crm.env

restart_and_check() {
  systemctl restart crm
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null http://127.0.0.1:3000/sign-in; then return 0; fi
    sleep 2
  done
  return 1
}

switch_to() {
  ln -sfn "$1" "$ROOT/current.tmp"
  mv -T "$ROOT/current.tmp" "$ROOT/current"
}

# readlink -f prints a path even when the link is missing, which on a first
# deploy would make "switch back" point current at itself.
current() { [ -e "$ROOT/current" ] && readlink -f "$ROOT/current" || true; }

case "${1:-}" in
  --list)
    cur="$(current)"
    for r in $(ls -1d "$ROOT"/releases/* 2>/dev/null | sort); do
      [ "$r" = "$cur" ] && echo "* $(basename "$r")" || echo "  $(basename "$r")"
    done
    exit 0
    ;;
  --rollback)
    cur="$(current)"
    prev="$(ls -1d "$ROOT"/releases/* | sort | grep -B1 -x "$cur" | head -1)"
    [ -n "$prev" ] && [ "$prev" != "$cur" ] || { echo "No earlier release to roll back to."; exit 1; }
    switch_to "$prev"
    restart_and_check && echo "✓ Rolled back to $(basename "$prev")" || { echo "✗ $(basename "$prev") is not healthy either"; exit 1; }
    exit 0
    ;;
  ""|-*)
    echo "Usage: crm-deploy <tarball> | --rollback | --list"; exit 2 ;;
esac

TARBALL="$1"
[ -f "$TARBALL" ] || { echo "No such file: $TARBALL"; exit 2; }
NAME="$(date -u +%Y%m%d-%H%M%S)-$(basename "$TARBALL" .tar.gz | sed 's/^crm-//' | cut -c1-12)"
REL="$ROOT/releases/$NAME"

echo "== Unpacking $NAME"
mkdir -p "$REL"
tar -xzf "$TARBALL" -C "$REL" --strip-components=1
chown -R crm:crm "$REL"
rm -f "$TARBALL"

echo "== Migrating"
sudo -u crm bash -c "set -a; . '$ENV_FILE'; set +a; cd '$REL' && MIGRATIONS_DIR='$REL/migrations' node ops/migrate.cjs"

PREV="$(current)"
echo "== Switching to $NAME"
switch_to "$REL"
if restart_and_check; then
  echo "✓ $NAME is live"
else
  echo "✗ $NAME failed its health check"
  journalctl -u crm -n 40 --no-pager || true
  if [ -n "$PREV" ]; then
    switch_to "$PREV"
    restart_and_check && echo "↩ Switched back to $(basename "$PREV")" || echo "✗ previous release is not healthy either"
  else
    systemctl stop crm
  fi
  exit 1
fi

# Oldest first; never delete the live release.
ls -1d "$ROOT"/releases/* | sort | head -n -"$KEEP" | while read -r old; do
  [ "$old" = "$(current)" ] || rm -rf "$old"
done
