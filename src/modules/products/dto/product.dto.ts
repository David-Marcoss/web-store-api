import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsNotEmpty, IsString, Min } from 'class-validator';
import { Status } from '../../../generated/prisma/enums.js';

export class ProductDto {
  @ApiProperty({ description: 'Product id' })
  @IsString()
  id: string;

  @ApiProperty({ description: 'Product name', example: 'Produto' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ enum: Status, example: Status.ACTIVE })
  @IsEnum(Status)
  status: Status;

  @ApiProperty({ description: 'Price in cents', example: 100, minimum: 1 })
  @IsInt()
  @Min(1)
  priceCents: number;

  @ApiProperty({ description: 'Stock quantity', example: 1, minimum: 0 })
  @IsInt()
  @Min(0)
  quantity: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;
}
