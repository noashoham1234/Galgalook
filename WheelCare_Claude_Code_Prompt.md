# WheelCare — Master Prompt for Claude Code

You are a senior full-stack engineer, product designer, database architect, and security-conscious technical lead. Build **WheelCare**, a production-minded, Hebrew-first wheelchair inventory and assignment web application for **one nursing home with multiple departments and storage rooms**.

## Working agreement
1. First inspect the repository and summarize what exists. If empty, propose a clear architecture and implementation plan.
2. **Plan before code.** At the start of every phase, present the plan and **stop until I explicitly approve it**. Only then write code.
3. Ask only questions that block safe implementation. Otherwise document assumptions and proceed incrementally.
4. Implement in small, testable phases. **Do not implement every feature at once.** Begin with Phase 1 and stop for my review.
5. **I am a beginner with Claude Code and software development.** Explain each step briefly in simple terms, tell me exactly what to type and where (VS Code terminal / PowerShell), and what I should expect to see.
6. Explain each change, how to run it on Windows/VS Code, and how to test it. Run lint, type checks and tests where available, and fix failures before reporting.
7. Never use real patient information in development or seed data. Never commit secrets. Do not push or commit without my approval. At the end of each approved phase, suggest a Git commit as a save point and wait for my OK.
8. All end-user text must be natural **Hebrew** with correct **RTL** layout. Code and technical documentation may be English.
9. Create and maintain a `CLAUDE.md` file at the repo root summarizing this working agreement, the architecture, conventions and current phase status, so future sessions follow the same rules.

