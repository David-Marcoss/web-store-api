import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsString, Max, Min, ValidateIf } from 'class-validator';
import {
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';

export class UserQueryFiltersDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  perPage = 10;

  @ApiPropertyOptional({
    description: 'Case-insensitive search in first name, last name or email',
    example: 'john',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: Status })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(Status)
  status?: Status;

  @ApiPropertyOptional({ enum: UserPermissionPreset })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(UserPermissionPreset)
  userPermissionPreset?: UserPermissionPreset;
}
