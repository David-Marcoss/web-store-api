import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../database/PrismaService.js';
import { GetProductByIdUseCase } from './getProductById.usecase.js';

@Injectable()
export class DeleteProductByIdUseCase {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(GetProductByIdUseCase)
    private readonly getProductByIdUseCase: GetProductByIdUseCase,
  ) {}

  async execute(id: string): Promise<void> {
    await this.getProductByIdUseCase.execute(id);
    try {
      await this.prismaService.products.delete({ where: { id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'Cannot delete a product referenced by an order',
        );
      }
      throw error;
    }
  }
}
