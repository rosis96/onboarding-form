#!/bin/sh
set -e

# Cache configuration for the current environment (env vars are injected by Compose / the orchestrator).
php artisan config:cache --no-interaction >/dev/null
php artisan route:cache --no-interaction >/dev/null
php artisan view:cache --no-interaction >/dev/null

# Only the primary app container migrates; queue/scheduler containers set RUN_MIGRATIONS=false.
if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
  php artisan migrate --force --no-interaction
  php artisan db:seed --force --no-interaction --class='Database\Seeders\DatabaseSeeder'
fi

exec "$@"
