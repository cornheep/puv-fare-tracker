#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# 1. Host-side backup into a directory azureuser can write to
mkdir -p backups
if [ -f instance/puv_fare_tracker.db ]; then
    cp instance/puv_fare_tracker.db "backups/puv_fare_tracker.db.bak.$(date +%s)"
    echo "Host backup created in backups/"
fi

# 2. Run the reset script inside a one-off container
docker compose run --rm \
    -v "$PWD/reset_santa_maria_data.py:/app/reset_santa_maria_data.py:ro" \
    estribo python reset_santa_maria_data.py

# 3. Restart the app so it picks up the new data
docker compose restart estribo

echo "Done. New data loaded and estribo restarted."
