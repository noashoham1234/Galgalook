# apps/api – GalgaLook API

NestJS 12 (ESM) + Prisma 7 + PostgreSQL 18 (Docker). Status: **Phase 2a** – infrastructure only
(health endpoint, database connection). Tables come in 2b, auth in 2c.

## How it runs
- Source is TypeScript with `.ts` import extensions. `tsc` (`tsconfig.build.json`) compiles `src/` to `dist/`
  (rewriting `.ts` → `.js`) and emits the decorator metadata NestJS dependency injection needs.
- `npm run dev` = initial build, then `tsc --watch` (incremental; build info in `apps/api/.tsbuildinfo`, outside `dist`) + `node --watch-path=dist --watch-path=../../packages/shared/src dist/main.js`. Only compiled API code and shared source trigger a restart – never `node_modules`.
- `@galgalook/shared` is imported as TS source; Node ≥ 22.18 strips its types at runtime.
- Tests: Vitest with `unplugin-swc` (decorator metadata). `*.test.ts` next to the code.
- Configuration: repo-root `.env` (from `npm run setup:env`), validated by `src/config/env.ts`.
- Prisma: `prisma.config.ts` + `prisma/schema.prisma`; client generated into `src/generated/prisma`
  (git-ignored, re-generated on `npm install` and `npm run build`). Connection via `@prisma/adapter-pg`.

## Endpoints
All under `/api/v1`.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | public | `{"status":"ok","database":"ok"}`, or HTTP 503 when the database is unreachable |

## Databases (Docker)
- `galgalook` – development data.
- `galgalook_test` – automated tests only (`DATABASE_URL_TEST`); created by `docker/postgres/init` on first start.
