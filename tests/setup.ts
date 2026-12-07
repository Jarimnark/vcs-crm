// Per-worker vitest setup — forces a separate database for tests so nothing
// touches the dev data. Loaded via vitest.config.ts `setupFiles`.
//
// If the caller has already set TEST_DATABASE_URL (e.g. CI), that wins.
// Otherwise default to the docker-compose Postgres at :8888 with the
// vcs_crm_test database created by `npm run db:migrate:test`.

const url =
  process.env.TEST_DATABASE_URL ??
  'postgres://vcs:vcs@localhost:8888/vcs_crm_test'
process.env.DATABASE_URL = url
