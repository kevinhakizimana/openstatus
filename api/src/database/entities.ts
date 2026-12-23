import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum OrganizationRole { Owner = 'owner', Administrator = 'administrator', Viewer = 'viewer' }
export enum MonitorType { Http = 'http', Https = 'https', Tcp = 'tcp', Dns = 'dns', Ssl = 'ssl' }
export enum MonitorMethod { Get = 'GET', Head = 'HEAD', Post = 'POST', Put = 'PUT' }
export enum CheckState { Up = 'up', Down = 'down', Maintenance = 'maintenance' }
export enum IncidentState { Investigating = 'investigating', Identified = 'identified', Monitoring = 'monitoring', Resolved = 'resolved' }

@Entity('users')
@Index(['email'], { unique: true })
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ length: 120 }) name: string;
  @Column({ length: 255 }) email: string;
  @Column({ name: 'password_hash', length: 255, select: false }) passwordHash: string;
  @Column({ name: 'platform_admin', default: false }) platformAdmin: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
  @OneToMany(() => Membership, (membership) => membership.user) memberships: Membership[];
}

@Entity('organizations')
@Index(['slug'], { unique: true })
export class Organization {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ length: 140 }) name: string;
  @Column({ length: 160 }) slug: string;
  @Column({ name: 'logo_url', nullable: true, length: 2048 }) logoUrl?: string;
  @Column({ name: 'brand_color', default: '#18251f', length: 7 }) brandColor: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @OneToMany(() => Membership, (membership) => membership.organization) memberships: Membership[];
  @OneToMany(() => Project, (project) => project.organization) projects: Project[];
}

