#!/bin/sh
set -e

# Railway mounts the persistent volume over /app/backend/data after the image is built,
# which resets ownership; fix it here (running as root) before dropping privileges.
mkdir -p /app/backend/data
chown -R node:node /app/backend/data

exec gosu node "$@"
