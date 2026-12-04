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
import { isAdmin } from '../auth/decorators/isAdmin.decorator.js';
import { isPublic } from '../auth/decorators/isPublic.decorator.js';
import { CreateProductDto } from './dto/createProduct.dto.js';
import { ProductDto } from './dto/product.dto.js';
import { ProductQueryFiltersDto } from './dto/productQueryFilters.dto.js';
import { UpdateProductDto } from './dto/updateProduct.dto.js';
import { ProductsService } from './products.service.js';

@ApiTags('products')
@Controller('api/v1/products')
export class ProductsController {
  constructor(
    @Inject(ProductsService) private readonly productsService: ProductsService,
  ) {}

  @ApiOperation({ summary: 'Register a new product' })
  @ApiResponse({ status: 201, type: ProductDto })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Administrator access required' })
  @Post()
  @isAdmin()
  @ApiBearerAuth()
  create(@Body() data: CreateProductDto): Promise<ProductDto> {
    return this.productsService.create(data);
  }

  @ApiOperation({ summary: 'Get product information by id' })
  @ApiResponse({ status: 200, type: ProductDto })
  @ApiResponse({ status: 404, description: 'Product not found' })
  @Get(':id')
  @isPublic()
  getById(@Param('id') id: string): Promise<ProductDto> {
    return this.productsService.getById(id);
  }

  @ApiOperation({
    summary: 'Get all products',
    description:
      'Unpaginated list ordered by name ascending. Without a status filter, active and inactive products are returned.',
  })
  @ApiResponse({ status: 200, type: [ProductDto] })
  @ApiResponse({ status: 400, description: 'Invalid filters' })
  @Get()
  @isPublic()
  getAll(@Query() queryParams: ProductQueryFiltersDto): Promise<ProductDto[]> {
    return this.productsService.getAll(queryParams);
  }

  @ApiOperation({ summary: 'Delete product by id' })
  @ApiResponse({
    status: 409,
    description: 'Product is referenced by an order',
  })
  @ApiResponse({ status: 200, description: 'Product successfully deleted' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Administrator access required' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  @Delete(':id')
  @isAdmin()
  @ApiBearerAuth()
  deleteById(@Param('id') id: string): Promise<void> {
    return this.productsService.deleteById(id);
  }

  @ApiOperation({
    summary: 'Update product by id',
    description:
      'Partial update: omitted fields are preserved. Zero quantity is allowed; null values are rejected.',
  })
  @ApiResponse({ status: 200, type: ProductDto })
  @ApiResponse({ status: 400, description: 'Bad Request' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Administrator access required' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  @Put(':id')
  @isAdmin()
  @ApiBearerAuth()
  updateById(
    @Param('id') id: string,
    @Body() data: UpdateProductDto,
  ): Promise<ProductDto> {
    return this.productsService.updateById(id, data);
  }
}
