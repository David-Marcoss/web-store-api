import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsEnum, IsInt, Min, ValidateIf } from 'class-validator';
import { Status } from '../../../generated/prisma/enums.js';
import { ProductDto } from './product.dto.js';

export class CreateProductDto extends OmitType(ProductDto, [
  'id',
  'status',
  'quantity',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const) {
  @ApiPropertyOptional({ enum: Status, default: Status.ACTIVE })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(Status)
  status?: Status;

  @ApiProperty({
    description: 'Initial stock quantity',
    example: 1,
    minimum: 1,
  })
  @IsInt()
  @Min(1)
  quantity: number;
}
