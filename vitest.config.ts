import { defineConfig } from 'vitest/config';

// Unit layer: in-memory fakes, no infrastructure. `npm test`
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
