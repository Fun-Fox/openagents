#!/bin/sh
set -e

# Migrations run via preDeployCommand in railway.toml (once, before replicas start).

# Start the application — Railway injects $PORT
# 2 replicas × 2 workers × (pool_size=40 + max_overflow=8) = 192 max DB
# connections steady-state; a rolling deploy briefly doubles that to 384,
# under Railway Postgres's max_connections=400 (raised via ALTER SYSTEM,
# 2026-06-12). Two workers per replica keep event-loop parallelism so
# /health stays responsive if the sibling worker is busy.
#
# We intentionally do NOT use --limit-concurrency: uvicorn's 503s for
# that limit are sent before the Starlette CORS middleware runs, so
# browsers see them as CORS errors instead of clean 503s. Back-pressure
# is handled by pool_timeout in database.py.

# Virtual display for the local Playwright Chromium. It runs headed because
# bot protection (Baidu's slider, for one) flags headless immediately; nobody
# watches this screen, but the window has to exist. If Xvfb is missing the
# browser falls back to headless on its own (BROWSER_HEADLESS is only a hint).
export DISPLAY="${DISPLAY:-:99}"
if command -v Xvfb >/dev/null 2>&1; then
    Xvfb "$DISPLAY" -screen 0 1600x1000x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
    sleep 1
fi
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
    --workers "${WEB_CONCURRENCY:-2}"
