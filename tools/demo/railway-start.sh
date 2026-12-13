#!/bin/bash
# Single disposable demo service. No persistent volume or external database.
set -euo pipefail
cd /preview
export PB_HOST="${RAILWAY_PUBLIC_DOMAIN:-demo.example.invalid}" PB_DB_HOST=127.0.0.1
export PORT="${PORT:-8080}"
export XDG_CONFIG_HOME=/tmp/config XDG_DATA_HOME=/tmp/data
dbdir=$(mktemp -d)
socket="$dbdir/mysql.sock"
mariadb-install-db --no-defaults --datadir="$dbdir" --skip-test-db \
  --auth-root-authentication-method=socket --auth-root-socket-user=www-data >/dev/null
mariadbd --no-defaults --datadir="$dbdir" --socket="$socket" --pid-file="$dbdir/db.pid" \
  --bind-address=127.0.0.1 --skip-name-resolve --innodb-buffer-pool-size=48M \
  --aria-pagecache-buffer-size=8M --key-buffer-size=4M --max-connections=12 --performance-schema=OFF &
dbpid=$!
trap 'kill "$dbpid" ${webpid:-} ${phppid:-} 2>/dev/null || true' EXIT
for i in {1..60}; do
  if mariadb-admin --no-defaults --socket="$socket" -u www-data ping --silent 2>/dev/null; then break; fi
  sleep 1
done
password=$(php -r 'echo bin2hex(random_bytes(24));')
mariadb --no-defaults --socket="$socket" -u www-data <<SQL
CREATE DATABASE poolbuy_demo CHARACTER SET utf8mb4;
CREATE USER 'poolbuy_preview'@'127.0.0.1' IDENTIFIED BY '$password';
GRANT ALL ON poolbuy_demo.* TO 'poolbuy_preview'@'127.0.0.1';
SQL
PB_DEMO_PASSWORD="$password" sh tools/demo/start.sh &
phppid=$!
unset password
for i in {1..90}; do
  kill -0 "$phppid"
  if (echo >/dev/tcp/127.0.0.1/9000) 2>/dev/null; then break; fi
  sleep 1
done
# Railway terminates HTTPS. Keep FastCGI and the database on loopback.
sed -e '1c{\n    admin off\n    auto_https off\n}\n:{$PORT} {' \
    -e 's/storefront:9000/127.0.0.1:9000/' tools/demo/Caddyfile > "$dbdir/Caddyfile"
caddy run --config "$dbdir/Caddyfile" --adapter caddyfile &
webpid=$!
wait -n
exit 1
