-- 1. The institution has no internal patient ID (user decision, 2026-11-25):
--    patients are identified by their UUID only. The column held demo IDs only.
DROP INDEX IF EXISTS "patients_internal_id_key";
ALTER TABLE "patients" DROP COLUMN "internal_id";

-- 2. Optional floor ("קומה") for departments (kept on their location) and storage rooms.
ALTER TABLE "locations" ADD COLUMN "floor" TEXT;
