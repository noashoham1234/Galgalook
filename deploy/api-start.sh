#!/bin/sh
# Starts the API in production (6e): database changes first (never deletes data), the catalogs
# (adds missing ones only; never demo data in production), then the server.
set -e
cd /app/apps/api
npx prisma migrate deploy
node scripts/seed.ts --catalogs-only
exec node dist/main.js
