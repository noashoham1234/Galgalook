# CLAUDE.md – GalgaLook (גלגלוק)

Guidance for Claude Code sessions in this repository. Full product spec: [WheelCare_Claude_Code_Prompt.md](WheelCare_Claude_Code_Prompt.md) (the app was renamed from "WheelCare" to **GalgaLook / גלגלוק**).

## Product name
- Hebrew name: **גלגלוק** (used in the UI, page title, PWA manifest, and future QR labels).
- English name: **GalgaLook** (capital G and L) in code identifiers, docs and English text. Technical package names stay lowercase: `@galgalook/*`.
- Do not use "WheelCare" in new code or UI.

## Working agreement (must follow)
1. **Plan before code.** At the start of every phase, present the plan and stop until the user explicitly approves.
2. Ask only questions that block safe implementation; otherwise document assumptions and proceed.
3. Small, testable phases. Never implement future phases early.
4. The user is a beginner: explain each step simply, **in Hebrew**, with exact commands for the VS Code terminal (PowerShell) and what to expect.
5. Run `npm run check` (lint + typecheck + unit tests) and, when UI changed, `npm run test:e2e`. Fix failures before reporting.
6. **Never** use real patient information. Never commit secrets. **No git commit or push without explicit user approval.** At the end of a phase, suggest a commit and wait.
7. All end-user text: natural Hebrew, RTL. Code and technical docs: English.
8. Keep this file updated (architecture, conventions, phase status).

### Phase 2 delivery rules (user, 2026-11-24 – override rules 1 and 6 for Phase 2 sub-phases)
- Run sub-phases back to back: **2b → 2c**, stop for review after **2c**; then **2d**, stop; after approval **2e → 2f → 2g** in a row, stop after **2g**.
- End of every sub-phase: `npm run check` and `npm run test:e2e`. If all pass → commit on `main` and push to GitHub **without asking**. If a failure cannot be fixed → stop and tell the user.
- A decision that changes what users see or the data structure and is **not defined in the spec** → stop and ask. Technical decisions → decide and record here (see "Technical decisions").
- Never delete data, never overwrite `.env` (only append missing keys via `setup:env`), never rewrite Git history (no force push).
- At every stop: short Hebrew summary + a checklist of at most 5 steps.

## Architecture
- One web app (React) served by one backend (NestJS, from Phase 2). Phones install it as a **PWA**. A future store app (Phase 7, only on request) will wrap the same frontend with Capacitor.
- npm-workspaces monorepo:
  - `apps/web` – React + TypeScript + Vite + Tailwind CSS v4, React Router v7 (data router, lazy pages), TanStack Query, React Hook Form + Zod, Recharts, lucide-react icons, vite-plugin-pwa.
  - `apps/api` – NestJS 12 (ESM) + Prisma 7 (`prisma-client` generator, `@prisma/adapter-pg`) + PostgreSQL 18. Built with `tsc` (decorator metadata; `.ts` import extensions rewritten to `.js`), tests with Vitest + `unplugin-swc`. All routes under `/api/v1` (`API_PREFIX`). Config from the repo-root `.env`, validated in `src/config/env.ts`. Generated Prisma client in `src/generated/prisma` (git-ignored). See `apps/api/README.md`.
  - Local PostgreSQL runs in Docker (`docker-compose.yml`, bound to 127.0.0.1). Databases: `galgalook` (dev) and `galgalook_test` (tests, `DATABASE_URL_TEST`).
  - Env files: root `.env` (DB + API, from `.env.example` via `npm run setup:env`: `__RANDOM__` → random secret, `${NAME}` → reference; never overwrites). Web overrides: `apps/web/.env.example` → `apps/web/.env.local`. Node ≥ 22.18 (runs TS scripts/shared source via type stripping).
  - `packages/shared` – domain types, Zod schemas (Hebrew error messages), pure business rules (status derivation, age, asset codes). Exported as TS source; no build step.
