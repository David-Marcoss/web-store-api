import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type { UserDto } from '../dto/userDto.js';
import { toUserDto } from '../user.mapper.js';

@Injectable()
export class FindUserByIdUseCase {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async execute(id: string): Promise<UserDto> {
    const actor = RequestContext.user;
    if (
      actor.userPermissionPreset !== UserPermissionPreset.ADMIN &&
      actor.userId !== id
    ) {
      throw new ForbiddenException('You may only access your own user data');
    }

    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
    });
    if (!user) throw new NotFoundException('User not found');
    return toUserDto(user);
  }
}
