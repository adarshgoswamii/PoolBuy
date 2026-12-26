FROM php:8.4-cli
RUN apt-get update && apt-get install -y --no-install-recommends libpng-dev libjpeg62-turbo-dev libwebp-dev libfreetype6-dev libzip-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j2 gd mysqli zip && rm -rf /var/lib/apt/lists/*
WORKDIR /preview
COPY --chown=www-data:www-data upload/ upload/
COPY --chown=www-data:www-data public/catalog/ upload/image/catalog/illustrations/
COPY public/poolbuy-ranker.js upload/extension/poolbuy/catalog/view/javascript/poolbuy-ranker.js
COPY tools/demo/ tools/demo/
COPY tools/poolbuy/register_extension.sql tools/poolbuy/
USER www-data
CMD ["sh", "tools/demo/start.sh"]

