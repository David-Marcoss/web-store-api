import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { FindUserByIdUseCase } from './findUserById.usecase.js';

@Injectable()
export class DeleteUserUseCase {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FindUserByIdUseCase)
    private readonly findUserById: FindUserByIdUseCase,
  ) {}

  async execute(id: string): Promise<void> {
    await this.findUserById.execute(id);
    await this.prisma.user.update({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
  }
}
