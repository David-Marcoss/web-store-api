import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { isPublic } from '../auth/decorators/isPublic.decorator.js';
import { isAdmin } from '../auth/decorators/isAdmin.decorator.js';
import { UserRegisterDto } from './dto/userRegister.dto.js';
import { UserUpdateDto } from './dto/userUpdate.dto.js';
import { UserQueryFiltersDto } from './dto/userQueryFilters.dto.js';
import { ResetUserPasswordDto } from './dto/resetUserPassword.dto.js';
import { UserDto } from './dto/userDto.js';
import { UserListDto } from './dto/userList.dto.js';
import { UserService } from './user.service.js';

@ApiTags('User')
@Controller('api/v1/user')
export class UserController {
  constructor(@Inject(UserService) private readonly userService: UserService) {}

  @isPublic()
  @ApiOperation({ summary: 'Register a new client' })
  @ApiResponse({ status: 201, type: UserDto })
  @ApiResponse({ status: 400, description: 'Invalid data or non-client role' })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @Post(['', 'client'])
  register(@Body() data: UserRegisterDto): Promise<UserDto> {
    return this.userService.register(data);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update your own user data or, as admin, another user',
  })
  @ApiResponse({ status: 200, type: UserDto })
  @ApiResponse({ status: 400, description: 'Invalid user data' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @Put(':id')
  updateById(
    @Param('id') id: string,
    @Body() data: UserUpdateDto,
  ): Promise<UserDto> {
    return this.userService.updateById(id, data);
  }

  @isAdmin()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List clients as admin' })
  @ApiResponse({ status: 200, type: UserListDto })
  @ApiResponse({ status: 400, description: 'Invalid filters' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Administrator access required' })
  @Get('clients')
  getAllClients(@Query() query: UserQueryFiltersDto): Promise<UserListDto> {
    return this.userService.getAll(query, true);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get your own user data or, as admin, another user',
  })
  @ApiResponse({ status: 200, type: UserDto })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @Get(':id')
  findById(@Param('id') id: string): Promise<UserDto> {
    return this.userService.findById(id);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List accessible users: clients see only themselves',
  })
  @ApiResponse({ status: 200, type: UserListDto })
  @ApiResponse({ status: 400, description: 'Invalid filters' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @Get()
  getAll(@Query() query: UserQueryFiltersDto): Promise<UserListDto> {
    return this.userService.getAll(query);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delete your own account or, as admin, another user',
    description:
      'Soft deletion. The account can no longer sign in or use existing tokens; its email remains reserved.',
  })
  @ApiResponse({ status: 200, description: 'User successfully deleted' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @Delete(':id')
  deleteById(@Param('id') id: string): Promise<void> {
    return this.userService.deleteById(id);
  }

  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change your own password or, as admin, another user password',
  })
  @ApiResponse({ status: 200, description: 'Password successfully changed' })
  @ApiResponse({ status: 400, description: 'Invalid password' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @Put('reset-password/:id')
  resetPassword(
    @Param('id') id: string,
    @Body() data: ResetUserPasswordDto,
  ): Promise<void> {
    return this.userService.resetPassword(id, data);
  }
}
