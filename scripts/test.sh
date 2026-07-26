#!/usr/bin/env bash
# Full test run for a clean checkout: unit tests, then integration tests
# against a THROWAWAY postgres (own compose project + port; destroyed after).
# The dev database (default port 5432) is never touched.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ensure_deps

export COMPOSE_PROJECT_NAME=patient-encounter-api-test
export POSTGRES_PORT="${TEST_POSTGRES_PORT:-5433}"
TEST_DATABASE_URL="postgres://encounters:localdev@localhost:${POSTGRES_PORT}/encounters"

cleanup() {
  echo '==> tearing down test database'
  docker compose down -v --remove-orphans || echo 'WARN: teardown failed; remove manually: docker compose -p patient-encounter-api-test down -v'
}
trap cleanup EXIT

echo '==> starting throwaway test database'
docker compose up -d --wait db

echo '==> migrating test database'
DATABASE_URL="$TEST_DATABASE_URL" npm run migrate

echo '==> unit tests'
npm test

echo '==> integration tests'
TEST_DATABASE_URL="$TEST_DATABASE_URL" npm run test:integration