@Entity('memberships')
@Index(['organizationId', 'userId'], { unique: true })
export class Membership {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId: string;
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId?: string | null;
  @Column({ type: 'enum', enum: OrganizationRole, enumName: 'organization_role', default: OrganizationRole.Viewer }) role: OrganizationRole;
  @Column({ type: 'varchar', length: 180, nullable: true }) invitedEmail?: string | null;
  @Column({ name: 'invitation_hash', type: 'varchar', length: 64, nullable: true }) invitationHash?: string | null;
  @Column({ name: 'invitation_expires_at', type: 'timestamptz', nullable: true }) invitationExpiresAt?: Date | null;
  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true }) acceptedAt?: Date | null;
  @ManyToOne(() => Organization, (organization) => organization.memberships, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' }) organization: Organization;
  @ManyToOne(() => User, (user) => user.memberships, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' }) user: User;
}

@Entity('projects')
@Index(['organizationId', 'slug'], { unique: true })
export class Project {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId: string;
  @Column({ length: 120 }) name: string;
  @Column({ length: 140 }) slug: string;
  @Column({ type: 'text', nullable: true }) description?: string;
  @Column({ default: false }) archived: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @ManyToOne(() => Organization, (organization) => organization.projects, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' }) organization: Organization;
  @OneToMany(() => Monitor, (monitor) => monitor.project) monitors: Monitor[];
}

@Entity('monitors')
@Index(['projectId', 'enabled'])
export class Monitor {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'project_id', type: 'uuid' }) projectId: string;
  @Column({ length: 120 }) name: string;
  @Column({ type: 'text', nullable: true }) description?: string;
  @Column({ type: 'enum', enum: MonitorType, enumName: 'monitor_type' }) type: MonitorType;
  @Column({ type: 'text' }) target: string;
  @Column({ type: 'enum', enum: MonitorMethod, enumName: 'monitor_method', default: MonitorMethod.Get }) method: MonitorMethod;
  @Column({ type: 'jsonb', default: {} }) headers: Record<string, string>;
  @Column({ name: 'request_body', type: 'text', nullable: true }) requestBody?: string;
  @Column({ name: 'expected_status', type: 'smallint', default: 200 }) expectedStatus: number;
  @Column({ name: 'expected_content', type: 'varchar', length: 500, nullable: true }) expectedContent?: string;
  @Column({ name: 'credential_ciphertext', type: 'text', nullable: true, select: false }) credentialCiphertext?: string | null;
  @Column({ name: 'interval_seconds', type: 'integer', default: 60 }) intervalSeconds: number;
  @Column({ name: 'timeout_seconds', type: 'integer', default: 10 }) timeoutSeconds: number;
  @Column({ name: 'failure_threshold', type: 'smallint', default: 2 }) failureThreshold: number;
  @Column({ default: true }) enabled: boolean;
  @Column({ name: 'next_check_at', type: 'timestamptz', default: () => 'NOW()' }) nextCheckAt: Date;
  @Column({ name: 'consecutive_failures', type: 'integer', default: 0 }) consecutiveFailures: number;
  @Column({ name: 'last_state', type: 'enum', enum: CheckState, enumName: 'check_state', nullable: true }) lastState?: CheckState;
  @Column({ name: 'last_checked_at', type: 'timestamptz', nullable: true }) lastCheckedAt?: Date;
  @Column({ name: 'maintenance_starts_at', type: 'timestamptz', nullable: true }) maintenanceStartsAt?: Date;
  @Column({ name: 'maintenance_ends_at', type: 'timestamptz', nullable: true }) maintenanceEndsAt?: Date;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @ManyToOne(() => Project, (project) => project.monitors, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' }) project: Project;
  @OneToMany(() => MonitorCheck, (check) => check.monitor) checks: MonitorCheck[];
  @OneToMany(() => Incident, (incident) => incident.monitor) incidents: Incident[];
}

@Entity('monitor_checks')
@Index(['monitorId', 'checkedAt'])
export class MonitorCheck {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'monitor_id', type: 'uuid' }) monitorId: string;
  @Column({ type: 'enum', enum: CheckState, enumName: 'check_state' }) state: CheckState;
  @Column({ name: 'response_time_ms', type: 'integer', nullable: true }) responseTimeMs?: number;
  @Column({ name: 'http_status', type: 'smallint', nullable: true }) httpStatus?: number;
  @Column({ name: 'error_code', type: 'varchar', length: 80, nullable: true }) errorCode?: string;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage?: string;
  @Column({ name: 'checked_at', type: 'timestamptz' }) checkedAt: Date;
  @Column({ name: 'finished_at', type: 'timestamptz' }) finishedAt: Date;
  @ManyToOne(() => Monitor, (monitor) => monitor.checks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'monitor_id' }) monitor: Monitor;
}

@Entity('incidents')
@Index(['monitorId', 'state'])
export class Incident {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'monitor_id', type: 'uuid' }) monitorId: string;
  @Column({ length: 180 }) title: string;
  @Column({ type: 'text', nullable: true }) description?: string;
  @Column({ length: 20, default: 'major' }) severity: string;
  @Column({ type: 'enum', enum: IncidentState, enumName: 'incident_state', default: IncidentState.Investigating }) state: IncidentState;
  @Column({ name: 'started_at', type: 'timestamptz' }) startedAt: Date;
  @Column({ name: 'detected_at', type: 'timestamptz' }) detectedAt: Date;
  @Column({ name: 'recovered_at', type: 'timestamptz', nullable: true }) recoveredAt?: Date;
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true }) resolvedAt?: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @ManyToOne(() => Monitor, (monitor) => monitor.incidents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'monitor_id' }) monitor: Monitor;
  @OneToMany(() => IncidentUpdate, (update) => update.incident) updates: IncidentUpdate[];
}

@Entity('incident_updates')
export class IncidentUpdate {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'incident_id', type: 'uuid' }) incidentId: string;
  @Column({ name: 'author_id', type: 'uuid', nullable: true }) authorId?: string;
  @Column({ type: 'enum', enum: IncidentState, enumName: 'incident_state', nullable: true }) state?: IncidentState;
  @Column({ type: 'text' }) message: string;
  @Column({ name: 'public_update', default: false }) publicUpdate: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @ManyToOne(() => Incident, (incident) => incident.updates, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'incident_id' }) incident: Incident;
}

