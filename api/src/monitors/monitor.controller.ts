import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { AuthenticatedActor, CurrentActor } from '../auth/auth.types';
import { BearerAuthGuard } from '../auth/bearer-auth.guard';
import { CreateMonitorDto, UpdateMonitorDto } from './monitor.dto';
import { MonitorService } from './monitor.service';

class HistoryQueryDto {
  @IsOptional() @IsDateString() since?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) limit = 100;
}

@ApiTags('Monitors') @ApiBearerAuth() @UseGuards(BearerAuthGuard)
@Controller('organizations/:organizationId/projects/:projectId/monitors')
export class MonitorController {
  constructor(private readonly monitors: MonitorService) {}
  @Get() list(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string) { return this.monitors.list(actor, org, project); }
  @Post() create(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string, @Body() dto: CreateMonitorDto) { return this.monitors.create(actor, org, project, dto); }
  @Post(':monitorId') update(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string, @Param('monitorId') monitor: string, @Body() dto: UpdateMonitorDto) { return this.monitors.update(actor, org, project, monitor, dto); }
  @Delete(':monitorId') remove(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string, @Param('monitorId') monitor: string) { return this.monitors.remove(actor, org, project, monitor); }
  @Get(':monitorId/checks') history(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string, @Param('monitorId') monitor: string, @Query() query: HistoryQueryDto) { return this.monitors.history(actor, org, project, monitor, query.since ? new Date(query.since) : new Date(Date.now() - 24 * 3600000), query.limit); }
  @Get(':monitorId/analytics') analytics(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string, @Param('monitorId') monitor: string) { return this.monitors.analytics(actor, org, project, monitor); }
  @Post(':monitorId/check-now') checkNow(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') org: string, @Param('projectId') project: string, @Param('monitorId') monitor: string) { return this.monitors.checkNowForUser(actor, org, project, monitor); }
}
