import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { Repository } from 'typeorm';
import { ApiKey, User } from '../database/entities';
import { AuthenticatedRequest } from './auth.types';

@Injectable()
export class BearerAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, @InjectRepository(User) private readonly users: Repository<User>, @InjectRepository(ApiKey) private readonly keys: Repository<ApiKey>) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers as unknown as Record<string, string | undefined>).authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('A valid bearer token is required.');
    if (token.startsWith('ok_')) {
      const key = await this.keys.createQueryBuilder('key').addSelect('key.secretHash').where('key.prefix = :prefix AND key.revokedAt IS NULL', { prefix: token.slice(0, 11) }).getOne();
      if (!key || (key.expiresAt && key.expiresAt <= new Date()) || !(await this.verifyKey(token, key.secretHash))) throw new UnauthorizedException('The API key is invalid, expired, or revoked.');
      const scope = this.requiredScope(request.method, (request as unknown as { path: string }).path);
      if (!scope || !key.scopes.includes(scope)) throw new ForbiddenException('This API key does not have the required scope.');
      const orgMatch = (request as unknown as { path: string }).path.match(/^\/api\/v1\/organizations\/([^/]+)/);
      if (!orgMatch || orgMatch[1] !== key.organizationId) throw new ForbiddenException('This API key is restricted to its organization.');
      const user = await this.users.findOne({ where: { id: key.createdBy } });
      if (!user) throw new UnauthorizedException('The API key owner no longer exists.');
      request.user = { id: user.id, email: user.email, name: user.name, platformAdmin: user.platformAdmin, apiKey: { organizationId: key.organizationId, scopes: key.scopes } };
      return true;
    }
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      const user = await this.users.findOne({ where: { id: payload.sub } });
      if (!user) throw new UnauthorizedException();
      request.user = { id: user.id, email: user.email, name: user.name, platformAdmin: user.platformAdmin };
      return true;
    } catch {
      throw new UnauthorizedException('The access token is invalid or expired.');
    }
  }

  private verifyKey(token: string, hash: string) { return argon2.verify(hash, token); }

  private requiredScope(method: string, path: string): string | undefined {
    const route = path.replace(/^\/api\/v1/, '');
    if (/^\/organizations\/[^/]+\/projects\/[^/]+\/monitors(?:\/|$)/.test(route)) return `monitors:${method === 'GET' ? 'read' : 'write'}`;
    if (/^\/organizations\/[^/]+\/incidents(?:\/|$)/.test(route)) return `incidents:${method === 'GET' ? 'read' : 'write'}`;
    if (/^\/organizations\/[^/]+\/status-pages(?:\/|$)/.test(route)) return `status:${method === 'GET' ? 'read' : 'write'}`;
    return undefined;
  }
}
