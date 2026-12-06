-- 2026-12-06: "ביטול" right after "שליחה לתיקון" marks the repair cancelled (never deleted).

-- AlterTable
ALTER TABLE "repairs" ADD COLUMN     "cancelled_at" TIMESTAMPTZ(3);

-- A cancelled repair is always a closed one.
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_cancelled_is_closed" CHECK ("cancelled_at" IS NULL OR "closed_at" IS NOT NULL);
