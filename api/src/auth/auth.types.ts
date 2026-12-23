import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthenticatedActor { id: string; email: string; name: string; platformAdmin: boolean; }
export interface AuthenticatedRequest extends Request { user: AuthenticatedActor; }

export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext): AuthenticatedActor => {
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
  return request.user;
});
