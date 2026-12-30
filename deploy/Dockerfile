FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY backend/pom.xml ./
COPY backend/src/main/ src/main/
RUN mvn -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre-jammy AS runtime
FROM php:8.4-apache-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends mariadb-server postgresql-15 openssl libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev libzip-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j2 gd mysqli zip && rm -rf /var/lib/apt/lists/*
COPY --from=runtime /opt/java/openjdk /opt/java/openjdk
COPY --from=build /build/target/poolbuy-backend-*.jar /opt/poolbuy.jar
RUN useradd -r -M -s /usr/sbin/nologin poolapi
WORKDIR /preview
COPY --chown=www-data:www-data upload/ upload/
COPY --chown=www-data:www-data public/catalog/ upload/image/catalog/illustrations/
COPY public/poolbuy-ranker.js upload/extension/poolbuy/catalog/view/javascript/poolbuy-ranker.js
COPY tools/demo/ tools/demo/
COPY tools/poolbuy/register_extension.sql tools/poolbuy/
COPY deploy/launch.sh deploy/demo.php deploy/
COPY deploy/site.conf /etc/apache2/sites-available/000-default.conf
RUN a2enmod rewrite headers proxy proxy_http && sed -i 's/^Listen 80$/Listen ${PORT}/' /etc/apache2/ports.conf \
 && printf 'display_errors=Off\nlog_errors=On\nexpose_php=Off\nfile_uploads=Off\nsendmail_path=/bin/false\nmemory_limit=96M\npost_max_size=1M\n' > /usr/local/etc/php/conf.d/zz-demo.ini \
 && printf 'StartServers 1\nMinSpareServers 1\nMaxSpareServers 2\nMaxRequestWorkers 3\nMaxConnectionsPerChild 250\n' > /etc/apache2/mods-enabled/mpm_prefork.conf
ENV PORT=10000
EXPOSE 10000
CMD ["sh","deploy/launch.sh"]
