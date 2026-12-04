import { Module } from '@nestjs/common';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { CreateProductUseCase } from './use-cases/createProduct.usecase.js';
import { GetAllProductsUseCase } from './use-cases/getAllProducts.usecase.js';
import { GetProductByIdUseCase } from './use-cases/getProductById.usecase.js';
import { UpdateProductByIdUseCase } from './use-cases/updateProductById.usecase.js';
import { DeleteProductByIdUseCase } from './use-cases/deleteProductById.usecase.js';

@Module({
  providers: [
    ProductsService,
    CreateProductUseCase,
    GetAllProductsUseCase,
    GetProductByIdUseCase,
    UpdateProductByIdUseCase,
    DeleteProductByIdUseCase,
  ],
  controllers: [ProductsController],
  exports: [ProductsService],
})
export class ProductsModule {}
