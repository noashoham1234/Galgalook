# apps/api – GalgaLook API (placeholder)

This folder is intentionally empty in Phase 1.

In **Phase 2** it will contain the NestJS backend:

- PostgreSQL + Prisma (schema, migrations, safe fictional seed data)
- Authentication and server-enforced role-based authorization
- Versioned HTTPS API (`/api/v1/...`) implementing the same operations as
  `apps/web/src/api/types.ts` (`GalgalookApi`)
- Validation using the shared Zod schemas from `packages/shared`
- Audit logs

The web app will switch from demo data to this API by setting
`VITE_DATA_SOURCE=http` and `VITE_API_BASE_URL`.
