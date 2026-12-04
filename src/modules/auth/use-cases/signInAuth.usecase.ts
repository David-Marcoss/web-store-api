import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcrypt';
import { PrismaService } from '../../../database/PrismaService.js';
import { Status } from '../../../generated/prisma/enums.js';
import type { SignInDto } from '../dto/signInAuth.dto.js';
import type { AuthResponseDto } from '../dto/authResponse.dto.js';

@Injectable()
export class SignInAuthUseCase {
  constructor(
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(PrismaService) private readonly prismaService: PrismaService,
  ) {}

  async execute(authData: SignInDto): Promise<AuthResponseDto> {
    const user = await this.prismaService.user.findUnique({
      where: { email: authData.email, deletedAt: null },
    });

    if (!user?.password || !(await compare(authData.password, user.password))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status !== Status.ACTIVE) {
      throw new UnauthorizedException('User account is not active');
    }

    return {
      authToken: await this.jwtService.signAsync({ sub: user.id }),
      userId: user.id,
      userPermissionPreset: user.userPermissionPreset,
      firstName: user.firstName,
      lastName: user.lastName,
    };
  }
}
