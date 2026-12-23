import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedActor, CurrentActor } from './auth.types';
import { BearerAuthGuard } from './bearer-auth.guard';
import { ApiKeyService } from './api-key.service';
import { CreateApiKeyDto } from './api-key.dto';

@ApiTags('API keys') @ApiBearerAuth() @UseGuards(BearerAuthGuard)
@Controller('organizations/:organizationId/api-keys')
export class ApiKeyController {
  constructor(private readonly keys: ApiKeyService) {}
  @Get() list(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string) { return this.keys.list(actor, organizationId); }
  @Post() create(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Body() input: CreateApiKeyDto) { return this.keys.create(actor, organizationId, input); }
  @Delete(':keyId') revoke(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') organizationId: string, @Param('keyId') keyId: string) { return this.keys.revoke(actor, organizationId, keyId); }
}
