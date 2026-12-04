import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../database/PrismaService.js';
import { Status, UserPermissionPreset } from '../../generated/prisma/enums.js';
import { AUTH_ACCESS_KEY, type AuthAccess } from './decorators/auth-access.js';
import type { RequestUserDto } from './dto/requestUser.dto.js';

type AuthenticatedRequest = Request & { user?: RequestUserDto };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(PrismaService) private readonly prismaService: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.getAllAndOverride<AuthAccess>(
      AUTH_ACCESS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (access === 'public') {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token =
      request.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) {
      throw new UnauthorizedException();
    }

    let payload: { sub?: unknown };
    try {
      payload = await this.jwtService.verifyAsync<{ sub?: unknown }>(token);
    } catch {
      throw new UnauthorizedException();
    }

    if (typeof payload?.sub !== 'string' || !payload.sub) {
      throw new UnauthorizedException();
    }

    const user = await this.prismaService.user.findUnique({
      where: { id: payload.sub, deletedAt: null, status: Status.ACTIVE },
      select: { id: true, userPermissionPreset: true },
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    request.user = {
      userId: user.id,
      userPermissionPreset: user.userPermissionPreset,
    };

    if (
      access === 'admin' &&
      user.userPermissionPreset !== UserPermissionPreset.ADMIN
    ) {
      throw new ForbiddenException('Administrator access required');
    }

    return true;
  }
}
