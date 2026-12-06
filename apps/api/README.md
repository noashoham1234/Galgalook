# apps/api – GalgaLook API

NestJS 12 (ESM) + Prisma 7 + PostgreSQL 18 (Docker). Status: **Phase 2 complete** – login, roles,
user management, chairs, patients, departments and storage rooms, audit log.

## How it runs
- Source is TypeScript with `.ts` import extensions. `tsc` (`tsconfig.build.json`) compiles `src/` to `dist/`
  (rewriting `.ts` → `.js`) and emits the decorator metadata NestJS dependency injection needs.
- `npm run dev` = initial build, then `tsc --watch` (incremental; build info in `apps/api/.tsbuildinfo`, outside `dist`) + `node --watch-path=dist --watch-path=../../packages/shared/src dist/main.js`. Only compiled API code and shared source trigger a restart – never `node_modules`.
- `@galgalook/shared` is imported as TS source; Node ≥ 22.18 strips its types at runtime.
- Scripts (`scripts/*.ts`: seed, first admin, e2e setup, setup-env) run directly with Node and may import only decorator-free files from `src/`.
- Tests: Vitest with `unplugin-swc` (decorator metadata). `*.test.ts` = unit tests (`npm run test`); `*.db.test.ts` = tests on the `galgalook_test` database (`npm run test:db`, needs Docker).
- Configuration: repo-root `.env` (from `npm run setup:env`), validated by `src/config/env.ts`.
- Prisma: `prisma.config.ts` + `prisma/schema.prisma`; client generated into `src/generated/prisma`
  (git-ignored, re-generated on `npm install` and `npm run build`). Connection via `@prisma/adapter-pg`.
- Every request (except `public`) needs `Authorization: Bearer <access token>` and the header `x-galgalook-client: web|native`. Permissions are checked on the server (`@RequirePermission`); refusals answer 403 with a Hebrew message. Validation errors answer 400 `{message, errors: [{path, message}]}` with the same Hebrew messages as the forms.