- **Data access**: screens use hooks in `apps/web/src/api/hooks.ts`, which call the `GalgaLookApi` interface (`api/types.ts`). Default implementation (2e): `api/httpApi.ts` → the NestJS API as the logged-in user (`authedRequest`). `VITE_DATA_SOURCE=mock` switches to `api/mockApi.ts` (in-memory demo, resets on refresh; also used by unit tests). Response shapes live in `packages/shared/src/views.ts`; the chair-list query string format in `packages/shared/src/wheelchair-query.ts` (page URL = API query).
- **API address**: the web app calls `/api/v1` on its own origin (`config.apiBaseUrl` default); the Vite dev server proxies `/api` to the API on `127.0.0.1:3000` (API binds to `API_HOST`, default 127.0.0.1). One address for desktop and phone, same-site cookies for Phase 2c. A native shell (Phase 7) sets an absolute `VITE_API_BASE_URL`.
- **Device adapters** (`apps/web/src/adapters/`): QR scanner and file output/print interfaces, so native implementations can replace browser ones later.
- **PWA**: app-shell caching only (`workbox.runtimeCaching: []`). Never cache API/patient data. Offline → Hebrew banner (`OfflineBanner`). New SW version → user prompt (`PwaUpdatePrompt`).

## Domain rules (enforce everywhere)
- Wheelchair: immutable UUID `id` + unique human code `WC-000123` (`formatAssetCode`; field `assetCode`). In the UI it is always called **"קוד כיסא"** (never "קוד נכס"). QR token (Phase 3) is separate from the primary key.
- **Statuses (final, only these four)**: available `זמין`, assigned `משויך`, in repair `בתיקון`, retired `הוצא משימוש`. There is **no** "pending inspection" status.
- **Status is derived, never stored**: `deriveWheelchairStatus(lifecycle, condition, hasActiveAssignment)` → retired > in_repair > assigned > available. Conditions: `ready` | `in_repair`. New chairs default to `ready`.
- **Repair does not end an assignment.** An assigned chair can go to "בתיקון" and back to "תקין" without touching the assignment. It then shows status `in_repair` but still has its patient, is not assignable to anyone else (`isAssignable`), and still counts for its patient's department.
- **"Operational" chairs** (`OPERATIONAL_STATUSES`) = available + assigned (assigned = assigned AND ready). The dashboard headline "סה״כ כיסאות תקינים" counts only these. The "בתיקון" card counts every in-repair chair and shows "מתוכם X משויכים למטופלים" (`inRepairAssigned`).
- **Locations (only two kinds)**: the 10 departments – אודם, אחלמה, לשם, ברקת, יהלום, תרשיש, ספיר, ענבר, טופז, שוהם – each of which is also a location (`type: 'department'`, linked by `departmentId`), and exactly 3 storage rooms (`type: 'storage'`): מחסן פיזיותרפיה, מחסן מבואה, מחסן קומת כניסה. There is no maintenance room / therapy room location.
- **Location is derived from the assignment, never stored separately** (`deriveChairLocationId`): assigned (also while in repair) → the patient's department; not assigned → the chair's `storageLocationId`; retired → none. `storageLocationId` is null while assigned, so it can never contradict the assignment. There is **no** "last reported location" concept. The storage room is chosen when a chair is added and when it is returned; an unassigned chair may be moved between storage rooms in the edit form.
- **Movement history** (`LocationEvent`) is still recorded: received → storage (קליטה למלאי), assignment → patient's department (שיוך למטופל/ת), return → chosen storage (החזרה למחסן), storage → storage (העברה בין מחסנים).
- **Return flow (Phase 4)**: ending an assignment = choose the storage room + one question: "הכיסא תקין" (→ ready → available) or "צריך תיקון" (→ in repair, in that storage room).
- **Model ("דגם")** is a single catalog field (category and model were merged): ריקליינר, כס״ג רגיל, TIS, כורסא גריאטרית מרופדת, כורסא דיאיזה, כיסא ממונע. Catalog table with `sortOrder`, extendable without code changes. Manufacturer is an optional free-text field **on the chair**.
- **Seat size ("מידה")** is one choice from a closed, extendable catalog (`SeatSize`: `widthCm`, `depthCm`): 40X40, 45X40, 45X45, 51X40, 55X40. Shown as "45X40" (`formatSeatSize`), ordered by width then depth (`compareSeatSizes`) in filters and sorting. No free-typed width/depth.
- **Required chair fields**: model, seat size, condition, and the storage room for an unassigned chair (`wheelchairFormSchema`; assigned chairs use `assignedWheelchairFormSchema`). Optional: manufacturer, serial number, acquisition date, footrest, armrest, accessories, notes (empty → null, shown as "לא הוזן").
- **Age is computed** from the optional `acquisitionDate` (`ageInYears`), never stored.
- **Chair title** (list + chair page, `lib/chairTitle.ts`): assigned+ready "WC-000005 – patient – department"; assigned+in repair "WC-000005 – patient – בתיקון"; unassigned+available "WC-000005 – פנוי – storage"; unassigned+in repair "WC-000005 – בתיקון – storage"; retired "WC-000005 – הוצא משימוש".
- At most one active assignment per chair. Retirement is never a hard delete.
- Patient data: minimal (internal ID, **first name + last name** in two fields, department, active). No medical details. Visible only to logged-in users (server-enforced). A patient's name is always displayed as **"שם משפחה שם פרטי"** (last name first) – use `formatPatientName` (shared); `displayName` in API shapes is that formatted string.
- **Moving a patient between departments** (2f): the assigned chair moves with the patient automatically (location is derived); record a chair movement event (department → department) and an audit entry. Physiotherapist + physio manager may add/edit/move patients; management is view-only.

