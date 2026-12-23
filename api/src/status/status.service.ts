import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as argon2 from 'argon2';
import { DataSource, In, Not, Repository } from 'typeorm';
import { AuthenticatedActor } from '../auth/auth.types';
import { MaintenanceWindow, Monitor, OrganizationRole, StatusPage } from '../database/entities';
import { OrganizationService } from '../organizations/organization.service';
import { CreateStatusPageDto, UnlockStatusPageDto } from './status.dto';

@Injectable()
export class StatusService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @InjectRepository(StatusPage) private readonly pages: Repository<StatusPage>,
    private readonly organizations: OrganizationService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async list(actor: AuthenticatedActor, organizationId: string): Promise<StatusPage[]> {
    await this.organizations.canViewOrganization(actor, organizationId);
    return this.pages.find({ where: { organizationId }, relations: { monitors: true } });
  }

  async create(actor: AuthenticatedActor, organizationId: string, input: CreateStatusPageDto): Promise<StatusPage> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const slug = input.slug.toLowerCase().trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new ConflictException('Status page slug may contain lowercase letters, numbers, and single hyphens.');
    if (await this.pages.exists({ where: { slug } })) throw new ConflictException('This status page slug is already in use.');
    const monitors = await this.allowedMonitors(organizationId, input.monitorIds);
    const isPublic = input.isPublic ?? true;
    if (!isPublic && !input.password) throw new ConflictException('Private pages require a password.');
    const page = this.pages.create({ organizationId, title: input.title, slug, logoUrl: input.logoUrl, brandColor: input.brandColor ?? '#18251f', isPublic, passwordHash: input.password ? await argon2.hash(input.password, { type: argon2.argon2id }) : null, seo: { title: input.metaTitle ?? input.title, description: input.metaDescription ?? '' }, monitors });
    const saved = await this.pages.save(page);
    await this.database.getRepository('audit_logs').insert({ organizationId, actorId: actor.id, action: 'status_page.created', entityType: 'status_page', entityId: saved.id, metadata: {} });
    return saved;
  }

  async update(actor: AuthenticatedActor, organizationId: string, pageId: string, input: CreateStatusPageDto): Promise<StatusPage> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const page = await this.pages.createQueryBuilder('page').addSelect('page.passwordHash').where('page.id = :pageId AND page.organizationId = :organizationId', { pageId, organizationId }).getOne();
    if (!page) throw new NotFoundException('Status page not found.');
    const slug = input.slug.toLowerCase().trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new ConflictException('Status page slug may contain lowercase letters, numbers, and single hyphens.');
    if (await this.pages.exists({ where: { slug, id: Not(page.id) } })) throw new ConflictException('This status page slug is already in use.');
    const monitors = await this.allowedMonitors(organizationId, input.monitorIds);
    const isPublic = input.isPublic ?? true;
    if (!isPublic && !input.password && !page.passwordHash) throw new ConflictException('Private pages require a password.');
    Object.assign(page, { title: input.title, slug, logoUrl: input.logoUrl, brandColor: input.brandColor ?? '#18251f', isPublic, seo: { title: input.metaTitle ?? input.title, description: input.metaDescription ?? '' }, monitors });
    if (input.password) page.passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    if (isPublic) page.passwordHash = null;
    return this.pages.save(page);
  }

  async remove(actor: AuthenticatedActor, organizationId: string, pageId: string): Promise<{ deleted: true }> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const result = await this.pages.delete({ id: pageId, organizationId });
    if (!result.affected) throw new NotFoundException('Status page not found.');
    return { deleted: true };
  }

  async unlock(slug: string, input: UnlockStatusPageDto): Promise<{ accessToken: string }> {
    const page = await this.pages.createQueryBuilder('page').addSelect('page.passwordHash').where('page.slug = :slug', { slug }).getOne();
    if (!page || page.isPublic || !page.passwordHash || !(await argon2.verify(page.passwordHash, input.password))) throw new UnauthorizedException('Unable to unlock this status page.');
    return { accessToken: await this.jwt.signAsync({ purpose: 'status-page', statusPageId: page.id, slug: page.slug }, { expiresIn: this.config.get<string>('STATUS_PAGE_TOKEN_TTL', '2h') as never }) };
  }

  async publicPage(slug: string, token?: string): Promise<Record<string, unknown>> {
    const page = await this.pages.findOne({ where: { slug }, relations: { organization: true, monitors: true } });
    if (!page) throw new NotFoundException('Status page not found.');
    if (!page.isPublic) {
      if (!token) throw new UnauthorizedException('This status page requires its password.');
      try {
        const payload = await this.jwt.verifyAsync<{ purpose: string; statusPageId: string }>(token);
        if (payload.purpose !== 'status-page' || payload.statusPageId !== page.id) throw new Error('Invalid token scope.');
      } catch { throw new UnauthorizedException('The status page access token is invalid or expired.'); }
    }
    const monitorIds = page.monitors.map((monitor) => monitor.id);
    if (!monitorIds.length) return { page: { title: page.title, slug: page.slug, logoUrl: page.logoUrl, brandColor: page.brandColor, seo: page.seo }, organization: page.organization.name, status: 'operational', monitors: [], incidents: [] };
    const monitors = await this.database.getRepository(Monitor).find({ where: { id: In(monitorIds) }, order: { name: 'ASC' } });
    const now = new Date();
    const maintenance = await this.database.getRepository(MaintenanceWindow).createQueryBuilder('window').innerJoinAndSelect('window.monitors','monitor')
      .where('monitor.id IN (:...monitorIds)', { monitorIds }).andWhere('window.publicAnnouncement = true AND window.endsAt > :now', { now }).orderBy('window.startsAt','ASC').getMany();
    const maintenanceByMonitor = new Set(maintenance.filter((window) => window.startsAt <= now).flatMap((window) => window.monitors.map((monitor) => monitor.id)));
    const states = await this.database.query<Array<{ monitor_id: string; total: string; up: string }>>(`
      SELECT monitor_id, COUNT(*) AS total, COUNT(*) FILTER (WHERE state='up') AS up
      FROM monitor_checks WHERE monitor_id = ANY($1::uuid[]) AND checked_at >= now() - interval '90 days' GROUP BY monitor_id
    `, [monitorIds]);
    const stateById = new Map(states.map((row) => [row.monitor_id, row]));
    const visibleMonitors = monitors.map((monitor) => {
      const row = stateById.get(monitor.id); const total = Number(row?.total ?? 0); const up = Number(row?.up ?? 0);
      return { id: monitor.id, name: monitor.name, description: monitor.description, status: maintenanceByMonitor.has(monitor.id) ? 'maintenance' : monitor.lastState ?? 'unknown', uptimePercent90d: total ? Number((up / total * 100).toFixed(4)) : null, lastCheckedAt: monitor.lastCheckedAt };
    });
    const incidents = await this.database.getRepository('incidents').createQueryBuilder('incident')
      .innerJoin('incident.monitor', 'monitor').innerJoin('status_page_monitors', 'selection', 'selection.monitor_id = monitor.id')
      .where('selection.status_page_id = :pageId', { pageId: page.id }).andWhere('incident.created_at >= now() - interval \'90 days\'')
      .leftJoin('incident.updates', 'incidentUpdate', 'incidentUpdate.public_update = true')
      .select(['incident.id', 'incident.title', 'incident.description', 'incident.severity', 'incident.state', 'incident.started_at', 'incident.detected_at', 'incident.recovered_at', 'incident.resolved_at', 'incidentUpdate.message', 'incidentUpdate.created_at'])
      .orderBy('incident.created_at', 'DESC').getMany();
    const degraded = visibleMonitors.some((monitor) => monitor.status !== 'up' && monitor.status !== 'maintenance');
    const allMaintenance = visibleMonitors.every((monitor) => monitor.status === 'maintenance');
    const maintenanceWindows = maintenance.map(({ id, title, description, startsAt, endsAt }) => ({ id, title, description, startsAt, endsAt, state: startsAt <= now ? 'active' : 'scheduled' }));
    return { page: { title: page.title, slug: page.slug, logoUrl: page.logoUrl, brandColor: page.brandColor, seo: page.seo }, organization: page.organization.name, status: degraded ? 'degraded' : allMaintenance ? 'maintenance' : 'operational', monitors: visibleMonitors, incidents, maintenanceWindows };
  }

  private async allowedMonitors(organizationId: string, ids: string[]): Promise<Monitor[]> {
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return [];
    const monitors = await this.database.getRepository(Monitor).createQueryBuilder('monitor').innerJoin('monitor.project', 'project')
      .where('monitor.id IN (:...ids) AND project.organizationId = :organizationId', { ids: uniqueIds, organizationId }).getMany();
    if (monitors.length !== uniqueIds.length) throw new ForbiddenException('Every selected monitor must belong to this organization.');
    return monitors;
  }
}

