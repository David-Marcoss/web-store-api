import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service.js';
import { isPublic } from './modules/auth/decorators/isPublic.decorator.js';

@ApiTags('App')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @isPublic()
  @ApiOperation({ summary: 'Retorna a mensagem inicial da API' })
  @ApiOkResponse({
    description: 'Mensagem inicial.',
    schema: { type: 'string', example: 'Hello World!' },
  })
  getHello(): string {
    return this.appService.getHello();
  }
}
