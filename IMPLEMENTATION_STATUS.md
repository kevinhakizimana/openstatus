# OpenStatus alpha status

Built: NestJS API and PostgreSQL schema; account registration/login; organization/project/monitor APIs; HTTPS/HTTP/TCP/DNS/TLS checks; persisted checks and analytics; incidents; status-page APIs; scheduled maintenance suppression and public announcements; Argon2id organization API keys with scopes, expiry and revocation; encrypted monitor credentials; responsive TypeScript/Vite dashboard. The dashboard is not yet React as requested.

Verification: `api/npm run build`, `api/npm test` (19 unit tests), and `web/npm run build` pass.

Outstanding: React conversion; notification delivery; invitation email; rate limits; complete maintenance, incident/status-page/organization UI; and database-backed end-to-end tests. No PostgreSQL or Docker runtime was available, so the migration and database workflows have not been exercised. This is a pre-release, not a production deployment.
