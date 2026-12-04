import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { hash } from 'bcrypt';
import { PrismaService } from '../../../database/PrismaService.js';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type { UserUpdateDto } from '../dto/userUpdate.dto.js';
import type { UserDto } from '../dto/userDto.js';
import { toUserDto } from '../user.mapper.js';
import { FindUserByIdUseCase } from './findUserById.usecase.js';
import { RegisterUserUseCase } from './registerUser.usecase.js';

@Injectable()
export class UpdateUserUseCase {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FindUserByIdUseCase)
    private readonly findUserById: FindUserByIdUseCase,
    @Inject(RegisterUserUseCase)
    private readonly registerUser: RegisterUserUseCase,
  ) {}

  async execute(id: string, data: UserUpdateDto): Promise<UserDto> {
    await this.findUserById.execute(id);
    if (
      RequestContext.user.userPermissionPreset !== UserPermissionPreset.ADMIN &&
      data.userPermissionPreset !== undefined &&
      data.userPermissionPreset !== UserPermissionPreset.CLIENT
    ) {
      throw new ForbiddenException('Only administrators may change user roles');
    }
    await this.registerUser.validateUserData(data.email, id);

    try {
      const user = await this.prisma.user.update({
        where: { id, deletedAt: null },
        data: {
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          status: data.status,
          userPermissionPreset: data.userPermissionPreset,
          password:
            data.password !== undefined
              ? await hash(data.password, 10)
              : undefined,
        },
      });
      return toUserDto(user);
    } catch (error) {
      this.registerUser.handleEmailConflict(error, data.email);
      throw error;
    }
  }
}
