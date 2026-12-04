import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { hash } from 'bcrypt';
import { Prisma } from '../../../generated/prisma/client.js';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../../database/PrismaService.js';
import type { UserRegisterDto } from '../dto/userRegister.dto.js';
import type { UserDto } from '../dto/userDto.js';
import { toUserDto } from '../user.mapper.js';

@Injectable()
export class RegisterUserUseCase {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async execute(data: UserRegisterDto): Promise<UserDto> {
    if (
      data.userPermissionPreset !== undefined &&
      data.userPermissionPreset !== UserPermissionPreset.CLIENT
    ) {
      throw new BadRequestException(
        'Public registration only accepts CLIENT users',
      );
    }
    await this.validateUserData(data.email);

    try {
      const user = await this.prisma.user.create({
        data: {
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          status: data.status,
          password: await hash(data.password, 10),
          userPermissionPreset: UserPermissionPreset.CLIENT,
        },
      });
      return toUserDto(user);
    } catch (error) {
      this.handleEmailConflict(error, data.email);
      throw error;
    }
  }

  async validateUserData(email?: string, userId?: string): Promise<void> {
    if (email === undefined) return;
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing && existing.id !== userId) {
      throw new ConflictException(`User with email ${email} already exists`);
    }
  }

  handleEmailConflict(error: unknown, email?: string): void {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(`User with email ${email} already exists`);
    }
  }
}
