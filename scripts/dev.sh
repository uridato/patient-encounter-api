#!/usr/bin/env bash
# Dev loop: env + deps + postgres + tsx watch.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ensure_env
ensure_deps
start_db

echo '==> running migrations'
npm run migrate

echo '==> starting dev server (watch mode)'
exec npm run dev
