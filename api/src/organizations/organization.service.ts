import { createHash, randomBytes } from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Membership, Organization, OrganizationRole, User } from '../database/entities';
import { AuthenticatedActor } from '../auth/auth.types';
import { CreateOrganizationDto, InviteMemberDto, UpdateOrganizationDto } from './organization.dto';

@Injectable()
export class OrganizationService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    @InjectRepository(Membership) private readonly memberships: Repository<Membership>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async list(actor: AuthenticatedActor): Promise<Organization[]> {
    const memberships = await this.memberships.find({ where: { userId: actor.id, acceptedAt: Not(IsNull()) }, relations: { organization: true } });
    return memberships.map((membership) => membership.organization);
  }

  async create(actor: AuthenticatedActor, input: CreateOrganizationDto): Promise<Organization> {
    return this.database.transaction(async (manager) => {
      const organization = await manager.save(Organization, manager.create(Organization, { name: input.name.trim(), slug: await this.uniqueSlug(input.name, manager) }));
      await manager.save(Membership, manager.create(Membership, { organizationId: organization.id, userId: actor.id, role: OrganizationRole.Owner, acceptedAt: new Date() }));
      await manager.insert('audit_logs', { organizationId: organization.id, actorId: actor.id, action: 'organization.created', entityType: 'organization', entityId: organization.id, metadata: {} });
      return organization;
    });
  }

  async update(actor: AuthenticatedActor, organizationId: string, input: UpdateOrganizationDto): Promise<Organization> {
    await this.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const organization = await this.organizations.findOneBy({ id: organizationId });
    if (!organization) throw new NotFoundException('Organization not found.');
    Object.assign(organization, input);
    return this.organizations.save(organization);
  }

  async remove(actor: AuthenticatedActor, organizationId: string): Promise<{ deleted: true }> {
    await this.assertRole(actor, organizationId, [OrganizationRole.Owner]);
    const result = await this.organizations.delete({ id: organizationId });
    if (!result.affected) throw new NotFoundException('Organization not found.');
    return { deleted: true };
  }

  async invite(actor: AuthenticatedActor, organizationId: string, input: InviteMemberDto): Promise<{ email: string; role: OrganizationRole; invitationToken: string; expiresAt: Date }> {
    await this.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const email = input.email.trim().toLowerCase();
    const existingUser = await this.users.findOneBy({ email });
    if (existingUser && await this.memberships.exists({ where: { organizationId, userId: existingUser.id } })) throw new ForbiddenException('This user already belongs to the organization.');
    const invitationToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
    await this.memberships.save(this.memberships.create({ organizationId, userId: existingUser?.id ?? null, invitedEmail: email, role: input.role, invitationHash: createHash('sha256').update(invitationToken).digest('hex'), invitationExpiresAt: expiresAt, acceptedAt: null }));
    return { email, role: input.role, invitationToken, expiresAt };
  }

  async acceptInvitation(actor: AuthenticatedActor, token: string): Promise<Membership> {
    const invitationHash = createHash('sha256').update(token).digest('hex');
    const invitation = await this.memberships.findOne({ where: { invitationHash, invitationExpiresAt: MoreThan(new Date()), acceptedAt: IsNull() } });
    if (!invitation || invitation.invitedEmail?.toLowerCase() !== actor.email.toLowerCase()) throw new NotFoundException('Invitation is invalid, expired, or addressed to another account.');
    invitation.userId = actor.id;
    invitation.acceptedAt = new Date();
    invitation.invitationHash = null;
    invitation.invitationExpiresAt = null;
    return this.memberships.save(invitation);
  }

  async members(actor: AuthenticatedActor, organizationId: string): Promise<Array<Pick<Membership, 'id' | 'role' | 'acceptedAt' | 'invitedEmail'> & { name?: string; email: string }>> {
    await this.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator, OrganizationRole.Viewer]);
    const items = await this.memberships.find({ where: { organizationId }, relations: { user: true }, order: { acceptedAt: 'ASC' } });
    return items.map(({ id, role, acceptedAt, invitedEmail, user }) => ({ id, role, acceptedAt, invitedEmail, name: user?.name, email: user?.email ?? invitedEmail! }));
  }

  async removeMember(actor: AuthenticatedActor, organizationId: string, membershipId: string): Promise<{ removed: true }> {
    await this.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const membership = await this.memberships.findOneBy({ id: membershipId, organizationId });
    if (!membership) throw new NotFoundException('Member not found.');
    if (membership.role === OrganizationRole.Owner) throw new ForbiddenException('Transfer ownership before removing the owner.');
    await this.memberships.delete({ id: membershipId, organizationId });
    return { removed: true };
  }

  async changeRole(actor: AuthenticatedActor, organizationId: string, membershipId: string, role: OrganizationRole): Promise<Membership> {
    await this.assertRole(actor, organizationId, [OrganizationRole.Owner]);
    const membership = await this.memberships.findOneBy({ id: membershipId, organizationId });
    if (!membership) throw new NotFoundException('Member not found.');
    if (membership.role === OrganizationRole.Owner) throw new ForbiddenException('Ownership cannot be changed with this operation.');
    membership.role = role;
    return this.memberships.save(membership);
  }

  async assertRole(actor: AuthenticatedActor, organizationId: string, roles: OrganizationRole[]): Promise<OrganizationRole> {
    const membership = await this.memberships.findOne({ where: { organizationId, userId: actor.id, acceptedAt: Not(IsNull()) } });
    if (!membership || !roles.includes(membership.role)) throw new ForbiddenException('You do not have permission to access this organization.');
    return membership.role;
  }

  async canViewOrganization(actor: AuthenticatedActor, organizationId: string): Promise<void> {
    await this.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator, OrganizationRole.Viewer]);
  }

  async organization(organizationId: string): Promise<Organization> {
    const organization = await this.organizations.findOneBy({ id: organizationId });
    if (!organization) throw new NotFoundException('Organization not found.');
    return organization;
  }

  private async uniqueSlug(value: string, manager: import('typeorm').EntityManager): Promise<string> {
    const base = value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120) || 'organization';
    let slug = base;
    let suffix = 2;
    while (await manager.exists(Organization, { where: { slug } })) slug = `${base}-${suffix++}`;
    return slug;
  }
}
