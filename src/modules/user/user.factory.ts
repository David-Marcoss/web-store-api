import { randomUUID } from 'node:crypto';
import type { UserRegisterDto } from './dto/userRegister.dto.js';

export const UserFactory = {
  build(overrides: Partial<UserRegisterDto> = {}) {
    return {
      firstName: 'Test',
      lastName: 'User',
      email: `user-${randomUUID()}@example.com`,
      password: 'secret123',
      ...overrides,
    };
  },
};
