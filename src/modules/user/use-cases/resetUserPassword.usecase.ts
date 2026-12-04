import { Inject, Injectable } from '@nestjs/common';
import { hash } from 'bcrypt';
import { PrismaService } from '../../../database/PrismaService.js';
import type { ResetUserPasswordDto } from '../dto/resetUserPassword.dto.js';
import { FindUserByIdUseCase } from './findUserById.usecase.js';

@Injectable()
export class ResetUserPasswordUseCase {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FindUserByIdUseCase)
    private readonly findUserById: FindUserByIdUseCase,
  ) {}

  async execute(id: string, data: ResetUserPasswordDto): Promise<void> {
    await this.findUserById.execute(id);
    await this.prisma.user.update({
      where: { id, deletedAt: null },
      data: { password: await hash(data.newPassword, 10) },
    });
  }
}
