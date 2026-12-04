import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import type { RequestUserDto } from './modules/auth/dto/requestUser.dto.js';

type ContextRequest = Request & { user?: RequestUserDto };
const asyncLocalStorage = new AsyncLocalStorage<ContextRequest>();

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<ContextRequest>();
    return new Observable((subscriber) =>
      asyncLocalStorage.run(request, () => next.handle().subscribe(subscriber)),
    );
  }
}

/**
 * Request-scoped access to the actor loaded by AuthGuard. The interceptor must
 * subscribe inside AsyncLocalStorage.run so asynchronous use cases keep context.
 * Access without an active request or authenticated user throws 401.
 */
export class RequestContext {
  static get currentRequest(): ContextRequest {
    const request = asyncLocalStorage.getStore();
    if (!request) {
      throw new UnauthorizedException();
    }
    return request;
  }

  static get user(): RequestUserDto {
    const user = RequestContext.currentRequest.user;
    if (!user) {
      throw new UnauthorizedException();
    }
    return user;
  }
}
