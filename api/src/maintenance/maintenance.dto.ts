import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class MaintenanceDto {
  @IsString() @MaxLength(180) title: string;
  @IsString() @MaxLength(5000) description: string;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
  @IsOptional() @IsBoolean() publicAnnouncement?: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('4', { each: true }) monitorIds: string[];
}
