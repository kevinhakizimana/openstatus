import { ArrayMaxSize, IsArray, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { IncidentState } from '../database/entities';

export class CreateIncidentDto {
  @IsArray() @ArrayMaxSize(50) @IsUUID('4', { each: true }) monitorIds: string[];
  @IsString() @MinLength(3) @MaxLength(180) title: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsOptional() @IsString() @MaxLength(20) severity?: string;
}
export class UpdateIncidentDto {
  @IsEnum(IncidentState) state: IncidentState;
  @IsString() @MinLength(2) @MaxLength(4000) message: string;
  @IsOptional() isPublicUpdate?: boolean;
}
