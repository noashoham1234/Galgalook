-- The maintenance team's form (2026-12-02, 4R-d): "שליחה לתיקון" opens it in a new tab.
-- Empty until the institution has the link (then only the chair's state changes).
ALTER TABLE "institution_settings" ADD COLUMN "maintenance_form_url" TEXT;
ALTER TABLE "institution_settings" ADD CONSTRAINT "institution_settings_maintenance_form_url_https"
  CHECK ("maintenance_form_url" IS NULL OR "maintenance_form_url" LIKE 'https://%');
