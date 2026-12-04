import { Inject, Injectable } from '@nestjs/common';
import type { UserRegisterDto } from './dto/userRegister.dto.js';
import type { UserUpdateDto } from './dto/userUpdate.dto.js';
import type { UserQueryFiltersDto } from './dto/userQueryFilters.dto.js';
import type { ResetUserPasswordDto } from './dto/resetUserPassword.dto.js';
import type { UserDto } from './dto/userDto.js';
import type { UserListDto } from './dto/userList.dto.js';
import { RegisterUserUseCase } from './use-cases/registerUser.usecase.js';
import { FindUserByIdUseCase } from './use-cases/findUserById.usecase.js';
import { GetAllUsersUseCase } from './use-cases/getAllUsers.usecase.js';
import { UpdateUserUseCase } from './use-cases/updateUser.usecase.js';
import { DeleteUserUseCase } from './use-cases/deleteUserById.usecase.js';
import { ResetUserPasswordUseCase } from './use-cases/resetUserPassword.usecase.js';

@Injectable()
export class UserService {
  constructor(
    @Inject(RegisterUserUseCase)
    private readonly registerUser: RegisterUserUseCase,
    @Inject(FindUserByIdUseCase)
    private readonly findUserById: FindUserByIdUseCase,
    @Inject(GetAllUsersUseCase)
    private readonly getAllUsers: GetAllUsersUseCase,
    @Inject(UpdateUserUseCase) private readonly updateUser: UpdateUserUseCase,
    @Inject(DeleteUserUseCase) private readonly deleteUser: DeleteUserUseCase,
    @Inject(ResetUserPasswordUseCase)
    private readonly resetUserPassword: ResetUserPasswordUseCase,
  ) {}

  register(data: UserRegisterDto): Promise<UserDto> {
    return this.registerUser.execute(data);
  }

  findById(id: string): Promise<UserDto> {
    return this.findUserById.execute(id);
  }

  getAll(
    query: UserQueryFiltersDto,
    getOnlyClients = false,
  ): Promise<UserListDto> {
    return this.getAllUsers.execute(query, getOnlyClients);
  }

  updateById(id: string, data: UserUpdateDto): Promise<UserDto> {
    return this.updateUser.execute(id, data);
  }

  deleteById(id: string): Promise<void> {
    return this.deleteUser.execute(id);
  }

  resetPassword(id: string, data: ResetUserPasswordDto): Promise<void> {
    return this.resetUserPassword.execute(id, data);
  }
}