## Roles and permissions (final, Phase 2)
Three roles, one per user. They replace the draft list in early spec versions (Administrator, Storekeeper, Department Viewer, …). Full matrix: spec → "Users and permissions".
- **`physiotherapist`** (פיזיותרפיסט/ית): views every screen except reports, including patient names. Can add/edit chairs, assign and return, move chairs to "בתיקון" and back to "תקין", print QR and name labels, add/edit/move patients, create chair requests. **Cannot** retire a chair, view reports, manage chair requests, or manage users.
- **`physio_manager`** (מנהל/ת פיזיותרפיה): everything, including retiring chairs, reports, user and permission management, QR token rotation, and handling all chair requests (הוזמן / סופק / בוטל).
- **`management`** (הנהלה): **read-only** on everything (chairs, departments, assignments incl. patient names, dashboard, quantities, reports). No change to chairs, assignments or inventory. The **only** allowed action is user and permission management.
- No technician or storekeeper role: physiotherapists do the repairs and update repair status themselves.
- **Enforced on the server** (every endpoint), not only in the UI. In the UI, a forbidden action is hidden or shown disabled with a short Hebrew explanation.
- **Audit log**: every user/permission change records who, which user, what changed (before/after) and when. Other data changes are audited too.
- **Sessions of others**: user management has "ניתוק מכל המכשירים" per user (revokes all their sessions); every user has "יציאה מכל המכשירים" in the top-bar menu. Both are audited (2d).
- **Bootstrap**: the first user is a `physio_manager` (one-time setup/seed, no hard-coded password in Git), who then adds the other users.

## Conventions
- RTL: use logical Tailwind utilities (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `border-s`), never `ml/mr/left/right` for layout. Wrap codes/numbers/dates in `.ltr-nums`.
- Hebrew enum labels live in `apps/web/src/i18n/he.ts`. Sort options are phrased per field ("מהקטן לגדול", "מהחדש לישן"), never "עולה/יורד" (`sortOptions`).
- Catalog names are Hebrew only – no English in parentheses (a model name may itself be "TIS").
- **Chair search**: a number alone ("5", "0005", "WC-5", "wc5") lists every chair whose number contains those digits, ignoring leading zeros (5 → WC-000005, 15, 25, 50…; `parseChairCodeQuery` + `chairCodeContainsNumber`). The exact match (WC-000005) is always first; the rest follow the selected sort. Other text (model, manufacturer, serial number) is a substring search. The Phase 2 API must implement the same rule.
- **Wheelchair list layout**: one row layout on desktop and phone – the large chair title, and below it only model · size · status · location. Manufacturer, age/purchase date, rests, accessories and serial number are shown only on the chair page. Search, 4 status toggles and sort (קוד כיסא, מידה) are always visible; behind "סינון מתקדם": model (select), size (toggle buttons, multi-select), location (one select: 10 departments + 3 storage rooms; a department = chairs of its patients, a storage room = unassigned chairs kept there). Every active filter is a removable tag (`lib/activeFilters.ts`) with "ניקוי הכול".
- **Multi-select** in the list: checkbox per chair, "בחר הכול בעמוד", sticky bar "נבחרו X כיסאות" + "הדפסת מדבקות QR". Selection survives paging/filtering, resets on leaving the screen. Phase 1 shows a "Phase 3" toast; Phase 3 must pass the selected ids to the print screen.
- Dates: `formatDate` → `DD/MM/YYYY`, time zone Asia/Jerusalem (`lib/format.ts`).
- Every data view handles loading / empty / error states (`components/States.tsx`); success via toast (`useToast`); irreversible actions via `ConfirmDialog`.
- Accessibility: labels on every control (`Field` component), visible focus, skip link, keyboard-operable dialogs, status shown with text + color, charts have an sr-only table.
- Brand colors: navy (`navy-900` = `#1b3354`) + Tailwind `teal`. Background `#f8fafc`.
- Demo data (`apps/web/src/mocks/data.ts`): department, storage-room, model and seat-size names are the institution's real catalog values (not personal data); patients (last name "הדגמה", first name "מטופל/ת NN" → shown "הדגמה מטופל/ת 07") and manufacturers ("יצרן הדגמה") are fictional. Screens with mock data show the "נתוני הדגמה" badge.
- Icon: replace `apps/web/public/icons/favicon.svg`, then run `npm run icons` to regenerate PNGs.

