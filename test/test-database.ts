export function getTestDatabaseUrl(value: string | undefined): string {
  if (!value) {
    throw new Error(
      'TEST_DATABASE_URL is required. Copy .env.test.example to .env.test.',
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL URL.');
  }

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !/^\/[a-zA-Z0-9_]+_test$/.test(url.pathname)
  ) {
    throw new Error(
      'TEST_DATABASE_URL must target a PostgreSQL database ending in _test.',
    );
  }

  return value;
}
