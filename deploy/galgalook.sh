#!/usr/bin/env bash
# GalgaLook – running the production server (Phase 6e). Run from the main folder:
#   ./deploy/galgalook.sh <command>
# Commands: start · stop · status · logs [api|web|db] · first-admin · backup · restore <file> [name] · update
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=.env.production
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE")
[ -f "$ENV_FILE" ] || { echo "✖ חסר הקובץ $ENV_FILE – העתיקו את deploy/env.production.example ומלאו אותו."; exit 1; }
# The database user and name (never printed).
set -a; . "./$ENV_FILE"; set +a
DB_USER="${POSTGRES_USER}"
DB_NAME="${POSTGRES_DB:-galgalook}"

backup() {
  mkdir -p backups
  local file="backups/${DB_NAME}-$(date +%Y-%m-%d-%H%M).dump"
  "${COMPOSE[@]}" exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc --no-owner > "$file"
  [ -s "$file" ] || { echo "✖ קובץ הגיבוי ריק."; exit 1; }
  echo "✔ הגיבוי נשמר: $file ($(du -k "$file" | cut -f1) KB). יש להעתיק אותו גם למקום אחר, מוצפן."
}

case "${1:-}" in
  start)
    "${COMPOSE[@]}" up -d --build
    echo "✔ גלגלוק פועלת: ${PUBLIC_APP_URL}"
    ;;
  stop)
    "${COMPOSE[@]}" stop
    ;;
  status)
    "${COMPOSE[@]}" ps
    ;;
  logs)
    "${COMPOSE[@]}" logs --tail=200 -f "${2:-api}"
    ;;
  first-admin)
    # The first user (a physio manager) – only while there are no users at all.
    "${COMPOSE[@]}" exec api sh -c 'cd /app/apps/api && node scripts/first-admin.ts'
    ;;
  backup)
    backup
    ;;
  restore)
    # Always into a NEW database – never over existing data. Switching to it is a separate step.
    file="${2:?שימוש: ./deploy/galgalook.sh restore <קובץ גיבוי> [שם מסד חדש]}"
    target="${3:-${DB_NAME}_restored_$(date +%Y%m%d_%H%M)}"
    [[ "$target" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo "✖ שם מסד נתונים לא תקין: $target"; exit 1; }
    [ -s "$file" ] || { echo "✖ הקובץ לא נמצא: $file"; exit 1; }
    exists=$("${COMPOSE[@]}" exec -T db psql -U "$DB_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$target'")
    [ "$exists" != "1" ] || { echo "✖ מסד הנתונים \"$target\" כבר קיים – שחזור אף פעם לא דורס נתונים. בחרו שם חדש."; exit 1; }
    "${COMPOSE[@]}" exec -T db createdb -U "$DB_USER" "$target"
    "${COMPOSE[@]}" exec -T db pg_restore -U "$DB_USER" -d "$target" --no-owner --exit-on-error < "$file"
    echo "✔ שוחזר למסד נתונים חדש: $target"
    echo "  כדי לעבוד מולו: POSTGRES_DB=$target בקובץ $ENV_FILE, ואז ./deploy/galgalook.sh start"
    ;;
  update)
    # A new version: a backup first, then build and restart (database changes run at start; they never delete data).
    backup
    "${COMPOSE[@]}" up -d --build
    echo "✔ עודכן: ${PUBLIC_APP_URL}"
    ;;
  *)
    echo "שימוש: ./deploy/galgalook.sh start | stop | status | logs [api|web|db] | first-admin | backup | restore <קובץ> [שם] | update"
    exit 1
    ;;
esac