## Platform: one system — website + installable app (PWA)
- WheelCare is **one web application** served from one backend. There is **no separate native app** and no App Store / Google Play release at this stage.
- On **desktop** (Windows, Chrome/Edge) staff use it as a website.
- On **phones** (Android and iPhone) staff can open the same site and use **"Add to Home Screen"** to install it as a **Progressive Web App (PWA)**: own icon, opens full-screen without browser bars, Hebrew app name.
- Desktop and phone always show the **same live data** because they are the same system talking to the same server. No sync logic between "app" and "site" is needed.
- Provide a web app manifest (Hebrew name, `dir: rtl`, `lang: he`, theme colors, icons) and a service worker that caches the app shell for fast loading. **Do not cache patient data offline** and do not promise offline editing; show a clear Hebrew message when the connection is lost.
- Phone-first workflows (QR scanning, quick lookup, return/move a chair) must be comfortable on a small screen with one hand; desktop-first workflows (assignment board, reports, bulk printing) may be richer.
- Camera/QR scanning runs in the browser and requires HTTPS; document how to test it on a real phone during development.
- **Future goal (not now): publish a store app (Google Play and Apple App Store) connected to the same system.** The planned route is wrapping the same React frontend with **Capacitor**, so the store app, the website and the PWA share one codebase and one backend. Design with this in mind from Phase 1:
  - All data access goes through a clean, versioned, documented HTTPS API (no server-rendered-only pages, no logic that only works in a desktop browser).
  - Keep the API base URL configurable (not hard-coded to the website's domain).
  - Choose an authentication approach in Phase 2 that also works inside a native app shell (e.g. token-based sessions with secure storage), and explain the trade-offs to me.
  - Isolate device features (camera/QR scanning, file download/print, future push notifications) behind small adapter modules, so a native implementation can replace the browser one later.
  - Do not add Capacitor or any store-publishing work until I explicitly start that phase.

## Product purpose and scope
WheelCare replaces scattered paper/spreadsheets used by a physiotherapy department to track wheelchairs. Staff must quickly identify each physical chair, find an available chair with specific dimensions/features, see its last reported location, assign it to a patient, return it to storage, track maintenance, receive orders, and analyze demand. The system is initially for one institution; design entities cleanly but do not build multi-tenant complexity now.

### Users and permissions
The exact staff roles are not yet decided. Build flexible role-based authorization with an initial configurable set: Administrator, Physiotherapist, Storekeeper, Department Viewer, and Management Viewer. Restrict patient-identifiable data to authorized roles. Enforce permissions on the server, not just by hiding buttons. Record who changed what and when. Allow a single user to have multiple roles if appropriate.

### Patient data source
The integration with the institution's existing patient system is undecided. For the MVP provide minimal manual patient records with internal patient ID, display name, department, active/inactive status. Isolate patient import/sync behind a service interface for future API/CSV integration. Do not invent or store unnecessary medical information.

## Functional modules and requirements

### 1. Wheelchair inventory
- Each physical wheelchair is a unique asset with an immutable internal UUID and a human-readable unique asset code (e.g. WC-000124).
- Fields: model, manufacturer, chair category (manual, tilt-in-space, reclining, transport, other; configurable), seat width cm, seat depth cm, footrest type, armrest type, purchase/acquisition date, optional serial number, accessories (multiple), notes, photo(s), condition, lifecycle state, current reported location, timestamps.
- Model and accessory/type catalogs should be configurable rather than hard-coded.
- Support create, edit, view, archive/retire (not destructive deletion), and full change history.
- Track wheelchair age from acquisition date; never store a manually maintained age field.
- Availability is derived from lifecycle + condition + active assignment/reservation, not from a conflicting free-text flag.
- Search by asset code, specifications, patient internal ID/name (authorized users), department, storage location, status, age, accessories. Include exact/range filters for dimensions and pagination/sorting.
- Distinguish **last reported location** from real-time location. A QR scan does not automatically locate a chair.

### 2. QR codes and printable physical labels
- The system creates a unique QR code for every chair and supports reprinting the same label if damaged.
- QR encodes an HTTPS deep link with a non-guessable public token to the chair route; never embed patient data, names, or medical details in the QR.
- After scanning with a phone camera, open the wheelchair detail page; require authentication and authorization before showing sensitive data.
- Provide a print screen accessible from an individual chair and bulk inventory selection.
- **Default print settings: A4, 6 labels per page, 2 columns × 3 rows; show the name 'WheelCare' and the visible asset code on each label.**
- Generate an actual vector-quality, scannable QR PDF (not a decorative placeholder). Support multi-page PDFs, print preview, correct margins, consistent label dimensions, and 100% scale printing. Allow future configuration for specific commercial sticker sheet templates and calibration.
- Test uniqueness of QR links, PDF page counts, label placement and scan readability. Include instructions for placing durable stickers on a non-removable part of the wheelchair frame.
- If a label is compromised, administrators can rotate the QR token and invalidate the old link.

### 3. Departments, storage, locations
- One institution has multiple departments and storage rooms. Maintain named locations with type (department/storage/maintenance/other), active status and optional description.
- A wheelchair may be assigned to a patient while physically reported in a different location. Store assignment and location independently.
- Record location movement events with actor, timestamp, origin, destination, and optional reason.
- When a chair is not assigned, show its storage/last reported location; do not automatically claim it is in a warehouse without a recorded move.

### 4. Patients and assignments
- Patients have an internal ID, display name, department, status. Patient records may later sync from another system.
- A wheelchair can have at most one active patient assignment at a time. Default: one primary active wheelchair per patient; make exceptions an explicit future policy, not silent behavior.
- Assignment flow: select patient and chair -> verify availability and maintenance state -> show current assignments and warnings -> authorized user confirms -> persist transaction atomically -> log event.
- Support unassign, return to storage, replace chair, and view assignment history.
- Return workflow: end assignment -> choose destination -> set condition to 'pending inspection' -> complete cleaning/safety checklist per institution policy -> mark available only after approval.
- Provide a desktop drag-and-drop assignment board, plus accessible keyboard/mobile selection controls. Dragging alone must never save without validation and confirmation.
- Chair matching: optional patient requirement profile (seat width/depth, footrest/armrest requirements, accessories) entered/approved by qualified staff; show candidate chairs as decision support, not automatic clinical recommendations.

### 5. Maintenance and retirement
- Report faults, attach notes/photos, set condition (ready / pending inspection / out of service), assign responsible staff, track inspections and repairs.
- An out-of-service or retired chair cannot be assigned.
- Retirement requires reason, actor, date and confirmation. Keep the chair, QR identity, history, orders and assignments in historical reporting. Avoid hard deletion.

### 6. Orders and receiving
- Create suppliers, purchase orders, order line items (model/specification, quantity, optional price, requested/delivered quantities, status).
- Support manual entry and future automatic supplier imports via API/CSV **only when an actual integration is available**; build a clean import interface and a CSV example, but do not fabricate working supplier APIs.
- Receiving N physical chairs creates N unique asset records, each with its own asset code and QR label, with an optional batch-print workflow.
- Support partial deliveries, duplicates/idempotency checks, corrections and audit history.
- Track unfulfilled wheelchair requests separately from purchase orders to measure unmet demand.

### 7. Dashboard, analytics and reports
- Show total active chairs, available, assigned, pending inspection, out of service, retired, recent moves, pending orders and unmet requests.
- Reports by department, storage room, chair category, seat width/depth, age, maintenance state, orders over time, and unmet demand.
- Differentiate counts of chairs **physically reported in a department** from counts **assigned to patients in that department**.
- Date-range filters, clear definitions, export to CSV and optionally Excel.
- Charts must use real stored data in integrated phases; mock data must be clearly labeled in UI during Phase 1.

### 8. Inventory audits
- Authorized users start a stocktake session for a department/storage room, scan each chair, record observed location and time, and reconcile missing/misplaced items.
- Do not equate an unscanned chair with a confirmed missing chair without review.

## UI / UX requirements
- Hebrew-first, fully RTL, responsive web application (installable as a PWA, see "Platform") optimized for staff using Windows desktops and phone cameras.
- Clean, trustworthy healthcare visual identity: white/off-white backgrounds, deep navy and teal accents, accessible contrast, generous spacing, clear large buttons and labels.
- Persistent desktop navigation and compact mobile navigation.
- Pages: login, dashboard, wheelchair list, wheelchair detail/edit, QR scanner, print labels, patient list/detail, assignment board, locations, orders/receiving, maintenance, reports, administration.
- Every data operation needs clear loading, empty, error, confirmation and success states.
- Avoid unnecessary medical imagery or excessive decoration. Prioritize fast daily workflows.
- Keyboard accessibility, visible focus, descriptive form errors, confirmation for irreversible actions.

## Data model (initial proposal)
Use PostgreSQL with Prisma. Propose tables and relationships for:
- users, roles, user_roles, departments, locations
- patients, patient_requirement_profiles
- wheelchair_models, wheelchairs, accessory_types, wheelchair_accessories
- assignments, location_events
- maintenance_records, inspection_checklists
- suppliers, orders, order_items, receiving_batches
- wheelchair_requests
- audit_logs

Key constraints:
- unique wheelchair asset_code and QR token; token is not the primary database key
- partial unique constraint or equivalent transaction-safe rule preventing more than one active assignment per chair
- referential integrity, created_at/updated_at, historical records
- database transactions for assignments, returns, receiving and retirement
- pagination and indexes for frequent search/filter fields
- preserve historical references when deactivating departments, patients, models or locations

## Security and privacy
- Real authentication and server-enforced RBAC before handling real data.
- HTTPS in deployed environments, protected sessions, secure password handling through a reputable auth solution, CSRF protection where applicable, input validation and rate limiting.
- Least-privilege access to patient details; audit sensitive reads and changes where appropriate.
- No personal/clinical details in QR URLs, logs, analytics exports or unauthenticated pages.
- No real patient data in demos, screenshots, seed files or source control.
- Document deployment, backup, retention and access policies that must be approved by the institution before real-world use. Do not claim regulatory compliance without assessment.

## Technical architecture
Preferred stack (propose deviations before implementing):
- Frontend: React + TypeScript + Vite + Tailwind CSS
- PWA: a maintained Vite PWA plugin (manifest + service worker), app-shell caching only
- Repository: a simple monorepo (e.g. `apps/web`, `apps/api`, `packages/shared`) so the backend can be added in Phase 2 without restructuring
- Backend: Node.js + NestJS (or clearly justified equivalent)
- Database: PostgreSQL + Prisma
- Validation: shared schemas or equivalent typed validation
- QR generation: maintained QR library; PDF generation: a maintained PDF library with deterministic A4 layout
- Charts: Recharts; drag and drop: dnd-kit
- Automated tests: unit tests, API integration tests, and browser end-to-end smoke tests
- Local Windows development in VS Code; document setup with exact PowerShell or Command Prompt commands.

Provide `.env.example`, `.gitignore`, README, database migrations, safe seed data, and reproducible local startup instructions. No secret values in code or Git.

## Development phases and acceptance criteria

### Phase 1 — Foundation and clickable UI (START HERE)
- **Frontend only.** Do not build the NestJS backend, database or authentication yet; only prepare the folder structure for them.
- Initialize Git-friendly repository and project structure.
- Build React/TypeScript RTL shell, navigation, dashboard and inventory list with clearly labeled mock data (a visible Hebrew "נתוני הדגמה" badge).
- Build search/filter and a wheelchair detail page, with realistic form layouts.
- Implement responsive desktop/mobile states and basic accessibility.
- Basic PWA setup: Hebrew manifest, icons, installable on a phone's home screen.
- Create `CLAUDE.md`, README and automated checks (lint, type check, unit tests, one browser smoke test).
- Explain exactly how to run the app locally on Windows, and give me a short click-through checklist of every screen to review on desktop and in phone-size view.
- Acceptance: the app runs with one command, all screens are in Hebrew RTL, layouts work at phone and desktop widths, and all checks pass.
- **Stop after Phase 1 for review; do not claim backend persistence or working QR/PDF yet.**

### Phase 2 — Database, auth and core inventory
- Implement database schema, migrations, auth/RBAC, CRUD for chairs/departments/locations/patients, server-side search and audit logs.
- Replace mock data with seeded test data through real APIs.
- Acceptance: reload retains data, invalid inputs are rejected, permissions are enforced.

### Phase 3 — QR scanning and label PDFs
- Generate unique tokens and actual QR links; build phone scanning and 6-label A4 PDF printing.
- Acceptance: six different chairs yield six distinct scannable codes; reprint retains identity; unauthorized scans do not expose patient details; multiple pages print correctly.

### Phase 4 — Assignments, returns, maintenance
- Transaction-safe assignment and return flows, mobile-friendly selection, drag-and-drop with confirmation, inspections and maintenance.
- Acceptance: no double assignment; faulty chairs cannot be assigned; history remains intact.

### Phase 5 — Orders, receiving and requests
- Manual purchase orders, receiving with automatic chair IDs/labels, CSV import interface and unmet-demand requests.
- Acceptance: partial receipts and duplicate imports do not create duplicate chairs.

### Phase 6 — Analytics, audits, hardening
- Accurate dashboard, stocktake sessions, reports, exports, tests, accessibility review and deployment documentation.
- Acceptance: report totals reconcile with stored records and are scoped to user permissions.

### Phase 7 (future, only on my request) — Store apps
- Wrap the existing frontend with Capacitor for Android and iOS, use native camera scanning where it improves reliability, and prepare store listings in Hebrew.
- Document what accounts, costs, privacy declarations and review steps Google Play and the Apple App Store require, before doing any publishing work.
- Acceptance: the store app logs in to the same backend and shows the same data as the website, with the same permissions.

## What to do now
1. Read this entire specification and inspect the current project directory.
2. Present a concise architecture, repo structure, Phase 1 implementation plan, key assumptions and any genuinely blocking questions.
3. **Stop and wait for my approval of the plan.**
4. After I approve, implement **Phase 1 only**, using safe fictional data, and run available checks.
5. Report changed files, commands executed, test results, remaining work and how I can review the UI.
6. Wait for my approval before Phase 2. Do not create Git commits or push to GitHub without my approval.
