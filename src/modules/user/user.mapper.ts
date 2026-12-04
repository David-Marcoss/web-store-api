import type { User } from '../../generated/prisma/client.js';
import type { UserDto } from './dto/userDto.js';

export function toUserDto(user: User): UserDto {
  const { password, ...data } = user;
  return {
    ...data,
    name: [user.firstName, user.lastName].filter(Boolean).join(' '),
    hasPassword: Boolean(password),
  };
}
