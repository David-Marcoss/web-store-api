import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { getTestDatabaseUrl } from './test-database.js';

export default function setup(): void {
  const databaseUrl = getTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  const prismaCli = createRequire(import.meta.url).resolve(
    'prisma/build/index.js',
  );
  const options = {
    env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: databaseUrl },
    stdio: 'inherit',
    timeout: 30_000,
  } as const;

  execFileSync(process.execPath, [prismaCli, 'generate'], options);
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], options);
}
