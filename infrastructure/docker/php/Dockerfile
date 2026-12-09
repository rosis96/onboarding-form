# Laravel API image (php-fpm). Used by the app, queue and scheduler services.
FROM php:8.4-fpm-alpine AS base

ADD --chmod=0755 https://github.com/mlocati/docker-php-extension-installer/releases/latest/download/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_mysql bcmath intl zip gd exif pcntl opcache redis \
    && apk add --no-cache fcgi

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY infrastructure/docker/php/php.ini /usr/local/etc/php/conf.d/zz-revcadence.ini
COPY infrastructure/docker/php/www.conf /usr/local/etc/php-fpm.d/zz-revcadence.conf

WORKDIR /var/www/html

# Dependencies first for layer caching.
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction

COPY backend/ ./
RUN rm -f .env \
    && composer dump-autoload --optimize --classmap-authoritative --no-dev \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs storage/app/private bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache

COPY --chmod=0755 infrastructure/docker/php/entrypoint.sh /usr/local/bin/revcadence-entrypoint

USER www-data
ENTRYPOINT ["revcadence-entrypoint"]
CMD ["php-fpm"]
