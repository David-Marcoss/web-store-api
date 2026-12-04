import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { ProductDto } from '../dto/product.dto.js';
import { UpdateProductDto } from '../dto/updateProduct.dto.js';
import { CreateProductUseCase } from './createProduct.usecase.js';
import { GetProductByIdUseCase } from './getProductById.usecase.js';

@Injectable()
export class UpdateProductByIdUseCase {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(GetProductByIdUseCase)
    private readonly getProductByIdUseCase: GetProductByIdUseCase,
    @Inject(CreateProductUseCase)
    private readonly createProductUseCase: CreateProductUseCase,
  ) {}

  async execute(id: string, data: UpdateProductDto): Promise<ProductDto> {
    if (data.priceCents !== undefined) {
      this.createProductUseCase.validatePriceCents(data.priceCents);
    }

    if (data.quantity !== undefined) {
      this.createProductUseCase.validateQuantity(data.quantity, 0);
    }

    await this.getProductByIdUseCase.execute(id);

    return this.prismaService.products.update({ where: { id }, data });
  }
}
