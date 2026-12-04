import { ApiProperty } from '@nestjs/swagger';
import { UserDto } from './userDto.js';

export class UserPaginationMetaDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  lastPage: number;

  @ApiProperty()
  currentPage: number;

  @ApiProperty()
  perPage: number;

  @ApiProperty({ type: Number, nullable: true })
  prev: number | null;

  @ApiProperty({ type: Number, nullable: true })
  next: number | null;
}

export class UserListDto {
  @ApiProperty({ type: [UserDto] })
  data: UserDto[];

  @ApiProperty({ type: UserPaginationMetaDto })
  meta: UserPaginationMetaDto;
}
