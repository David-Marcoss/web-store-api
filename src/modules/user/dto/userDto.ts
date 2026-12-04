import { ApiProperty } from '@nestjs/swagger';
import {
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';

export class UserDto {
  @ApiProperty({ description: 'User ID' })
  id: string;

  @ApiProperty({ format: 'email', example: 'john@example.com' })
  email: string;

  @ApiProperty({ type: String, nullable: true })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastName: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;

  @ApiProperty({ enum: Status })
  status: Status;

  @ApiProperty({ enum: UserPermissionPreset })
  userPermissionPreset: UserPermissionPreset;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  deletedAt: Date | null;

  @ApiProperty({
    description: 'First and last name joined, or an empty string',
  })
  name: string;

  @ApiProperty({
    description: 'Whether a password is stored; no hash is exposed',
  })
  hasPassword: boolean;
}
