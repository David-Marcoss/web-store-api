import { ApiProperty } from '@nestjs/swagger';
import { UserPermissionPreset } from '../../../generated/prisma/enums.js';

export class AuthResponseDto {
  @ApiProperty()
  authToken: string;

  @ApiProperty()
  userId: string;

  @ApiProperty({ enum: UserPermissionPreset })
  userPermissionPreset: UserPermissionPreset;

  @ApiProperty({ type: String, nullable: true })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastName: string | null;
}
