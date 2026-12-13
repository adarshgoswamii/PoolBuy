FROM php:8.4-fpm-trixie
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    mariadb-server caddy libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev libzip-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j2 gd mysqli zip \
 && rm -rf /var/lib/apt/lists/* \
 && printf '[www]\nlisten = 127.0.0.1:9000\npm = ondemand\npm.max_children = 3\npm.process_idle_timeout = 10s\naccess.log = /dev/null\n' > /usr/local/etc/php-fpm.d/zzzz-demo.conf
WORKDIR /preview
COPY --chown=www-data:www-data upload/ upload/
COPY tools/demo/ tools/demo/
COPY tools/poolbuy/register_extension.sql tools/poolbuy/
USER www-data
CMD ["bash", "tools/demo/railway-start.sh"]
