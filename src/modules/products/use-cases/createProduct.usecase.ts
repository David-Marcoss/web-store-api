import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { CreateProductDto } from '../dto/createProduct.dto.js';
import { ProductDto } from '../dto/product.dto.js';

@Injectable()
export class CreateProductUseCase {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
  ) {}

  async execute(data: CreateProductDto): Promise<ProductDto> {
    this.validatePriceCents(data.priceCents);
    this.validateQuantity(data.quantity);

    return this.prismaService.products.create({ data });
  }

  validatePriceCents(priceCents: number): void {
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      throw new BadRequestException(
        'Product price must be a positive integer in cents',
      );
    }
  }

  validateQuantity(quantity: number, minimum = 1): void {
    if (!Number.isInteger(quantity) || quantity < minimum) {
      throw new BadRequestException(
        `Product quantity must be an integer greater than or equal to ${minimum}`,
      );
    }
  }
}
