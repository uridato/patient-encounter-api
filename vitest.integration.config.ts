import { defineConfig } from 'vitest/config';

// Integration layer: real Postgres via TEST_DATABASE_URL (scripts/test.sh
// provisions a throwaway container). Serial: tests truncate shared tables.
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    fileParallelism: false,
  },
});
