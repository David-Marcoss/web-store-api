import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { SignInAuthUseCase } from './use-cases/signInAuth.usecase.js';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.getOrThrow<string>('JWT_SECRET');
        if (!secret.trim()) {
          throw new Error('JWT_SECRET must not be empty.');
        }
        const expiresIn = Number(
          configService.get<string>('JWT_EXPIRES_IN', '3600'),
        );
        if (!Number.isInteger(expiresIn) || expiresIn <= 0) {
          throw new Error(
            'JWT_EXPIRES_IN must be a positive integer in seconds.',
          );
        }

        return {
          secret,
          signOptions: { algorithm: 'HS256' as const, expiresIn },
          verifyOptions: { algorithms: ['HS256' as const] },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SignInAuthUseCase,
    AuthGuard,
    { provide: APP_GUARD, useExisting: AuthGuard },
  ],
  exports: [JwtModule],
})
export class AuthModule {}
