import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsString, ValidateIf } from 'class-validator';
import { Status } from '../../../generated/prisma/enums.js';

export class ProductQueryFiltersDto {
  @ApiPropertyOptional({ description: 'Search by product name' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: Status })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(Status)
  status?: Status;
}
