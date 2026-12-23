import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuthenticatedActor } from '../auth/auth.types';
import { OrganizationRole, Project } from '../database/entities';
import { OrganizationService } from '../organizations/organization.service';
import { CreateProjectDto, UpdateProjectDto } from './project.dto';

@Injectable()
export class ProjectService {
  constructor(@InjectRepository(Project) private readonly projects: Repository<Project>, private readonly organizations: OrganizationService, private readonly database: DataSource) {}

  async list(actor: AuthenticatedActor, organizationId: string): Promise<Project[]> {
    await this.organizations.canViewOrganization(actor, organizationId);
    return this.projects.find({ where: { organizationId }, relations: { monitors: true }, order: { createdAt: 'DESC' } });
  }

  async create(actor: AuthenticatedActor, organizationId: string, input: CreateProjectDto): Promise<Project> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const project = this.projects.create({ organizationId, name: input.name.trim(), description: input.description?.trim(), slug: await this.uniqueSlug(organizationId, input.name) });
    const saved = await this.projects.save(project);
    await this.audit(actor, organizationId, 'project.created', saved.id);
    return saved;
  }

  async update(actor: AuthenticatedActor, organizationId: string, projectId: string, input: UpdateProjectDto): Promise<Project> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const project = await this.find(organizationId, projectId);
    Object.assign(project, input);
    const saved = await this.projects.save(project);
    await this.audit(actor, organizationId, 'project.updated', saved.id);
    return saved;
  }

  async archive(actor: AuthenticatedActor, organizationId: string, projectId: string): Promise<Project> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const project = await this.find(organizationId, projectId);
    project.archived = true;
    const saved = await this.projects.save(project);
    await this.audit(actor, organizationId, 'project.archived', saved.id);
    return saved;
  }

  async remove(actor: AuthenticatedActor, organizationId: string, projectId: string): Promise<{ deleted: true }> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const result = await this.projects.delete({ id: projectId, organizationId });
    if (!result.affected) throw new NotFoundException('Project not found.');
    await this.audit(actor, organizationId, 'project.deleted', projectId);
    return { deleted: true };
  }

  async find(organizationId: string, projectId: string): Promise<Project> {
    const project = await this.projects.findOneBy({ id: projectId, organizationId });
    if (!project) throw new NotFoundException('Project not found.');
    return project;
  }

  private async uniqueSlug(organizationId: string, value: string): Promise<string> {
    const base = value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 120) || 'project';
    let slug = base; let suffix = 2;
    while (await this.projects.exists({ where: { organizationId, slug } })) slug = `${base}-${suffix++}`;
    return slug;
  }

  private audit(actor: AuthenticatedActor, organizationId: string, action: string, entityId: string): Promise<unknown> {
    return this.database.getRepository('audit_logs').insert({ organizationId, actorId: actor.id, action, entityType: 'project', entityId, metadata: {} });
  }
}
