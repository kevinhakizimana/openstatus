import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './auth.dto';
import { BearerAuthGuard } from './bearer-auth.guard';
import { AuthenticatedActor, CurrentActor } from './auth.types';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register') @ApiOperation({ summary: 'Create a user and organization' })
  register(@Body() input: RegisterDto) { return this.auth.register(input); }

  @Post('login') @ApiOperation({ summary: 'Exchange email and password for an access token' })
  login(@Body() input: LoginDto) { return this.auth.login(input); }

  @Get('me') @UseGuards(BearerAuthGuard) @ApiBearerAuth()
  me(@CurrentActor() actor: AuthenticatedActor) { return this.auth.memberships(actor.id).then((memberships) => ({ user: actor, memberships })); }
}
