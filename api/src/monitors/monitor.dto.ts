import { IsBoolean, IsEnum, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { MonitorMethod, MonitorType } from '../database/entities';

export class CreateMonitorDto {
  @IsString() @MinLength(1) @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsEnum(MonitorType) type: MonitorType;
  @IsString() @MinLength(3) @MaxLength(2048) target: string;
  @IsOptional() @IsEnum(MonitorMethod) method?: MonitorMethod;
  @IsOptional() @IsObject() headers?: Record<string, string>;
  @IsOptional() @IsString() @MaxLength(65536) requestBody?: string;
  @IsOptional() @IsInt() @Min(100) @Max(599) expectedStatus?: number;
  @IsOptional() @IsString() @MaxLength(500) expectedContent?: string;
  @IsOptional() @IsInt() @Min(15) @Max(86400) intervalSeconds?: number;
  @IsOptional() @IsInt() @Min(1) @Max(60) timeoutSeconds?: number;
  @IsOptional() @IsInt() @Min(1) @Max(20) failureThreshold?: number;
}

export class UpdateMonitorDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(2048) target?: string;
  @IsOptional() @IsEnum(MonitorMethod) method?: MonitorMethod;
  @IsOptional() @IsObject() headers?: Record<string, string>;
  @IsOptional() @IsString() @MaxLength(65536) requestBody?: string;
  @IsOptional() @IsInt() @Min(100) @Max(599) expectedStatus?: number;
  @IsOptional() @IsString() @MaxLength(500) expectedContent?: string;
  @IsOptional() @IsInt() @Min(15) @Max(86400) intervalSeconds?: number;
  @IsOptional() @IsInt() @Min(1) @Max(60) timeoutSeconds?: number;
  @IsOptional() @IsInt() @Min(1) @Max(20) failureThreshold?: number;
  @IsOptional() @IsBoolean() enabled?: boolean;
}
