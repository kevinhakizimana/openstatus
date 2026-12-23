import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
export class CreateStatusPageDto {
  @IsString() @MinLength(2) @MaxLength(120) title: string;
  @IsString() @MinLength(2) @MaxLength(140) slug: string;
  @IsOptional() @IsString() @MaxLength(2048) logoUrl?: string;
  @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) brandColor?: string;
  @IsOptional() @IsBoolean() isPublic?: boolean;
  @IsOptional() @IsString() @MinLength(12) @MaxLength(128) password?: string;
  @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) monitorIds: string[];
  @IsOptional() @IsString() @MaxLength(180) metaTitle?: string;
  @IsOptional() @IsString() @MaxLength(400) metaDescription?: string;
}
export class UnlockStatusPageDto { @IsString() @MinLength(1) @MaxLength(128) password: string; }
