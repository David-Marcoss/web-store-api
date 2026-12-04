import { SetMetadata } from '@nestjs/common';
import { AUTH_ACCESS_KEY, type AuthAccess } from './auth-access.js';

export const isPublic = () =>
  SetMetadata<string, AuthAccess>(AUTH_ACCESS_KEY, 'public');
