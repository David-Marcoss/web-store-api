import { ApiProperty } from '@nestjs/swagger';
import {
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';

export class UserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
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

  @ApiProperty()
  name: string;

  @ApiProperty()
  hasPassword: boolean;
}
