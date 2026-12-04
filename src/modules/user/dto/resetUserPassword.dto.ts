import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetUserPasswordDto {
  @ApiProperty({ description: 'User password', example: 'secret123' })
  @IsString()
  @MinLength(6)
  newPassword: string;
}
