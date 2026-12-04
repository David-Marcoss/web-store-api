import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { isPublic } from './decorators/isPublic.decorator.js';
import { SignInDto } from './dto/signInAuth.dto.js';
import { AuthResponseDto } from './dto/authResponse.dto.js';

@ApiTags('Auth')
@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @isPublic()
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiResponse({
    status: 200,
    description: 'Login successful',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({
    status: 401,
    description: 'Invalid credentials or inactive account',
  })
  @HttpCode(HttpStatus.OK)
  @Post()
  login(@Body() userData: SignInDto): Promise<AuthResponseDto> {
    return this.authService.signIn(userData);
  }
}
