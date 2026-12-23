import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedActor, CurrentActor } from '../auth/auth.types';
import { BearerAuthGuard } from '../auth/bearer-auth.guard';
import { AcceptInvitationDto } from './organization.extra.dto';
import { ChangeRoleDto, CreateOrganizationDto, InviteMemberDto, UpdateOrganizationDto } from './organization.dto';
import { OrganizationService } from './organization.service';

@ApiTags('Organizations')
@ApiBearerAuth()
@UseGuards(BearerAuthGuard)
@Controller('organizations')
export class OrganizationController {
  constructor(private readonly organizations: OrganizationService) {}

  @Get() list(@CurrentActor() actor: AuthenticatedActor) { return this.organizations.list(actor); }
  @Post() create(@CurrentActor() actor: AuthenticatedActor, @Body() input: CreateOrganizationDto) { return this.organizations.create(actor, input); }
  @Post('invitations/accept') accept(@CurrentActor() actor: AuthenticatedActor, @Body() input: AcceptInvitationDto) { return this.organizations.acceptInvitation(actor, input.token); }
  @Patch(':organizationId') update(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') id: string, @Body() input: UpdateOrganizationDto) { return this.organizations.update(actor, id, input); }
  @Delete(':organizationId') remove(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') id: string) { return this.organizations.remove(actor, id); }
  @Get(':organizationId/members') members(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') id: string) { return this.organizations.members(actor, id); }
  @Post(':organizationId/invitations') invite(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') id: string, @Body() input: InviteMemberDto) { return this.organizations.invite(actor, id, input); }
  @Patch(':organizationId/members/:membershipId/role') changeRole(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') id: string, @Param('membershipId') memberId: string, @Body() input: ChangeRoleDto) { return this.organizations.changeRole(actor, id, memberId, input.role); }
  @Delete(':organizationId/members/:membershipId') removeMember(@CurrentActor() actor: AuthenticatedActor, @Param('organizationId') id: string, @Param('membershipId') memberId: string) { return this.organizations.removeMember(actor, id, memberId); }
}
