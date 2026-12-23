import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsEmail() @MaxLength(255) email: string;
  @IsString() @MinLength(12) @MaxLength(128) password: string;
  @IsString() @MinLength(2) @MaxLength(140) organizationName: string;
}

export class LoginDto {
  @IsEmail() @MaxLength(255) email: string;
  @IsString() @MinLength(1) @MaxLength(128) password: string;
}
