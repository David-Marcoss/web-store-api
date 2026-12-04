import type { CreateProductDto } from './dto/createProduct.dto.js';

export const ProductFactory = {
  build(overrides: Partial<CreateProductDto> = {}) {
    return {
      name: 'Produto',
      priceCents: 100,
      quantity: 1,
      ...overrides,
    };
  },
};
