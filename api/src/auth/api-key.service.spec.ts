import * as argon2 from 'argon2';
import { ApiKeyService } from './api-key.service';
import { OrganizationRole } from '../database/entities';

describe('organization API key service', () => {
  const actor = { id: 'user-1', email: 'kevin@example.test', name: 'Kevin', platformAdmin: false };
  const organizations = { assertRole: jest.fn().mockResolvedValue(undefined), canViewOrganization: jest.fn().mockResolvedValue(undefined) };
  const keys: any = { find: jest.fn(), create: jest.fn((value) => value), save: jest.fn(async (value) => ({ id: 'key-1', createdAt: new Date(), ...value })), findOneBy: jest.fn() };
  const audit = { insert: jest.fn() };
  const database: any = { getRepository: jest.fn(() => audit) };
  const service = new ApiKeyService(keys, database, organizations as any);

  beforeEach(() => { jest.clearAllMocks(); keys.save.mockImplementation(async (value: any) => ({ id: 'key-1', createdAt: new Date(), ...value })); });

  it('creates a one-time secret and stores only an Argon2id hash', async () => {
    const result = await service.create(actor, 'org-1', { name: 'CI key', scopes: ['monitors:read'], expiresAt: undefined });
    expect(result.secret).toMatch(/^ok_[A-Za-z0-9_-]{43}$/);
    expect(result.key.name).toBe('CI key');
    expect(result.key).not.toHaveProperty('secretHash');
    const stored = keys.save.mock.calls[0][0];
    expect(stored.prefix).toBe(result.secret.slice(0, 11));
    expect(await argon2.verify(stored.secretHash, result.secret)).toBe(true);
    expect(organizations.assertRole).toHaveBeenCalledWith(actor, 'org-1', [OrganizationRole.Owner, OrganizationRole.Administrator]);
  });

  it('rejects unsupported scopes', async () => {
    await expect(service.create(actor, 'org-1', { scopes: ['organizations:delete'], expiresAt: undefined })).rejects.toThrow('not supported');
    expect(keys.save).not.toHaveBeenCalled();
  });

  it('rejects an expiration date in the past', async () => {
    await expect(service.create(actor, 'org-1', { scopes: ['monitors:read'], expiresAt: '2020-01-01T00:00:00Z' })).rejects.toThrow('must be in the future');
    expect(keys.save).not.toHaveBeenCalled();
  });
});
