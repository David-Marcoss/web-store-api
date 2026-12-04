import { Inject, Injectable } from '@nestjs/common';
import { CreateProductDto } from './dto/createProduct.dto.js';
import { ProductDto } from './dto/product.dto.js';
import { ProductQueryFiltersDto } from './dto/productQueryFilters.dto.js';
import { UpdateProductDto } from './dto/updateProduct.dto.js';
import { CreateProductUseCase } from './use-cases/createProduct.usecase.js';
import { GetAllProductsUseCase } from './use-cases/getAllProducts.usecase.js';
import { GetProductByIdUseCase } from './use-cases/getProductById.usecase.js';
import { UpdateProductByIdUseCase } from './use-cases/updateProductById.usecase.js';
import { DeleteProductByIdUseCase } from './use-cases/deleteProductById.usecase.js';

@Injectable()
export class ProductsService {
  constructor(
    @Inject(CreateProductUseCase)
    private readonly createProductUseCase: CreateProductUseCase,
    @Inject(GetAllProductsUseCase)
    private readonly getAllProductsUseCase: GetAllProductsUseCase,
    @Inject(GetProductByIdUseCase)
    private readonly getProductByIdUseCase: GetProductByIdUseCase,
    @Inject(UpdateProductByIdUseCase)
    private readonly updateProductByIdUseCase: UpdateProductByIdUseCase,
    @Inject(DeleteProductByIdUseCase)
    private readonly deleteProductByIdUseCase: DeleteProductByIdUseCase,
  ) {}

  create(data: CreateProductDto): Promise<ProductDto> {
    return this.createProductUseCase.execute(data);
  }

  getAll(queryParams: ProductQueryFiltersDto): Promise<ProductDto[]> {
    return this.getAllProductsUseCase.execute(queryParams);
  }

  getById(id: string): Promise<ProductDto> {
    return this.getProductByIdUseCase.execute(id);
  }

  updateById(id: string, data: UpdateProductDto): Promise<ProductDto> {
    return this.updateProductByIdUseCase.execute(id, data);
  }

  deleteById(id: string): Promise<void> {
    return this.deleteProductByIdUseCase.execute(id);
  }
}
