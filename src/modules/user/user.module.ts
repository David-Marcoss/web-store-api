import { Module } from '@nestjs/common';
import { UserController } from './user.controller.js';
import { UserService } from './user.service.js';
import { RegisterUserUseCase } from './use-cases/registerUser.usecase.js';
import { FindUserByIdUseCase } from './use-cases/findUserById.usecase.js';
import { GetAllUsersUseCase } from './use-cases/getAllUsers.usecase.js';
import { UpdateUserUseCase } from './use-cases/updateUser.usecase.js';
import { DeleteUserUseCase } from './use-cases/deleteUserById.usecase.js';
import { ResetUserPasswordUseCase } from './use-cases/resetUserPassword.usecase.js';

@Module({
  controllers: [UserController],
  providers: [
    UserService,
    RegisterUserUseCase,
    FindUserByIdUseCase,
    GetAllUsersUseCase,
    UpdateUserUseCase,
    DeleteUserUseCase,
    ResetUserPasswordUseCase,
  ],
  exports: [UserService],
})
export class UserModule {}
