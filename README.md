# GalgaLook (גלגלוק)

Hebrew-first wheelchair inventory and assignment system for a single nursing home with multiple departments and storage rooms. One web application that staff use on Windows desktops and install on phones as a PWA.

> **Current status: Phase 1 – clickable UI with fictional demo data.**
> There is no backend, database, login, QR scanning or PDF printing yet.
> Changes you make in the app are kept only in the browser tab and disappear on refresh.

## Requirements (Windows)

- [Node.js](https://nodejs.org/) 20.19 or newer (LTS recommended). Check with `node --version`.
- [VS Code](https://code.visualstudio.com/) (recommended extensions are suggested automatically when you open the folder).
- Git.

## First-time setup

Open the project folder in VS Code, then open the terminal (**View → Terminal**, or <kbd>Ctrl</kbd>+<kbd>`</kbd>) and run:

```powershell
npm install
```

To run the browser end-to-end tests, also install the Playwright test browser once:

```powershell
npx playwright install chromium
```

## Run the app

```powershell
npm run dev
```

Then open <http://localhost:5173> in Chrome or Edge. Stop the server with <kbd>Ctrl</kbd>+<kbd>C</kbd> in the terminal.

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

1. **Same Wi-Fi, look only:** `npm run dev -- --host`, then open the "Network" address shown in the terminal on your phone. The UI works, but installation and the camera will not (no HTTPS).
2. **HTTPS tunnel (recommended for install/camera):** run `npm run preview`, then expose port 4173 with a tunnelling tool such as Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:4173`). Open the `https://…` address on the phone, then:
   - **Android (Chrome):** menu ⋮ → *Add to Home screen* / *Install app*.
   - **iPhone (Safari):** Share button → *Add to Home Screen*.

   A tunnel makes the site temporarily reachable from the internet; use it only with demo data and close it when done.

## Repository structure

```
apps/web          React + TypeScript + Vite frontend (PWA)
apps/api          Placeholder for the NestJS API (Phase 2)
packages/shared   Shared domain types, validation schemas, business rules
```

See [CLAUDE.md](CLAUDE.md) for architecture, conventions and phase status, and [WheelCare_Claude_Code_Prompt.md](WheelCare_Claude_Code_Prompt.md) for the full product specification.

## Configuration

Copy `.env.example` to `apps/web/.env.local` only if you need to change defaults. Never commit `.env` files or secrets.

## Data and privacy

- All data in this repository is **fictional**. Never add real patient information to code, seed files, screenshots or tests.
- Before any real-world use, the institution must approve deployment, backup, retention and access policies. This project does not claim regulatory compliance.

## Replacing the temporary icon

Replace `apps/web/public/icons/favicon.svg` with the new logo (square SVG), then run:

```powershell
npm run icons
```