## Commands (run from repo root, PowerShell)
| Command | What it does |
|---|---|
| `npm install` | install dependencies |
| `npm run setup:env` | create/complete the root `.env` with random secrets (safe to re-run) |
| `npm run setup:first-admin` | create the first user (physio manager); only when there are no users |
| `npm run db:up` / `npm run db:stop` | start (and wait for) / stop PostgreSQL in Docker |
| `npm run db:migrate` | apply pending migrations to the dev DB (`prisma migrate deploy`; never deletes data) |
| `npm run db:seed` | add missing catalogs + (dev, empty DB only) fictional demo data; safe to re-run |
| `npm run db:studio` | Prisma Studio (view tables in the browser) |
| `npm run dev` | web (http://localhost:5173) + API (http://localhost:3000/api/v1) together; `dev:web` / `dev:api` for one |
| `npm run dev:phone` | like `dev`, but the web server is opened to the local network (`vite --host`) and prints the Wi-Fi address for a phone (`apps/web/scripts/lanAddress.ts`) |
| `npm run build:api` | compile the API to `apps/api/dist` |
| `npm run check` | lint + typecheck + unit tests + DB tests (`test:db`, needs Docker) |
| `npm run test:e2e` | Playwright tests (desktop + phone): builds, serves on 4173 + a test API on 3101 (test DB); needs Docker |
| `npm run build` / `npm run preview` | production build / serve the build (PWA works here) |
| `npm run icons` | regenerate PWA icons from the SVG |

## Technical decisions (Phase 2)
- **Database**: PostgreSQL 18 (Docker). Prisma 7 with `prisma-client` generator (TS output in `apps/api/src/generated/prisma`, git-ignored) and `@prisma/adapter-pg`. All primary keys UUID v7 (`@db.Uuid`); snake_case tables/columns; `created_at`/`updated_at` timestamptz.
- **Never delete**: every foreign key is `ON DELETE RESTRICT`; retirement/deactivation are flags. Migrations are created with `npx prisma migrate dev --create-only` (from `apps/api`), reviewed, then applied. Never run `migrate reset` on the dev DB.
- **Rules in SQL** (hand-written at the end of the init migration): partial unique indexes – one active assignment per chair and per patient; CHECKs – assignment ends after start, department location ⇔ department_id, positive seat sizes, positive asset numbers, retired ⇒ retired_at.
- **Chair code**: only `asset_number` (autoincrement, unique) is stored; "WC-000123" is formatted with `formatAssetCode`. Number search = `asset_number::text LIKE '%digits%'`.
- **Location**: `wheelchairs.storage_location_id` is set only while the chair is unassigned (enforced by the API in transactions); the shown location is derived.
- **Catalogs**: real starting catalogs live in `packages/shared/src/catalogs.ts`; demo generator in `packages/shared/src/demo.ts` (`@galgalook/shared/demo`), shared by the web mock and the DB seed. Demo slug ids are mapped to DB ids by natural keys.
- **Seed** (`npm run db:seed` → `apps/api/scripts/seed.ts`): catalogs are upserted with `update: {}` (create missing, never change existing); demo data only when the `wheelchairs` table is empty and `NODE_ENV` ≠ production (or `--catalogs-only`).
- **Scripts run TS directly** with Node type stripping (`node scripts/x.ts`, Node ≥ 22.18), importing `src/` files that have no decorators. The API server itself is compiled by `tsc` (decorator metadata).
- **Tests**: `npm run test` = unit tests (no DB). `npm run test:db` = Vitest against `galgalook_test` (`apps/api/vitest.db.config.ts`): global setup runs `prisma migrate deploy` there; each file truncates tables via `clearTestDatabase`, which refuses any DB whose name does not end with `_test`. `npm run check` includes `test:db`, so **Docker must be running** for `check`.

## Authentication (Phase 2c)
- **Server** (`apps/api/src/auth`): global `AuthGuard` – every endpoint needs `Authorization: Bearer <access token>` unless `@Public()` (health, login, refresh, logout). The guard also loads the session + user from the DB on every request (logout, deactivation, expiry and role changes apply immediately; `request.auth` = `AuthContext`). Users with `must_change_password` may only call endpoints marked `@AllowPendingPasswordChange()` (me, change-password).
- Endpoints: `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`. Every request must send `x-galgalook-client: web|native` (also the CSRF defence for the cookie endpoints). Web: refresh token in cookie `galgalook_rt` (httpOnly, SameSite=Strict, Path=/api/v1/auth, Secure when `COOKIE_SECURE=true` – required in production). Native: refresh token in the JSON body.
- Refresh tokens rotate on every use; only SHA-256 hashes are stored (`refresh_tokens`). Re-use of an exchanged token within 30 s (parallel tabs) gets a new token; later re-use revokes the whole session (`auth.refresh_token_reuse`). Password change revokes the user's other sessions.
- **Session length** (server settings, not code): normal login → ends `SESSION_HOURS` (default 12) after login, never extended. "זכור אותי במכשיר הזה" (`rememberMe` in the login body, `sessions.remember`) → `REMEMBER_ME_DAYS` (default 14), and every refresh moves `expires_at` (and the cookie `Expires`) to now + that many days, so it stays alive while used. `GET /auth/settings` (public) returns `{sessionHours, rememberMeDays}` for the login-page hint. No inactivity logout.
- Lockout: 5 wrong passwords → `locked_until` = now + 5 min (`users.failed_login_count`). Plus an in-memory per-IP limit (`LOGIN_RATE_LIMIT`, default 30 / 5 min). Express `trust proxy` = loopback; the Vite proxy sends X-Forwarded-For (`xfwd`).
- Same message for unknown user and wrong password; a dummy argon2 verify keeps timing equal. Deactivated users get "המשתמש הושבת" only after a correct password.
- Usernames are normalized (`normalizeUsername`: NFC, trim, lower-case) everywhere; DB also has a unique index on `lower(username)`.
- **First user**: `npm run setup:first-admin` (`apps/api/scripts/first-admin.ts`) asks name, username and a hidden password; works only while the `users` table is empty (advisory lock + count in one transaction); audit `user.bootstrap`.
- **Web** (`apps/web/src/auth`): `session.ts` store (access token in memory only; `restoreSession()` from `main.tsx` calls `/auth/refresh` once; `authedRequest()` renews once on 401, otherwise state → anonymous/expired). Refresh calls are de-duplicated. `RequireAuth` wraps the app shell; `/login` and `/change-password` are outside it. `adapters/refreshTokenStore.ts` is the seam for native secure storage. `safeNextPath` only allows in-app redirects.
- **Server unavailable**: the Vite proxy (dev + preview) answers 503 + JSON `{message: "אין חיבור לשרת כרגע. נסו שוב בעוד כמה שניות."}` when the API is down/restarting; `rawRequest` maps network errors and 502/503/504 to `ApiError(status 0, NETWORK_ERROR_MESSAGE)`, which never logs the user out.
- **Account UI**: top bar (left corner, also on phones) = `HeaderUserMenu` – name + role button that opens a small disclosure menu (החלפת סיסמה, יציאה; Escape or an outside click closes it and focus returns). The side menu keeps `UserPanel` at the bottom. On phones/tablets (< lg) the logo + app name at the top right is a button that opens the full side menu (same dialog as "עוד"); the bottom navigation bar stays. The "נתוני הדגמה" badge is icon-only below `sm` (text kept for screen readers and as a tooltip).
- **Login fields**: username and password inputs are `dir="rtl"` and right-aligned (also for English text); the show-password eye sits inside the field on the left, with matching left padding. Passwords may contain any characters (Hebrew, English, digits, symbols); only the length is validated.
- **API dev watch**: `node --watch-path=dist --watch-path=../../packages/shared/src` (never `node_modules`); `tsc` is incremental with `apps/api/.tsbuildinfo` outside `dist`, so starting `npm run dev` does not restart the API.
- Scripts and files imported by scripts must stay decorator-free (`audit/write-audit.ts`, `auth/auth-user.ts`, `auth/first-admin.ts`, `auth/password.ts`).
- **Browser tests**: Playwright starts a second API on port 3101 against `galgalook_test` and the preview server proxies `/api` to it. Global setup migrates the test DB and runs `apps/api/scripts/e2e-setup.ts` (catalogs + users `e2e.admin`, `e2e.temp.desktop`, `e2e.temp.phone`; test-only password in `apps/web/e2e/env.ts`). Tests log in with `loginViaApi(page)`. Docker must be running.

## Roles and user management (Phase 2d)
- **Permissions**: `packages/shared/src/permissions.ts` – `PERMISSIONS` (permission → roles) and `can(role, permission)`. Server: `@RequirePermission('…')` on a controller or handler; `AuthGuard` checks it after login, using the role **from the database** (a role change applies at once) → 403 "אין לך הרשאה לבצע את הפעולה הזו.". UI: `useCan` / `useDeniedHint` (`auth/useCan.ts`); `GuardedLink` shows a disabled button + reason ("להנהלה הרשאת צפייה בלבד." / "פעולה זו מותרת רק למנהל/ת פיזיותרפיה."); `RequirePermission` wraps whole pages ("אין הרשאה"). Menu items may declare `permission` (reports, user management are hidden from physiotherapists). Every new endpoint must declare its permission (viewing endpoints need only a login).
- **Users API** (`apps/api/src/users`, permission `users.manage`): `GET /users?q&role&status`, `POST /users` (→ `{user, temporaryPassword}`), `PATCH /users/:id` (fullName, role), `POST /users/:id/deactivate | reactivate | reset-password | revoke-sessions`, `GET /users/audit?userId&before` (50 per page). Users are never deleted.
- **Rules** (server, inside one transaction with an advisory lock): no own role change, no self-deactivation, no admin reset of one's own password (use "החלפת סיסמה"); at least one **active** physio manager must remain (role change / deactivation → 409). Deactivation and password reset end all sessions; reset also clears the lock. Usernames unique (409 with a field error).
- **Temporary passwords**: generated server-side (`users/temporary-password.ts`, "k7mx-q9rt-a3fp", no look-alike characters), returned once, stored only as a hash, never written to the audit log; the user must change it at the next login.
- **Audit actions** shown in "יומן שינויים": user.bootstrap, user.created, user.updated (before/after), user.deactivated, user.reactivated, user.password_reset, user.sessions_revoked, auth.password_changed, auth.logout_all. Hebrew sentences: `apps/web/src/lib/userAudit.ts`.
- **UI**: `/admin/users` (`pages/admin`): tabs "משתמשים" / "יומן שינויים"; row actions in an `ActionMenu` (⋮; opens upward near the bottom); disabled actions show the reason; dialogs for add / edit / one-time temporary password (copy button) and confirmations for deactivate, reset, disconnect. Browser tests use users `e2e.physio`, `e2e.board`, `e2e.all.<project>`.

## Chairs API (Phase 2e)
- `apps/api/src/wheelchairs`: `WheelchairsService` + `wheelchair-views.ts` (decorator-free mapping: DB rows → `views.ts` shapes; status and location derived with the shared rules). Viewing needs a login; create/update need `chairs.edit`, retire `chairs.retire`.
- **List**: status filter = derived conditions (retired / in repair / assigned = ready + active assignment / available); location filter = department → active assignment of a patient in that department, storage → unassigned active chair with that `storage_location_id`; number search via raw SQL `asset_number::text LIKE` (+ exact serial number); the exact code match is fetched separately and put first on page 1 (later pages skip it). Invalid ids in filters → empty result, invalid chair id → 404 "הכיסא לא נמצא.".
- **Create**: `wheelchairFormSchema` (storage room required and must be an active storage location), location event "קליטה למלאי" with the actor, audit `wheelchair.created`. **Update**: schema chosen by the chair's state (assigned → `assignedWheelchairFormSchema`, storage always null); storage change on an unassigned chair → event "העברה בין מחסנים"; audit `wheelchair.updated` with only the changed fields (before/after). Accessories are replaced as a set.
- **Retire**: reason required (`retireWheelchairSchema`), refused for an assigned chair (`RETIRE_ASSIGNED_MESSAGE`, 409 – my decision: return it first, Phase 4) and for an already retired one; sets `retired_at`/`retirement_reason`; audit `wheelchair.retired`. Nothing is deleted.
- **Demo badge**: `DEMO_MODE` (default on unless `NODE_ENV=production`) is returned by `GET /auth/settings`; `useDemoMode()` shows the badge for the mock data source or a demo server, with the text "…שינויים נשמרים במסד הנתונים" for the database.
- Browser tests run on the test DB with the same 42 demo chairs (`e2e-setup.ts` runs `seedDemoData`). Desktop and phone run in parallel, so tests must not depend on the number a new chair gets.

## Patients and places (Phase 2f)
- **Migration** `20261125090000_patient_first_last_name` (hand-written): adds `first_name`/`last_name`, copies the old `display_name` (demo "מטופל/ת הדגמה 07" → "מטופל/ת 07" + "הדגמה"; otherwise first word = first name), then drops `display_name`. Index on (last_name, first_name). When Prisma refuses a change (required column / drop), write the SQL by hand and apply with `prisma migrate deploy`; check with `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` (must be empty).
- **Patients API** (`apps/api/src/patients`): `GET /patients?q&department&status` (default active; sorted by last name; each word of `q` must match first name, last name or internal ID – `patientSearchWhere`, also used by the chair-list text search), `GET /patients/:id` (with chair history), `POST /patients`, `PUT /patients/:id` (`patients.edit`). Internal ID unique (409 field error); department must be active. A department change of a patient with a chair → chair location event (department → department, `PATIENT_MOVE_REASON`, actor) + audit `patient.moved`; every change → audit `patient.updated` (changed fields only). Deactivating a patient does not touch their chair.
- **Places API**: `GET /places` (departments with active patients + assigned chairs; storage rooms with stored chairs; inactive ones included), `POST /places/departments | storage`, `PATCH /places/departments/:id | storage/:id` (`catalogs.edit`: physiotherapist + physio manager). Names unique across departments and storage rooms; a department and its location are created/renamed/(de)activated together. Deactivation refused while in use (active patients / stored chairs, 409). Never deleted; inactive places disappear from `/catalogs` (pickers) but stay in history. Audit `place.created` / `place.updated`.
- **Screens**: `/patients` (`pages/patients`: search, department and status filters, rows "שם משפחה שם פרטי" + ID · department · status · chair link; add/edit dialog explains when the chair moves with the patient) and `/locations` (`pages/locations`: departments and storage rooms with counts linking to the filtered chair list; add / rename / deactivate in an `ActionMenu`). Management sees both read-only (greyed add button with the reason).
- Browser tests move demo patients P-DEMO-019 (desktop) / P-DEMO-020 (phone) to ענבר – keep other tests independent of those departments.

## Phase status
- [x] **Phase 1 – Foundation & clickable UI** (frontend only, mock data). Review rounds applied (statuses, chair code wording, sort wording, smart search, simplified filters with tags, multi-select). Approved and committed.
- [x] Phase 2 – Database, auth/RBAC with the 3 final roles + user management + audit log, core inventory API (NestJS + Prisma + PostgreSQL). Done 2026-11-25; sub-phases:
  - [x] 2a – Infrastructure: Docker PostgreSQL, NestJS skeleton, Prisma connection, `/api/v1/health`, `setup:env`, combined `npm run dev`.
  - [x] Domain revision before 2b (approved): real departments + 3 storage rooms, location derived from assignment, merged model catalog, seat-size catalog, chair titles, simplified list/filters, dashboard per department + per storage room. Applied to shared types/rules/schemas, demo data, mock API, screens and tests.
  - [x] 2b – Prisma schema + first migration (`apps/api/prisma`), seed (`npm run db:seed`), DB integration tests (`npm run test:db`, test DB `galgalook_test`).
  - [x] 2c – Login: access token (JWT HS256, 15 min, memory only) + rotating refresh token (12 h session; httpOnly SameSite=Strict cookie on web, body for native), argon2id, 5 wrong passwords → 5-min lock, per-IP login rate limit, `npm run setup:first-admin`, forced password change, login/change-password screens, user panel (name, role, change password, logout). Audit: login, failed login, lock, logout, password change, refresh-token reuse, first-admin bootstrap.
  - [x] 2d – Roles + user management: shared `PERMISSIONS` table enforced by `AuthGuard` (`@RequirePermission`) and used by the UI (`useCan`, `GuardedLink`, `RequirePermission`); `/users` API + "ניהול משתמשים" screen (add with one-time temporary password, edit name/role, reset password, "ניתוק מכל המכשירים", deactivate/reactivate, "יומן שינויים" tab); "יציאה מכל המכשירים" in the top-bar menu (`POST /auth/logout-all`). All audited.
  - [x] 2e – Chairs on the real API: `GET /catalogs`, `GET /dashboard`, `GET /wheelchairs` (same smart search, filters, sort, exact-match-first paging as the demo), `GET /wheelchairs/:id`, `POST /wheelchairs`, `PUT|PATCH /wheelchairs/:id` (chairs.edit), `POST /wheelchairs/:id/retire` (chairs.retire, reason required, not while assigned). Web uses the HTTP API by default; "הוצאה משימוש" dialog on the chair page; server field errors shown on the form. Demo badge driven by the server setting `DEMO_MODE`.
  - [x] 2f – Patients (first + last name, shown "שם משפחה שם פרטי"; add/edit; move between departments with the chair following), "מטופלים" and "מחלקות ומיקומים" screens, places API (add / rename / deactivate departments and storage rooms), patient search in the chair list.
  - [x] 2g – Permissions matrix test (`apps/api/src/permissions.db.test.ts`: every endpoint × every role + anonymous, audit check), API README endpoint table, docs.
  - Approved assumptions: username login (no email), management may appoint physio managers, session 12 h (14 days sliding with "זכור אותי"), password ≥ 10 chars, audit all changes (patient read-audit deferred to Phase 6). Dev demo users' password comes from local `.env`; seed refuses production.
  - Decisions taken in 2e–2f that the spec did not define (reported to the user, easy to change): a chair assigned to a patient cannot be retired (return it first); a department with active patients / a storage room with chairs cannot be deactivated; deactivating a patient keeps their chair assignment; demo patients are named last name "הדגמה" + first name "מטופל/ת NN"; no separate patient detail page yet (the list shows the chair, the chair page shows the history).
  - User decisions (2026-11-24): usernames may contain **Hebrew and English** letters (plus digits, `.`, `-`, `_`), case-insensitive; **no inactivity logout** (session ends after 12 h, or 14 days after the last use with "זכור אותי", or on logout); after **5 wrong passwords → 5-minute wait**; the real **accessories catalog starts empty** (the 7 accessory names are demo-only).
- [ ] Phase 3 – QR tokens, phone scanning, A4 6-label PDF (label shows "גלגלוק" + chair code; opened from a chair or from list multi-select). **Patient name labels**: PDF with 2 labels per A4 page (half page each): logo + nursing-home name + department at the top, large "שם משפחה שם פרטי" below; no medical info, no ID number; from one patient or a multi-selection; logo + institution name from settings (final design from a sample the user will provide); physiotherapist + physio manager.
- [ ] Phase 4 – Assignments, returns, maintenance. After assign / replace chair / patient department move: offer "הדפסת מדבקת שם חדשה"; on return to storage: remind to remove the old name label. **Chair requests (waiting list)**: physiotherapist creates "בקשה לכיסא" (patient, model, size, urgency, note); physio manager sees all, grouped by model + size, marks הוזמן / סופק / בוטל. **In-app notifications** (bell + counter): when a matching chair becomes available, notify the requester and the physio manager(s); never auto-assign. Replaces `wheelchair_requests`. Open questions for Phase 4: urgency levels, whether physiotherapists see all requests, whether requesters can cancel.
- [ ] Phase 5 – Orders, receiving. Chair requests continue: "הוזמן" links to an order; receiving a matching chair into storage notifies requester + physio manager.
- [ ] Phase 6 – Analytics, stocktake, exports, hardening. Reports include open chair requests per model and size. Later (after HTTPS deployment): push notifications to phones.
- [ ] Phase 7 – Store apps via Capacitor (only on explicit request)

### Open items noted in Phase 1
- Auth approach for Phase 2 (roles above) must also work inside a native shell (token-based with secure storage) – explain trade-offs to the user before implementing.
- `/c/:token` route is reserved as the QR deep-link target (Phase 3).
- ~~Patient search in the wheelchair list~~ – done in 2f.
- `npm audit` (Nov 2026) reports dev-tooling advisories (vitest 3/tinypool, workbox glob/minimatch, eslint minimatch, `effect` via @hookform/resolvers and prisma config). Fixes need major upgrades (e.g. Vitest 4) – review in Phase 6 hardening or on request.
- Prisma 8 is in release candidate; stay on 7.10.x until it is stable.
- DB tests print one pg "DeprecationWarning: Calling client.query() when the client is already executing a query". It comes from Prisma 7.10 itself (`@prisma/adapter-pg` runs relation sub-queries in parallel inside interactive transactions), not from our code (our own transaction code runs queries one at a time). Harmless today; re-check when upgrading Prisma / pg 9.
