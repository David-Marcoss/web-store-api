import { getTestDatabaseUrl } from './test-database.js';

describe('E2E database configuration', () => {
  it('accepts an explicitly configured test database', () => {
    const url = 'postgresql://localhost:5433/webstore_test';
    expect(getTestDatabaseUrl(url)).toBe(url);
  });

  it.each([
    undefined,
    '',
    'invalid',
    'postgresql://localhost:5432/webstore',
    'postgresql://localhost:5432/webstore?schema=test',
    'postgresql://localhost:5432/',
    'https://localhost/webstore_test',
  ])('rejects unsafe or missing test database URLs: %j', (value) => {
    expect(() => getTestDatabaseUrl(value)).toThrow();
  });
});
