#!/bin/sh
set -eu

# The upstream entrypoint drops privileges and only fixes ownership under /data.
# LazyCat creates the separate, app-owned library mount as root on first boot.
node /lzcapp/pkg/content/init-secrets.cjs /run/bookorbit-secrets
chown "${PUID}:${PGID}" /books
exec sh /app/entrypoint.sh
