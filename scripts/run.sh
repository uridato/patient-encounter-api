#!/usr/bin/env bash
# One-command run: env + deps + postgres + migrations + server.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ensure_env
ensure_deps
start_db

echo '==> running migrations'
npm run migrate

echo '==> building'
npm run build

echo '==> starting server'
exec npm start
