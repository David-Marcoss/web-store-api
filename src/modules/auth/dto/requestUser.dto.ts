import { IsString, IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';

export class RequestUserDto {
  @ApiProperty({
    description: 'ID of the user logged in the request',
    example: '21efrf6dc26',
  })
  @IsString()
  userId: string;

  @ApiProperty({
    description: 'user permission preset',
    example: UserPermissionPreset.ADMIN,
  })
  @IsEnum(UserPermissionPreset)
  userPermissionPreset: UserPermissionPreset;
}
