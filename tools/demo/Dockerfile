ARG PHP_VARIANT=cli
FROM php:8.4-${PHP_VARIANT}
RUN apt-get update && apt-get install -y --no-install-recommends libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev libzip-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j2 gd mysqli zip && rm -rf /var/lib/apt/lists/*
WORKDIR /preview
COPY --chown=www-data:www-data upload/ upload/
COPY tools/demo/ tools/demo/
COPY tools/poolbuy/register_extension.sql tools/poolbuy/
USER www-data
CMD ["sh", "tools/demo/start.sh"]
