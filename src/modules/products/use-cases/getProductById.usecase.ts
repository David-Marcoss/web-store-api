import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { ProductDto } from '../dto/product.dto.js';

@Injectable()
export class GetProductByIdUseCase {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
  ) {}

  async execute(id: string): Promise<ProductDto> {
    const product = await this.prismaService.products.findUnique({
      where: { id },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }
}
