# GalgaLook (גלגלוק)

Hebrew-first wheelchair inventory and assignment system for a single nursing home with multiple departments and storage rooms. One web application that staff use on Windows desktops and install on phones as a PWA.

> **Current status: Phase 2 complete – database, login, roles and core inventory.**
> Everything is stored in PostgreSQL and survives a refresh: chairs, patients, departments and storage rooms,
> users and the audit log. The development database holds fictional demo data (the "נתוני הדגמה" badge).
> Not yet: QR scanning and label printing (Phase 3), assigning/returning chairs (Phase 4).

## Requirements (Windows)

- [Node.js](https://nodejs.org/) 22.18 or newer (LTS recommended). Check with `node --version`.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) – runs the PostgreSQL database. Install with `winget install -e --id Docker.DockerDesktop` (needs WSL 2). Start it from the Start menu and wait for **"Engine running"**; check with `docker info`. Tip: Settings → General → *Start Docker Desktop when you sign in*.
- [VS Code](https://code.visualstudio.com/) (recommended extensions are suggested automatically when you open the folder).
- Git.

## First-time setup

Open the project folder in VS Code, then open the terminal (**View → Terminal**, or <kbd>Ctrl</kbd>+<kbd>`</kbd>) and run:

```powershell
npm install
npm run setup:env
npm run db:up
npm run db:migrate
npm run db:seed
npm run setup:first-admin
```

- `npm run setup:env` creates the local `.env` file with random database passwords. It is never committed to Git. Running it again only adds missing settings.
- `npm run db:up` starts PostgreSQL in Docker and waits until it is ready (`Container galgalook-db-1 Healthy`). The container restarts automatically with Docker Desktop. Your data is kept in a Docker volume between restarts.
- `npm run setup:first-admin` creates the first user (physio manager). It asks for a name, a username (Hebrew or English) and a password of at least 10 characters (not shown while typing). It works only once, while there are no users.
- `npm run db:migrate` creates/updates the tables. `npm run db:seed` adds the starting catalogs and fictional demo data (safe to run again; it never deletes anything).

To run the browser end-to-end tests, also install the Playwright test browser once:

```powershell
npx playwright install chromium
```

## Run the app

```powershell
npm run dev
```

This starts both parts (lines are prefixed `[web]` and `[api]`):

- Web app: <http://localhost:5173> (Chrome or Edge).
- API: <http://localhost:3000/api/v1/health> → `{"status":"ok","database":"ok"}`. If Docker/the database is not running you get `{"status":"error","database":"unreachable"}`.

Stop with <kbd>Ctrl</kbd>+<kbd>C</kbd> in the terminal. `npm run dev:web` / `npm run dev:api` start only one part.

### Database commands

| Command | What it does |
|---|---|
| `npm run db:up` | Start PostgreSQL (Docker) and wait until it is ready |
| `npm run db:stop` | Stop PostgreSQL (data is kept) |
| `npm run db:studio` | Open Prisma Studio in the browser to look at the tables |

### Phone-size view on the computer
In Chrome/Edge press <kbd>F12</kbd>, then <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> (device toolbar) and choose a phone such as "Pixel 7" or "iPhone 14".

## Checks

| Command | What it does |
|---|---|
| `npm run check` | Lint + TypeScript type check + unit tests (fast) |
| `npm run lint` | ESLint (code quality + accessibility rules) |
| `npm run typecheck` | TypeScript type check |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Browser smoke tests (Playwright, desktop + phone size). Builds the app first, so it takes a minute or two. |

## Install as an app (PWA)

The service worker only runs on a production build:

```powershell
npm run build
npm run preview
```

Open <http://localhost:4173>. In Chrome/Edge on the computer, an **install** icon appears in the address bar.

### Testing on a real phone
Installing to the home screen and (from Phase 3) using the camera require **HTTPS** when the site is not `localhost`. Options during development:

1. **Same Wi-Fi (daily testing):** run `npm run dev:phone`. The terminal prints a box "📱 כתובת לפתיחה בטלפון" with one address, e.g. `http://10.0.0.252:5173` – type it in the phone's browser. Check the API from the phone at `…:5173/api/v1/health`.
   - The web app calls the API on the same address (`/api/v1`); the dev server forwards those calls to the API. The API itself listens on `127.0.0.1:3000` only, so only port 5173 is open to the network.
   - **Firewall:** if Windows asks about *Node.js JavaScript Runtime*, tick **Private networks** only and click **Allow access**. Your home Wi-Fi should be set to *Private* (Settings → Network & internet → Wi-Fi → your network → Network profile type → **Private network**).
   - The address can change when the computer reconnects to Wi-Fi; always use the one printed in the terminal.
   - Installation and the camera will not work this way (no HTTPS).
2. **HTTPS tunnel (camera scanning and install):** one-time install `winget install -e --id Cloudflare.cloudflared` (no account needed; close and reopen the terminal afterwards; check with `cloudflared --version`). Then run `npm run dev:tunnel`: it starts the database, API and web app plus a Cloudflare quick tunnel and prints a box "📱 בדיקה בטלפון דרך חיבור מאובטח (HTTPS)" with the `https://…trycloudflare.com` address and a QR code to scan with the phone camera. Stop with <kbd>Ctrl</kbd>+<kbd>C</kbd>. The address changes on every run (QR labels printed meanwhile point to that test address). To install the app on the phone:
   - **Android (Chrome):** menu ⋮ → *Add to Home screen* / *Install app*.
   - **iPhone (Safari):** Share button → *Add to Home Screen*.

   A tunnel makes the site temporarily reachable from the internet; use it only with demo data and close it when done.

## Repository structure

```
apps/web          React + TypeScript + Vite frontend (PWA)
apps/api          NestJS API + Prisma (PostgreSQL), see apps/api/README.md
docker/           Docker init scripts for the local database
packages/shared   Shared domain types, validation schemas, business rules
```

See [CLAUDE.md](CLAUDE.md) for architecture, conventions and phase status, and [WheelCare_Claude_Code_Prompt.md](WheelCare_Claude_Code_Prompt.md) for the full product specification.

## Configuration

- **Database/API:** the root `.env` (created by `npm run setup:env` from `.env.example`).
- **Web app:** copy `apps/web/.env.example` to `apps/web/.env.local` only if you need to change defaults.

Never commit `.env` files or secrets.

## Data and privacy

- All data in this repository is **fictional**. Never add real patient information to code, seed files, screenshots or tests.
- Before any real-world use, the institution must approve deployment, backup, retention and access policies. This project does not claim regulatory compliance.

## Replacing the temporary icon

Replace `apps/web/public/icons/favicon.svg` with the new logo (square SVG), then run:

```powershell
npm run icons
```