## Endpoints
All under `/api/v1`. "Login" = any logged-in role.

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/health` | public | `{"status":"ok","database":"ok"}`, or 503 when the database is unreachable |
| GET | `/auth/settings` | public | session lengths and demo mode |
| POST | `/auth/login` | public | `{username, password, rememberMe}` → access token (+ refresh cookie / body for native) |
| POST | `/auth/refresh` · `/auth/logout` | public | rotate the refresh token · end this session |
| POST | `/auth/logout-all` | login | end every session of the caller ("יציאה מכל המכשירים") |
| GET | `/auth/me` | login | the caller |
| POST | `/auth/change-password` | login | `{currentPassword, newPassword, confirmPassword}` |
| GET | `/catalogs` · `/dashboard` | login | models, sizes, accessories, departments, locations · dashboard counts |
| GET | `/wheelchairs` | login | list; query string as in the web URL: `q, status, model, size, location, sort, dir, page, pageSize` |
| GET | `/wheelchairs/:id` | login | chair page data (derived status and location, history) |
| POST · PUT/PATCH | `/wheelchairs` · `/wheelchairs/:id` | chairs.edit | add · save the edit form |
| POST | `/wheelchairs/:id/retire` | chairs.retire | `{reason}`; not while assigned |
| POST | `/wheelchairs/qr-labels` | labels.print | `{ids}` (1–500) → `[{id, assetCode, qrToken}]` in chair-code order; unknown ids skipped |
| GET · PUT | `/settings/institution` | login · settings.edit | "הגדרות מוסד": name, logo / background (data URLs; PNG/JPG checked by signature; logo ≤ 1 MB, background ≤ 3 MB; missing = keep, null = remove), strip + department colors; audit `settings.updated` (no image bytes) |
| GET · POST · PATCH | `/accessories` · `/accessories/:id` | login · accessories.manage | accessories catalog with chair counts; add / rename / (de)activate; unique names (409); audit `accessory.created/updated` |
| PATCH | `/patients/:id/names` | patients.edit | completes a name in the other language (only the parts sent; each part must stay present in one language) |
| POST | `/auth/forgot-password` | public | `{fullName}` → always the same message; notifies user managers (bell), at most once per name per 10 min |
| GET · POST | `/notifications` · `/notifications/:id/read` · `/notifications/read-all` | login | own notifications (bell) |
| POST | `/patients/name-labels` | labels.print | `{ids}` → `[{id, displayName, departmentName, englishName, accessories}]` (by department, then name) |
| GET | `/wheelchairs/by-qr/:token` | login | scanned label → `{id}` only; unknown token → 404 (Hebrew) |
| POST | `/wheelchairs/:id/rotate-qr` | qr.rotate | new token `{qrToken}`; the old label stops working; audit `wheelchair.qr_rotated` (no tokens logged) |
| GET | `/patients` · `/patients/:id` | login | list (`q, department, status`) · one patient with chair history |
| POST · PUT | `/patients` · `/patients/:id` | patients.edit | add · save (a department change moves the chair along) |
| POST | `/assignments` | assignments.manage | `{wheelchairId, patientId, note?}` – an available chair to a patient in the institution without a chair |
| POST | `/wheelchairs/:id/return` | assignments.manage | `{storageLocationId, condition: ready or in_repair, note?}` – ends the assignment |
| POST | `/patients/:id/replace-chair` | assignments.manage | `{wheelchairId, storageLocationId, condition, note?}` – old chair returned + new chair assigned in one step |
| POST | `/assignments/transfer` | assignments.manage | `{wheelchairId, toPatientId, storageLocationId?, condition?, note?}` – an assigned chair to another patient (the old chair of the target, if any, back to storage) |
| POST | `/wheelchairs/:id/repairs` · `/wheelchairs/:id/repairs/close` | chairs.edit | `{note?}` → `{repairId}` – "שליחה לתיקון" / "חזר מתיקון" (no photos since 4R-d) |
| POST | `/wheelchairs/:id/repairs/:repairId/undo` | chairs.edit | "ביטול" right after "שליחה לתיקון": same person, ≤ 120 s, still open → cancelled (kept, hidden from history), chair ready |
| GET | `/repairs` · `/repair-photos/:id` | login | open repairs ("תחזוקה") · one photo as `{dataUrl}` |
| GET · POST | `/chair-requests` (`?status=all&patientId`) | login · requests.create | the waiting list (a physiotherapist sees only their own) · new request (one active per patient) |
| POST | `/chair-requests/:id/status` | requests.create (+ requests.manage for הוזמן / התקבל) | `{status: ordered / received / cancelled, orderId?}` – the requester may only cancel; `orderId` (with ordered only) links the request to an active order |
| GET · POST | `/suppliers` | orders.manage | suppliers (with open / total order counts) · add `{name, contactName?, phone?}` (unique name, case-insensitive) |
| PATCH | `/suppliers/:id` | orders.manage | edit details or `{active}` (never deleted) |
| GET · POST | `/orders` (`?status=active`) | orders.manage | orders newest first (status derived) · new order `{supplierId, orderedOn, note, lines[]}` |
| GET | `/orders/last-prices?supplierId=` | orders.prices | the last price per model + size at that supplier (newest not-cancelled order) |
| GET · PUT | `/orders/:id` | orders.manage | one order with lines and linked requests · replace details + lines (matched by id; not when cancelled / fully received). POST / PUT answer `OrderSaveResult` (`requestsLinked`, `requestsReleased`): saving links open requests of the same model + size up to the quantity |
| POST | `/orders/:id/cancel` | orders.manage | `{reason?}` – only while open / partly received |
| POST | `/receipt-scans` | orders.manage | `{file: data URL (JPEG / PNG / PDF)}` → a suggestion (supplier, date, lines with catalog ids); nothing is saved; 503 when no reader is configured (`ANTHROPIC_API_KEY`), 502 when reading failed |
| GET | `/purchase-documents/:id` | orders.manage | a receipt file kept with an order / receiving → `{dataUrl}` |
| POST | `/wheelchair-imports` | orders.manage | chairs from a CSV (rows matched in the browser, `{fileName, rows[{line, modelId, seatSizeId, storageLocationId, manufacturer?, serialNumber?, acquisitionDate?, notes?}]}`, ≤ 500); 409 `repeat_file` / `duplicate_serial` unless `allowRepeatFile` / `allowDuplicateSerials` |
| GET · POST | `/stocktakes` | stocktake.count · stocktake.manage | the open stocktakes then the history (with summaries) · open one `{locationId (null = whole institution), note}` – one open per place |
| GET | `/stocktakes/:id` | stocktake.count | the stocktake with every row and its result |
| POST | `/stocktakes/:id/count` · `/uncount` · `/close` | stocktake.count · stocktake.count · stocktake.manage | count `{scannedText or code or wheelchairId, locationId?}` → `{item, repeat, summary}` · untick an expected chair · close `{note}` (summary audited; nothing changes a chair) |
| GET | `/receipts`, `/receipts/:id` | orders.manage | receivings (newest 100) with their chairs |
| POST | `/receipts` | orders.manage | receive chairs: `{source: 'order', orderId, lines[{orderLineId, quantity, serialNumbers?}]}` or `{source: 'donation' / 'other', modelId, seatSizeId, quantity, manufacturer?, serialNumbers?}` + `idempotencyKey, storageLocationId, receivedOn, note`; 409 `over_received` / `duplicate_serial` unless `allowOverReceive` / `allowDuplicateSerials`; the same key returns the first receiving |
| GET | `/patients/:id/active-request` | assignments.manage | the patient's active request (model + size) for the chair picker |
| GET | `/places` | login | departments and storage rooms with counts |
| POST · PATCH | `/places/departments`, `/places/storage` (`/:id`) | catalogs.edit | add · rename / (de)activate |
| GET | `/users` · `/users/audit` | users.manage | users · user-changes log |
| POST · PATCH | `/users` · `/users/:id` | users.manage | add (temporary password) · name / role |
| POST | `/users/:id/deactivate` · `reactivate` · `reset-password` · `revoke-sessions` | users.manage | |

Permissions (shared `PERMISSIONS`): physiotherapist – chairs.edit, patients.edit, catalogs.edit, labels, requests; physio manager – everything; management – users.manage and reports only (everything else read-only).

## Databases (Docker)
- `galgalook` – development data.
- `galgalook_test` – automated tests only (`DATABASE_URL_TEST`); created by `docker/postgres/init` on first start.
