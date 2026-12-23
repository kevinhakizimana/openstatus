import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { IsEnum, IsOptional } from 'class-validator';
import { AuthenticatedActor, CurrentActor } from '../auth/auth.types';
import { BearerAuthGuard } from '../auth/bearer-auth.guard';
import { IncidentState } from '../database/entities';
import { CreateIncidentDto, UpdateIncidentDto } from './incident.dto';
import { IncidentService } from './incident.service';

class IncidentFilterDto { @IsOptional() @IsEnum(IncidentState) state?: IncidentState; }

@ApiTags('Incidents') @ApiBearerAuth() @UseGuards(BearerAuthGuard)
@Controller('organizations/:organizationId/incidents')
export class IncidentController {
  constructor(private readonly incidents: IncidentService) {}
  @Get() list(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Query() filter: IncidentFilterDto) { return this.incidents.list(actor, organizationId, filter.state); }
  @Post() create(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Body() input: CreateIncidentDto) { return this.incidents.create(actor, organizationId, input); }
  @Post(':incidentId/updates') update(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Param('incidentId') incidentId: string, @Body() input: UpdateIncidentDto) { return this.incidents.update(actor, organizationId, incidentId, input); }
  @Get('export.csv') async export(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Res() response: Response) { response.type('text/csv; charset=utf-8').attachment('openstatus-incidents.csv').send(await this.incidents.csv(actor, organizationId)); }
}
