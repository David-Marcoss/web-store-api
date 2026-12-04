import { OmitType, PartialType } from '@nestjs/swagger';
import { ProductDto } from './product.dto.js';

export class UpdateProductDto extends PartialType(
  OmitType(ProductDto, ['id', 'createdAt', 'updatedAt', 'deletedAt'] as const),
  { skipNullProperties: false },
) {}
