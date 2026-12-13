#!/bin/sh
set -eu
# Container-only disposable preview. No host project or database volumes.
cd /preview
mkdir -p upload/image/cache upload/install
for d in cache logs session backup upload download; do mkdir -p "upload/system/storage/$d"; done
cp tools/demo/cli_install.php tools/demo/opencart-en-gb.sql upload/install/
touch upload/config.php upload/admin/config.php
php upload/install/cli_install.php install --username admin --password "$(php -r 'echo bin2hex(random_bytes(9));')" \
  --email admin@example.invalid --http_server http://127.0.0.1:8309/ --language en-gb --db_driver mysqli \
  --db_hostname demo-db --db_username poolbuy_preview --db_password "$PB_DEMO_PASSWORD" --db_database poolbuy_demo --db_port 3306 --db_prefix oc_
test -s upload/config.php
rm upload/install/cli_install.php upload/install/opencart-en-gb.sql
php tools/demo/bootstrap.php
php tools/demo/verify.php
exec php -d sendmail_path=/bin/false -d upload_max_filesize=10M -d post_max_size=12M -S 0.0.0.0:8309 -t upload tools/demo/router.php
