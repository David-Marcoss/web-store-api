import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetUserPasswordDto {
  @ApiProperty({
    description: 'New user password',
    example: 'secret123',
    minLength: 6,
  })
  @IsString()
  @MinLength(6)
  newPassword: string;
}
