import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { setupSwagger } from './config/swagger.js';
import { createValidationPipe } from './config/validation.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.enableShutdownHooks();
  app.useGlobalPipes(createValidationPipe());
  setupSwagger(app);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
