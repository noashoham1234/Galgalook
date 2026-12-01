-- Phase 4 review (2026-12-01): request urgency 1–10, "המחלקות שלי" of physiotherapists,
-- per-name-part "suggested automatically" flags, name-label background (none / color / image).
-- Hand-written: the old "urgent" values are converted before the column is dropped.

-- 1. Chair requests: urgency 1 (not urgent) … 10 (very urgent). Old "דחוף" = 8, "רגיל" = 5.
ALTER TABLE "chair_requests" ADD COLUMN "urgency" SMALLINT NOT NULL DEFAULT 5;
UPDATE "chair_requests" SET "urgency" = CASE WHEN "urgent" THEN 8 ELSE 5 END;
ALTER TABLE "chair_requests" ADD CONSTRAINT "chair_requests_urgency_range" CHECK ("urgency" BETWEEN 1 AND 10);
DROP INDEX "chair_requests_status_urgent_created_at_idx";
ALTER TABLE "chair_requests" DROP COLUMN "urgent";
CREATE INDEX "chair_requests_status_urgency_created_at_idx" ON "chair_requests"("status", "urgency", "created_at");

-- 2. "המחלקות שלי" (a display preference, not a permission).
CREATE TABLE "user_departments" (
    "user_id" UUID NOT NULL,
    "department_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_departments_pkey" PRIMARY KEY ("user_id","department_id")
);
CREATE INDEX "user_departments_department_id_idx" ON "user_departments"("department_id");
ALTER TABLE "user_departments" ADD CONSTRAINT "user_departments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_departments" ADD CONSTRAINT "user_departments_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Patients: which name parts were suggested automatically and not checked yet (existing names: checked).
ALTER TABLE "patients" ADD COLUMN "first_name_auto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "last_name_auto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "first_name_en_auto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "last_name_en_auto" BOOLEAN NOT NULL DEFAULT false;
-- An automatic suggestion is always for a part that has a value.
ALTER TABLE "patients" ADD CONSTRAINT "patients_auto_needs_value" CHECK (
  (NOT "first_name_auto" OR "first_name" IS NOT NULL) AND (NOT "last_name_auto" OR "last_name" IS NOT NULL)
  AND (NOT "first_name_en_auto" OR "first_name_en" IS NOT NULL) AND (NOT "last_name_en_auto" OR "last_name_en" IS NOT NULL)
);

-- 4. Name-label background: none (white) / a color / the uploaded picture. An existing picture stays in use.
CREATE TYPE "LabelBackgroundMode" AS ENUM ('none', 'color', 'image');
ALTER TABLE "institution_settings" ADD COLUMN "background_color" TEXT,
ADD COLUMN "background_mode" "LabelBackgroundMode" NOT NULL DEFAULT 'none';
UPDATE "institution_settings" SET "background_mode" = 'image' WHERE "background" IS NOT NULL;
ALTER TABLE "institution_settings" ADD CONSTRAINT "institution_settings_background_mode" CHECK (
  ("background_color" IS NULL OR "background_color" ~ '^#[0-9a-f]{6}$')
  AND ("background_mode" <> 'color' OR "background_color" IS NOT NULL)
  AND ("background_mode" <> 'image' OR "background" IS NOT NULL)
);
