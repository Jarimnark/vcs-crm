import { defineConfig } from 'vitest/config'
import path from 'node:path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      // 'server-only' throws outside a React Server environment; tests run
      // server-side code on purpose.
      'server-only': path.resolve(__dirname, 'tests/helpers/server-only-stub.ts'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    // DB-backed tests share a single Postgres (vcs_crm_test). Running them
    // in parallel workers causes cleanDb() in one worker to truncate rows
    // another worker is mid-write on. Serialize file execution; tests are
    // small and the overhead is <1s overall.
    fileParallelism: false,
  },
})
