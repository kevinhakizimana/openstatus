import { IsEmail, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { OrganizationRole } from '../database/entities';

export class CreateOrganizationDto { @IsString() @MaxLength(140) name: string; }
export class UpdateOrganizationDto {
  @IsOptional() @IsString() @MaxLength(140) name?: string;
  @IsOptional() @IsString() @MaxLength(2048) logoUrl?: string;
  @IsOptional() @IsString() @MaxLength(7) brandColor?: string;
}
export class InviteMemberDto { @IsEmail() @MaxLength(180) email: string; @IsEnum(OrganizationRole) role: OrganizationRole; }
export class ChangeRoleDto { @IsEnum(OrganizationRole) role: OrganizationRole; }
