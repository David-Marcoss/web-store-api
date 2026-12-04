import { ApiProperty } from '@nestjs/swagger';
import { OrderDto } from './order.dto.js';

export class OrderPaginationMetaDto {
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

export class OrderListDto {
  @ApiProperty({ type: [OrderDto] })
  data: OrderDto[];

  @ApiProperty({ type: OrderPaginationMetaDto })
  meta: OrderPaginationMetaDto;
}
