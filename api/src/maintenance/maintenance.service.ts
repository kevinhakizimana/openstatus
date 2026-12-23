import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AuthenticatedActor } from '../auth/auth.types';
import { MaintenanceWindow, Monitor, OrganizationRole } from '../database/entities';
import { OrganizationService } from '../organizations/organization.service';
import { MaintenanceDto } from './maintenance.dto';

@Injectable()
export class MaintenanceService {
  constructor(@InjectDataSource() private readonly database: DataSource, @InjectRepository(MaintenanceWindow) private readonly windows: Repository<MaintenanceWindow>, private readonly organizations: OrganizationService) {}

  async list(actor: AuthenticatedActor, organizationId: string): Promise<MaintenanceWindow[]> {
    await this.organizations.canViewOrganization(actor, organizationId);
    return this.windows.find({ where: { organizationId }, relations: { monitors: true }, order: { startsAt: 'ASC' } });
  }

  async create(actor: AuthenticatedActor, organizationId: string, input: MaintenanceDto): Promise<MaintenanceWindow> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const dates = this.dates(input);
    const monitors = await this.scopedMonitors(organizationId, input.monitorIds);
    return this.database.transaction(async (manager) => {
      const saved = await manager.save(MaintenanceWindow, manager.create(MaintenanceWindow, { organizationId, createdBy: actor.id, title: input.title.trim(), description: input.description, startsAt: dates.startsAt, endsAt: dates.endsAt, publicAnnouncement: input.publicAnnouncement ?? true, monitors }));
      await manager.insert('audit_logs', { organizationId, actorId: actor.id, action: 'maintenance.created', entityType: 'maintenance_window', entityId: saved.id, metadata: { monitorCount: monitors.length } });
      return saved;
    });
  }

  async update(actor: AuthenticatedActor, organizationId: string, windowId: string, input: MaintenanceDto): Promise<MaintenanceWindow> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const window = await this.windows.findOne({ where: { id: windowId, organizationId }, relations: { monitors: true } });
    if (!window) throw new NotFoundException('Maintenance window not found.');
    const dates = this.dates(input);
    Object.assign(window, { title: input.title.trim(), description: input.description, startsAt: dates.startsAt, endsAt: dates.endsAt, publicAnnouncement: input.publicAnnouncement ?? true, monitors: await this.scopedMonitors(organizationId, input.monitorIds) });
    return this.windows.save(window);
  }

  async remove(actor: AuthenticatedActor, organizationId: string, windowId: string): Promise<{ deleted: true }> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const result = await this.windows.delete({ id: windowId, organizationId });
    if (!result.affected) throw new NotFoundException('Maintenance window not found.');
    return { deleted: true };
  }

  private dates(input: MaintenanceDto): { startsAt: Date; endsAt: Date } {
    const startsAt = new Date(input.startsAt); const endsAt = new Date(input.endsAt);
    if (endsAt <= startsAt) throw new BadRequestException('Maintenance must end after it starts.');
    if (endsAt.getTime() - startsAt.getTime() > 1000 * 60 * 60 * 24 * 180) throw new BadRequestException('Maintenance windows cannot exceed 180 days.');
    return { startsAt, endsAt };
  }

  private async scopedMonitors(organizationId: string, ids: string[]): Promise<Monitor[]> {
    const unique = [...new Set(ids)];
    const monitors = await this.database.getRepository(Monitor).createQueryBuilder('monitor').innerJoin('monitor.project', 'project').where('monitor.id IN (:...ids) AND project.organizationId = :organizationId', { ids: unique, organizationId }).getMany();
    if (monitors.length !== unique.length) throw new NotFoundException('One or more selected monitors do not belong to this organization.');
    return monitors;
  }
}
