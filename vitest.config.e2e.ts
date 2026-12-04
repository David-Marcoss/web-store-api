import { defineConfig } from 'vitest/config';
import { config } from 'dotenv';
import { getTestDatabaseUrl } from './test/test-database.js';

config({ path: '.env.test', quiet: true });
const databaseUrl = getTestDatabaseUrl(process.env.TEST_DATABASE_URL);

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.e2e-spec.ts', 'test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup-e2e.ts'],
    fileParallelism: false,
    hookTimeout: 30_000,
    testTimeout: 10_000,
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'e2e-tests-only-secret',
      JWT_EXPIRES_IN: '3600',
      TEST_DATABASE_URL: databaseUrl,
      DATABASE_URL: databaseUrl,
    },
  },
});
