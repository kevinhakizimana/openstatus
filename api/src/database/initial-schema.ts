import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1734912000000 implements MigrationInterface {
  name = 'InitialSchema1734912000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE organization_role AS ENUM ('owner','administrator','viewer');
      CREATE TYPE monitor_type AS ENUM ('http','https','tcp','dns','ssl');
      CREATE TYPE monitor_method AS ENUM ('GET','HEAD','POST','PUT');
      CREATE TYPE check_state AS ENUM ('up','down','maintenance');
      CREATE TYPE incident_state AS ENUM ('investigating','identified','monitoring','resolved');
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name varchar(120) NOT NULL,
        email varchar(255) NOT NULL UNIQUE, password_hash varchar(255) NOT NULL,
        platform_admin boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE organizations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name varchar(140) NOT NULL,
        slug varchar(160) NOT NULL UNIQUE, logo_url varchar(2048), brand_color varchar(7) NOT NULL DEFAULT '#18251f', created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE memberships (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        user_id uuid REFERENCES users(id) ON DELETE CASCADE, role organization_role NOT NULL DEFAULT 'viewer', invited_email varchar(180),
        invitation_hash varchar(64), invitation_expires_at timestamptz, accepted_at timestamptz,
        CONSTRAINT memberships_org_user_unique UNIQUE(organization_id,user_id)
      );
      CREATE TABLE projects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL, slug varchar(140) NOT NULL, description text, archived boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT projects_org_slug_unique UNIQUE(organization_id,slug)
      );
      CREATE TABLE monitors (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL, description text, type monitor_type NOT NULL, target text NOT NULL,
        method monitor_method NOT NULL DEFAULT 'GET', headers jsonb NOT NULL DEFAULT '{}', request_body text,
        expected_status smallint NOT NULL DEFAULT 200 CHECK(expected_status BETWEEN 100 AND 599), expected_content varchar(500), credential_ciphertext text,
        interval_seconds integer NOT NULL DEFAULT 60 CHECK(interval_seconds BETWEEN 15 AND 86400), timeout_seconds integer NOT NULL DEFAULT 10 CHECK(timeout_seconds BETWEEN 1 AND 60),
        failure_threshold smallint NOT NULL DEFAULT 2 CHECK(failure_threshold BETWEEN 1 AND 20), enabled boolean NOT NULL DEFAULT true,
        next_check_at timestamptz NOT NULL DEFAULT now(), consecutive_failures integer NOT NULL DEFAULT 0, last_state check_state,
        last_checked_at timestamptz, maintenance_starts_at timestamptz, maintenance_ends_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX monitors_due_idx ON monitors(next_check_at) WHERE enabled=true;
      CREATE TABLE monitor_checks (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), monitor_id uuid NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
        state check_state NOT NULL, response_time_ms integer CHECK(response_time_ms IS NULL OR response_time_ms>=0), http_status smallint,
        error_code varchar(80), error_message text, checked_at timestamptz NOT NULL, finished_at timestamptz NOT NULL
      );
      CREATE INDEX monitor_checks_history_idx ON monitor_checks(monitor_id,checked_at DESC);
      CREATE TABLE incidents (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), monitor_id uuid NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
        title varchar(180) NOT NULL, description text, severity varchar(20) NOT NULL DEFAULT 'major', state incident_state NOT NULL DEFAULT 'investigating',
        started_at timestamptz NOT NULL, detected_at timestamptz NOT NULL, recovered_at timestamptz, resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX one_active_incident_per_monitor ON incidents(monitor_id) WHERE resolved_at IS NULL;
      CREATE TABLE incident_updates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), incident_id uuid NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
        author_id uuid REFERENCES users(id) ON DELETE SET NULL, state incident_state, message text NOT NULL, public_update boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE status_pages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        title varchar(120) NOT NULL, slug varchar(140) NOT NULL UNIQUE, logo_url varchar(2048), brand_color varchar(7) NOT NULL DEFAULT '#18251f',
        is_public boolean NOT NULL DEFAULT true, password_hash varchar(255), seo jsonb NOT NULL DEFAULT '{}'
      );
      CREATE TABLE status_page_monitors (status_page_id uuid NOT NULL REFERENCES status_pages(id) ON DELETE CASCADE, monitor_id uuid NOT NULL REFERENCES monitors(id) ON DELETE CASCADE, PRIMARY KEY(status_page_id,monitor_id));
      CREATE TABLE maintenance_windows (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        created_by uuid NOT NULL REFERENCES users(id), title varchar(180) NOT NULL, description text NOT NULL,
        starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at), public_announcement boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE maintenance_monitors (maintenance_id uuid NOT NULL REFERENCES maintenance_windows(id) ON DELETE CASCADE, monitor_id uuid NOT NULL REFERENCES monitors(id) ON DELETE CASCADE, PRIMARY KEY(maintenance_id,monitor_id));
      CREATE TABLE notification_channels (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL, type varchar(20) NOT NULL CHECK(type IN ('email','webhook','in_app')), config jsonb NOT NULL DEFAULT '{}',
        enabled boolean NOT NULL DEFAULT true, event_types text[] NOT NULL DEFAULT ARRAY['outage','recovery','incident_update','maintenance','ssl_expiry']::text[]
      );
      CREATE TABLE notification_deliveries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), channel_id uuid NOT NULL REFERENCES notification_channels(id) ON DELETE CASCADE,
        event_type varchar(40) NOT NULL, payload jsonb NOT NULL, status varchar(20) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sent','failed')),
        attempts integer NOT NULL DEFAULT 0, last_error text, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE api_keys (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        created_by uuid NOT NULL REFERENCES users(id), name varchar(120) NOT NULL DEFAULT 'API key', prefix varchar(32) NOT NULL, secret_hash varchar(255) NOT NULL,
        scopes text[] NOT NULL, expires_at timestamptz, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
        actor_id uuid REFERENCES users(id) ON DELETE SET NULL, action varchar(80) NOT NULL, entity_type varchar(80) NOT NULL,
        entity_id uuid, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_logs_org_created_idx ON audit_logs(organization_id,created_at DESC);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS audit_logs, api_keys, notification_deliveries, notification_channels, maintenance_monitors, maintenance_windows, status_page_monitors, status_pages, incident_updates, incidents, monitor_checks, monitors, projects, memberships, organizations, users CASCADE; DROP TYPE IF EXISTS incident_state, check_state, monitor_method, monitor_type, organization_role;`);
  }
}
