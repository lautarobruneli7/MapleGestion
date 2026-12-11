import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthInfo } from './auth.guard';

export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthInfo => ctx.switchToHttp().getRequest().auth);
