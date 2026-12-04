import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type { UserQueryFiltersDto } from '../dto/userQueryFilters.dto.js';
import type { UserListDto } from '../dto/userList.dto.js';
import { toUserDto } from '../user.mapper.js';

@Injectable()
export class GetAllUsersUseCase {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async execute(
    {
      page,
      perPage,
      search,
      status,
      userPermissionPreset,
    }: UserQueryFiltersDto,
    getOnlyClients = false,
  ): Promise<UserListDto> {
    const actor = RequestContext.user;
    const isAdmin = actor.userPermissionPreset === UserPermissionPreset.ADMIN;
    if (getOnlyClients && !isAdmin) {
      throw new ForbiddenException('Only administrators may list clients');
    }

    const where = {
      id: isAdmin ? undefined : actor.userId,
      deletedAt: null,
      status,
      userPermissionPreset: getOnlyClients
        ? UserPermissionPreset.CLIENT
        : userPermissionPreset,
      OR: search
        ? [
            { firstName: { contains: search, mode: 'insensitive' as const } },
            { lastName: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ]
        : undefined,
    };
    const [total, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ]);
    const lastPage = Math.ceil(total / perPage);
    return {
      data: users.map(toUserDto),
      meta: {
        total,
        lastPage,
        currentPage: page,
        perPage,
        prev: page > 1 ? page - 1 : null,
        next: page < lastPage ? page + 1 : null,
      },
    };
  }
}
