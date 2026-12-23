import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedActor, CurrentActor } from '../auth/auth.types';
import { BearerAuthGuard } from '../auth/bearer-auth.guard';
import { CreateProjectDto, UpdateProjectDto } from './project.dto';
import { ProjectService } from './project.service';

@ApiTags('Projects') @ApiBearerAuth() @UseGuards(BearerAuthGuard)
@Controller('organizations/:organizationId/projects')
export class ProjectController {
  constructor(private readonly projects: ProjectService) {}
  @Get() list(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string) { return this.projects.list(actor, org); }
  @Post() create(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Body() dto: CreateProjectDto) { return this.projects.create(actor, org, dto); }
  @Patch(':projectId') update(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string, @Body() dto: UpdateProjectDto) { return this.projects.update(actor, org, project, dto); }
  @Post(':projectId/archive') archive(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string) { return this.projects.archive(actor, org, project); }
  @Delete(':projectId') remove(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string) { return this.projects.remove(actor, org, project); }
}
