#!/usr/bin/env bash
# One-command run: env + deps + postgres + (migrations, from T3) + server.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ensure_env
ensure_deps
start_db

echo '==> building'
npm run build

echo '==> starting server'
exec npm start
