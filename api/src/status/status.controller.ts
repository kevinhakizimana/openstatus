import { Body, Controller, Delete, Get, Headers, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedActor, CurrentActor } from '../auth/auth.types';
import { BearerAuthGuard } from '../auth/bearer-auth.guard';
import { CreateStatusPageDto, UnlockStatusPageDto } from './status.dto';
import { StatusService } from './status.service';

@ApiTags('Status pages')
@Controller()
export class StatusController {
  constructor(private readonly status: StatusService) {}

  @Get('public/status-pages/:slug') page(@Param('slug') slug: string, @Headers('x-status-page-token') token?: string) { return this.status.publicPage(slug, token); }
  @Post('public/status-pages/:slug/unlock') unlock(@Param('slug') slug: string, @Body() input: UnlockStatusPageDto) { return this.status.unlock(slug, input); }

  @Get('organizations/:organizationId/status-pages') @UseGuards(BearerAuthGuard) @ApiBearerAuth()
  list(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string) { return this.status.list(actor, organizationId); }

  @Post('organizations/:organizationId/status-pages') @UseGuards(BearerAuthGuard) @ApiBearerAuth()
  create(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Body() input: CreateStatusPageDto) { return this.status.create(actor, organizationId, input); }

  @Post('organizations/:organizationId/status-pages/:pageId') @UseGuards(BearerAuthGuard) @ApiBearerAuth()
  update(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Param('pageId') pageId: string, @Body() input: CreateStatusPageDto) { return this.status.update(actor, organizationId, pageId, input); }

  @Delete('organizations/:organizationId/status-pages/:pageId') @UseGuards(BearerAuthGuard) @ApiBearerAuth()
  remove(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Param('pageId') pageId: string) { return this.status.remove(actor, organizationId, pageId); }
}
