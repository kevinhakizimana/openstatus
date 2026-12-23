import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { DataSource, EntityManager, IsNull, Not, Repository } from 'typeorm';
import { Membership, Organization, OrganizationRole, User } from '../database/entities';
import { LoginDto, RegisterDto } from './auth.dto';
import { AuthenticatedActor } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectDataSource() private readonly database: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(input: RegisterDto): Promise<{ accessToken: string; user: AuthenticatedActor; organization: Organization }> {
    const email = input.email.trim().toLowerCase();
    if (await this.users.exists({ where: { email } })) throw new ConflictException('An account with this email already exists.');
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const { user, organization } = await this.database.transaction(async (manager) => {
      const user = await manager.save(User, manager.create(User, { name: input.name.trim(), email, passwordHash }));
      const organizationName = input.organizationName.trim();
      const organization = await manager.save(Organization, manager.create(Organization, { name: organizationName, slug: await this.uniqueSlug(organizationName, manager) }));
      await manager.save(Membership, manager.create(Membership, { userId: user.id, organizationId: organization.id, role: OrganizationRole.Owner, acceptedAt: new Date() }));
      await manager.insert('audit_logs', { organizationId: organization.id, actorId: user.id, action: 'organization.created', entityType: 'organization', entityId: organization.id, metadata: {} });
      return { user, organization };
    });
    return { accessToken: await this.issue(user), user: this.actor(user), organization };
  }

  async login(input: LoginDto): Promise<{ accessToken: string; user: AuthenticatedActor }> {
    const user = await this.users.createQueryBuilder('user').addSelect('user.passwordHash').where('LOWER(user.email) = :email', { email: input.email.trim().toLowerCase() }).getOne();
    if (!user || !(await argon2.verify(user.passwordHash, input.password))) throw new UnauthorizedException('Invalid email or password.');
    return { accessToken: await this.issue(user), user: this.actor(user) };
  }

  async memberships(userId: string): Promise<Array<{ organization: Organization; role: OrganizationRole }>> {
    const memberships = await this.database.getRepository(Membership).find({ where: { userId, acceptedAt: Not(IsNull()) }, relations: { organization: true } });
    return memberships.map(({ organization, role }) => ({ organization, role }));
  }

  private async uniqueSlug(value: string, manager: EntityManager): Promise<string> {
    const base = value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120) || 'organization';
    let slug = base;
    let suffix = 2;
    while (await manager.exists(Organization, { where: { slug } })) slug = `${base}-${suffix++}`;
    return slug;
  }

  private issue(user: User): Promise<string> {
    return this.jwt.signAsync({ sub: user.id, email: user.email }, { expiresIn: this.config.get<string>('JWT_TTL', '15m') as never });
  }

  private actor(user: User): AuthenticatedActor {
    return { id: user.id, email: user.email, name: user.name, platformAdmin: user.platformAdmin };
  }
}
