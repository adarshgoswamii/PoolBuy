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
# This database and signing pair have the same lifetime as the demo store.
install -d -m 755 /run/poolbuy
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /run/poolbuy/buyer.pem 2>/dev/null
chown root:www-data /run/poolbuy/buyer.pem
chmod 640 /run/poolbuy/buyer.pem
openssl pkey -in /run/poolbuy/buyer.pem -pubout -out /run/poolbuy/public.pem
mariadb --no-defaults --socket="$data/mysql.sock" poolbuy_demo <<'SQL'
CREATE TABLE oc_pb_buyer_subject (customer_id INT PRIMARY KEY, subject CHAR(36) NOT NULL UNIQUE) ENGINE=InnoDB;
SQL
pgdata=$(mktemp -d)
chown postgres:postgres "$pgdata"
pgbin=/usr/lib/postgresql/15/bin
runuser -u postgres -- "$pgbin/initdb" -D "$pgdata" --auth-local=peer --auth-host=scram-sha-256 --encoding=UTF8 --locale=C --no-sync >/dev/null
runuser -u postgres -- "$pgbin/postgres" -D "$pgdata" -h 127.0.0.1 -k "$pgdata" -c shared_buffers=8MB -c max_connections=12 -c work_mem=1MB -c jit=off &
pgpid=$!
for i in $(seq 1 30); do
  runuser -u postgres -- "$pgbin/pg_isready" -q -h "$pgdata" && break
  kill -0 "$pgpid"
  sleep 1
done
pgpw=$(openssl rand -hex 24)
runuser -u postgres -- "$pgbin/psql" -X -v ON_ERROR_STOP=1 -h "$pgdata" -d postgres <<SQL
CREATE ROLE nearby LOGIN PASSWORD '$pgpw';
CREATE DATABASE nearby OWNER nearby;
SQL
# Keep the application ports private. The dedicated catalogue reader avoids
# waiting on an Apache worker while Apache is proxying an offer check.
runuser -u www-data -- php -S 127.0.0.1:8092 -t upload tools/demo/router.php &
catalogpid=$!
POOLBUY_NEARBY_URL=jdbc:postgresql://127.0.0.1:5432/nearby POOLBUY_NEARBY_USER=nearby POOLBUY_NEARBY_PASSWORD="$pgpw" \
runuser -u poolapi -- /opt/java/openjdk/bin/java -Xms24m -Xmx96m -Xss512k -XX:ActiveProcessorCount=1 -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:ReservedCodeCacheSize=32m -jar /opt/poolbuy.jar \
  --spring.profiles.active=nearby,membership-api --server.port=8091 --server.address=127.0.0.1 \
  --server.tomcat.threads.max=6 --server.tomcat.threads.min-spare=1 --spring.datasource.hikari.maximum-pool-size=3 \
  --poolbuy.store-origin=http://127.0.0.1:8092 --poolbuy.buyer.issuer=poolbuy-demo --poolbuy.buyer.public-key=file:/run/poolbuy/public.pem &
apipid=$!
unset pgpw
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
trap 'kill "$webpid" "$dbpid" "$pgpid" "$apipid" "$catalogpid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM
while kill -0 "$webpid" && kill -0 "$dbpid" && kill -0 "$pgpid" && kill -0 "$apipid" && kill -0 "$catalogpid"; do sleep 2; done
exit 1
