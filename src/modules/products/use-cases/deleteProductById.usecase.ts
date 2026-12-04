import { Inject, Injectable } from '@nestjs/common';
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
    await this.prismaService.products.delete({ where: { id } });
  }
}
