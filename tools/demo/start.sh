#!/bin/sh
set -eu
# Container-only disposable preview. No host project or database volumes.
cd /preview
origin=http://127.0.0.1:8309/
if command -v php-fpm >/dev/null; then
  php -r 'if (!filter_var(getenv("PB_HOST"), FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) || !getenv("PB_HOST")) exit(1);'
  origin="https://${PB_HOST}/"
fi
mkdir -p upload/image/cache upload/install
for d in cache logs session backup upload download; do mkdir -p "upload/system/storage/$d"; done
cp tools/demo/cli_install.php tools/demo/opencart-en-gb.sql upload/install/
touch upload/config.php upload/admin/config.php
php upload/install/cli_install.php install --username admin --password "$(php -r 'echo bin2hex(random_bytes(9));')" \
  --email admin@example.invalid --http_server "$origin" --language en-gb --db_driver mysqli \
  --db_hostname "${PB_DB_HOST:-demo-db}" --db_username poolbuy_preview --db_password "$PB_DEMO_PASSWORD" --db_database poolbuy_demo --db_port 3306 --db_prefix oc_ >/dev/null
test -s upload/config.php
rm upload/install/cli_install.php upload/install/opencart-en-gb.sql
php tools/demo/bootstrap.php
if command -v php-fpm >/dev/null; then
  cp tools/demo/buyer.twig upload/catalog/view/template/account/login.twig
  unset PB_DEMO_PASSWORD
  exec php-fpm -F -d cgi.fix_pathinfo=0 -d display_errors=Off -d sendmail_path=/bin/false -d file_uploads=Off
fi
php tools/demo/verify.php
exec php -d sendmail_path=/bin/false -d upload_max_filesize=10M -d post_max_size=12M -S 0.0.0.0:8309 -t upload tools/demo/router.php
