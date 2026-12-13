-- Login limits (user request 2026-12-14): wrong passwords count only within a 15-minute window
-- that starts at the first wrong one; this column holds the start of that window.
ALTER TABLE "users" ADD COLUMN "failed_login_since" TIMESTAMPTZ(3);
