import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/PrismaService.js';
import { ProductDto } from '../dto/product.dto.js';
import { ProductQueryFiltersDto } from '../dto/productQueryFilters.dto.js';

@Injectable()
export class GetAllProductsUseCase {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
  ) {}

  async execute({
    search,
    status,
  }: ProductQueryFiltersDto): Promise<ProductDto[]> {
    return this.prismaService.products.findMany({
      where: {
        name: search ? { contains: search, mode: 'insensitive' } : undefined,
        status,
      },
      orderBy: { name: 'asc' },
    });
  }
}
