# OpenStatus

Open source uptime monitoring, incident tracking, and public status pages. Built by Kevin Hakizimana as part of Kevin’s Open Source Lab.

## Current state

The first implementation includes a responsive web dashboard and a NestJS API scaffold. The API includes account and organization setup, project and monitor CRUD, scheduled HTTP/HTTPS/TCP/DNS/TLS checks, persisted check history, incident creation and recovery, scheduled maintenance windows, encrypted monitor headers, public/private status pages, and organization-scoped API keys with scopes and revocation. See [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md) for its current limits, and the parent portfolio README for the source prompt gaps.

This is an early release. Notification delivery integrations, maintenance window management, API-key management, invitations by email, and production deployment automation remain to be completed. Demo values in the dashboard are illustrative until the API has been configured and an authenticated session is connected.

## Requirements

- Node.js 22.12 or later
- PostgreSQL 15 or later
- npm

## Run locally

1. Create a PostgreSQL database and user for OpenStatus.
2. Copy `api/.env.example` to `api/.env` and set `DATABASE_URL`, a long random `JWT_SECRET`, a 32-byte base64 `DATA_ENCRYPTION_KEY`, and the exact web origin.
3. Install and start the API:

   ```sh
   cd api
   npm install
   npm run start:dev
   ```

   Migrations run on API startup. Swagger docs are available at `http://localhost:3000/api/docs`.
4. Start the dashboard in another terminal:

   ```sh
   cd web
   npm install
   npm run dev
   ```

   Set `VITE_API_URL` to the API `/api/v1` URL if it is not `http://localhost:3000/api/v1`.

## Security notes

Monitor targets are checked before a connection and private/reserved IP ranges are blocked by default to reduce SSRF risk. Use only targets you are authorized to monitor. Set `MONITOR_ALLOW_PRIVATE_NETWORKS=true` only for a controlled deployment that needs private targets. Sensitive monitor headers are encrypted with AES-256-GCM; keep the encryption key stable and backed up because rotating it without a migration makes existing secrets unreadable. Put the API behind TLS and configure a restrictive `WEB_ORIGIN` in production.

## License

MIT. See [`LICENSE`](LICENSE).
