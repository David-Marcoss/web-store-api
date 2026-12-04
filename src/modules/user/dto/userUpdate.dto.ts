import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsEnum, ValidateIf } from 'class-validator';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';
import { UserRegisterDto } from './userRegister.dto.js';

export class UserUpdateDto extends PartialType(
  OmitType(UserRegisterDto, ['userPermissionPreset'] as const),
  { skipNullProperties: false },
) {
  @ApiPropertyOptional({
    enum: UserPermissionPreset,
    description: 'Only administrators may change the user role',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(UserPermissionPreset)
  userPermissionPreset?: UserPermissionPreset;
}
