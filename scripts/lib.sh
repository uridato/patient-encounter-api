#!/usr/bin/env bash
# Shared helpers for run/dev/test scripts. Source, don't execute.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ensure_env() {
  if [[ ! -f .env ]]; then
    echo "==> .env not found, creating from .env.example"
    cp .env.example .env
  fi
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
}

ensure_deps() {
  if [[ ! -d node_modules ]]; then
    echo '==> installing dependencies'
    npm install
  fi
}

start_db() {
  echo '==> starting postgres (docker compose)'
  docker compose up -d --wait db
}
