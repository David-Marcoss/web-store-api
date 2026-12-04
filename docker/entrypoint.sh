#!/bin/sh
set -eu

: "${JWT_SECRET:?Defina JWT_SECRET manualmente no .env}"

npm run migrate

if [ "${SEED_ADMIN:-false}" = "true" ]; then
    npm run seed
fi

exec "$@"
