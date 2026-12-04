import { Inject, Injectable } from '@nestjs/common';
import type { SignInDto } from './dto/signInAuth.dto.js';
import type { AuthResponseDto } from './dto/authResponse.dto.js';
import { SignInAuthUseCase } from './use-cases/signInAuth.usecase.js';

@Injectable()
export class AuthService {
  constructor(
    @Inject(SignInAuthUseCase)
    private readonly signInAuthUseCase: SignInAuthUseCase,
  ) {}

  signIn(authData: SignInDto): Promise<AuthResponseDto> {
    return this.signInAuthUseCase.execute(authData);
  }
}
