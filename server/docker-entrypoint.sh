#!/bin/sh
set -e

# Install dependencies if node_modules is missing or empty
# This handles the case where host volume overwrites container's node_modules
if [ ! -d "node_modules" ] || [ -z "$(ls -A node_modules 2>/dev/null)" ]; then
    echo "Installing dependencies..."
    npm install || echo "npm install failed, hoping for best..."
fi

exec "$@"
