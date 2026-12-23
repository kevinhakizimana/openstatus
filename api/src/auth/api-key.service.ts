import { randomBytes } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { DataSource, Repository } from 'typeorm';
import { AuthenticatedActor } from './auth.types';
import { CreateApiKeyDto } from './api-key.dto';
import { ApiKey, OrganizationRole } from '../database/entities';
import { OrganizationService } from '../organizations/organization.service';

const allowedScopes = new Set(['monitors:read','monitors:write','incidents:read','incidents:write','status:read','status:write','webhooks:read','webhooks:write']);

@Injectable()
export class ApiKeyService {
  constructor(
    @InjectRepository(ApiKey) private readonly keys: Repository<ApiKey>,
    @InjectDataSource() private readonly database: DataSource,
    private readonly organizations: OrganizationService,
  ) {}

  async list(actor: AuthenticatedActor, organizationId: string): Promise<ApiKey[]> {
    await this.organizations.canViewOrganization(actor, organizationId);
    return this.keys.find({ where: { organizationId }, order: { createdAt: 'DESC' } });
  }

  async create(actor: AuthenticatedActor, organizationId: string, input: CreateApiKeyDto): Promise<{ key: ApiKey; secret: string }> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const scopes = [...new Set(input.scopes)];
    if (scopes.some((scope) => !allowedScopes.has(scope))) throw new ForbiddenException('One or more requested API key scopes are not supported.');
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && expiresAt <= new Date()) throw new BadRequestException('The API key expiration must be in the future.');
    const secret = `ok_${randomBytes(32).toString('base64url')}`;
    const key = await this.keys.save(this.keys.create({ organizationId, createdBy: actor.id, name: input.name?.trim() || 'API key', prefix: secret.slice(0, 11), secretHash: await argon2.hash(secret, { type: argon2.argon2id }), scopes, expiresAt }));
    await this.database.getRepository('audit_logs').insert({ organizationId, actorId: actor.id, action: 'api_key.created', entityType: 'api_key', entityId: key.id, metadata: { scopes } });
    const { secretHash: _secretHash, ...publicKey } = key;
    return { key: publicKey as ApiKey, secret };
  }

  async revoke(actor: AuthenticatedActor, organizationId: string, keyId: string): Promise<{ revoked: true }> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const key = await this.keys.findOneBy({ id: keyId, organizationId });
    if (!key) throw new NotFoundException('API key not found.');
    if (!key.revokedAt) { key.revokedAt = new Date(); await this.keys.save(key); }
    await this.database.getRepository('audit_logs').insert({ organizationId, actorId: actor.id, action: 'api_key.revoked', entityType: 'api_key', entityId: key.id, metadata: {} });
    return { revoked: true };
  }
}
