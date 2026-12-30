#!/usr/bin/env bash
# Operates exclusively on the ephemeral PostgreSQL service created for this job.
set -euo pipefail
: "${PG_CONTAINER:?missing GitHub Actions service id}"
[[ "${GITHUB_ACTIONS:-}" == true && "$PG_CONTAINER" =~ ^[0-9a-f]{64}$ ]]
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

pg_service() {
  docker exec -i "$PG_CONTAINER" "$@"
}

snapshot() {
  pg_service psql -X -v ON_ERROR_STOP=1 -U nearby_test -d "$1" -At <<'SQL'
SELECT member_id, zone, item, period, expires_at
FROM poolbuy_nearby.membership ORDER BY member_id, zone, item, period;
SQL
}

snapshot nearby_test > "$work/before"
test -s "$work/before"
pg_service pg_dump -U nearby_test -d nearby_test --format=custom --schema=poolbuy_nearby > "$work/backup"
docker restart "$PG_CONTAINER" >/dev/null
for attempt in {1..30}; do
  if pg_service pg_isready -U nearby_test -d nearby_test -q; then break; fi
  sleep 1
done
snapshot nearby_test > "$work/restarted"
cmp "$work/before" "$work/restarted"
pg_service createdb -U nearby_test nearby_restore
pg_service pg_restore -U nearby_test -d nearby_restore --exit-on-error --single-transaction < "$work/backup"
snapshot nearby_restore > "$work/restored"
cmp "$work/before" "$work/restored"
echo "Restart and isolated restore matched $(wc -l < "$work/before") membership rows."
