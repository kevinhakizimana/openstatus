import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateApiKeyDto {
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(12) @IsString({ each: true }) scopes: string[];
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsString() @MaxLength(120) name?: string;
}
