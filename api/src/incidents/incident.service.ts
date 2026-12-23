import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuthenticatedActor } from '../auth/auth.types';
import { Incident, IncidentState, IncidentUpdate, Monitor, OrganizationRole, Project } from '../database/entities';
import { OrganizationService } from '../organizations/organization.service';
import { CreateIncidentDto, UpdateIncidentDto } from './incident.dto';

@Injectable()
export class IncidentService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @InjectRepository(Incident) private readonly incidents: Repository<Incident>,
    private readonly organizations: OrganizationService,
  ) {}

  async list(actor: AuthenticatedActor, organizationId: string, state?: IncidentState): Promise<Incident[]> {
    await this.organizations.canViewOrganization(actor, organizationId);
    const query = this.incidents.createQueryBuilder('incident').innerJoin('incident.monitor', 'monitor')
      .innerJoin('monitor.project', 'project').leftJoinAndSelect('incident.updates', 'updates')
      .where('project.organizationId = :organizationId', { organizationId }).orderBy('incident.createdAt', 'DESC').take(500);
    if (state) query.andWhere('incident.state = :state', { state });
    return query.getMany();
  }

  async create(actor: AuthenticatedActor, organizationId: string, input: CreateIncidentDto): Promise<Incident[]> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const ids = [...new Set(input.monitorIds)];
    if (!ids.length) throw new NotFoundException('Choose at least one monitor.');
    const monitors = await this.database.getRepository(Monitor).createQueryBuilder('monitor').innerJoin('monitor.project', 'project')
      .where('monitor.id IN (:...ids) AND project.organizationId = :organizationId', { ids, organizationId }).getMany();
    if (monitors.length !== ids.length) throw new NotFoundException('One or more monitors were not found in this organization.');
    const created = await this.database.transaction(async (manager) => {
      const output: Incident[] = [];
      for (const monitor of monitors) {
        const incident = await manager.save(Incident, manager.create(Incident, { monitorId: monitor.id, title: input.title, description: input.description, severity: input.severity ?? 'major', state: IncidentState.Investigating, startedAt: new Date(), detectedAt: new Date() }));
        await manager.save(IncidentUpdate, manager.create(IncidentUpdate, { incidentId: incident.id, authorId: actor.id, state: IncidentState.Investigating, message: input.description || input.title, publicUpdate: false }));
        output.push(incident);
      }
      return output;
    });
    return created;
  }

  async update(actor: AuthenticatedActor, organizationId: string, incidentId: string, input: UpdateIncidentDto): Promise<Incident> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const incident = await this.incidents.createQueryBuilder('incident').innerJoin('incident.monitor', 'monitor').innerJoin('monitor.project', 'project')
      .where('incident.id = :incidentId AND project.organizationId = :organizationId', { incidentId, organizationId }).getOne();
    if (!incident) throw new NotFoundException('Incident not found.');
    incident.state = input.state;
    if (input.state === IncidentState.Resolved) incident.resolvedAt = new Date();
    else incident.resolvedAt = null;
    const saved = await this.incidents.save(incident);
    await this.database.getRepository(IncidentUpdate).save(this.database.getRepository(IncidentUpdate).create({ incidentId, authorId: actor.id, state: input.state, message: input.message, publicUpdate: Boolean(input.isPublicUpdate) }));
    return saved;
  }

  async csv(actor: AuthenticatedActor, organizationId: string): Promise<string> {
    const incidents = await this.list(actor, organizationId);
    const header = ['id', 'title', 'severity', 'state', 'started_at', 'detected_at', 'recovered_at', 'resolved_at'];
    const rows = incidents.map((incident) => [incident.id, incident.title, incident.severity, incident.state, incident.startedAt, incident.detectedAt, incident.recoveredAt ?? '', incident.resolvedAt ?? '']);
    return [header, ...rows].map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  }
}
