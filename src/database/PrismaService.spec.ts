import { ConfigService } from '@nestjs/config';
import { PrismaService } from './PrismaService.js';

describe('PrismaService', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects startup when DATABASE_URL is missing', () => {
    vi.stubEnv('DATABASE_URL', undefined);

    expect(() => new PrismaService(new ConfigService())).toThrow(
      'DATABASE_URL',
    );
  });
});
