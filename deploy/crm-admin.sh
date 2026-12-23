#!/usr/bin/env bash
# One-off admin commands on the droplet, run with the live release and the
# production environment:
#
#   sudo crm-admin seed                              company row, picklists, snippets (once)
#   sudo crm-admin create-manager "Name" email@x.com  first sales manager (prints a temporary password)
#   sudo crm-admin migrate                           re-run migrations by hand
#   sudo crm-admin psql                              database shell
set -euo pipefail
REL=/srv/crm/current
ENV_FILE=/etc/crm/crm.env
[ -d "$REL" ] || { echo "Nothing deployed yet: push to the release branch first."; exit 1; }

cmd="${1:-}"; shift || true
case "$cmd" in
  seed|create-manager|migrate)
    args=''
    [ $# -gt 0 ] && args=$(printf ' %q' "$@")
    exec sudo -u crm bash -c "set -a; . '$ENV_FILE'; set +a; cd '$REL' && MIGRATIONS_DIR='$REL/migrations' node ops/$cmd.cjs$args"
    ;;
  psql)
    exec sudo -u postgres psql -d crm "$@"
    ;;
  *)
    sed -n '2,9p' "$0"; exit 2 ;;
esac
