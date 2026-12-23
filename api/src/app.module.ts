import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { BearerAuthGuard } from './auth/bearer-auth.guard';
import { OrganizationController } from './organizations/organization.controller';
import { OrganizationService } from './organizations/organization.service';
import { ProjectController } from './projects/project.controller';
import { ProjectService } from './projects/project.service';
import { MonitorController } from './monitors/monitor.controller';
import { MonitorService } from './monitors/monitor.service';
import { MonitorScheduler } from './monitors/monitor.scheduler';
import { StatusController } from './status/status.controller';
import { StatusService } from './status/status.service';
import { IncidentController } from './incidents/incident.controller';
import { IncidentService } from './incidents/incident.service';
import { MonitorCrypto } from './monitors/monitor.crypto';
import { ApiKeyController } from './auth/api-key.controller';
import { ApiKeyService } from './auth/api-key.service';
import { MaintenanceController } from './maintenance/maintenance.controller';
import { MaintenanceService } from './maintenance/maintenance.service';
import { entities } from './database/entities';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.local', '.env'] }),
    JwtModule.registerAsync({ global: true, inject: [ConfigService], useFactory: (config: ConfigService) => ({ secret: config.getOrThrow<string>('JWT_SECRET'), signOptions: { expiresIn: config.get<string>('JWT_TTL', '15m') as never } }) }),
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.getOrThrow<string>('DATABASE_URL'),
        entities,
        synchronize: false,
        migrationsRun: true,
        migrations: [__dirname + '/database/initial-schema{.ts,.js}'],
        ssl: config.get<string>('DATABASE_SSL') === 'true' ? { rejectUnauthorized: true } : false,
      }),
    }),
    TypeOrmModule.forFeature(entities),
  ],
  controllers: [AuthController, ApiKeyController, OrganizationController, ProjectController, MonitorController, StatusController, IncidentController, MaintenanceController],
  providers: [AuthService, ApiKeyService, BearerAuthGuard, OrganizationService, ProjectService, MonitorService, MonitorScheduler, StatusService, IncidentService, MonitorCrypto, MaintenanceService],
})
export class AppModule {}
