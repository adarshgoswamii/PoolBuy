#!/bin/sh
# Disposable portfolio demo. No external database, disk mount, mail or paid gateway.
set -eu
cd /preview
case "$PORT" in ''|*[!0-9]*) exit 1;; esac
host=${RAILWAY_PUBLIC_DOMAIN:-${RENDER_EXTERNAL_HOSTNAME:-}}
if [ -n "$host" ]; then
  case "$host" in *[!A-Za-z0-9.-]*) exit 1;; esac
  printf '%s\n' "$host" | grep -Eq '^[A-Za-z0-9-]+\.(onrender\.com|up\.railway\.app)$' || exit 1
  export POOLBUY_DEMO_HOST="$host"
  base="https://$host/"
else
  base="http://127.0.0.1:$PORT/"
fi
# mod_php requires prefork. Some image unpackers restore the base image's
# event module symlinks, so ensure exactly one MPM at runtime before seeding.
for module in event worker; do
  rm -f "/etc/apache2/mods-enabled/mpm_$module.load" "/etc/apache2/mods-enabled/mpm_$module.conf"
done
test -f /etc/apache2/mods-enabled/mpm_prefork.load
apache2ctl configtest
data=$(mktemp -d)
chown mysql:mysql "$data"
mariadb-install-db --no-defaults --user=mysql --datadir="$data" --skip-test-db >/dev/null
mariadbd --no-defaults --user=mysql --datadir="$data" --socket="$data/mysql.sock" --pid-file="$data/mysql.pid" \
  --bind-address=127.0.0.1 --port=3306 --skip-name-resolve --innodb-buffer-pool-size=48M \
  --key-buffer-size=4M --aria-pagecache-buffer-size=8M --max-connections=10 --local-infile=0 &
dbpid=$!
for i in $(seq 1 45); do
  mariadb-admin --no-defaults --socket="$data/mysql.sock" ping --silent && break
  kill -0 "$dbpid"
  sleep 1
done
pw=$(php -r 'echo bin2hex(random_bytes(24));')
mariadb --no-defaults --socket="$data/mysql.sock" <<SQL
CREATE DATABASE poolbuy_demo CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER 'poolbuy_preview'@'127.0.0.1' IDENTIFIED BY '$pw';
GRANT ALL ON poolbuy_demo.* TO 'poolbuy_preview'@'127.0.0.1';
SQL
mkdir -p upload/image/cache upload/install
for d in cache logs session backup upload download; do mkdir -p "upload/system/storage/$d"; done
cp tools/demo/cli_install.php tools/demo/opencart-en-gb.sql upload/install/
touch upload/config.php upload/admin/config.php
php -d file_uploads=On -d log_errors=1 -d error_log=/dev/stderr upload/install/cli_install.php install --username admin --password "$(php -r 'echo bin2hex(random_bytes(10));')" \
  --email admin@example.invalid --http_server "$base" --language en-gb --db_driver mysqli \
  --db_hostname 127.0.0.1 --db_username poolbuy_preview --db_password "$pw" --db_database poolbuy_demo --db_port 3306 --db_prefix oc_ | sed -n "/^ERROR: /p"
unset pw
test -s upload/config.php || { echo "OpenCart installer did not produce configuration"; exit 1; }
rm upload/install/cli_install.php upload/install/opencart-en-gb.sql
php tools/demo/bootstrap.php
# Suppress bundled example banner and manufacturer carousels on the custom landing page.
php <<'PHP'
<?php
require 'upload/config.php';
$db = new mysqli(DB_HOSTNAME, DB_USERNAME, DB_PASSWORD, DB_DATABASE, DB_PORT);
$db->query("DELETE m FROM oc_layout_module m JOIN oc_layout_route r ON r.layout_id=m.layout_id WHERE r.route='common/home' AND (m.code LIKE '%banner%' OR m.code LIKE '%carousel%' OR m.code LIKE '%slideshow%')");
PHP
php tools/demo/verify.php
chown -R root:www-data upload
chmod 640 upload/config.php upload/admin/config.php
chown -R www-data:www-data upload/system/storage upload/image/cache
chmod -R u+rwX upload/system/storage upload/image/cache
# The Sass startup controller writes a sibling CSS file for each SCSS entry.
# Only those generated files need write access, never the whole theme directory.
for source in upload/catalog/view/stylesheet/*.scss; do
    test -f "$source" || continue
    output="${source%.scss}.css"
    touch "$output"
    chown www-data:www-data "$output"
    chmod 644 "$output"
done
apache2-foreground &
webpid=$!
trap 'kill "$webpid" "$dbpid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
while kill -0 "$webpid" && kill -0 "$dbpid"; do sleep 2; done
exit 1
