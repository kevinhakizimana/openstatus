import { lookup } from 'node:dns/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import * as net from 'node:net';
import * as tls from 'node:tls';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AuthenticatedActor } from '../auth/auth.types';
import { CheckState, Incident, IncidentState, MaintenanceWindow, Monitor, MonitorCheck, MonitorMethod, MonitorType, NotificationChannel, NotificationDelivery, OrganizationRole, Project } from '../database/entities';
import { OrganizationService } from '../organizations/organization.service';
import { CreateMonitorDto, UpdateMonitorDto } from './monitor.dto';
import { MonitorCrypto } from './monitor.crypto';
import { resolveSafeTarget, SafeTarget } from './safe-target';

interface ProbeResult { state: CheckState; responseTimeMs?: number; httpStatus?: number; errorCode?: string; errorMessage?: string; }
interface CheckRawMonitor { id: string; interval_seconds: number; }

@Injectable()
export class MonitorService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @InjectRepository(Monitor) private readonly monitors: Repository<Monitor>,
    @InjectRepository(MonitorCheck) private readonly checks: Repository<MonitorCheck>,
    @InjectRepository(Incident) private readonly incidents: Repository<Incident>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    private readonly organizations: OrganizationService,
    private readonly crypto: MonitorCrypto,
    private readonly config: ConfigService,
  ) {}

  async list(actor: AuthenticatedActor, organizationId: string, projectId: string): Promise<Monitor[]> {
    await this.organizations.canViewOrganization(actor, organizationId);
    await this.project(organizationId, projectId);
    return this.monitors.find({ where: { projectId }, order: { createdAt: 'DESC' } });
  }

  async create(actor: AuthenticatedActor, organizationId: string, projectId: string, input: CreateMonitorDto): Promise<Monitor> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    await this.project(organizationId, projectId);
    await this.validateTarget(input.type, input.target);
    const { headers = {}, ...fields } = input;
    const [safeHeaders, secrets] = this.splitHeaders(headers);
    const monitor = this.monitors.create({ ...fields, projectId, target: input.target.trim(), headers: safeHeaders, credentialCiphertext: Object.keys(secrets).length ? this.crypto.encrypt(secrets) : null, method: input.method ?? MonitorMethod.Get, intervalSeconds: input.intervalSeconds ?? 60, timeoutSeconds: input.timeoutSeconds ?? 10, failureThreshold: input.failureThreshold ?? 2, nextCheckAt: new Date() });
    return this.monitors.save(monitor);
  }

  async update(actor: AuthenticatedActor, organizationId: string, projectId: string, monitorId: string, input: UpdateMonitorDto): Promise<Monitor> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const monitor = await this.find(organizationId, projectId, monitorId, true);
    if (input.target) await this.validateTarget(monitor.type, input.target);
    if (input.headers) {
      const [safeHeaders, secrets] = this.splitHeaders(input.headers);
      monitor.headers = safeHeaders;
      monitor.credentialCiphertext = Object.keys(secrets).length ? this.crypto.encrypt(secrets) : null;
    }
    Object.assign(monitor, Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'headers')));
    if (input.intervalSeconds || input.enabled === true) monitor.nextCheckAt = new Date();
    return this.monitors.save(monitor);
  }

  async remove(actor: AuthenticatedActor, organizationId: string, projectId: string, monitorId: string): Promise<{ deleted: true }> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const result = await this.monitors.delete({ id: monitorId, projectId });
    if (!result.affected) throw new NotFoundException('Monitor not found.');
    return { deleted: true };
  }

  async checkNowForUser(actor: AuthenticatedActor, organizationId: string, projectId: string, monitorId: string): Promise<MonitorCheck> {
    await this.organizations.assertRole(actor, organizationId, [OrganizationRole.Owner, OrganizationRole.Administrator]);
    const monitor = await this.find(organizationId, projectId, monitorId);
    return this.checkNow(monitor.id);
  }

  async find(organizationId: string, projectId: string, monitorId: string, includeSecrets = false): Promise<Monitor> {
    const query = this.monitors.createQueryBuilder('monitor').innerJoin('monitor.project', 'project')
      .where('monitor.id = :monitorId AND monitor.projectId = :projectId AND project.organizationId = :organizationId', { monitorId, projectId, organizationId });
    if (includeSecrets) query.addSelect('monitor.credentialCiphertext');
    const monitor = await query.getOne();
    if (!monitor) throw new NotFoundException('Monitor not found.');
    return monitor;
  }

  async runDueBatch(): Promise<void> {
    const claimed = await this.database.query<CheckRawMonitor[]>(`
      WITH due AS (
        SELECT id FROM monitors WHERE enabled = true AND next_check_at <= now()
        ORDER BY next_check_at ASC FOR UPDATE SKIP LOCKED LIMIT 25
      )
      UPDATE monitors m SET next_check_at = now() + make_interval(secs => m.interval_seconds)
      FROM due WHERE m.id = due.id RETURNING m.id, m.interval_seconds
    `);
    await Promise.allSettled(claimed.map(({ id }) => this.checkNow(id)));
  }

  async checkNow(monitorId: string): Promise<MonitorCheck> {
    const monitor = await this.monitors.createQueryBuilder('monitor').addSelect('monitor.credentialCiphertext').where('monitor.id = :monitorId', { monitorId }).getOne();
    if (!monitor || !monitor.enabled) throw new NotFoundException('Enabled monitor not found.');
    const now = new Date();
    const scheduledMaintenance = await this.database.getRepository(MaintenanceWindow).createQueryBuilder('window').innerJoin('window.monitors','maintenanceMonitor').where('maintenanceMonitor.id = :monitorId', { monitorId: monitor.id }).andWhere('window.startsAt <= :now AND window.endsAt > :now', { now }).getExists();
    const maintenanceActive = scheduledMaintenance || Boolean(monitor.maintenanceStartsAt && monitor.maintenanceEndsAt && monitor.maintenanceStartsAt <= now && monitor.maintenanceEndsAt > now);
    const checkedAt = now;
    const result = maintenanceActive ? { state: CheckState.Maintenance } : await this.probe(monitor);
    const finishedAt = new Date();
    const check = await this.checks.save(this.checks.create({ monitorId, ...result, checkedAt, finishedAt }));
    await this.recordTransition(monitor, result, checkedAt);
    return check;
  }

  async history(actor: AuthenticatedActor, organizationId: string, projectId: string, monitorId: string, since: Date, limit: number): Promise<{ data: MonitorCheck[]; total: number }> {
    await this.organizations.canViewOrganization(actor, organizationId);
    await this.find(organizationId, projectId, monitorId);
    const [data, total] = await this.checks.findAndCount({ where: { monitorId, checkedAt: MoreThanDate(since) }, order: { checkedAt: 'DESC' }, take: limit });
    return { data, total };
  }

  async analytics(actor: AuthenticatedActor, organizationId: string, projectId: string, monitorId: string): Promise<Record<string, unknown>> {
    await this.organizations.canViewOrganization(actor, organizationId);
    const monitor = await this.find(organizationId, projectId, monitorId);
    const periods = [24, 24 * 7, 24 * 30, 24 * 90];
    const availability: Record<string, unknown> = {};
    for (const hours of periods) {
      const since = new Date(Date.now() - hours * 3600000);
      const row = await this.checks.createQueryBuilder('check').select('COUNT(*)', 'total')
        .addSelect("COUNT(*) FILTER (WHERE check.state = 'up')", 'up')
        .addSelect('AVG(check.responseTimeMs) FILTER (WHERE check.responseTimeMs IS NOT NULL)', 'average')
        .addSelect('MIN(check.responseTimeMs)', 'minimum').addSelect('MAX(check.responseTimeMs)', 'maximum')
        .addSelect('percentile_cont(0.95) WITHIN GROUP (ORDER BY check.responseTimeMs)', 'p95')
        .where('check.monitorId = :monitorId AND check.checkedAt >= :since', { monitorId, since }).getRawOne();
      const total = Number(row.total ?? 0); const up = Number(row.up ?? 0);
      availability[`${hours}h`] = { total, failed: total - up, uptimePercent: total ? Number((up / total * 100).toFixed(4)) : null, averageResponseMs: row.average === null ? null : Math.round(Number(row.average)), minResponseMs: row.minimum === null ? null : Number(row.minimum), maxResponseMs: row.maximum === null ? null : Number(row.maximum), p95ResponseMs: row.p95 === null ? null : Math.round(Number(row.p95)) };
    }
    const incidentCount = await this.incidents.count({ where: { monitorId } });
    return { monitorId, currentState: monitor.lastState ?? 'unknown', lastCheckedAt: monitor.lastCheckedAt ?? null, availability, totalIncidents: incidentCount };
  }

  private async project(organizationId: string, projectId: string): Promise<Project> {
    const project = await this.projects.findOneBy({ id: projectId, organizationId });
    if (!project) throw new NotFoundException('Project not found.');
    return project;
  }

  private async validateTarget(type: MonitorType, target: string): Promise<SafeTarget> {
    return resolveSafeTarget(type, target, this.config.get<string>('MONITOR_ALLOW_PRIVATE_NETWORKS') === 'true');
  }

  private splitHeaders(headers: Record<string, string>): [Record<string, string>, Record<string, string>] {
    const safe: Record<string, string> = {}; const secrets: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) || typeof value !== 'string' || /[\r\n]/.test(value)) throw new BadRequestException('Header names or values are invalid.');
      if (/authorization|cookie|token|secret|api[-_]?key/i.test(key)) secrets[key] = value;
      else safe[key] = value;
    }
    return [safe, secrets];
  }

  private async probe(monitor: Monitor): Promise<ProbeResult> {
    const started = Date.now();
    try {
      const target = await this.validateTarget(monitor.type, monitor.target);
      if (monitor.type === MonitorType.Dns) {
        await lookup(target.host, { all: true });
        return { state: CheckState.Up, responseTimeMs: Date.now() - started };
      }
      if (monitor.type === MonitorType.Tcp) {
        await this.tcp(target, monitor.timeoutSeconds * 1000);
        return { state: CheckState.Up, responseTimeMs: Date.now() - started };
      }
      if (monitor.type === MonitorType.Ssl) {
        await this.ssl(target, monitor.timeoutSeconds * 1000);
        return { state: CheckState.Up, responseTimeMs: Date.now() - started };
      }
      const headers = { ...monitor.headers, ...this.crypto.decrypt(monitor.credentialCiphertext) };
      return await this.httpCheck(monitor, target, headers, started);
    } catch (error) {
      const candidate = error as NodeJS.ErrnoException & { statusCode?: number };
      return { state: CheckState.Down, responseTimeMs: Date.now() - started, errorCode: candidate.code ?? 'CHECK_FAILED', errorMessage: this.safeError(candidate) };
    }
  }

  private httpCheck(monitor: Monitor, target: SafeTarget, headers: Record<string, string>, started: number): Promise<ProbeResult> {
    return new Promise((resolve) => {
      const transport = monitor.type === MonitorType.Https ? https : http;
      const request = transport.request({
        hostname: target.host, port: target.port, path: `${target.url!.pathname}${target.url!.search}`, method: monitor.method,
        headers: { 'user-agent': 'OpenStatus-Monitor/0.1', ...headers }, agent: false,
        lookup: (_hostname, _options, callback) => callback(null, target.address, isIP(target.address)),
        servername: isIP(target.host) ? undefined : target.host,
        timeout: monitor.timeoutSeconds * 1000,
      }, (response) => {
        let body = ''; let size = 0;
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => { size += Buffer.byteLength(chunk); if (size <= 1024 * 1024) body += chunk; });
        response.on('end', () => {
          const status = response.statusCode ?? 0;
          const contentOk = !monitor.expectedContent || body.includes(monitor.expectedContent);
          const isUp = status === monitor.expectedStatus && contentOk;
          resolve(isUp ? { state: CheckState.Up, responseTimeMs: Date.now() - started, httpStatus: status } : { state: CheckState.Down, responseTimeMs: Date.now() - started, httpStatus: status, errorCode: status !== monitor.expectedStatus ? 'UNEXPECTED_STATUS' : 'EXPECTED_CONTENT_MISSING', errorMessage: status !== monitor.expectedStatus ? `Expected HTTP ${monitor.expectedStatus}, received ${status}.` : 'Expected response content was not found.' });
        });
      });
      request.on('timeout', () => request.destroy(Object.assign(new Error('Monitor request timed out.'), { code: 'ETIMEDOUT' })));
      request.on('error', (error) => resolve({ state: CheckState.Down, responseTimeMs: Date.now() - started, errorCode: (error as NodeJS.ErrnoException).code ?? 'NETWORK_ERROR', errorMessage: this.safeError(error) }));
      if (monitor.requestBody && [MonitorMethod.Post, MonitorMethod.Put].includes(monitor.method)) request.write(monitor.requestBody);
      request.end();
    });
  }

  private tcp(target: SafeTarget, timeout: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: target.address, port: target.port });
      socket.setTimeout(timeout);
      socket.once('connect', () => { socket.destroy(); resolve(); });
      socket.once('timeout', () => socket.destroy(Object.assign(new Error('TCP connect timed out.'), { code: 'ETIMEDOUT' })));
      socket.once('error', reject);
    });
  }

  private ssl(target: SafeTarget, timeout: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = tls.connect({ host: target.address, port: target.port, servername: target.host, rejectUnauthorized: false });
      socket.setTimeout(timeout);
      socket.once('secureConnect', () => {
        const certificate = socket.getPeerCertificate();
        const expiresAt = Date.parse(certificate.valid_to ?? '');
        socket.end();
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) reject(Object.assign(new Error('TLS certificate is expired or unavailable.'), { code: 'CERT_EXPIRED' }));
        else resolve();
      });
      socket.once('timeout', () => socket.destroy(Object.assign(new Error('TLS handshake timed out.'), { code: 'ETIMEDOUT' })));
      socket.once('error', reject);
    });
  }

  private async recordTransition(monitor: Monitor, result: ProbeResult, checkedAt: Date): Promise<void> {
    await this.database.transaction(async (manager) => {
      const locked = await manager.findOne(Monitor, { where: { id: monitor.id }, lock: { mode: 'pessimistic_write' } });
      if (!locked) return;
      locked.lastCheckedAt = checkedAt;
      if (result.state === CheckState.Maintenance) { locked.lastState = CheckState.Maintenance; await manager.save(locked); return; }
      if (result.state === CheckState.Down) locked.consecutiveFailures += 1; else locked.consecutiveFailures = 0;
      locked.lastState = result.state;
      await manager.save(locked);
      const activeIncident = await manager.findOne(Incident, { where: { monitorId: monitor.id, resolvedAt: IsNull() }, lock: { mode: 'pessimistic_write' } });
      if (result.state === CheckState.Down && locked.consecutiveFailures >= locked.failureThreshold && !activeIncident) {
        const incident = await manager.save(Incident, manager.create(Incident, { monitorId: monitor.id, title: `${monitor.name} is unavailable`, description: result.errorMessage ?? 'The monitor failed.', startedAt: checkedAt, detectedAt: checkedAt, severity: 'major', state: IncidentState.Investigating }));
        await manager.save(NotificationDelivery, manager.create(NotificationDelivery, { channelId: await this.defaultChannel(manager, monitor), eventType: 'outage', payload: { monitorId: monitor.id, monitorName: monitor.name, incidentId: incident.id, errorCode: result.errorCode ?? 'CHECK_FAILED' }, status: 'pending' }));
      }
      if (result.state === CheckState.Up && activeIncident) {
        activeIncident.recoveredAt = checkedAt; activeIncident.resolvedAt = checkedAt; activeIncident.state = IncidentState.Resolved;
        await manager.save(activeIncident);
        await manager.save(NotificationDelivery, manager.create(NotificationDelivery, { channelId: await this.defaultChannel(manager, monitor), eventType: 'recovery', payload: { monitorId: monitor.id, monitorName: monitor.name, incidentId: activeIncident.id }, status: 'pending' }));
      }
    });
  }

  private async defaultChannel(manager: import('typeorm').EntityManager, monitor: Monitor): Promise<string> {
    const project = await manager.findOneByOrFail(Project, { id: monitor.projectId });
    let channel = await manager.findOne(NotificationChannel, { where: { organizationId: project.organizationId, type: 'in_app', name: 'Default in-app' } });
    if (!channel) channel = await manager.save(NotificationChannel, manager.create(NotificationChannel, { organizationId: project.organizationId, name: 'Default in-app', type: 'in_app', config: {}, enabled: true }));
    return channel.id;
  }

  private safeError(error: Error): string {
    return (error.message || 'The monitoring check failed.').replace(/https?:\/\/\S+/g, '[target]').slice(0, 600);
  }
}

function MoreThanDate(date: Date) { return require('typeorm').MoreThan(date); }
