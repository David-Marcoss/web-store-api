import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';

export class UserRegisterDto {
  @ApiProperty({ example: 'John' })
  @IsString()
  @IsNotEmpty()
  firstName: string;

  @ApiPropertyOptional({ example: 'Doe', nullable: true })
  @IsOptional()
  @IsString()
  lastName?: string | null;

  @ApiProperty({ example: 'john@example.com' })
  @IsString()
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 6, example: 'secret123' })
  @IsString()
  @MinLength(6)
  password: string;

  @ApiPropertyOptional({ enum: Status, default: Status.ACTIVE })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(Status)
  status?: Status;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional({
    enum: [UserPermissionPreset.CLIENT],
    default: UserPermissionPreset.CLIENT,
  })
  @ValidateIf((_, value) => value !== undefined)
  @Equals(UserPermissionPreset.CLIENT)
  userPermissionPreset?: typeof UserPermissionPreset.CLIENT;
}
