import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedActor, CurrentActor } from '../auth/auth.types';
import { BearerAuthGuard } from '../auth/bearer-auth.guard';
import { MaintenanceDto } from './maintenance.dto';
import { MaintenanceService } from './maintenance.service';

@ApiTags('Maintenance') @ApiBearerAuth() @UseGuards(BearerAuthGuard)
@Controller('organizations/:organizationId/maintenance')
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}
  @Get() list(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string) { return this.maintenance.list(actor, organizationId); }
  @Post() create(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Body() input: MaintenanceDto) { return this.maintenance.create(actor, organizationId, input); }
  @Patch(':windowId') update(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Param('windowId') windowId: string, @Body() input: MaintenanceDto) { return this.maintenance.update(actor, organizationId, windowId, input); }
  @Delete(':windowId') remove(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Param('windowId') windowId: string) { return this.maintenance.remove(actor, organizationId, windowId); }
}
