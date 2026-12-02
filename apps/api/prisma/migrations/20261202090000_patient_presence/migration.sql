-- Patient presence (2026-12-02, direction change item 2): "במוסד" / "עתיד/ה להיכנס" / "עזב/ה את המוסד".
-- `active` stays (every rule that means "not left" keeps working) and must always agree with presence.
CREATE TYPE "PatientPresence" AS ENUM ('present', 'expected', 'left');

ALTER TABLE "patients" ADD COLUMN "presence" "PatientPresence" NOT NULL DEFAULT 'present';

-- Existing data: in the institution → present, left → left. Nothing is deleted.
UPDATE "patients" SET "presence" = 'left' WHERE "active" = false;

ALTER TABLE "patients" ADD CONSTRAINT "patients_presence_matches_active" CHECK ("active" = ("presence" <> 'left'));
