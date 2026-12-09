-- 6c – "הצהרת נגישות": the institution's accessibility coordinator (optional, shown on the public statement page).
ALTER TABLE "institution_settings"
  ADD COLUMN "accessibility_coordinator_name" TEXT,
  ADD COLUMN "accessibility_coordinator_phone" TEXT,
  ADD COLUMN "accessibility_coordinator_email" TEXT;

ALTER TABLE "institution_settings"
  ADD CONSTRAINT "institution_settings_accessibility_name_length" CHECK ("accessibility_coordinator_name" IS NULL OR char_length("accessibility_coordinator_name") BETWEEN 1 AND 80),
  ADD CONSTRAINT "institution_settings_accessibility_phone_length" CHECK ("accessibility_coordinator_phone" IS NULL OR char_length("accessibility_coordinator_phone") BETWEEN 5 AND 30),
  ADD CONSTRAINT "institution_settings_accessibility_email_length" CHECK ("accessibility_coordinator_email" IS NULL OR char_length("accessibility_coordinator_email") BETWEEN 3 AND 120);
