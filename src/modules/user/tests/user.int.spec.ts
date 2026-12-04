import { UnauthorizedException } from '@nestjs/common';
import { compare } from 'bcrypt';
import { PrismaService } from '../../../database/PrismaService.js';
import { Prisma } from '../../../generated/prisma/client.js';
import {
  Status,
  UserPermissionPreset,
} from '../../../generated/prisma/enums.js';
import { RequestContext } from '../../../requestContextInterceptor.js';
import type { UserRegisterDto } from '../dto/userRegister.dto.js';
import { UserQueryFiltersDto } from '../dto/userQueryFilters.dto.js';
import { UserFactory } from '../user.factory.js';
import { DeleteUserUseCase } from '../use-cases/deleteUserById.usecase.js';
import { FindUserByIdUseCase } from '../use-cases/findUserById.usecase.js';
import { GetAllUsersUseCase } from '../use-cases/getAllUsers.usecase.js';
import { RegisterUserUseCase } from '../use-cases/registerUser.usecase.js';
import { ResetUserPasswordUseCase } from '../use-cases/resetUserPassword.usecase.js';
import { UpdateUserUseCase } from '../use-cases/updateUser.usecase.js';

describe('User use cases', () => {
  const stored = {
    id: 'client-id',
    email: 'client@example.com',
    firstName: 'Client',
    lastName: 'User',
    phone: null,
    password: 'stored-hash',
    status: Status.ACTIVE,
    userPermissionPreset: UserPermissionPreset.CLIENT,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };
  const database = {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  const prisma = database as unknown as PrismaService;
  let find: FindUserByIdUseCase;
  let register: RegisterUserUseCase;
  let update: UpdateUserUseCase;
  let remove: DeleteUserUseCase;
  let reset: ResetUserPasswordUseCase;
  let list: GetAllUsersUseCase;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(RequestContext, 'user', 'get').mockReturnValue({
      userId: stored.id,
      userPermissionPreset: UserPermissionPreset.CLIENT,
    });
    database.user.findUnique.mockResolvedValue(stored);
    database.user.update.mockResolvedValue(stored);
    database.user.create.mockResolvedValue(stored);
    database.user.count.mockResolvedValue(1);
    database.user.findMany.mockResolvedValue([stored]);
    database.$transaction.mockImplementation((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
    find = new FindUserByIdUseCase(prisma);
    register = new RegisterUserUseCase(prisma);
    update = new UpdateUserUseCase(prisma, find, register);
    remove = new DeleteUserUseCase(prisma, find);
    reset = new ResetUserPasswordUseCase(prisma, find);
    list = new GetAllUsersUseCase(prisma);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['read', 'update', 'delete', 'reset'] as const)(
    'blocks a client trying to %s another user before any database access',
    async (action) => {
      const calls = {
        read: () => find.execute('other-user'),
        update: () => update.execute('other-user', { firstName: 'Changed' }),
        delete: () => remove.execute('other-user'),
        reset: () => reset.execute('other-user', { newPassword: 'new12345' }),
      };
      await expect(calls[action]()).rejects.toMatchObject({ status: 403 });
      expect(database.user.findUnique).not.toHaveBeenCalled();
      expect(database.user.update).not.toHaveBeenCalled();
    },
  );

  it('does not expose the password when reading the client own data', async () => {
    const result = await find.execute(stored.id);
    expect(result).toMatchObject({
      id: stored.id,
      name: 'Client User',
      hasPassword: true,
    });
    expect(result).not.toHaveProperty('password');
  });

  it('rejects a client role promotion atomically', async () => {
    await expect(
      update.execute(stored.id, {
        firstName: 'Changed',
        userPermissionPreset: UserPermissionPreset.ADMIN,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(database.user.update).not.toHaveBeenCalled();
  });

  it('allows a client to delete their own account using soft deletion', async () => {
    await remove.execute(stored.id);
    expect(database.user.update).toHaveBeenCalledWith({
      where: { id: stored.id, deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('scopes both collection data and metadata to the logged client', async () => {
    const result = await list.execute(new UserQueryFiltersDto());
    expect(database.user.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ id: stored.id, deletedAt: null }),
    });
    expect(database.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: stored.id }),
      }),
    );
    expect(result.meta.total).toBe(1);
    expect(result.data[0]).not.toHaveProperty('password');
  });

  it('rejects the admin client-list operation for a client even without the controller', async () => {
    await expect(
      list.execute(new UserQueryFiltersDto(), true),
    ).rejects.toMatchObject({ status: 403 });
    expect(database.user.findMany).not.toHaveBeenCalled();
  });

  it('allows an admin to update another user role', async () => {
    vi.spyOn(RequestContext, 'user', 'get').mockReturnValue({
      userId: 'admin-id',
      userPermissionPreset: UserPermissionPreset.ADMIN,
    });
    await update.execute(stored.id, {
      userPermissionPreset: UserPermissionPreset.ADMIN,
    });
    expect(database.user.update).toHaveBeenCalledWith({
      where: { id: stored.id, deletedAt: null },
      data: expect.objectContaining({
        userPermissionPreset: UserPermissionPreset.ADMIN,
      }),
    });
  });

  it('rejects non-client public registration even if validation is bypassed', async () => {
    const payload = {
      ...UserFactory.build(),
      userPermissionPreset: UserPermissionPreset.ADMIN,
    };
    await expect(
      register.execute(payload as unknown as UserRegisterDto),
    ).rejects.toMatchObject({ status: 400 });
    expect(database.user.create).not.toHaveBeenCalled();
  });

  it('creates only a client, hashes the password and omits injected fields', async () => {
    database.user.findUnique.mockResolvedValue(null);
    const data = UserFactory.build();
    await register.execute({
      ...data,
      id: 'injected-id',
      deletedAt: new Date(),
    } as UserRegisterDto);
    const input = database.user.create.mock.calls[0][0].data;
    expect(input.userPermissionPreset).toBe(UserPermissionPreset.CLIENT);
    expect(input).not.toHaveProperty('id');
    expect(input).not.toHaveProperty('deletedAt');
    expect(await compare(data.password, input.password)).toBe(true);
  });

  it('turns concurrent unique-email conflicts into HTTP 409', async () => {
    database.user.findUnique.mockResolvedValue(null);
    database.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );
    await expect(register.execute(UserFactory.build())).rejects.toMatchObject({
      status: 409,
    });
  });

  it('requires a request user before accessing private data', async () => {
    vi.restoreAllMocks();
    await expect(find.execute(stored.id)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(database.user.findUnique).not.toHaveBeenCalled();
  });
});