@Entity('status_pages')
@Index(['slug'], { unique: true })
export class StatusPage {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId: string;
  @Column({ length: 120 }) title: string;
  @Column({ length: 140 }) slug: string;
  @Column({ name: 'logo_url', type: 'varchar', length: 2048, nullable: true }) logoUrl?: string;
  @Column({ name: 'brand_color', length: 7, default: '#18251f' }) brandColor: string;
  @Column({ name: 'is_public', default: true }) isPublic: boolean;
  @Column({ name: 'password_hash', type: 'varchar', length: 255, nullable: true, select: false }) passwordHash?: string | null;
  @Column({ type: 'jsonb', default: {} }) seo: Record<string, string>;
  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' }) organization: Organization;
  @ManyToMany(() => Monitor)
  @JoinTable({ name: 'status_page_monitors', joinColumn: { name: 'status_page_id', referencedColumnName: 'id' }, inverseJoinColumn: { name: 'monitor_id', referencedColumnName: 'id' } })
  monitors: Monitor[];
}

@Entity('maintenance_windows')
export class MaintenanceWindow {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId: string;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy: string;
  @Column({ length: 180 }) title: string;
  @Column({ type: 'text' }) description: string;
  @Column({ name: 'starts_at', type: 'timestamptz' }) startsAt: Date;
  @Column({ name: 'ends_at', type: 'timestamptz' }) endsAt: Date;
  @Column({ name: 'public_announcement', default: true }) publicAnnouncement: boolean;
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'NOW()' }) createdAt: Date;
  @ManyToMany(() => Monitor)
  @JoinTable({ name: 'maintenance_monitors', joinColumn: { name: 'maintenance_id', referencedColumnName: 'id' }, inverseJoinColumn: { name: 'monitor_id', referencedColumnName: 'id' } })
  monitors: Monitor[];
}

@Entity('notification_channels')
export class NotificationChannel {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId: string;
  @Column({ length: 120 }) name: string;
  @Column({ length: 20 }) type: 'email' | 'webhook' | 'in_app';
  @Column({ type: 'jsonb', default: {} }) config: Record<string, unknown>;
  @Column({ default: true }) enabled: boolean;
  @Column({ name: 'event_types', type: 'text', array: true, default: () => "ARRAY['outage','recovery','incident_update','maintenance','ssl_expiry']::text[]" }) eventTypes: string[];
  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' }) organization: Organization;
}

@Entity('notification_deliveries')
export class NotificationDelivery {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'channel_id', type: 'uuid' }) channelId: string;
  @Column({ name: 'event_type', length: 40 }) eventType: string;
  @Column({ type: 'jsonb' }) payload: Record<string, unknown>;
  @Column({ length: 20, default: 'pending' }) status: 'pending' | 'sent' | 'failed';
  @Column({ type: 'integer', default: 0 }) attempts: number;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError?: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity('api_keys')
export class ApiKey {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'organization_id', type: 'uuid' }) organizationId: string;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy: string;
  @Column({ length: 120, default: 'API key' }) name: string;
  @Column({ length: 32 }) prefix: string;
  @Column({ name: 'secret_hash', length: 255, select: false }) secretHash: string;
  @Column({ type: 'text', array: true }) scopes: string[];
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt?: Date | null;
  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true }) revokedAt?: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'organization_id', type: 'uuid', nullable: true }) organizationId?: string;
  @Column({ name: 'actor_id', type: 'uuid', nullable: true }) actorId?: string;
  @Column({ length: 80 }) action: string;
  @Column({ name: 'entity_type', length: 80 }) entityType: string;
  @Column({ name: 'entity_id', type: 'uuid', nullable: true }) entityId?: string;
  @Column({ type: 'jsonb', default: {} }) metadata: Record<string, unknown>;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

export const entities = [User, Organization, Membership, Project, Monitor, MonitorCheck, Incident, IncidentUpdate, StatusPage, MaintenanceWindow, NotificationChannel, NotificationDelivery, ApiKey, AuditLog];
