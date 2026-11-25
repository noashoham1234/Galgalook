-- Users log in with their full name (user decision 2026-11-25): the separate
-- username becomes the login key derived from the full name. No user is lost:
-- names are only cleaned, and a duplicate name gets " 2", " 3" … appended.
-- Hand-written (column rename + data move).

ALTER TABLE "users" RENAME COLUMN "username" TO "login_name";
ALTER INDEX "users_username_key" RENAME TO "users_login_name_key";
ALTER INDEX "users_username_lower_key" RENAME TO "users_login_name_lower_key";

-- Clean the full names: NFC, trimmed, single spaces (same as cleanFullName).
UPDATE "users" SET "full_name" = regexp_replace(btrim(normalize("full_name", NFC)), '\s+', ' ', 'g');

-- Same name twice (case-insensitive): the later users get a number.
WITH ranked AS (
  SELECT "id", row_number() OVER (PARTITION BY lower("full_name") ORDER BY "created_at", "id") AS rn
  FROM "users"
)
UPDATE "users" u SET "full_name" = u."full_name" || ' ' || r.rn
FROM ranked r WHERE r."id" = u."id" AND r.rn > 1;

-- Two steps, so a swap of names can never collide on the unique index midway.
UPDATE "users" SET "login_name" = "id"::text;
UPDATE "users" SET "login_name" = lower("full_name");

ALTER TABLE "users" ADD COLUMN "mobile_phone" TEXT;
