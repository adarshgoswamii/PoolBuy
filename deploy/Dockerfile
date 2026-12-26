FROM php:8.4-apache-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends mariadb-server libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev libzip-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j2 gd mysqli zip && rm -rf /var/lib/apt/lists/*
WORKDIR /preview
COPY --chown=www-data:www-data upload/ upload/
COPY --chown=www-data:www-data public/catalog/ upload/image/catalog/illustrations/
COPY public/poolbuy-ranker.js upload/extension/poolbuy/catalog/view/javascript/poolbuy-ranker.js
COPY tools/demo/ tools/demo/
COPY tools/poolbuy/register_extension.sql tools/poolbuy/
COPY deploy/launch.sh deploy/demo.php deploy/
COPY deploy/site.conf /etc/apache2/sites-available/000-default.conf
RUN a2enmod rewrite headers && sed -i 's/^Listen 80$/Listen ${PORT}/' /etc/apache2/ports.conf \
 && printf 'display_errors=Off\nlog_errors=On\nexpose_php=Off\nfile_uploads=Off\nsendmail_path=/bin/false\nmemory_limit=96M\npost_max_size=1M\n' > /usr/local/etc/php/conf.d/zz-demo.ini \
 && printf 'StartServers 1\nMinSpareServers 1\nMaxSpareServers 2\nMaxRequestWorkers 3\nMaxConnectionsPerChild 250\n' > /etc/apache2/mods-enabled/mpm_prefork.conf
ENV PORT=10000
EXPOSE 10000
CMD ["sh","deploy/launch.sh"]
